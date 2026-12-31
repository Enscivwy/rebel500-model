"""Tests for export_rebel.py: pure helpers, and every stage run against a fake ``bpy``.

The fake scene has a steered and stroked wheel, a steered handlebar, a static frame,
a flexible hose whose shape follows the fork, and a hidden Z collection. This checks
the script's control flow, file layout, JSON shapes and rig maths. It proves nothing
about Blender's real API behaviour; the desktop run and check_export.py do that.

    python3 tools/blender/test_export_rebel.py
"""
from __future__ import annotations

import json
import math
import sys
import tempfile
import types
import unittest
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
sys.path.insert(0, str(HERE.parent / 'data'))
import check_export  # noqa: E402
import export_rebel as ex  # noqa: E402
from model_common import part_id  # noqa: E402

PIVOT = np.array([1000.0, 0.0, 0.0])
FORK_DIR = np.array([-0.5, 0.0, math.sqrt(3) / 2])


def translation(v) -> np.ndarray:
    m = np.eye(4)
    m[:3, 3] = v
    return m


def steer_matrix(deg: float) -> np.ndarray:
    """Rotation about the vertical axis through PIVOT (Blender frame)."""
    t = math.radians(deg)
    r = np.eye(4)
    r[:2, :2] = [[math.cos(t), -math.sin(t)], [math.sin(t), math.cos(t)]]
    return translation(PIVOT) @ r @ translation(-PIVOT)


class Seq:
    """A Blender collection with foreach_get."""

    def __init__(self, data):
        self.data = np.asarray(data)

    def __len__(self):
        return len(self.data)

    def foreach_get(self, _attr, out):
        out[:] = self.data.ravel()


class LoopTriangles:
    def __init__(self, tris):
        self.tris = np.asarray(tris, dtype=np.int64)

    def __len__(self):
        return len(self.tris)

    def foreach_get(self, attr, out):
        # Corner loops are numbered in triangle order; vertices come from the triangle list.
        out[:] = self.tris.ravel() if attr == 'vertices' else np.arange(self.tris.size)


class FakeMesh:
    def __init__(self, verts, tris):
        self.vertices = Seq(verts)
        self.loop_triangles = LoopTriangles(tris)
        self.loops = list(range(len(tris) * 3))
        normals = np.tile([0.0, 0.0, 1.0], (len(tris) * 3, 1))
        self.corner_normals = Seq(normals)

    def calc_loop_triangles(self):
        pass


CUBE_V = np.array([[x, y, z] for x in (0, 10) for y in (0, 10) for z in (0, 10)], float)
CUBE_T = [[0, 1, 3], [0, 3, 2], [4, 6, 7], [4, 7, 5], [0, 4, 5], [0, 5, 1], [2, 3, 7], [2, 7, 6], [0, 2, 6], [0, 6, 4], [1, 5, 7], [1, 7, 3]]


class Node:
    def __init__(self, type_, name):
        self.type = type_
        self.name = name
        self.inputs = {'Metallic': types.SimpleNamespace(default_value=0.7), 'Roughness': types.SimpleNamespace(default_value=0.3)}


class FakeObject:
    def __init__(self, scene, name, collection, base, motion='static', type_='MESH', props=None, verts=CUBE_V):
        self.scene, self.name, self.type, self.motion = scene, name, type_, motion
        self.users_collection = [types.SimpleNamespace(name=collection)]
        self.base = translation(base)
        self.verts = verts
        self.props = props or {}
        self.modifiers = []
        self.data = types.SimpleNamespace(shape_keys=types.SimpleNamespace() if motion == 'flex' else None, animation_data=None)
        self.active_material = types.SimpleNamespace(name='steel', diffuse_color=(0.5, 0.5, 0.55, 1.0),
                                                     node_tree=types.SimpleNamespace(nodes=[Node('BSDF_PRINCIPLED', 'p')]))

    @property
    def matrix_world(self):
        steer, fork = self.scene.props.get('Steering deg', 0.0), self.scene.props.get('Fork stroke mm', 0.0)
        if self.motion == 'steer':
            return steer_matrix(steer) @ self.base
        if self.motion == 'steer_fork':
            return steer_matrix(steer) @ translation(FORK_DIR * fork) @ self.base
        return self.base

    def evaluated_get(self, _graph):
        return self

    def to_mesh(self):
        verts = self.verts.copy()
        if self.motion == 'flex':
            verts[4:, 2] += self.scene.props.get('Fork stroke mm', 0.0) * 0.1
        return FakeMesh(verts, CUBE_T)

    def to_mesh_clear(self):
        pass

    def get(self, key, default=None):
        return self.props.get(key, default)


class FakeScene:
    def __init__(self):
        self.props = {'Steering deg': 0.0, 'Fork stroke mm': 0.0}
        self.objects = [
            FakeObject(self, 'Front rim', '01  Front wheel', [1400, -40, 300], 'steer_fork',
                       props={'Related Honda reference': '44650-K87-A00', 'Fiche': 'F-14 / 1', 'Diagram': 'https://example.com/fw',
                              'Refit R21': 'Front return', 'OEM label': '/Users/someone/x.blend'}),
            FakeObject(self, 'Handlebar', '18  Handlebar and controls', [1100, -300, 900], 'steer'),
            FakeObject(self, 'Main tube', '11  Main frame', [600, -20, 500], 'static', props={'R9 group': 'Frame', 'R9 item': 'Tube'}),
            FakeObject(self, 'Front return • hose D', '03  Front brake and pulser', [1200, 30, 600], 'flex', 'CURVE'),
            FakeObject(self, 'Helper', 'Z  Helpers', [0, 0, 0]),
        ]

    def __contains__(self, key):
        return key in self.props

    def __getitem__(self, key):
        return self.props[key]

    def __setitem__(self, key, value):
        self.props[key] = value

    def get(self, key, default=None):
        return self.props.get(key, default)

    def update_tag(self):
        pass

    def frame_set(self, _frame):
        pass


def fake_bpy():
    scene = FakeScene()
    context = types.SimpleNamespace(scene=scene, view_layer=types.SimpleNamespace(update=lambda: None),
                                    evaluated_depsgraph_get=lambda: object())
    return types.SimpleNamespace(context=context, app=types.SimpleNamespace(version=(5, 3, 1)))


class HelperTests(unittest.TestCase):
    def test_frame_conversion(self):
        self.assertEqual(ex.delta_to_gltf(translation([10, 0, 0]))[12:15], [0.01, 0.0, 0.0])
        self.assertEqual(ex.delta_to_gltf(translation([0, 10, 0]))[12:15], [0.0, 0.0, -0.01])
        self.assertEqual(ex.delta_to_gltf(translation([0, 0, 10]))[12:15], [0.0, 0.01, 0.0])
        np.testing.assert_allclose(ex.blender_to_gltf_points(np.array([[1000.0, 2000.0, 3000.0]])), [[1, 3, -2]])

    def test_index_triangles_splits_by_normal(self):
        pos = np.array([[0, 0, 0], [1, 0, 0], [0, 1, 0]], float)
        normals = np.array([[0, 0, 1]] * 3 + [[0, 1, 0]] * 3, float)
        v, n, i = ex.index_triangles(pos, normals, np.array([0, 1, 2, 0, 1, 2]), np.arange(6))
        self.assertEqual(len(v), 6)
        v, n, i = ex.index_triangles(pos, np.array([[0, 0, 1]] * 6, float), np.array([0, 1, 2, 0, 2, 1]), np.arange(6))
        self.assertEqual(len(v), 3)
        self.assertEqual(i.dtype, np.dtype('<u4'))

    def test_text_and_tables(self):
        self.assertIsNone(ex.clean_text('/Users/x/model.blend'))
        self.assertIsNone(ex.clean_text('CMX500A_R21.blend'))
        self.assertIsNone(ex.clean_text(3))
        self.assertEqual(ex.clean_text(' 44620-K87-A00 '), '44620-K87-A00')
        table = [translation([0, 0, 0]), translation([10, 0, 0])]
        self.assertAlmostEqual(ex.lerp_table([0.0, 1.0], table, 0.25)[0, 3], 2.5)
        self.assertAlmostEqual(ex.lerp_table([0.0, 1.0], table, 9)[0, 3], 10)
        box = (np.zeros(3), np.ones(3) * 10)
        self.assertAlmostEqual(ex.max_point_error_mm(np.eye(4), translation([0, 3, 4]), box), 5.0)


class StageTests(unittest.TestCase):
    def run_export(self, *extra):
        out = Path(tempfile.mkdtemp())
        bpy = fake_bpy()
        code = ex.run(bpy, ['--out', str(out), '--limit', '100', *extra])
        return code, out, bpy

    def test_full_run_writes_the_contract(self):
        code, out, bpy = self.run_export()
        self.assertEqual(code, 0)
        parts = json.loads((out / 'parts.json').read_text())
        names = [p['name'] for p in parts['parts']]
        self.assertNotIn('Helper', names)
        self.assertEqual(len(parts['parts']), 4)
        rim = next(p for p in parts['parts'] if p['name'] == 'Front rim')
        self.assertEqual(rim['id'], part_id('Front rim'))
        self.assertEqual(rim['partNo'], '44650-K87-A00')
        self.assertEqual(rim['refits'], {'R21': 'Front return'})
        self.assertNotIn('catalogLabel', rim)
        self.assertEqual(parts['diagrams'], {'F-14': 'https://example.com/fw'})
        self.assertEqual(rim['bbox'][0], 1.4)
        tube = next(p for p in parts['parts'] if p['name'] == 'Main tube')
        self.assertEqual(tube['electrical'], {'group': 'Frame', 'role': 'Tube'})
        self.assertEqual(parts['model']['source'], 'blender')
        self.assertEqual(bpy.context.scene.props, {'Steering deg': 0.0, 'Fork stroke mm': 0.0})

    def test_rig_tracks_and_deform(self):
        code, out, _ = self.run_export()
        self.assertEqual(code, 0)
        rig = json.loads((out / 'rig.json').read_text())
        self.assertEqual(set(rig['parts']), {part_id('Front rim'), part_id('Handlebar')})
        self.assertEqual(len(rig['tracks']), 2)
        rim_track = rig['tracks'][rig['parts'][part_id('Front rim')]]
        bar_track = rig['tracks'][rig['parts'][part_id('Handlebar')]]
        self.assertEqual(len(rim_track['steer']), len(ex.STEER_SAMPLES))
        # Handlebar does not move with the fork; the rim moves 121 mm along the fork axis.
        self.assertTrue(all(abs(v - i) < 1e-9 for v, i in zip(bar_track['fork'][-1], [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1])))
        np.testing.assert_allclose(rim_track['fork'][-1][12:15], [-0.0605, 0.1048, 0.0], atol=1e-4)
        self.assertLess(rig['checkedErrorMm'], 0.05)
        self.assertEqual(rig['deform']['parts'], [part_id('Front return • hose D')])
        doc = check_export.glb_json(out / 'rig-deform.glb')
        self.assertEqual(len(doc['meshes'][0]['primitives'][0]['targets']), len(ex.DEFORM_STEER) * len(ex.DEFORM_FORK))

    def test_check_export_passes_apart_from_the_part_count(self):
        _, out, _ = self.run_export()
        failures = check_export.check(out)
        self.assertEqual(len(failures), 1)
        self.assertIn('expected about 9,000', failures[0])

    def test_budget_splits_an_assembly(self):
        bpy = fake_bpy()
        scene = bpy.context.scene
        scene.objects.append(FakeObject(scene, 'Front rim.001', '01  Front wheel', [1400, 40, 300], 'steer_fork'))
        out = Path(tempfile.mkdtemp())
        self.assertEqual(ex.run(bpy, ['--out', str(out), '--limit', '100', '--budget-mb', '0.0005', '--stages', 'groups,parts,manifest']), 0)
        parts = json.loads((out / 'parts.json').read_text())
        wheel = next(a for a in parts['assemblies'] if a['slug'] == '01-front-wheel')
        self.assertEqual(wheel['files'], ['groups/01-front-wheel.glb', 'groups/01-front-wheel-02.glb'])
        self.assertEqual({p['file'] for p in parts['parts'] if p['assembly'] == '01  Front wheel'}, set(wheel['files']))
        self.assertFalse((out / 'rig.json').exists())

    def test_unknown_stage_and_missing_rig_props(self):
        out = Path(tempfile.mkdtemp())
        self.assertEqual(ex.run(fake_bpy(), ['--out', str(out), '--stages', 'nope']), 2)
        bpy = fake_bpy()
        del bpy.context.scene.props['Steering deg']
        self.assertEqual(ex.run(bpy, ['--out', str(out), '--limit', '100']), 0)
        manifest = json.loads((out / 'manifest.json').read_text())
        self.assertTrue(any('rig' in w for w in manifest['warnings']))

    def test_too_few_features_fails_without_limit(self):
        out = Path(tempfile.mkdtemp())
        self.assertEqual(ex.run(fake_bpy(), ['--out', str(out)]), 1)
        manifest = json.loads((out / 'manifest.json').read_text())
        self.assertIn('expected about 9,000', manifest['errors'][0])


if __name__ == '__main__':
    unittest.main()
