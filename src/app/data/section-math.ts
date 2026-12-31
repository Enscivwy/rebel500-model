import type { Bounds, Vec3 } from './types';

/**
 * The range of plane offsets along a normal that sweeps a box from one end to
 * the other: the box's eight corners projected onto the normal.
 * @param bounds The box, in metres.
 * @param normal A unit normal.
 * @returns The smallest and largest offset.
 */
export function offsetRange(bounds: Bounds, normal: Vec3): { readonly min: number; readonly max: number } {
  let min = Infinity;
  let max = -Infinity;
  for (const x of [bounds[0], bounds[3]]) {
    for (const y of [bounds[1], bounds[4]]) {
      for (const z of [bounds[2], bounds[5]]) {
        const offset = x * normal[0] + y * normal[1] + z * normal[2];
        min = Math.min(min, offset);
        max = Math.max(max, offset);
      }
    }
  }
  return { min, max };
}

/**
 * The offset of the plane through a point.
 * @param point A point on the plane.
 * @param normal The plane's unit normal.
 */
export function offsetThrough(point: Vec3, normal: Vec3): number {
  return point[0] * normal[0] + point[1] * normal[1] + point[2] * normal[2];
}

/**
 * Normalises a vector.
 * @param vector Any vector.
 * @returns The unit vector, or `null` for a zero-length vector.
 */
export function normalise(vector: Vec3): Vec3 | null {
  const length = Math.hypot(vector[0], vector[1], vector[2]);
  if (length < 1e-9) return null;
  return [vector[0] / length, vector[1] / length, vector[2] / length];
}
