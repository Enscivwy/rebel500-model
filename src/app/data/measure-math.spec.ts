import {
  angleDeg,
  deltaMm,
  distanceMm,
  formatMeasurement,
  labelAnchor,
  type Measurement,
} from './measure-math';

describe('measure math', () => {
  it('measures distances in millimetres', () => {
    expect(distanceMm([0, 0, 0], [0.03, 0.04, 0])).toBeCloseTo(50);
    const [dx, dy, dz] = deltaMm([0.1, 0, 0], [0.2, -0.05, 0]);
    expect(dx).toBeCloseTo(100);
    expect(dy).toBeCloseTo(-50);
    expect(dz).toBe(0);
  });

  it('measures the angle at a vertex', () => {
    expect(angleDeg([1, 0, 0], [0, 0, 0], [0, 1, 0])).toBeCloseTo(90);
    expect(angleDeg([1, 0, 0], [0, 0, 0], [-1, 0, 0])).toBeCloseTo(180);
    expect(angleDeg([1, 1, 0], [0, 0, 0], [1, 0, 0])).toBeCloseTo(45);
    expect(angleDeg([0, 0, 0], [0, 0, 0], [1, 0, 0])).toBeNaN();
  });

  it('formats values and anchors labels', () => {
    const distance: Measurement = {
      id: 1,
      kind: 'distance',
      points: [
        [0, 0, 0],
        [0.1234, 0, 0],
      ],
      partIds: [null, null],
    };
    expect(formatMeasurement(distance)).toBe('123.4 mm');
    expect(labelAnchor(distance)).toEqual([0.0617, 0, 0]);
    const angle: Measurement = {
      id: 2,
      kind: 'angle',
      points: [
        [1, 0, 0],
        [0, 0, 0],
        [0, 1, 0],
      ],
      partIds: [null, null, null],
    };
    expect(formatMeasurement(angle)).toBe('90.0°');
    expect(labelAnchor(angle)).toEqual([0, 0, 0]);
  });
});
