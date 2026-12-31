"""Slim the exporter's full ``rig.json`` (schema 1, ~21 MB) into the app's compact rig (schema 2).

The Blender exporter samples one steer table (1 deg steps) and one fork table (1 mm
steps) for every moving track. On the R21 model its 1,068 tracks are, apart from
float noise of about 1e-7 m, two motions: the steering, and the steering plus fork
stroke. This script

1. **merges tracks** whose motion agrees with an earlier track within ``MERGE_MM`` on
   every bounding-box corner of every part that rides on it, at every sampled pose;
2. **drops table samples** that linear interpolation between the kept ones reproduces
   within ``STEER_MM`` / ``FORK_MM`` (again measured on the parts' box corners);
3. **verifies** the result against the full tables: for every moving part, all 8 box
   corners at every steer sample x fork sample (8,662 poses), comparing
   ``steer(s) x fork(f) x corner`` from the slim rig with the same from the full rig.
   The script fails when the largest difference exceeds ``TOLERANCE_MM``.

Why box corners bound the vertices: the difference between two affine maps is affine,
so its length is convex and peaks at a corner of any box holding the part. Why the
sample poses suffice: both rigs are piecewise linear on the same sample grid (the slim
knots are a subset), so the difference is bilinear in each grid cell and peaks at a
cell corner.

Usage:
    python3 tools/data/slim_rig.py --rig <export>/rig.json --parts <export>/parts.json --out public/models/rig.json

Needs Python 3.10+ and NumPy.
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

import numpy as np

SCHEMA = 2
SOURCE_SCHEMA = 1
#: Largest allowed difference from the full tables, mm.
TOLERANCE_MM = 0.01
#: Budgets of the three steps; their sum stays under TOLERANCE_MM.
MERGE_MM = 0.002
STEER_MM = 0.004
FORK_MM = 0.003
#: Decimal places kept in the written matrices (1e-9 m is 1e-6 mm).
DIGITS = 9


def to_mats(table: list[list[float]]) -> np.ndarray:
    """Column-major 16-number matrices -> (n, 4, 4) row-major arrays."""
    return np.asarray(table, dtype=np.float64).reshape(-1, 4, 4).transpose(0, 2, 1)


def from_mats(mats: np.ndarray) -> list[list[float]]:
    """(n, 4, 4) row-major arrays -> column-major 16-number lists, rounded."""
    return [[round(float(v), DIGITS) + 0.0 for v in m.T.reshape(16)] for m in mats]


def box_corners(bbox: list[float]) -> np.ndarray:
    """The 8 corners of [minX, minY, minZ, maxX, maxY, maxZ] as homogeneous (8, 4) points."""
    lo, hi = bbox[:3], bbox[3:]
    return np.array([[(lo, hi)[(i >> k) & 1][k] for k in range(3)] + [1.0] for i in range(8)])


def hull_corners(points: np.ndarray) -> np.ndarray:
    """The 8 corners of the box around homogeneous points. Any affine error peaks on them too."""
    xyz = points[:, :3]
    return box_corners([*xyz.min(0), *xyz.max(0)])


def interpolate(knots: np.ndarray, mats: np.ndarray, at: np.ndarray) -> np.ndarray:
    """Element-wise linear interpolation of matrices at the given values (the app's rule)."""
    if len(knots) == 1:
        return np.repeat(mats, len(at), axis=0)
    idx = np.clip(np.searchsorted(knots, at, side='right') - 1, 0, len(knots) - 2)
    t = ((at - knots[idx]) / (knots[idx + 1] - knots[idx]))[:, None, None]
    return mats[idx] + (mats[idx + 1] - mats[idx]) * t


def posed(steer: np.ndarray, fork: np.ndarray, points: np.ndarray) -> np.ndarray:
    """Points moved by steer[s] x fork[f], shape (S, F, P, 3)."""
    moved_by_fork = np.einsum('fij,pj->fpi', fork, points)
    return np.einsum('sij,fpj->sfpi', steer, moved_by_fork)[..., :3]


def worst_mm(a: np.ndarray, b: np.ndarray) -> float:
    """Largest Euclidean distance between matching points, mm."""
    return float(np.sqrt(((a - b) ** 2).sum(-1)).max()) * 1000


def decimate(samples: np.ndarray, mats: np.ndarray, points: np.ndarray, tol_mm: float) -> list[int]:
    """Indices of the samples to keep so that interpolating the rest moves no point more than tol_mm.

    ``points`` are homogeneous (P, 4) points the table acts on. Greedy: from each kept
    sample, reach as far as the tolerance allows.
    """
    exact = np.einsum('nij,pj->npi', mats, points)[..., :3]
    keep = [0]
    while keep[-1] < len(samples) - 1:
        start = keep[-1]
        end = start + 1
        for candidate in range(start + 2, len(samples)):
            span = slice(start, candidate + 1)
            approx = interpolate(samples[[start, candidate]], mats[[start, candidate]], samples[span])
            if worst_mm(np.einsum('nij,pj->npi', approx, points)[..., :3], exact[span]) > tol_mm:
                break
            end = candidate
        keep.append(end)
    if len(keep) == 2 and worst_mm(exact, exact[:1]) == 0.0:
        return [0]  # a constant table (the identity) needs one knot
    return keep


def merge_tracks(steer: np.ndarray, fork: np.ndarray, points_of: list[np.ndarray]) -> tuple[list[int], list[int]]:
    """Representative tracks and each track's representative (MERGE_MM on its own parts)."""
    reps: list[int] = []
    assign: list[int] = []
    for t in range(len(steer)):
        mine = posed(steer[t], fork[t], points_of[t])
        for k, r in enumerate(reps):
            if worst_mm(posed(steer[r], fork[r], points_of[t]), mine) <= MERGE_MM:
                assign.append(k)
                break
        else:
            reps.append(t)
            assign.append(len(reps) - 1)
    return reps, assign


def slim(rig: dict, parts: dict) -> dict:
    """The schema 2 rig for a schema 1 rig, verified against it. Raises ValueError when over tolerance."""
    if rig.get('schema') != SOURCE_SCHEMA:
        raise ValueError(f'expected a schema {SOURCE_SCHEMA} rig from the exporter')
    s_samples = np.asarray(rig['steerSamples'], dtype=np.float64)
    f_samples = np.asarray(rig['forkSamples'], dtype=np.float64)
    steer = np.stack([to_mats(t['steer']) for t in rig['tracks']])
    fork = np.stack([to_mats(t['fork']) for t in rig['tracks']])
    bbox = {p['id']: p['bbox'] for p in parts['parts']}
    missing = [pid for pid in rig['parts'] if pid not in bbox]
    if missing:
        raise ValueError(f'{len(missing)} rig parts are not in parts.json, such as {missing[0]}')
    on_track: list[list[str]] = [[] for _ in rig['tracks']]
    for pid, t in rig['parts'].items():
        on_track[t].append(pid)
    points_of = [np.concatenate([box_corners(bbox[p]) for p in ids]) if ids else np.zeros((0, 4)) for ids in on_track]

    reps, assign = merge_tracks(steer, fork, points_of)
    tracks = []
    for k, r in enumerate(reps):
        pts = hull_corners(np.concatenate([points_of[t] for t in range(len(assign)) if assign[t] == k]))
        # The steer table acts on points already moved by every fork sample.
        fork_moved = hull_corners(np.einsum('fij,pj->fpi', fork[r], pts).reshape(-1, 4))
        s_keep = decimate(s_samples, steer[r], fork_moved, STEER_MM)
        f_keep = decimate(f_samples, fork[r], pts, FORK_MM)
        tracks.append({
            'steer': {'at': [float(v) for v in s_samples[s_keep]], 'm': from_mats(steer[r][s_keep])},
            'fork': {'at': [float(v) for v in f_samples[f_keep]], 'm': from_mats(fork[r][f_keep])},
        })

    worst = 0.0
    for t, pts in enumerate(points_of):
        if len(pts) == 0:
            continue
        slim_track = tracks[assign[t]]
        s_mats = interpolate(np.asarray(slim_track['steer']['at']), to_mats(slim_track['steer']['m']), s_samples)
        f_mats = interpolate(np.asarray(slim_track['fork']['at']), to_mats(slim_track['fork']['m']), f_samples)
        worst = max(worst, worst_mm(posed(s_mats, f_mats, pts), posed(steer[t], fork[t], pts)))
    if worst > TOLERANCE_MM:
        raise ValueError(f'slim rig differs from the full tables by {worst:.4f} mm (limit {TOLERANCE_MM} mm)')

    out = {
        'schema': SCHEMA,
        'note': rig.get('note', ''),
        'parameters': rig['parameters'],
        'tracks': tracks,
        'parts': {pid: assign[t] for pid, t in rig['parts'].items()},
        'deform': rig.get('deform'),
        'checkedErrorMm': rig.get('checkedErrorMm'),
        'checkedPoses': rig.get('checkedPoses', []),
        'slimming': {
            'method': (f'{len(rig["tracks"])} exported tracks merged to {len(tracks)} (within {MERGE_MM} mm); '
                       f'table samples dropped where linear interpolation reproduces them (within {STEER_MM} mm '
                       f'steer, {FORK_MM} mm fork); verified against the full tables on every moving part\'s box '
                       f'corners at all {len(s_samples)} x {len(f_samples)} sampled poses'),
            'maxErrorMm': round(worst, 6),
            'toleranceMm': TOLERANCE_MM,
            'sourceTracks': len(rig['tracks']),
            'verifiedParts': sum(len(ids) for ids in on_track),
            'verifiedPoses': len(s_samples) * len(f_samples),
        },
    }
    return out


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.split('\n\n')[0])
    ap.add_argument('--rig', type=Path, required=True, help="the exporter's rig.json (schema 1)")
    ap.add_argument('--parts', type=Path, required=True, help='parts.json of the same export (part boxes)')
    ap.add_argument('--out', type=Path, required=True, help='where to write the slim rig.json')
    args = ap.parse_args()
    try:
        out = slim(json.loads(args.rig.read_text()), json.loads(args.parts.read_text()))
    except ValueError as error:
        print(f'slim_rig: {error}', file=sys.stderr)
        return 1
    args.out.write_text(json.dumps(out, separators=(',', ':'), ensure_ascii=False))
    s = out['slimming']
    knots = sum(len(t['steer']['at']) + len(t['fork']['at']) for t in out['tracks'])
    print(f'wrote {args.out}: {s["sourceTracks"]} tracks -> {len(out["tracks"])}, {knots} matrices, '
          f'{args.out.stat().st_size / 1e3:.1f} kB, max error {s["maxErrorMm"]:.4f} mm over {s["verifiedParts"]} parts '
          f'x {s["verifiedPoses"]} poses')
    return 0


if __name__ == '__main__':
    sys.exit(main())
