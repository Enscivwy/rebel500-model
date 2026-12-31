"""Tests for the rig slimmer. Run: python3 tools/data/test_slim_rig.py (needs NumPy)."""
import math
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from slim_rig import slim  # noqa: E402

IDENTITY = [1.0, 0, 0, 0, 0, 1.0, 0, 0, 0, 0, 1.0, 0, 0, 0, 0, 1.0]
STEER = [float(d) for d in range(-10, 11)]
FORK = [float(mm) for mm in range(0, 51, 5)]


def rotation_y(deg: float, noise: float = 0.0) -> list[float]:
    """Column-major rotation about +Y through (1, 0, 0), plus a translation offset of `noise` m."""
    c, s = math.cos(math.radians(deg)), math.sin(math.radians(deg))
    # p' = R (p - c0) + c0 with c0 = (1, 0, 0)
    return [c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 1 - c + noise, 0, s, 1]


def translation_y(mm: float) -> list[float]:
    return [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, mm / 1000, 0, 1]


def rig(tracks: list[dict], parts: dict) -> dict:
    return {
        'schema': 1,
        'parameters': {'steer': {'min': -10, 'max': 10}, 'fork': {'min': 0, 'max': 50}},
        'steerSamples': STEER,
        'forkSamples': FORK,
        'tracks': tracks,
        'parts': parts,
        'deform': None,
        'checkedErrorMm': 0.01,
    }


PARTS = {'parts': [
    {'id': 'a', 'bbox': [1.0, 0.0, -0.1, 1.2, 0.1, 0.1]},
    {'id': 'b', 'bbox': [1.1, 0.2, -0.1, 1.3, 0.3, 0.1]},
    {'id': 'c', 'bbox': [1.0, -0.2, -0.05, 1.1, 0.0, 0.05]},
]}


class SlimRigTest(unittest.TestCase):
    def test_merges_noisy_tracks_and_drops_linear_samples(self):
        steer = [rotation_y(d) for d in STEER]
        noisy = [rotation_y(d, 1e-7) for d in STEER]
        tracks = [
            {'steer': steer, 'fork': [IDENTITY] * len(FORK)},
            {'steer': noisy, 'fork': [IDENTITY] * len(FORK)},
            {'steer': steer, 'fork': [translation_y(mm) for mm in FORK]},
        ]
        out = slim(rig(tracks, {'a': 0, 'b': 1, 'c': 2}), PARTS)
        self.assertEqual(out['schema'], 2)
        self.assertEqual(len(out['tracks']), 2)
        self.assertEqual(out['parts'], {'a': 0, 'b': 0, 'c': 1})
        self.assertEqual(out['tracks'][0]['fork']['at'], [0.0])  # identity: one knot
        self.assertEqual(out['tracks'][1]['fork']['at'], [0.0, 50.0])  # linear: two knots
        self.assertLessEqual(out['slimming']['maxErrorMm'], out['slimming']['toleranceMm'])
        self.assertEqual(out['slimming']['verifiedPoses'], len(STEER) * len(FORK))
        self.assertEqual(out['checkedErrorMm'], 0.01)

    def test_keeps_samples_that_interpolation_cannot_replace(self):
        steer = [rotation_y(d * 3) for d in STEER]  # +-30 deg, ~0.3 m from the axis
        out = slim(rig([{'steer': steer, 'fork': [IDENTITY] * len(FORK)}], {'b': 0}), PARTS)
        self.assertGreater(len(out['tracks'][0]['steer']['at']), 2)

    def test_rejects_unknown_parts_and_schemas(self):
        tracks = [{'steer': [IDENTITY] * len(STEER), 'fork': [IDENTITY] * len(FORK)}]
        with self.assertRaisesRegex(ValueError, 'not in parts.json'):
            slim(rig(tracks, {'zz': 0}), PARTS)
        with self.assertRaisesRegex(ValueError, 'schema 1'):
            slim({**rig(tracks, {}), 'schema': 2}, PARTS)


if __name__ == '__main__':
    unittest.main()
