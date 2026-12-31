"""Build ``checks.json``: the model study's own engineering tables, keyed by part id.

Reads the R21 engineering Project folder (CSV/JSON written by the source project's
audit scripts) and the workbench's ``parts.json``, and writes one compact JSON file
the Checks panel reads. Nothing is recalculated: values are copied from the tables,
and feature names are resolved to part ids with the shared id rule. Names that do not
resolve (retired geometry) are kept by name and counted in ``unresolved``.

Every section carries the source table name and its own scope text, so the app can
label the data as model-study estimates.

Usage:
    python3 tools/data/build_checks.py --eng <Project dir> --parts public/models/parts.json --out public/models/checks.json

Pure Python 3.10+.
"""
from __future__ import annotations

import argparse
import csv
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from model_common import SCHEMA_VERSION, part_id  # noqa: E402

NOTE = ('Model-study estimates from the source project\'s R21 audit tables. No VIN, factory CAD, scan or '
        'measurement of a motorcycle was available. Not for repairs, manufacture or safety decisions.')


def read_csv(path: Path) -> list[dict[str, str]]:
    """Read a UTF-8 (BOM-tolerant) CSV into dicts."""
    with path.open(encoding='utf-8-sig', newline='') as handle:
        return list(csv.DictReader(handle))


def num(text: str) -> float | None:
    """A float, or None for an empty cell."""
    return float(text) if text not in ('', None) else None


class Resolver:
    """Feature name -> part id, counting names that are not in parts.json."""

    def __init__(self, names: set[str]):
        self.names = names
        self.unresolved: set[str] = set()

    def id(self, name: str) -> str | None:
        """The part id of a feature name, or None (and recorded) when absent."""
        name = name.strip()
        if name in self.names:
            return part_id(name)
        if name:
            self.unresolved.add(name)
        return None

    def ids(self, joined: str, sep: str = ' | ') -> list[str]:
        """Ids of a separator-joined name list, skipping unresolved names."""
        return [i for i in (self.id(n) for n in joined.split(sep) if n.strip()) if i]


def brake_section(work: Path, r: Resolver) -> dict:
    """Brake hose sweep: summaries, the feature groups and the sampled grid."""
    raw = json.loads((work / 'BrakeChecks21.json').read_text(encoding='utf-8'))

    def summary(label: str, s: dict) -> dict:
        return {'label': label, 'poses': s['poses'], 'mountFlags': s['mount_flags'], 'hoseFlags': s['hose_flags'],
                'anyCore': s['any_core'], 'extraFlags': s['extra_flags'], 'selfFlags': s['self_flags'],
                'minLengthMm': s['min_length'], 'maxLengthMm': s['max_length'],
                'maxEndErrorMm': s['max_end_error'], 'minBendRadiusMm': s['min_radius']}

    grid = [[num(row['steering_deg']), num(row['fork_mm']), row['scope'], int(row['mount_pairs']), int(row['hose_pairs']),
             int(row['extra_pairs']), int(row['self_crossings']), num(row['length_mm']), num(row['endpoint_error_mm']),
             num(row['bend_radius_mm'])] for row in read_csv(work / 'HoseGrid21.csv')]
    fork = json.loads((work / 'ForkTravel21.json').read_text(encoding='utf-8'))
    return {
        'source': 'BrakeChecks21.json, HoseGrid21.csv, ForkTravel21.json',
        'scope': ('Sampled poses of the fitted front brake hose against fixed and moving neighbours. Sampling cannot '
                  'exclude contact between tested poses. No verified bend specification, free length or anchor survey.'),
        'summaries': [summary('Steering sweep, whole degrees and fork stops', raw['original']),
                      summary('Half-degree steering angles at zero stroke', raw['midpoint'])],
        'stationary': r.ids(' | '.join(raw['stationary'])),
        'targets': r.ids(' | '.join(raw['targets'])),
        'additional': r.ids(' | '.join(raw['additional'])),
        'gridColumns': ['steeringDeg', 'forkMm', 'scope', 'mountPairs', 'hosePairs', 'extraPairs', 'selfCrossings',
                        'lengthMm', 'endpointErrorMm', 'bendRadiusMm'],
        'grid': grid,
        'forkTravel': {'poses': fork['poses'], 'minCentreDistanceMm': fork['min_sampled_centre_distance_mm'],
                       'rest': r.ids(' | '.join(fork['rest'])), 'scope': fork['scope']},
    }


def volume_section(work: Path, r: Resolver) -> dict:
    """Cross-assembly shared volumes (surface pairs and nested pairs), largest first."""
    pairs = []
    for kind, table in (('surface', 'CommonVolume21.csv'), ('nested', 'Nested21.csv')):
        for row in read_csv(work / table):
            if row['across_assemblies'] != '1':
                continue
            a, b = r.id(row['first']), r.id(row['second'])
            if not a or not b:
                continue
            pairs.append({'a': a, 'b': b, 'kind': kind, 'result': row['result'],
                          'mm3': round(float(row['common_mm3']), 6),
                          'fraction': round(float(row['fraction_of_smaller']), 6)})
    pairs.sort(key=lambda p: -p['mm3'])
    return {
        'source': 'CommonVolume21.csv, Nested21.csv (pairs between assemblies only)',
        'scope': ('Calculated solid overlap of the evaluated meshes (manifold3d). Some pairs are features of one '
                  'component, intentional joints or soft contact. The volume does not decide acceptability; shared '
                  'volumes can overlap each other, so do not sum them.'),
        'pairs': pairs,
    }


def seal_section(project: Path, work: Path, r: Resolver) -> dict:
    """Seal review rows and gasket kit rows with their linked features."""
    seals = [{'group': row['diagram_group'], 'callout': row['US_callout'], 'partNo': row['part_number'],
              'label': row['component_label'], 'details': row['catalog_details'], 'status': row['link_status'],
              'basis': row['basis'], 'parts': r.ids(row['linked_objects'])}
             for row in read_csv(work / 'SealReview21.csv')]
    kits = [{'kit': row['kit'], 'partNo': row['service_number'], 'item': row['item'], 'details': row['catalog_details'],
             'status': row['model_status'], 'callouts': row['source_callouts'], 'parts': r.ids(row['matching_elements']),
             'shared': r.ids(row['shared_elements'])}
            for row in read_csv(work / 'GasketKits21.csv')]
    return {'source': 'SealReview21.csv, GasketKits21.csv',
            'scope': ('Catalogue associations of modelled seals. Aperture patterns, layer order and compression '
                      'are estimates that need measurement.'),
            'seals': seals, 'kits': kits}


def fit_section(project: Path, r: Resolver) -> dict:
    """Engine running fits (R21Fit.csv) with the motion bound (R21Bound.csv)."""
    bounds = {(row['bore'], row['shaft']): row for row in read_csv(project / 'R21Bound.csv')}
    fits = []
    for row in read_csv(project / 'R21Fit.csv'):
        bound = bounds.get((row['bore'], row['shaft']), {})
        fits.append({'group': row['group'], 'bore': r.id(row['bore']), 'shaft': r.id(row['shaft']),
                     'boreName': row['bore'], 'shaftName': row['shaft'], 'basis': row['basis'],
                     'gapMinMm': num(row['gap_min']), 'gapMaxMm': num(row['gap_max']),
                     'diametralGapMm': num(row['diametral_gap']), 'inRange': row['in_range'] == 'True',
                     'radialBoundMm': num(row['centred_radial_bound']),
                     'minMotionBoundMm': num(bound.get('minimum_radial_bound', ''))})
    return {'source': 'R21Fit.csv, R21Bound.csv',
            'scope': ('Nominal oil gaps set to the midpoints of ranges in a third-party workshop extract of '
                      'unconfirmed edition. Grades, lubrication, thermal growth and loaded clearances are open.'),
            'fits': fits}


def build(project: Path, parts_path: Path) -> dict:
    """Assemble the whole checks document."""
    work = project / 'work'
    parts = json.loads(parts_path.read_text(encoding='utf-8'))
    r = Resolver({p['name'] for p in parts['parts']})
    flags = {}
    for row in read_csv(work / 'Components21.csv'):
        pid = r.id(row['feature'])
        if pid and int(row['flags']) > 0:
            flags[pid] = int(row['flags'])
    interfaces = [{'a': row['assembly_A'], 'b': row['assembly_B'], 'flags': int(row['flags'])}
                  for row in read_csv(work / 'Interfaces21.csv')]
    coverage = json.loads((work / 'Coverage21.json').read_text(encoding='utf-8'))
    doc = {
        'schema': SCHEMA_VERSION,
        'note': NOTE,
        'contactFlags': {'source': 'Components21.csv', 'scope': 'Neutral surface contact flags per feature. A flag is not a fault.', 'byId': flags},
        'interfaces': {'source': 'Interfaces21.csv', 'rows': interfaces},
        'brake': brake_section(work, r),
        'sharedVolumes': volume_section(work, r),
        'seals': seal_section(project, work, r),
        'fits': fit_section(project, r),
        'coverage': {k: v for k, v in coverage.items() if not isinstance(v, (dict, list))},
    }
    doc['unresolved'] = sorted(r.unresolved)
    return doc


def main(argv: list[str] | None = None) -> int:
    """CLI entry point. Returns a process exit code."""
    ap = argparse.ArgumentParser(description=__doc__.split('\n\n')[0])
    ap.add_argument('--eng', type=Path, required=True, help='the engineering Project folder')
    ap.add_argument('--parts', type=Path, required=True, help='parts.json to resolve names against')
    ap.add_argument('--out', type=Path, required=True, help='where to write checks.json')
    args = ap.parse_args(argv)
    doc = build(args.eng, args.parts)
    args.out.write_text(json.dumps(doc, separators=(',', ':'), ensure_ascii=False), encoding='utf-8')
    print(f"wrote {args.out}: {len(doc['sharedVolumes']['pairs'])} shared-volume pairs, "
          f"{len(doc['seals']['seals'])} seals, {len(doc['seals']['kits'])} kit rows, {len(doc['fits']['fits'])} fits, "
          f"{len(doc['brake']['grid'])} hose poses, {len(doc['unresolved'])} unresolved names")
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
