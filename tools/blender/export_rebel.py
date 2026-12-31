"""Export the Rebel 500 R21 model from Blender for the workbench.

Run headless in Blender 5.3.1 (the .blend is never saved):

    Blender -b CMX500A_R21.blend --python-exit-code 1 -P export_rebel.py -- --out <folder>

Writes into ``<folder>`` (see tools/blender/OUTPUTS.md for every field):

    groups/<assembly-slug>[-NN].glb  one or more GLBs per assembly (float32 positions,
                                     glTF Y-up metres, one material per finish),
                                     each under --budget-mb
    parts.json                       the parts contract, same schema as the interim converter
    rig.json                         steering and fork-stroke rig (tracks of delta matrices)
    rig-deform.glb                   flexible parts' shapes on a coarse pose grid (morph targets)
    manifest.json                    files with sizes and sha256, counts, timings, warnings

Stages: inventory, groups, parts, rig, manifest. ``--stages`` runs a subset;
``--limit N`` exports only the first N features (a quick trial).

Exit code 0 means every requested stage passed. Errors are printed with the stage name
and also written to manifest.json.

Blender API used (5.3): Object.evaluated_get, Object.to_mesh / to_mesh_clear,
Mesh.calc_loop_triangles, Mesh.loop_triangles, Mesh.corner_normals,
Scene.frame_set, ViewLayer.update, Context.evaluated_depsgraph_get.
https://docs.blender.org/api/current/bpy.types.Object.html#bpy.types.Object.to_mesh
"""
from __future__ import annotations

import argparse
import hashlib
import json
import struct
import sys
import time
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
for candidate in (HERE, HERE.parent / 'data'):
    if (candidate / 'model_common.py').exists():
        sys.path.insert(0, str(candidate))
        break
from model_common import (  # noqa: E402
    SCHEMA_VERSION, assembly_code, assembly_kind, assembly_slug, fiche_group, part_id,
)

EXPORTER_VERSION = '1.1.0'
STEER_PROP = 'Steering deg'
FORK_PROP = 'Fork stroke mm'
STEER_RANGE = (-35.0, 35.0)
FORK_RANGE = (0.0, 121.0)
#: Rigid tables: one sample per degree and per millimetre.
STEER_SAMPLES = [float(v) for v in range(-35, 36)]
FORK_SAMPLES = [float(v) for v in range(0, 122)]
#: Coarse grid for flexible parts (morph targets): 11 x 4 = 44 shapes.
DEFORM_STEER = [-35.0, -28.0, -21.0, -14.0, -7.0, 0.0, 7.0, 14.0, 21.0, 28.0, 35.0]
DEFORM_FORK = [0.0, 40.0, 80.0, 121.0]
#: Combined poses used to check that steer x fork reproduces Blender's evaluation.
CHECK_POSES = [(-30.0, 100.0), (15.0, 40.0), (35.0, 121.0), (-7.5, 60.5), (22.0, 3.0)]
#: Probe poses that decide which features move at all.
PROBE_POSES = [(20.0, 0.0), (0.0, 60.0), (-25.0, 110.0)]
MOVE_EPS = 1e-6
DEFORM_EPS_MM = 1e-4
CHECK_TOL_MM = 0.05
#: Custom properties copied into parts.json (Blender name -> parts.json field).
TEXT_PROPS = {'Related Honda reference': 'partNo', 'Fiche': 'fiche', 'OEM label': 'catalogLabel',
              'Gasket kit': 'kit', 'Seal zone': 'sealZone'}
ELECTRICAL_PROPS = {'R9 group': 'group', 'R9 item': 'role', 'Interface name': 'port'}
#: Blender Z-up mm -> glTF Y-up m, as a 4x4 (row-major, numpy).
TO_GLTF = np.array([[1, 0, 0, 0], [0, 0, 1, 0], [0, -1, 0, 0], [0, 0, 0, 1]], dtype=float) @ np.diag([1e-3, 1e-3, 1e-3, 1.0])
FROM_GLTF = np.linalg.inv(TO_GLTF)


# ---------------------------------------------------------------- pure helpers


def clean_text(value) -> str | None:
    """A custom property as safe text, or None (empty, non-text, or holding a local path)."""
    if not isinstance(value, str):
        return None
    text = value.strip()
    if not text or '/Users/' in text or '\\Users\\' in text or text.lower().endswith('.blend'):
        return None
    return text


def blender_to_gltf_points(points_mm: np.ndarray) -> np.ndarray:
    """(n, 3) Blender world mm -> (n, 3) glTF metres, float64."""
    p = np.asarray(points_mm, dtype=float)
    return np.stack([p[:, 0], p[:, 2], -p[:, 1]], axis=1) * 1e-3


def blender_to_gltf_normals(normals: np.ndarray) -> np.ndarray:
    """(n, 3) Blender normals -> glTF frame, renormalised."""
    n = np.asarray(normals, dtype=float)
    out = np.stack([n[:, 0], n[:, 2], -n[:, 1]], axis=1)
    return out / np.maximum(np.linalg.norm(out, axis=1, keepdims=True), 1e-12)


def delta_to_gltf(delta_blender: np.ndarray) -> list[float]:
    """A Blender-frame (mm) 4x4 delta as a glTF-frame (m) column-major list of 16."""
    m = TO_GLTF @ np.asarray(delta_blender, dtype=float) @ FROM_GLTF
    return [round(float(v), 9) for v in m.T.ravel()]


def index_triangles(positions: np.ndarray, normals: np.ndarray, tri_vertices: np.ndarray, tri_loops: np.ndarray):
    """Turn Blender loop triangles into an indexed vertex list split by normal.

    Args:
        positions: (v, 3) world-space vertex positions (glTF frame).
        normals: (l, 3) corner normals (glTF frame), indexed by loop.
        tri_vertices: (t*3,) vertex index of each triangle corner.
        tri_loops: (t*3,) loop index of each triangle corner.
    Returns:
        (vertices (m, 3) float32, normals (m, 3) float32, indices (t*3,) uint32).
    """
    corners = np.concatenate([positions[tri_vertices], normals[tri_loops]], axis=1).astype('<f4')
    keys = np.ascontiguousarray(corners).view(np.dtype((np.void, corners.dtype.itemsize * 6))).ravel()
    _, first, inverse = np.unique(keys, return_index=True, return_inverse=True)
    unique = corners[first]
    return unique[:, :3].copy(), unique[:, 3:].copy(), inverse.astype('<u4').ravel()


def matrix_close(a: np.ndarray, b: np.ndarray, eps: float = MOVE_EPS) -> bool:
    """Whether two 4x4 matrices agree element-wise within eps (translation in mm)."""
    return bool(np.max(np.abs(np.asarray(a) - np.asarray(b))) <= eps)


def table_key(tables: list[np.ndarray]) -> bytes:
    """Hashable key of a list of 4x4 matrices, rounded so equal tracks group together."""
    return np.round(np.stack(tables), 6).tobytes()


def lerp_table(samples: list[float], table: list[np.ndarray], value: float) -> np.ndarray:
    """A delta table's matrix at a value, blended linearly between samples (as the app does)."""
    if value <= samples[0]:
        return table[0]
    if value >= samples[-1]:
        return table[-1]
    i = int(np.searchsorted(samples, value, side='right') - 1)
    t = (value - samples[i]) / (samples[i + 1] - samples[i])
    return table[i] + (table[i + 1] - table[i]) * t


def max_point_error_mm(actual: np.ndarray, predicted: np.ndarray, box_mm: np.ndarray) -> float:
    """Largest distance (mm) between where two matrices put the corners of a box."""
    lo, hi = box_mm
    corners = np.array([[x, y, z, 1.0] for x in (lo[0], hi[0]) for y in (lo[1], hi[1]) for z in (lo[2], hi[2])])
    return float(np.max(np.linalg.norm((corners @ actual.T - corners @ predicted.T)[:, :3], axis=1)))


class GlbBuilder:
    """Collects meshes and writes a plain glTF 2.0 binary (no extensions)."""

    def __init__(self, scene_name: str):
        self.binary = bytearray()
        self.doc: dict = {'asset': {'version': '2.0', 'generator': f'rebel500 workbench export_rebel.py {EXPORTER_VERSION}'},
                          'scene': 0, 'scenes': [{'name': scene_name, 'nodes': []}], 'nodes': [], 'meshes': [],
                          'materials': [], 'accessors': [], 'bufferViews': []}
        self.material_index: dict[str, int] = {}

    @property
    def size(self) -> int:
        """Approximate size of the file so far, bytes."""
        return len(self.binary) + 600 * len(self.doc['nodes'])

    def material(self, name: str, rgba: list[float], metallic: float, roughness: float) -> int:
        """Index of a material by name, created on first use."""
        if name not in self.material_index:
            self.material_index[name] = len(self.doc['materials'])
            self.doc['materials'].append({'name': name, 'doubleSided': True, 'pbrMetallicRoughness': {
                'baseColorFactor': [round(float(c), 6) for c in rgba], 'metallicFactor': round(float(metallic), 4),
                'roughnessFactor': round(float(roughness), 4)}})
        return self.material_index[name]

    def _accessor(self, array: np.ndarray, kind: str, component: int, target: int | None, bounds: bool = False) -> int:
        self.binary.extend(b'\0' * (-len(self.binary) % 4))
        data = np.ascontiguousarray(array)
        view = {'buffer': 0, 'byteOffset': len(self.binary), 'byteLength': data.nbytes}
        if target:
            view['target'] = target
        self.binary.extend(data.tobytes())
        self.doc['bufferViews'].append(view)
        spec = {'bufferView': len(self.doc['bufferViews']) - 1, 'componentType': component, 'count': int(len(data)), 'type': kind}
        if bounds:
            spec['min'] = [float(v) for v in data.min(0)]
            spec['max'] = [float(v) for v in data.max(0)]
        self.doc['accessors'].append(spec)
        return len(self.doc['accessors']) - 1

    def add_mesh(self, pid: str, name: str, material: int, vertices: np.ndarray, normals: np.ndarray, indices: np.ndarray,
                 morphs: list[np.ndarray] | None = None) -> None:
        """Add one part as a node named by its id. ``morphs`` are absolute target positions."""
        if not np.isfinite(vertices).all() or not np.isfinite(normals).all():
            raise ValueError(f'{name}: non-finite vertex data')
        prim = {'attributes': {'POSITION': self._accessor(vertices.astype('<f4'), 'VEC3', 5126, 34962, True),
                               'NORMAL': self._accessor(normals.astype('<f4'), 'VEC3', 5126, 34962)},
                'indices': self._accessor(indices.astype('<u4'), 'SCALAR', 5125, 34963), 'material': material}
        mesh: dict = {'name': pid, 'primitives': [prim]}
        if morphs:
            prim['targets'] = [{'POSITION': self._accessor((m - vertices).astype('<f4'), 'VEC3', 5126, 34962, True)} for m in morphs]
            mesh['weights'] = [0.0] * len(morphs)
        self.doc['meshes'].append(mesh)
        self.doc['nodes'].append({'name': pid, 'mesh': len(self.doc['meshes']) - 1, 'extras': {'id': pid, 'name': name}})
        self.doc['scenes'][0]['nodes'].append(len(self.doc['nodes']) - 1)

    def write(self, path: Path) -> int:
        """Write the GLB; returns its size in bytes."""
        self.binary.extend(b'\0' * (-len(self.binary) % 4))
        self.doc['buffers'] = [{'byteLength': len(self.binary)}]
        header = json.dumps(self.doc, separators=(',', ':'), ensure_ascii=False).encode('utf-8')
        header += b' ' * (-len(header) % 4)
        total = 28 + len(header) + len(self.binary)
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(struct.pack('<4sIII4s', b'glTF', 2, total, len(header), b'JSON') + header
                         + struct.pack('<I4s', len(self.binary), b'BIN\0') + bytes(self.binary))
        return total


def sha256(path: Path) -> str:
    """Hex sha256 of a file."""
    digest = hashlib.sha256()
    with path.open('rb') as handle:
        for chunk in iter(lambda: handle.read(1 << 20), b''):
            digest.update(chunk)
    return digest.hexdigest()


# ---------------------------------------------------------------- Blender glue


class Exporter:
    """Runs the stages against the open scene. Never saves the .blend."""

    def __init__(self, bpy, out: Path, budget_mb: float, limit: int | None):
        self.bpy = bpy
        self.scene = bpy.context.scene
        self.out = out
        self.budget = int(budget_mb * 1e6)
        self.limit = limit
        self.warnings: list[str] = []
        self.timings: dict[str, float] = {}
        self.objects: list = []
        self.files: list[str] = []
        self.parts: list[dict] = []
        self.assemblies: list[dict] = []
        self.diagrams: dict[str, str] = {}
        self.rig_counts: dict = {}
        self.original_props = {k: self.scene.get(k) for k in (STEER_PROP, FORK_PROP)}

    # -- scene control
    def set_pose(self, steer: float, fork: float) -> None:
        """Sets the rig properties at frame 1 and re-evaluates the scene."""
        if STEER_PROP in self.scene:
            self.scene[STEER_PROP] = float(steer)
        if FORK_PROP in self.scene:
            self.scene[FORK_PROP] = float(fork)
        # An ID-property write does not tag the depsgraph; without update_tag the
        # drivers that read these properties are never re-evaluated.
        self.scene.update_tag()
        self.scene.frame_set(1)
        self.bpy.context.view_layer.update()

    def restore(self) -> None:
        """Puts the rig properties back (the file is not saved either way)."""
        for key, value in self.original_props.items():
            if value is not None:
                self.scene[key] = value
        self.scene.frame_set(1)

    def depsgraph(self):
        return self.bpy.context.evaluated_depsgraph_get()

    # -- stages
    def inventory(self) -> None:
        """Chooses the features: mesh, curve and text objects outside Z collections."""
        chosen = [o for o in self.scene.objects if o.type in ('MESH', 'CURVE', 'FONT') and o.users_collection
                  and not o.users_collection[0].name.startswith('Z')]
        chosen.sort(key=lambda o: (o.users_collection[0].name, o.name))
        if self.limit:
            chosen = chosen[:self.limit]
        elif len(chosen) < 8500:
            raise RuntimeError(f'only {len(chosen)} features found; expected about 9,000 (is this the R21 file?)')
        ids = [part_id(o.name) for o in chosen]
        if len(set(ids)) != len(ids):
            raise RuntimeError('part id collision; widen model_common.part_id')
        self.objects = chosen
        if STEER_PROP not in self.scene or FORK_PROP not in self.scene:
            self.warnings.append(f'scene lacks "{STEER_PROP}" or "{FORK_PROP}"; the rig stage will be skipped')
        print(f'inventory: {len(chosen)} features in {len({o.users_collection[0].name for o in chosen})} collections', flush=True)

    def material_of(self, obj) -> tuple[str, list[float], float, float]:
        """Finish name, linear RGBA, metallic and roughness of an object's active material."""
        mat = obj.active_material
        if mat is None:
            return 'none', [0.5, 0.5, 0.5, 1.0], 0.2, 0.5
        rgba = [max(0.011, min(1.0, float(c))) for c in list(mat.diffuse_color)[:3]] + [1.0]
        metallic, roughness = 0.18, 0.5
        tree = getattr(mat, 'node_tree', None)
        if tree is not None:
            bsdf = next((n for n in tree.nodes if n.type == 'BSDF_PRINCIPLED'), None)
            if bsdf is not None:
                metallic = float(bsdf.inputs['Metallic'].default_value)
                roughness = float(bsdf.inputs['Roughness'].default_value)
        return mat.name, rgba, metallic, roughness

    def evaluated_triangles(self, obj, graph):
        """World-space indexed triangles of an object in the glTF frame, or None when empty."""
        ev = obj.evaluated_get(graph)
        mesh = ev.to_mesh()
        try:
            if mesh is None:
                return None
            mesh.calc_loop_triangles()
            count = len(mesh.loop_triangles)
            if count == 0:
                return None
            co = np.empty(len(mesh.vertices) * 3, np.float64)
            mesh.vertices.foreach_get('co', co)
            nrm = np.empty(len(mesh.loops) * 3, np.float64)
            mesh.corner_normals.foreach_get('vector', nrm)
            tri = np.empty(count * 3, np.int64)
            loops = np.empty(count * 3, np.int64)
            mesh.loop_triangles.foreach_get('vertices', tri)
            mesh.loop_triangles.foreach_get('loops', loops)
            world = np.array(ev.matrix_world, dtype=float)
            rot, offset = world[:3, :3], world[:3, 3]
            pos = co.reshape(-1, 3) @ rot.T + offset
            normals = nrm.reshape(-1, 3) @ np.linalg.inv(rot)
            return index_triangles(blender_to_gltf_points(pos), blender_to_gltf_normals(normals), tri, loops)
        finally:
            ev.to_mesh_clear()

    def groups(self) -> None:
        """Writes the assembly GLBs and collects the part records."""
        self.set_pose(0.0, 0.0)
        graph = self.depsgraph()
        by_collection: dict[str, list] = {}
        for obj in self.objects:
            by_collection.setdefault(obj.users_collection[0].name, []).append(obj)
        for collection, members in by_collection.items():
            slug = assembly_slug(collection)
            files: list[str] = []
            builder = GlbBuilder(collection)
            triangles_total = 0

            def flush() -> None:
                nonlocal builder
                if not builder.doc['nodes']:
                    return
                name = f'groups/{slug}.glb' if not files else f'groups/{slug}-{len(files) + 1:02d}.glb'
                size = builder.write(self.out / name)
                if size > self.budget:
                    self.warnings.append(f'{name} is {size / 1e6:.1f} MB, over the budget; one feature alone is that large')
                files.append(name)
                builder = GlbBuilder(collection)

            for obj in members:
                data = self.evaluated_triangles(obj, graph)
                if data is None:
                    self.warnings.append(f'{obj.name}: no triangles at frame 1; left out')
                    continue
                vertices, normals, indices = data
                estimate = vertices.nbytes * 2 + indices.nbytes
                if builder.doc['nodes'] and builder.size + estimate > self.budget:
                    flush()
                finish, rgba, metallic, roughness = self.material_of(obj)
                pid = part_id(obj.name)
                builder.add_mesh(pid, obj.name, builder.material(finish, rgba, metallic, roughness), vertices, normals, indices)
                triangles = int(indices.size // 3)
                triangles_total += triangles
                file_name = f'groups/{slug}.glb' if not files else f'groups/{slug}-{len(files) + 1:02d}.glb'
                self.parts.append(self.part_record(obj, pid, collection, finish, triangles, vertices, file_name))
            flush()
            code, label = assembly_code(collection)
            self.assemblies.append({'key': collection, 'code': code, 'label': label, 'slug': slug,
                                    'kind': assembly_kind(collection), 'files': files, 'parts': len(members),
                                    'triangles': triangles_total})
            self.files.extend(files)
            print(f'groups: {collection}: {len(members)} features, {triangles_total:,} triangles, {len(files)} file(s)', flush=True)

    def part_record(self, obj, pid: str, collection: str, finish: str, triangles: int, vertices: np.ndarray, file_name: str) -> dict:
        """The parts.json entry of one feature, from its custom properties (scrubbed)."""
        lo, hi = vertices.min(0), vertices.max(0)
        rec: dict = {'id': pid, 'name': obj.name, 'assembly': collection, 'kind': obj.type, 'finish': finish,
                     'triangles': triangles, 'bbox': [round(float(v), 7) for v in (*lo, *hi)], 'file': file_name}
        for prop, field in TEXT_PROPS.items():
            text = clean_text(obj.get(prop))
            if text:
                rec[field] = text
        refits = {}
        for rev in range(13, 22):
            text = clean_text(obj.get(f'Refit R{rev}'))
            if text:
                refits[f'R{rev}'] = text
        if refits:
            rec['refits'] = refits
        electrical = {field: clean_text(obj.get(prop)) for prop, field in ELECTRICAL_PROPS.items()}
        electrical = {k: v for k, v in electrical.items() if v}
        if electrical:
            rec['electrical'] = electrical
        diagram = clean_text(obj.get('Diagram'))
        if diagram and rec.get('fiche') and diagram.startswith('https://'):
            self.diagrams[fiche_group(rec['fiche'])] = diagram
        return rec

    def write_parts(self) -> None:
        """Writes parts.json (same schema as the interim converter, source blender)."""
        doc = {'schema': SCHEMA_VERSION,
               'model': {'label': '2018 Honda Rebel 500 ABS', 'code': 'CMX500A AC', 'revision': 'R21', 'source': 'blender',
                         'precision': 'Evaluated Blender vertices at frame 1, neutral rig, float32; one colour per finish.',
                         'frame': 'glTF Y-up metres. Blender (x, y, z) mm -> (x, z, -y) / 1000: +X forward, +Y up, +Z to the right side.',
                         'units': 'm'},
               'assemblies': self.assemblies, 'diagrams': dict(sorted(self.diagrams.items())), 'parts': self.parts}
        (self.out / 'parts.json').write_text(json.dumps(doc, separators=(',', ':'), ensure_ascii=False), encoding='utf-8')
        self.files.append('parts.json')
        print(f'parts: {len(self.parts)} records', flush=True)

    # -- rig
    def world_matrices(self) -> dict[str, np.ndarray]:
        """Evaluated world matrices (Blender frame, mm) of every feature at the current pose."""
        graph = self.depsgraph()
        return {o.name: np.array(o.evaluated_get(graph).matrix_world, dtype=float) for o in self.objects}

    def local_vertices(self, obj, graph) -> np.ndarray | None:
        """Evaluated vertices in the object's own space (mm), or None for no mesh."""
        ev = obj.evaluated_get(graph)
        mesh = ev.to_mesh()
        try:
            if mesh is None or len(mesh.vertices) == 0:
                return None
            co = np.empty(len(mesh.vertices) * 3, np.float64)
            mesh.vertices.foreach_get('co', co)
            return co.reshape(-1, 3)
        finally:
            ev.to_mesh_clear()

    def may_deform(self, obj) -> bool:
        """Features whose shape can change with the pose: curves, shape keys, modifiers or drivers."""
        data = getattr(obj, 'data', None)
        return (obj.type == 'CURVE' or bool(getattr(data, 'shape_keys', None)) or len(getattr(obj, 'modifiers', [])) > 0
                or getattr(data, 'animation_data', None) is not None)

    def rig(self) -> None:
        """Finds moving and flexible features, samples their tracks, checks them, writes rig.json and rig-deform.glb."""
        if STEER_PROP not in self.scene or FORK_PROP not in self.scene:
            self.warnings.append('rig skipped: the scene has no steering/fork properties')
            return
        by_name = {o.name: o for o in self.objects}
        self.set_pose(0.0, 0.0)
        neutral = self.world_matrices()
        graph = self.depsgraph()
        candidates = [o for o in self.objects if self.may_deform(o)]
        rest_shapes = {o.name: self.local_vertices(o, graph) for o in candidates}
        movers: set[str] = set()
        deform: set[str] = set()
        for steer, fork in PROBE_POSES:
            self.set_pose(steer, fork)
            mats = self.world_matrices()
            graph = self.depsgraph()
            movers.update(n for n, m in mats.items() if not matrix_close(m, neutral[n]))
            for obj in candidates:
                rest = rest_shapes[obj.name]
                now = self.local_vertices(obj, graph)
                if rest is None or now is None:
                    continue
                if now.shape != rest.shape or float(np.max(np.abs(now - rest))) > DEFORM_EPS_MM:
                    deform.add(obj.name)
        if not movers and not deform:
            msg = ('RIG_NO_MOTION: nothing moved at the probe poses, so the steering/fork drivers did not evaluate; '
                   'rerun Blender with --enable-autoexec')
            self.warnings.append(msg)
            print(msg, flush=True)
            self.set_pose(0.0, 0.0)
            return
        movers -= deform
        inverse = {n: np.linalg.inv(neutral[n]) for n in movers}

        def deltas_at(steer: float, fork: float) -> dict[str, np.ndarray]:
            self.set_pose(steer, fork)
            mats = self.world_matrices()
            return {n: mats[n] @ inverse[n] for n in movers}

        steer_tables: dict[str, list[np.ndarray]] = {n: [] for n in movers}
        fork_tables: dict[str, list[np.ndarray]] = {n: [] for n in movers}
        for s in STEER_SAMPLES:
            for n, d in deltas_at(s, 0.0).items():
                steer_tables[n].append(d)
        for f in FORK_SAMPLES:
            for n, d in deltas_at(0.0, f).items():
                fork_tables[n].append(d)
        # Check steer x fork against Blender at combined poses; failures fall back to the deform grid.
        record_box = {p['name']: p['bbox'] for p in self.parts}
        if not record_box:
            self.warnings.append('rig check skipped: run the groups stage first so part boxes are known')
        worst = 0.0
        failed: set[str] = set()
        for steer, fork in CHECK_POSES:
            actual = deltas_at(steer, fork)
            for n in movers:
                predicted = lerp_table(STEER_SAMPLES, steer_tables[n], steer) @ lerp_table(FORK_SAMPLES, fork_tables[n], fork)
                box = record_box.get(n)
                if box is None:
                    continue
                corners_mm = (np.array([box[:3], box[3:]]) @ FROM_GLTF[:3, :3].T)
                lo, hi = corners_mm.min(0), corners_mm.max(0)
                err = max_point_error_mm(actual[n], predicted, (lo, hi))
                if err > CHECK_TOL_MM:
                    failed.add(n)
                else:
                    worst = max(worst, err)
        if failed:
            self.warnings.append(f'{len(failed)} moving features do not follow steer x fork within {CHECK_TOL_MM} mm; drawn from the deform grid')
        movers -= failed
        deform |= failed
        tracks: list[dict] = []
        track_of: dict[bytes, int] = {}
        parts: dict[str, int] = {}
        for n in sorted(movers):
            key = table_key(steer_tables[n] + fork_tables[n])
            if key not in track_of:
                track_of[key] = len(tracks)
                tracks.append({'steer': [delta_to_gltf(m) for m in steer_tables[n]], 'fork': [delta_to_gltf(m) for m in fork_tables[n]]})
            parts[part_id(n)] = track_of[key]
        deform_doc = self.write_deform(sorted(deform), by_name) if deform else None
        rig = {'schema': SCHEMA_VERSION,
               'note': 'Sampled from the scene properties at frame 1. Rigid parts: steer x fork delta tables; flexible parts: rig-deform.glb.',
               'parameters': {'steer': {'property': STEER_PROP, 'label': 'Steering', 'unit': 'deg', 'min': STEER_RANGE[0], 'max': STEER_RANGE[1], 'neutral': 0},
                              'fork': {'property': FORK_PROP, 'label': 'Fork stroke', 'unit': 'mm', 'min': FORK_RANGE[0], 'max': FORK_RANGE[1], 'neutral': 0}},
               'steerSamples': STEER_SAMPLES, 'forkSamples': FORK_SAMPLES, 'tracks': tracks, 'parts': parts,
               'deform': deform_doc, 'checkedErrorMm': round(worst, 6),
               'checkedPoses': [list(p) for p in CHECK_POSES]}
        (self.out / 'rig.json').write_text(json.dumps(rig, separators=(',', ':')), encoding='utf-8')
        self.files.append('rig.json')
        self.rig_counts = {'moving': len(movers), 'tracks': len(tracks), 'flexible': len(deform_doc['parts']) if deform_doc else 0,
                           'checkedErrorMm': round(worst, 6)}
        self.set_pose(0.0, 0.0)
        print(f"rig: {len(movers)} rigid movers on {len(tracks)} tracks, {self.rig_counts['flexible']} flexible, worst check {worst:.4f} mm", flush=True)

    def write_deform(self, names: list[str], by_name: dict) -> dict | None:
        """Samples flexible features on the coarse grid and writes rig-deform.glb (morph targets)."""
        shapes: dict[str, list[np.ndarray]] = {n: [] for n in names}
        topology: dict[str, tuple] = {}
        self.set_pose(0.0, 0.0)
        graph = self.depsgraph()
        for n in names:
            topo = self.topology(by_name[n], graph)
            if topo is not None:
                topology[n] = topo
        for steer in DEFORM_STEER:
            for fork in DEFORM_FORK:
                self.set_pose(steer, fork)
                graph = self.depsgraph()
                for n in list(topology):
                    pos = self.world_vertices(by_name[n], graph)
                    if pos is None or pos.shape != topology[n][0].shape:
                        self.warnings.append(f'{n}: vertex count changes with the pose; shown at rest')
                        topology.pop(n)
                        continue
                    shapes[n].append(pos)
        if not topology:
            return None
        builder = GlbBuilder('rig-deform')
        for n, (base, normals, indices) in topology.items():
            finish, rgba, metallic, roughness = self.material_of(by_name[n])
            builder.add_mesh(part_id(n), n, builder.material(finish, rgba, metallic, roughness), base, normals, indices, shapes[n])
        size = builder.write(self.out / 'rig-deform.glb')
        if size > self.budget:
            self.warnings.append(f'rig-deform.glb is {size / 1e6:.1f} MB, over the budget')
        self.files.append('rig-deform.glb')
        return {'file': 'rig-deform.glb', 'steer': DEFORM_STEER, 'fork': DEFORM_FORK, 'parts': [part_id(n) for n in topology]}

    def world_vertices(self, obj, graph) -> np.ndarray | None:
        """Evaluated vertices in world space, glTF frame (m), float32."""
        ev = obj.evaluated_get(graph)
        mesh = ev.to_mesh()
        try:
            if mesh is None or len(mesh.vertices) == 0:
                return None
            co = np.empty(len(mesh.vertices) * 3, np.float64)
            mesh.vertices.foreach_get('co', co)
            world = np.array(ev.matrix_world, dtype=float)
            return blender_to_gltf_points(co.reshape(-1, 3) @ world[:3, :3].T + world[:3, 3]).astype('<f4')
        finally:
            ev.to_mesh_clear()

    def topology(self, obj, graph):
        """Neutral (positions, vertex normals, triangle indices) on the mesh's own vertices, for morphing."""
        ev = obj.evaluated_get(graph)
        mesh = ev.to_mesh()
        try:
            if mesh is None or len(mesh.vertices) == 0:
                return None
            mesh.calc_loop_triangles()
            count = len(mesh.loop_triangles)
            if count == 0:
                return None
            co = np.empty(len(mesh.vertices) * 3, np.float64)
            mesh.vertices.foreach_get('co', co)
            tri = np.empty(count * 3, np.int64)
            mesh.loop_triangles.foreach_get('vertices', tri)
            world = np.array(ev.matrix_world, dtype=float)
            pos = blender_to_gltf_points(co.reshape(-1, 3) @ world[:3, :3].T + world[:3, 3])
            faces = tri.reshape(-1, 3)
            face_n = np.cross(pos[faces[:, 1]] - pos[faces[:, 0]], pos[faces[:, 2]] - pos[faces[:, 0]])
            normals = np.zeros_like(pos)
            for k in range(3):
                np.add.at(normals, faces[:, k], face_n)
            normals /= np.maximum(np.linalg.norm(normals, axis=1, keepdims=True), 1e-12)
            return pos.astype('<f4'), normals.astype('<f4'), tri.astype('<u4')
        finally:
            ev.to_mesh_clear()

    def manifest(self, errors: list[str]) -> None:
        """Writes manifest.json: files, sizes, sha256, counts, timings, warnings, errors."""
        entries = []
        for name in self.files:
            path = self.out / name
            if path.exists():
                entries.append({'file': name, 'bytes': path.stat().st_size, 'sha256': sha256(path)})
        doc = {'exporter': EXPORTER_VERSION, 'blender': '.'.join(str(v) for v in getattr(self.bpy.app, 'version', ())),
               'features': len(self.objects), 'parts': len(self.parts),
               'triangles': sum(p['triangles'] for p in self.parts), 'assemblies': len(self.assemblies),
               'rig': self.rig_counts, 'files': entries, 'timings_s': self.timings, 'warnings': self.warnings, 'errors': errors}
        (self.out / 'manifest.json').write_text(json.dumps(doc, indent=1), encoding='utf-8')


STAGES = ('inventory', 'groups', 'parts', 'rig', 'manifest')


def parse_args(argv: list[str]) -> argparse.Namespace:
    """Arguments after Blender's ``--``."""
    ap = argparse.ArgumentParser(prog='export_rebel.py')
    ap.add_argument('--out', type=Path, required=True, help='output folder (created)')
    ap.add_argument('--budget-mb', type=float, default=45.0, help='largest GLB size before an assembly is split')
    ap.add_argument('--stages', default=','.join(STAGES), help=f'comma-separated subset of {",".join(STAGES)}')
    ap.add_argument('--limit', type=int, default=None, help='export only the first N features (trial run)')
    return ap.parse_args(argv)


def run(bpy, argv: list[str]) -> int:
    """Runs the requested stages. Returns a process exit code."""
    args = parse_args(argv)
    stages = [s.strip() for s in args.stages.split(',') if s.strip()]
    unknown = [s for s in stages if s not in STAGES]
    if unknown:
        print(f'unknown stage(s): {unknown}', file=sys.stderr)
        return 2
    args.out.mkdir(parents=True, exist_ok=True)
    exporter = Exporter(bpy, args.out, args.budget_mb, args.limit)
    errors: list[str] = []
    try:
        # Inventory always runs; parts and rig need the groups stage's records.
        plan = ['inventory']
        if {'groups', 'parts', 'rig'} & set(stages):
            plan.append('groups')
        plan += [s for s in ('parts', 'rig') if s in stages]
        actions = {'inventory': exporter.inventory, 'groups': exporter.groups, 'parts': exporter.write_parts, 'rig': exporter.rig}
        for stage in plan:
            start = time.time()
            actions[stage]()
            exporter.timings[stage] = round(time.time() - start, 1)
    except Exception as error:  # noqa: BLE001 - reported with its stage, then the run fails
        import traceback
        traceback.print_exc()
        errors.append(f'{type(error).__name__}: {error}')
    finally:
        exporter.restore()
        if 'manifest' in stages or errors:
            exporter.manifest(errors)
    for warning in exporter.warnings:
        print(f'WARNING {warning}', flush=True)
    print('EXPORT FAILED' if errors else 'EXPORT OK', flush=True)
    return 1 if errors else 0


def main() -> None:
    """Entry point inside Blender."""
    import bpy  # noqa: PLC0415 - only available inside Blender
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    code = run(bpy, argv)
    if code:
        sys.exit(code)


if __name__ == '__main__':
    main()
