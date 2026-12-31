import type { Vec3 } from './types';

/** What a measurement measures. */
export type MeasureKind = 'distance' | 'angle';

/** Points each kind needs: two ends, or two ends and the vertex between them. */
export const POINTS_NEEDED: Readonly<Record<MeasureKind, number>> = { distance: 2, angle: 3 };

/** One finished measurement. */
export interface Measurement {
  /** Stable id, for lists and deletion. */
  readonly id: number;
  readonly kind: MeasureKind;
  /** Points in model space (metres): two for a distance; first end, vertex, second end for an angle. */
  readonly points: readonly Vec3[];
  /** Part under each point, or `null` when unknown. */
  readonly partIds: readonly (string | null)[];
}

const MM_PER_M = 1000;

/**
 * Distance between two points in millimetres.
 * @param a One point, in metres.
 * @param b The other, in metres.
 */
export function distanceMm(a: Vec3, b: Vec3): number {
  return Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) * MM_PER_M;
}

/**
 * The difference between two points along each axis, in millimetres.
 * @param a From.
 * @param b To.
 */
export function deltaMm(a: Vec3, b: Vec3): Vec3 {
  return [(b[0] - a[0]) * MM_PER_M, (b[1] - a[1]) * MM_PER_M, (b[2] - a[2]) * MM_PER_M];
}

/**
 * The angle at a vertex between the rays to two points, in degrees.
 * @param a End of the first ray.
 * @param vertex Where the rays meet.
 * @param c End of the second ray.
 * @returns 0 to 180, or `NaN` when either ray has no length.
 */
export function angleDeg(a: Vec3, vertex: Vec3, c: Vec3): number {
  const u = [a[0] - vertex[0], a[1] - vertex[1], a[2] - vertex[2]];
  const v = [c[0] - vertex[0], c[1] - vertex[1], c[2] - vertex[2]];
  const lengths = Math.hypot(u[0], u[1], u[2]) * Math.hypot(v[0], v[1], v[2]);
  if (lengths === 0) return Number.NaN;
  const cos = (u[0] * v[0] + u[1] * v[1] + u[2] * v[2]) / lengths;
  return (Math.acos(Math.min(1, Math.max(-1, cos))) * 180) / Math.PI;
}

const MM = new Intl.NumberFormat('en', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const DEG = new Intl.NumberFormat('en', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

/**
 * A measurement's value as shown: `123.4 mm` or `87.5°`.
 * @param measurement A finished measurement.
 */
export function formatMeasurement(measurement: Measurement): string {
  const [a, b, c] = measurement.points;
  if (measurement.kind === 'distance') return `${MM.format(distanceMm(a, b))} mm`;
  const angle = angleDeg(a, b, c);
  return Number.isNaN(angle) ? 'No angle' : `${DEG.format(angle)}°`;
}

/**
 * Where a measurement's label sits: the middle of a distance, the vertex of an angle.
 * @param measurement A finished measurement.
 */
export function labelAnchor(measurement: Measurement): Vec3 {
  const [a, b] = measurement.points;
  if (measurement.kind === 'angle') return b;
  return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
}
