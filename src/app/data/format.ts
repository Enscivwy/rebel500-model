/** Number formats used across the panels. */

const MM = new Intl.NumberFormat('en', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const INT = new Intl.NumberFormat('en');

/**
 * Size of a bounding box in millimetres, `612.0 × 240.5 × 310.2 mm`.
 * @param bbox [minX, minY, minZ, maxX, maxY, maxZ] in metres.
 */
export function bboxSizeMm(bbox: readonly number[] | null): string {
  if (!bbox) return 'Unknown';
  return `${[0, 1, 2].map((i) => MM.format((bbox[i + 3] - bbox[i]) * 1000)).join(' × ')} mm`;
}

/**
 * A whole number with thousands separators.
 * @param n The number.
 */
export function formatCount(n: number): string {
  return INT.format(Math.round(n));
}

/**
 * Bytes as MB with one decimal, `12.3 MB`.
 * @param bytes The byte count.
 */
export function formatMb(bytes: number): string {
  return `${MM.format(bytes / 1e6)} MB`;
}

/**
 * A millimetre vector, `(0.0, −17.0, −79.0) mm`.
 * @param v Three numbers in millimetres.
 */
export function formatMmVector(v: readonly number[]): string {
  return `(${v.map((x) => MM.format(x).replace('-', '−')).join(', ')}) mm`;
}
