"""Check an export folder written by export_rebel.py. Plain Python 3.10+, no Blender.

    python3 check_export.py <export folder>

Prints a short report and exits 1 when a hard check fails:
- parts.json: schema 1, about 9,000 unique part ids, every bbox finite, every file present
- every GLB: a valid glTF 2.0 binary, under 50 MB, node names match its parts
- no local paths or .blend names anywhere in the JSON files
- rig.json (when present): tracks have one matrix per sample, part track indices valid,
  deform file present; the steer x fork check error under 0.05 mm
- manifest.json: no errors; sizes and sha256 match the files
"""
from __future__ import annotations

import hashlib
import json
import math
import struct
import sys
from pathlib import Path

GITHUB_LIMIT = 50_000_000
EXPECTED_PARTS = (8900, 9100)


def glb_json(path: Path) -> dict:
    """The JSON chunk of a GLB. Raises ValueError for a malformed file."""
    data = path.read_bytes()
    magic, version, length = struct.unpack_from('<4sII', data, 0)
    if magic != b'glTF' or version != 2 or length != len(data):
        raise ValueError(f'{path.name}: not a glTF 2.0 binary of the stated length')
    chunk_len, chunk_type = struct.unpack_from('<I4s', data, 12)
    if chunk_type != b'JSON':
        raise ValueError(f'{path.name}: first chunk is not JSON')
    return json.loads(data[20:20 + chunk_len])


def check(folder: Path) -> list[str]:
    """Returns the failed checks (empty when all pass) and prints the report."""
    failures: list[str] = []
    parts_path = folder / 'parts.json'
    if not parts_path.exists():
        return ['parts.json is missing']
    text_files = [p for p in folder.glob('*.json')]
    for p in text_files:
        raw = p.read_text(encoding='utf-8')
        if '/Users/' in raw or '\\Users\\' in raw or '.blend' in raw:
            failures.append(f'{p.name} contains a local path or a .blend name')
    doc = json.loads(parts_path.read_text(encoding='utf-8'))
    parts = doc.get('parts', [])
    ids = [p['id'] for p in parts]
    if doc.get('schema') != 1:
        failures.append('parts.json schema is not 1')
    if len(set(ids)) != len(ids):
        failures.append('duplicate part ids')
    if not EXPECTED_PARTS[0] <= len(parts) <= EXPECTED_PARTS[1]:
        failures.append(f'{len(parts)} parts; expected about 9,000 (a --limit trial is expected to fail this)')
    bad_box = [p['id'] for p in parts if len(p.get('bbox', [])) != 6 or not all(math.isfinite(v) for v in p['bbox'])]
    if bad_box:
        failures.append(f'{len(bad_box)} parts have a bad bbox')
    by_file: dict[str, set[str]] = {}
    for p in parts:
        by_file.setdefault(p['file'], set()).add(p['id'])
    total_bytes = 0
    for name, members in sorted(by_file.items()):
        path = folder / name
        if not path.exists():
            failures.append(f'{name} is missing')
            continue
        size = path.stat().st_size
        total_bytes += size
        if size >= GITHUB_LIMIT:
            failures.append(f'{name} is {size / 1e6:.1f} MB, over the 50 MB GitHub limit')
        try:
            nodes = {n.get('name') for n in glb_json(path).get('nodes', [])}
        except ValueError as error:
            failures.append(str(error))
            continue
        missing = members - nodes
        if missing:
            failures.append(f'{name}: {len(missing)} parts have no node')
    triangles = sum(p.get('triangles', 0) for p in parts)
    print(f'parts: {len(parts)} in {len(doc.get("assemblies", []))} assemblies, {triangles:,} triangles, '
          f'{len(by_file)} GLBs, {total_bytes / 1e6:.1f} MB')
    rig_path = folder / 'rig.json'
    if rig_path.exists():
        rig = json.loads(rig_path.read_text(encoding='utf-8'))
        steer_n, fork_n = len(rig.get('steerSamples', [])), len(rig.get('forkSamples', []))
        for i, track in enumerate(rig.get('tracks', [])):
            if len(track['steer']) != steer_n or len(track['fork']) != fork_n:
                failures.append(f'rig track {i} has the wrong number of matrices')
        if any(not (0 <= t < len(rig.get('tracks', []))) for t in rig.get('parts', {}).values()):
            failures.append('rig part refers to a missing track')
        unknown = set(rig.get('parts', {})) - set(ids)
        if unknown:
            failures.append(f'rig names {len(unknown)} unknown parts')
        deform = rig.get('deform')
        if deform and not (folder / deform['file']).exists():
            failures.append(f"{deform['file']} is missing")
        if not rig.get('parts') and not deform:
            failures.append('rig.json has no moving parts: the steering/fork drivers did not evaluate')
        err = rig.get('checkedErrorMm')
        if err is not None and err > 0.05:
            failures.append(f'rig check error {err} mm is over 0.05 mm')
        print(f"rig: {len(rig.get('parts', {}))} rigid parts on {len(rig.get('tracks', []))} tracks, "
              f"{len(deform['parts']) if deform else 0} flexible, check error {err} mm")
    elif len(ids) > 5000:
        failures.append('rig.json is missing from a full export')
    else:
        print('rig: no rig.json (the rig stage did not run or the scene has no rig properties)')
    manifest_path = folder / 'manifest.json'
    if manifest_path.exists():
        manifest = json.loads(manifest_path.read_text(encoding='utf-8'))
        for error in manifest.get('errors', []):
            failures.append(f'export error: {error}')
        for entry in manifest.get('files', []):
            path = folder / entry['file']
            if path.exists() and hashlib.sha256(path.read_bytes()).hexdigest() != entry['sha256']:
                failures.append(f"{entry['file']} does not match its manifest checksum")
        for warning in manifest.get('warnings', []):
            print(f'warning: {warning}')
    else:
        failures.append('manifest.json is missing')
    for failure in failures:
        print(f'FAIL {failure}')
    print('CHECK OK' if not failures else f'CHECK FAILED ({len(failures)})')
    return failures


if __name__ == '__main__':
    if len(sys.argv) != 2:
        print(__doc__)
        sys.exit(2)
    sys.exit(1 if check(Path(sys.argv[1]).expanduser()) else 0)
