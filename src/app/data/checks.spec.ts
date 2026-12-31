import { ContractError } from './catalog';
import { checksForPart, parseChecks } from './checks';

const DOC = {
  schema: 1,
  note: 'Model-study estimates.',
  contactFlags: { byId: { pa: 3, pb: 'x' } },
  brake: {
    source: 'BrakeChecks21.json',
    scope: 'Sampled poses.',
    summaries: [{ label: 'Sweep', poses: 355, mountFlags: 0, hoseFlags: 0, anyCore: 0, extraFlags: 0, selfFlags: 0, minLengthMm: 668.06, maxLengthMm: 668.07, maxEndErrorMm: 0.0004, minBendRadiusMm: 15.5 }],
    stationary: ['pb'],
    targets: ['pa'],
    additional: [],
    grid: [[-34.5, 0, 'midpoint', 0, 0, 0, 0, 668.07, 0.0002, 20.9], [0, 30, 'original', 1, 0, 0, 1, 668.07, 0.0002, 18], ['short']],
    forkTravel: { poses: 122, minCentreDistanceMm: 15.27, scope: 'Screen.' },
  },
  sharedVolumes: {
    source: 'CommonVolume21.csv',
    scope: 'Overlap.',
    pairs: [
      { a: 'pa', b: 'pc', kind: 'surface', result: 'positive', mm3: 12.5, fraction: 0.1 },
      { a: 'pc', b: 'pb', kind: 'nested', result: 'positive', mm3: 2, fraction: 1 },
      { a: 7, b: 'pb' },
    ],
  },
  seals: { source: 's', scope: 'x', seals: [{ group: 'E-1', callout: '4', partNo: '12391', label: 'Gasket', status: 'Related reference', parts: ['pc'] }], kits: [{ kit: 'A', partNo: '1', item: 'Head gasket', status: 'Related geometry', parts: ['pa'], shared: ['pc'] }] },
  fits: { source: 'f', scope: 'y', fits: [{ group: 'Main journal', bore: 'pb', shaft: null, boreName: 'Shell', shaftName: 'Journal', gapMinMm: 0.017, gapMaxMm: 0.035, diametralGapMm: 0.026, inRange: true, minMotionBoundMm: 0.0117 }] },
};

describe('checks', () => {
  const checks = parseChecks(DOC);

  it('reads every section, dropping malformed rows', () => {
    expect(checks.contactFlags.get('pa')).toBe(3);
    expect(checks.contactFlags.has('pb')).toBe(false);
    expect(checks.brake.poses).toHaveLength(2);
    expect(checks.brake.poses[1]).toMatchObject({ steeringDeg: 0, forkMm: 30, flags: 2, bendRadiusMm: 18 });
    expect(checks.sharedVolumes.pairs).toHaveLength(2);
    expect(checks.sharedVolumes.pairs[1].kind).toBe('nested');
    expect(checks.fits.fits[0].shaft).toBeNull();
  });

  it('collects the rows that name one part', () => {
    const pc = checksForPart(checks, 'pc');
    expect(pc.volumePairs).toHaveLength(2);
    expect(pc.seals).toHaveLength(1);
    expect(pc.kits).toHaveLength(1);
    expect(pc.brakeRole).toBeNull();
    expect(checksForPart(checks, 'pa').brakeRole).toBe('moving hose neighbour');
    expect(checksForPart(checks, 'pb')).toMatchObject({ brakeRole: 'fixed hose neighbour', contactFlags: 0 });
    expect(checksForPart(checks, 'pb').fits).toHaveLength(1);
  });

  it('rejects other documents', () => {
    expect(() => parseChecks({ schema: 2 })).toThrow(ContractError);
    expect(() => parseChecks(null)).toThrow(ContractError);
  });
});
