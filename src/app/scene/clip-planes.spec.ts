import { MAX_DEPTH_RATIO, MIN_NEAR, fitClipPlanes } from './clip-planes';

describe('fitClipPlanes', () => {
  it('hugs the sphere when the camera is outside it', () => {
    const { near, far } = fitClipPlanes(5, 1);
    // 2 % slack on the radius.
    expect(near).toBeCloseTo(5 - 1.02, 10);
    expect(far).toBeCloseTo(5 + 1.02, 10);
  });

  it('gives a far larger near plane than a fixed fraction of the framing distance', () => {
    // The old rig used near = distance / 200: 0.025 at 5 m, ~160 times smaller.
    expect(fitClipPlanes(5, 1).near / (5 / 200)).toBeGreaterThan(100);
  });

  it('follows the camera as it zooms out', () => {
    const close = fitClipPlanes(3, 1);
    const far = fitClipPlanes(20, 1);
    expect(far.near).toBeGreaterThan(close.near);
    expect(far.far).toBeGreaterThan(close.far);
  });

  it('caps the depth range when the camera is inside the sphere', () => {
    const { near, far } = fitClipPlanes(0.3, 1.3);
    expect(far).toBeCloseTo(0.3 + 1.3 * 1.02, 10);
    expect(near).toBeCloseTo(Math.max(far / MAX_DEPTH_RATIO, MIN_NEAR), 12);
  });

  it('never goes below the minimum near distance', () => {
    expect(fitClipPlanes(0, 0.01).near).toBe(MIN_NEAR);
  });

  it('always keeps near in front of far', () => {
    for (const [distance, radius] of [
      [0, 0.0001],
      [0.0005, 0.0001],
      [1, 1],
      [1000, 0.5],
    ]) {
      const { near, far } = fitClipPlanes(distance, radius);
      expect(near).toBeGreaterThan(0);
      expect(near).toBeLessThan(far);
    }
  });

  it('rejects an empty or invalid sphere', () => {
    expect(() => fitClipPlanes(5, 0)).toThrow(RangeError);
    expect(() => fitClipPlanes(5, -1)).toThrow(RangeError);
    expect(() => fitClipPlanes(Number.NaN, 1)).toThrow(RangeError);
    expect(() => fitClipPlanes(-1, 1)).toThrow(RangeError);
  });
});
