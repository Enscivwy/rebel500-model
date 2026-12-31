/**
 * The model study's engineering tables (`checks.json`, written by
 * `tools/data/build_checks.py`), validated at the boundary. Every value is copied
 * from the source project's R21 audit tables; the app only filters and shows them,
 * always labelled as model-study estimates.
 */
import { ContractError, isRecord } from './catalog';

/** One brake sweep summary. */
export interface BrakeSummary {
  readonly label: string;
  readonly poses: number;
  readonly mountFlags: number;
  readonly hoseFlags: number;
  readonly anyCore: number;
  readonly extraFlags: number;
  readonly selfFlags: number;
  readonly minLengthMm: number;
  readonly maxLengthMm: number;
  readonly maxEndErrorMm: number;
  readonly minBendRadiusMm: number;
}

/** One sampled hose pose. */
export interface HosePose {
  readonly steeringDeg: number;
  readonly forkMm: number;
  readonly scope: string;
  readonly flags: number;
  readonly lengthMm: number;
  readonly bendRadiusMm: number;
}

/** A pair of features sharing calculated volume across assemblies. */
export interface VolumePair {
  readonly a: string;
  readonly b: string;
  readonly kind: 'surface' | 'nested';
  readonly result: string;
  readonly mm3: number;
  readonly fraction: number;
}

/** A seal review row. */
export interface SealRow {
  readonly group: string;
  readonly callout: string;
  readonly partNo: string;
  readonly label: string;
  readonly details: string;
  readonly status: string;
  readonly parts: readonly string[];
}

/** A gasket kit row. */
export interface KitRow {
  readonly kit: string;
  readonly partNo: string;
  readonly item: string;
  readonly status: string;
  readonly parts: readonly string[];
  readonly shared: readonly string[];
}

/** An engine running fit. */
export interface FitRow {
  readonly group: string;
  readonly bore: string | null;
  readonly shaft: string | null;
  readonly boreName: string;
  readonly shaftName: string;
  readonly gapMinMm: number | null;
  readonly gapMaxMm: number | null;
  readonly diametralGapMm: number | null;
  readonly inRange: boolean;
  readonly minMotionBoundMm: number | null;
}

/** A section's provenance. */
export interface Provenance {
  readonly source: string;
  readonly scope: string;
}

/** The whole checks document. */
export interface ChecksData {
  readonly note: string;
  readonly contactFlags: ReadonlyMap<string, number>;
  readonly brake: Provenance & {
    readonly summaries: readonly BrakeSummary[];
    readonly stationary: readonly string[];
    readonly targets: readonly string[];
    readonly additional: readonly string[];
    readonly poses: readonly HosePose[];
    readonly forkTravel: { readonly poses: number; readonly minCentreDistanceMm: number; readonly scope: string };
  };
  readonly sharedVolumes: Provenance & { readonly pairs: readonly VolumePair[] };
  readonly seals: Provenance & { readonly seals: readonly SealRow[]; readonly kits: readonly KitRow[] };
  readonly fits: Provenance & { readonly fits: readonly FitRow[] };
}

const n = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
const nn = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const s = (v: unknown): string => (typeof v === 'string' ? v : '');
const ids = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
const list = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? v.filter(isRecord) : []);
const section = (v: unknown): Record<string, unknown> => (isRecord(v) ? v : {});
const provenance = (v: Record<string, unknown>): Provenance => ({ source: s(v['source']), scope: s(v['scope']) });

/** Columns of a `brake.grid` row, as `build_checks.py` writes them. */
const GRID = { steering: 0, fork: 1, scope: 2, mount: 3, hose: 4, extra: 5, self: 6, length: 7, radius: 9 } as const;

function parsePoses(grid: unknown): HosePose[] {
  if (!Array.isArray(grid)) return [];
  return grid
    .filter((row): row is unknown[] => Array.isArray(row) && row.length >= 10)
    .map((row) => ({
      steeringDeg: n(row[GRID.steering]),
      forkMm: n(row[GRID.fork]),
      scope: s(row[GRID.scope]),
      flags: n(row[GRID.mount]) + n(row[GRID.hose]) + n(row[GRID.extra]) + n(row[GRID.self]),
      lengthMm: n(row[GRID.length]),
      bendRadiusMm: n(row[GRID.radius]),
    }));
}

/**
 * Validates `checks.json`.
 * @param data The parsed JSON.
 * @param file Its path, for error messages.
 * @throws ContractError when it is not a schema-1 checks document.
 */
export function parseChecks(data: unknown, file = 'checks.json'): ChecksData {
  if (!isRecord(data) || data['schema'] !== 1) throw new ContractError(file, 'expected a schema 1 checks document');
  const flags = section(section(data['contactFlags'])['byId']);
  const brake = section(data['brake']);
  const fork = section(brake['forkTravel']);
  const volumes = section(data['sharedVolumes']);
  const seals = section(data['seals']);
  const fits = section(data['fits']);
  return {
    note: s(data['note']),
    contactFlags: new Map(Object.entries(flags).filter((e): e is [string, number] => typeof e[1] === 'number')),
    brake: {
      ...provenance(brake),
      summaries: list(brake['summaries']).map((r) => ({
        label: s(r['label']),
        poses: n(r['poses']),
        mountFlags: n(r['mountFlags']),
        hoseFlags: n(r['hoseFlags']),
        anyCore: n(r['anyCore']),
        extraFlags: n(r['extraFlags']),
        selfFlags: n(r['selfFlags']),
        minLengthMm: n(r['minLengthMm']),
        maxLengthMm: n(r['maxLengthMm']),
        maxEndErrorMm: n(r['maxEndErrorMm']),
        minBendRadiusMm: n(r['minBendRadiusMm']),
      })),
      stationary: ids(brake['stationary']),
      targets: ids(brake['targets']),
      additional: ids(brake['additional']),
      poses: parsePoses(brake['grid']),
      forkTravel: { poses: n(fork['poses']), minCentreDistanceMm: n(fork['minCentreDistanceMm']), scope: s(fork['scope']) },
    },
    sharedVolumes: {
      ...provenance(volumes),
      pairs: list(volumes['pairs'])
        .filter((r) => typeof r['a'] === 'string' && typeof r['b'] === 'string')
        .map((r) => ({
          a: s(r['a']),
          b: s(r['b']),
          kind: r['kind'] === 'nested' ? 'nested' : 'surface',
          result: s(r['result']),
          mm3: n(r['mm3']),
          fraction: n(r['fraction']),
        })),
    },
    seals: {
      ...provenance(seals),
      seals: list(seals['seals']).map((r) => ({
        group: s(r['group']),
        callout: s(r['callout']),
        partNo: s(r['partNo']),
        label: s(r['label']),
        details: s(r['details']),
        status: s(r['status']),
        parts: ids(r['parts']),
      })),
      kits: list(seals['kits']).map((r) => ({
        kit: s(r['kit']),
        partNo: s(r['partNo']),
        item: s(r['item']),
        status: s(r['status']),
        parts: ids(r['parts']),
        shared: ids(r['shared']),
      })),
    },
    fits: {
      ...provenance(fits),
      fits: list(fits['fits']).map((r) => ({
        group: s(r['group']),
        bore: typeof r['bore'] === 'string' ? r['bore'] : null,
        shaft: typeof r['shaft'] === 'string' ? r['shaft'] : null,
        boreName: s(r['boreName']),
        shaftName: s(r['shaftName']),
        gapMinMm: nn(r['gapMinMm']),
        gapMaxMm: nn(r['gapMaxMm']),
        diametralGapMm: nn(r['diametralGapMm']),
        inRange: r['inRange'] === true,
        minMotionBoundMm: nn(r['minMotionBoundMm']),
      })),
    },
  };
}

/** Everything the checks say about one part, for the inspector. */
export interface PartChecks {
  readonly contactFlags: number;
  readonly volumePairs: readonly VolumePair[];
  readonly seals: readonly SealRow[];
  readonly kits: readonly KitRow[];
  readonly fits: readonly FitRow[];
  readonly brakeRole: 'moving hose neighbour' | 'fixed hose neighbour' | 'wider sweep neighbour' | null;
}

/**
 * Collects the check rows that name a part.
 * @param checks The checks document.
 * @param id The part id.
 */
export function checksForPart(checks: ChecksData, id: string): PartChecks {
  const brake = checks.brake;
  const brakeRole = brake.targets.includes(id)
    ? 'moving hose neighbour'
    : brake.stationary.includes(id)
      ? 'fixed hose neighbour'
      : brake.additional.includes(id)
        ? 'wider sweep neighbour'
        : null;
  return {
    contactFlags: checks.contactFlags.get(id) ?? 0,
    volumePairs: checks.sharedVolumes.pairs.filter((p) => p.a === id || p.b === id),
    seals: checks.seals.seals.filter((r) => r.parts.includes(id)),
    kits: checks.seals.kits.filter((r) => r.parts.includes(id) || r.shared.includes(id)),
    fits: checks.fits.fits.filter((f) => f.bore === id || f.shaft === id),
    brakeRole,
  };
}
