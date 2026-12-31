import { bboxSizeMm, formatCount, formatMb, formatMmVector } from './format';

describe('format', () => {
  it('formats bounding boxes in mm', () => {
    expect(bboxSizeMm([0, 0, 0, 0.6125, 0.2405, 0.3102])).toBe('612.5 × 240.5 × 310.2 mm');
    expect(bboxSizeMm(null)).toBe('Unknown');
  });

  it('formats counts, sizes and vectors', () => {
    expect(formatCount(12475210)).toBe('12,475,210');
    expect(formatMb(44_900_000)).toBe('44.9 MB');
    expect(formatMmVector([0, -17, -79])).toBe('(0.0, −17.0, −79.0) mm');
  });
});
