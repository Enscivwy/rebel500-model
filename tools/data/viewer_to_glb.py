"""Interim asset converter: the model's offline HTML viewer -> per-assembly GLBs.

The source project ships a standalone viewer (``CMX500A_R21.html``) whose embedded
payload holds every feature's evaluated neutral-pose triangles, rounded to 1/16 mm.
This script decodes that payload and writes the workbench's model files, so the app
shows the real geometry before the Blender export (``tools/blender/export_rebel.py``)
is run on a desktop machine.

Payload layout (from the source project's own pack21.py / planes20.py):
    base64( gzip( u32 header_len | header JSON | delta-planes(raw) ) )
    header[i] = [label, collection, hex, metallic, roughness, info, vertex_count]
    raw       = vertex_count x 10 bytes per feature, non-indexed triangles:
                int16 x,y,z (Blender world, 1/16 mm) | int8 nx,ny,nz | uint8 extra
    delta-planes: per 2,621,440-byte block, bytes transposed to 10 planes and
                  delta-coded along the vertices (uint8 wrap-around).

Names come from the engineering register ``Geometry21.csv``, whose rows match the
header one-to-one (same collection/name order); the script asserts that match.

Output (``--out``, normally ``public/models``):
    groups/<assembly-slug>.glb   one GLB per assembly, KHR_mesh_quantization
                                 (int16 positions, int8 normals), uncompressed;
                                 run ``npm run compress`` afterwards for meshopt.
    parts.json                   the parts contract (see tools/blender/OUTPUTS.md).

Usage:
    python3 tools/data/viewer_to_glb.py --html <viewer.html> --eng <Project dir> --out public/models

Requires Python 3.10+ and NumPy.
"""
from __future__ import annotations

import argparse
import base64
import csv
import gzip
import json
import re
import struct
import sys
import time
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
from model_common import (  # noqa: E402
    SCHEMA_VERSION, assembly_code, assembly_kind, assembly_slug, fiche_group,
    finish_material, part_id,
)

BLOCK = 2_621_440  # bytes per delta-plane block in the payload
STRIDE = 10  # bytes per packed vertex
UNITS_PER_M = 16_000  # 1/16 mm grid
MAX_FILE_BYTES = 45_000_000  # uncompressed safety ceiling per GLB (compressed is far smaller)


def read_payload(html_path: Path) -> tuple[list, np.ndarray]:
    """Decode the viewer's embedded payload.

    Returns:
        (header list, raw uint8 array of shape (vertices, 10)).
    Raises:
        ValueError: when no payload is found or its sizes disagree.
    """
    text = html_path.read_text(encoding='utf-8')
    blobs = re.findall(r'[A-Za-z0-9+/=]{100000,}', text)
    if not blobs:
        raise ValueError(f'{html_path}: no embedded base64 payload found')
    data = gzip.decompress(base64.b64decode(max(blobs, key=len)))
    (header_len,) = struct.unpack('<I', data[:4])
    header = json.loads(data[4:4 + header_len])
    body = np.frombuffer(data[4 + header_len:], dtype=np.uint8)
    if body.size % STRIDE:
        raise ValueError('payload body is not a whole number of 10-byte vertices')
    blocks = []
    for start in range(0, body.size, BLOCK):
        planes = body[start:start + BLOCK].reshape(STRIDE, -1).T
        blocks.append(planes.cumsum(axis=0, dtype=np.uint8))
    raw = np.concatenate(blocks)
    expected = sum(int(h[-1]) for h in header)
    if raw.shape[0] != expected:
        raise ValueError(f'payload has {raw.shape[0]} vertices, header lists {expected}')
    return header, raw


def read_csv(path: Path) -> list[dict[str, str]]:
    """Read a UTF-8 (BOM-tolerant) CSV into dicts."""
    with path.open(encoding='utf-8-sig', newline='') as handle:
        return list(csv.DictReader(handle))


def to_gltf_frame(raw_part: np.ndarray) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Index one feature's triangles and swap Blender Z-up to glTF Y-up.

    Args:
        raw_part: (n, 10) uint8 packed vertices of one feature (n = 3 x triangles).
    Returns:
        positions (m, 3) int16 in 1/16 mm, normals (m, 3) int8, indices (n,) uint32.
    """
    key = np.ascontiguousarray(raw_part[:, :9])
    unique, first, inverse = np.unique(key.view(np.dtype((np.void, 9))).ravel(), return_index=True, return_inverse=True)
    del unique
    rows = key[first]
    pos = rows[:, :6].copy().view('<i2').reshape(-1, 3).astype(np.int32)
    nrm = rows[:, 6:9].copy().view(np.int8).reshape(-1, 3).astype(np.int16)
    if pos.min() <= -32768:
        raise ValueError('a coordinate sits on the int16 limit; cannot negate it safely')
    positions = np.stack([pos[:, 0], pos[:, 2], -pos[:, 1]], axis=1).astype('<i2')
    normals = np.stack([nrm[:, 0], nrm[:, 2], -nrm[:, 1]], axis=1).astype(np.int8)
    return positions, normals, inverse.astype('<u4').ravel()


class GlbWriter:
    """Accumulates one assembly's meshes and writes a quantised GLB."""

    def __init__(self, assembly: str, materials: list[str]):
        self.binary = bytearray()
        self.doc: dict = {
            'asset': {'version': '2.0', 'generator': 'rebel500 workbench viewer_to_glb.py'},
            'extensionsUsed': ['KHR_mesh_quantization'],
            'extensionsRequired': ['KHR_mesh_quantization'],
            'scene': 0,
            'scenes': [{'name': assembly, 'nodes': [0]}],
            # Root node carries the 1/16 mm -> metre scale; parts are its children.
            'nodes': [{'name': assembly, 'scale': [1 / UNITS_PER_M] * 3, 'children': [], 'extras': {'assembly': assembly}}],
            'meshes': [], 'materials': [finish_material(m) for m in materials],
            'accessors': [], 'bufferViews': [],
        }
        self.material_index = {m: i for i, m in enumerate(materials)}

    def _view(self, data: bytes, stride: int | None, target: int) -> int:
        self.binary.extend(b'\0' * (-len(self.binary) % 4))
        view = {'buffer': 0, 'byteOffset': len(self.binary), 'byteLength': len(data), 'target': target}
        if stride:
            view['byteStride'] = stride
        self.binary.extend(data)
        self.doc['bufferViews'].append(view)
        return len(self.doc['bufferViews']) - 1

    def _accessor(self, **spec) -> int:
        self.doc['accessors'].append(spec)
        return len(self.doc['accessors']) - 1

    def add_part(self, pid: str, name: str, finish: str, positions: np.ndarray, normals: np.ndarray, indices: np.ndarray) -> None:
        """Append one feature as a mesh node named by its id."""
        count = positions.shape[0]
        padded_pos = np.zeros((count, 4), '<i2')
        padded_pos[:, :3] = positions
        padded_nrm = np.zeros((count, 4), np.int8)
        padded_nrm[:, :3] = normals
        pos_view = self._view(padded_pos.tobytes(), 8, 34962)
        nrm_view = self._view(padded_nrm.tobytes(), 4, 34962)
        small = count < 65536
        idx = indices.astype('<u2' if small else '<u4')
        idx_view = self._view(idx.tobytes(), None, 34963)
        pos_acc = self._accessor(bufferView=pos_view, componentType=5122, count=count, type='VEC3',
                                 min=positions.min(0).tolist(), max=positions.max(0).tolist())
        nrm_acc = self._accessor(bufferView=nrm_view, componentType=5120, normalized=True, count=count, type='VEC3')
        idx_acc = self._accessor(bufferView=idx_view, componentType=5123 if small else 5125, count=int(idx.size), type='SCALAR')
        self.doc['meshes'].append({'name': pid, 'primitives': [{
            'attributes': {'POSITION': pos_acc, 'NORMAL': nrm_acc}, 'indices': idx_acc,
            'material': self.material_index[finish]}]})
        self.doc['nodes'].append({'name': pid, 'mesh': len(self.doc['meshes']) - 1, 'extras': {'id': pid, 'name': name}})
        self.doc['nodes'][0]['children'].append(len(self.doc['nodes']) - 1)

    def write(self, path: Path) -> int:
        """Write the GLB; returns its size in bytes."""
        self.doc['buffers'] = [{'byteLength': len(self.binary)}]
        header = json.dumps(self.doc, separators=(',', ':'), ensure_ascii=False).encode('utf-8')
        header += b' ' * (-len(header) % 4)
        self.binary.extend(b'\0' * (-len(self.binary) % 4))
        total = 12 + 8 + len(header) + 8 + len(self.binary)
        path.write_bytes(b''.join([
            struct.pack('<4sII', b'glTF', 2, total),
            struct.pack('<I4s', len(header), b'JSON'), header,
            struct.pack('<I4s', len(self.binary), b'BIN\0'), bytes(self.binary)]))
        return total


def part_record(geo: dict[str, str], info: dict, pid: str, file: str, triangles: int, box: list[float]) -> dict:
    """The parts.json entry of one feature (only fields that have a value)."""
    rec: dict = {'id': pid, 'name': geo['geometry_element'], 'assembly': geo['collection'],
                 'kind': geo['kind'], 'finish': geo['finish'], 'triangles': triangles, 'bbox': box, 'file': file}
    if geo['part_reference_if_assigned']:
        rec['partNo'] = geo['part_reference_if_assigned']
    if geo['Fiche']:
        rec['fiche'] = geo['Fiche']
    for key, out in (('label', 'catalogLabel'), ('kit', 'kit'), ('zone', 'sealZone')):
        if info.get(key):
            rec[out] = info[key]
    refits = {f'R{k[5:]}': info[k] for k in sorted(info) if re.fullmatch(r'refit\d+', k) and info[k]}
    if refits:
        rec['refits'] = refits
    if info.get('elec'):
        rec['electrical'] = {k: info[s] for k, s in (('group', 'elec'), ('role', 'role'), ('port', 'port')) if info.get(s)}
    return rec


def main(argv: list[str] | None = None) -> int:
    """Run the conversion. Returns a process exit code."""
    ap = argparse.ArgumentParser(description=__doc__.split('\n\n')[0])
    ap.add_argument('--html', type=Path, required=True, help='the source project offline viewer (.html)')
    ap.add_argument('--eng', type=Path, required=True, help='the engineering Project folder (holds work/Geometry21.csv)')
    ap.add_argument('--out', type=Path, required=True, help='output folder, e.g. public/models')
    args = ap.parse_args(argv)

    t0 = time.time()
    header, raw = read_payload(args.html)
    geometry = read_csv(args.eng / 'work' / 'Geometry21.csv')
    if len(geometry) != len(header):
        raise SystemExit(f'Geometry21.csv has {len(geometry)} rows, the viewer {len(header)} features')
    for i, (h, g) in enumerate(zip(header, geometry)):
        ref = g['part_reference_if_assigned']
        label = g['geometry_element'] + (' · ' + ref if ref and ref not in g['geometry_element'] else '')
        if h[1] != g['collection'] or h[0] != label:
            raise SystemExit(f'row {i}: viewer feature {h[0]!r} does not match register {label!r}')
    print(f'decoded {len(header)} features, {raw.shape[0] // 3:,} triangles in {time.time() - t0:.1f}s', flush=True)

    ids = [part_id(g['geometry_element']) for g in geometry]
    if len(set(ids)) != len(ids):
        raise SystemExit('part id collision; widen model_common.part_id')

    groups_dir = args.out / 'groups'
    groups_dir.mkdir(parents=True, exist_ok=True)
    offsets = np.concatenate([[0], np.cumsum([int(h[-1]) for h in header])])
    order = list(dict.fromkeys(g['collection'] for g in geometry))
    parts: list[dict] = []
    assemblies: list[dict] = []
    diagrams: dict[str, str] = {}
    for collection in order:
        members = [i for i, g in enumerate(geometry) if g['collection'] == collection]
        finishes = sorted({geometry[i]['finish'] for i in members})
        slug = assembly_slug(collection)
        file = f'groups/{slug}.glb'
        writer = GlbWriter(collection, finishes)
        triangles_total = 0
        for i in members:
            geo, info = geometry[i], header[i][5]
            chunk = raw[offsets[i]:offsets[i + 1]]
            if chunk.shape[0] == 0:
                continue
            positions, normals, indices = to_gltf_frame(chunk)
            writer.add_part(ids[i], geo['geometry_element'], geo['finish'], positions, normals, indices)
            lo = positions.min(0) / UNITS_PER_M
            hi = positions.max(0) / UNITS_PER_M
            box = [round(float(v), 7) for v in (*lo, *hi)]
            triangles = int(indices.size // 3)
            triangles_total += triangles
            parts.append(part_record(geo, info, ids[i], file, triangles, box))
            if geo['Fiche'] and geo['Diagram']:
                diagrams[fiche_group(geo['Fiche'])] = geo['Diagram']
        size = writer.write(groups_dir / f'{slug}.glb')
        if size > MAX_FILE_BYTES:
            raise SystemExit(f'{file} is {size / 1e6:.1f} MB before compression; split the assembly')
        code, label = assembly_code(collection)
        assemblies.append({'key': collection, 'code': code, 'label': label, 'slug': slug, 'kind': assembly_kind(collection),
                           'files': [file], 'parts': len(members), 'triangles': triangles_total})
        print(f'{size / 1e6:6.1f} MB  {len(members):5d} parts  {file}', flush=True)

    doc = {
        'schema': SCHEMA_VERSION,
        'model': {
            'label': '2018 Honda Rebel 500 ABS',
            'code': 'CMX500A AC',
            'revision': 'R21',
            'source': 'viewer',
            'precision': 'Vertices rounded to 1/16 mm (the source viewer payload); one flat colour per finish.',
            'frame': 'glTF Y-up metres. Blender (x, y, z) mm -> (x, z, -y) / 1000: +X forward, +Y up, +Z to the right side.',
            'units': 'm',
        },
        'assemblies': assemblies,
        'diagrams': dict(sorted(diagrams.items())),
        'parts': parts,
    }
    (args.out / 'parts.json').write_text(json.dumps(doc, separators=(',', ':'), ensure_ascii=False), encoding='utf-8')
    print(f'wrote {len(parts)} parts in {len(assemblies)} assemblies in {time.time() - t0:.1f}s')
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
