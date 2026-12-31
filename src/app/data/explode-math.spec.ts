import { easeInOutCubic, groupExplodeOffsets } from './explode-math';
import type { Bounds } from './types';

describe('explode maths', () => {
  it('eases from 0 to 1 symmetrically and clamps', () => {
    expect(easeInOutCubic(0)).toBe(0);
    expect(easeInOutCubic(1)).toBe(1);
    expect(easeInOutCubic(0.5)).toBeCloseTo(0.5);
    expect(easeInOutCubic(0.25)).toBeLessThan(0.25);
    expect(easeInOutCubic(-1)).toBe(0);
    expect(easeInOutCubic(2)).toBe(1);
  });

  it('pushes each group away from the bike centre', () => {
    const bike: Bounds = [-1, 0, -1, 1, 2, 1];
    const groups = [
      { key: 'front', bounds: [0.5, 0.5, -0.1, 1, 1.5, 0.1] as Bounds },
      { key: 'middle', bounds: [-0.1, 0.9, -0.1, 0.1, 1.1, 0.1] as Bounds },
    ];
    expect(groupExplodeOffsets(groups, bike, 0).size).toBe(0);
    const full = groupExplodeOffsets(groups, bike, 1);
    expect(full.get('front')).toEqual([0.75, 0, 0]);
    expect(full.get('middle')).toEqual([0, 0, 0]);
    const half = groupExplodeOffsets(groups, bike, 0.5).get('front');
    expect(half?.[0]).toBeCloseTo(0.375);
  });
});
