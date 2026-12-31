/**
 * Whole-bike explode: every group moves along the line from the bike's centre
 * to its own centre, by an eased fraction of that distance.
 */
import type { Bounds, Vec3 } from './types';

/**
 * How far a group moves at full explode, as a multiple of its distance from
 * the bike's centre. 1 doubles every group's distance from the centre.
 */
export const EXPLODE_SPREAD = 1;

/**
 * Cubic ease in and out on 0–1; values outside are clamped.
 * @param t Linear progress.
 */
export function easeInOutCubic(t: number): number {
  const x = Math.min(1, Math.max(0, t));
  return x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2;
}

/**
 * The centre of a box.
 * @param box Bounds in metres.
 */
export function boundsCentre(box: Bounds): Vec3 {
  return [(box[0] + box[3]) / 2, (box[1] + box[4]) / 2, (box[2] + box[5]) / 2];
}

/**
 * The offset of every group for a whole-bike explode.
 * @param groups Each group's key (slug) and bounds.
 * @param bikeBounds Bounds of the whole bike.
 * @param factor Slider position, 0 (installed) to 1 (fully exploded); eased.
 * @returns Offsets in metres by group key; empty when the factor is 0.
 */
export function groupExplodeOffsets(
  groups: readonly { readonly key: string; readonly bounds: Bounds }[],
  bikeBounds: Bounds,
  factor: number,
): Map<string, Vec3> {
  const out = new Map<string, Vec3>();
  const amount = easeInOutCubic(factor) * EXPLODE_SPREAD;
  if (amount === 0) return out;
  const centre = boundsCentre(bikeBounds);
  for (const { key, bounds } of groups) {
    const own = boundsCentre(bounds);
    out.set(key, [(own[0] - centre[0]) * amount, (own[1] - centre[1]) * amount, (own[2] - centre[2]) * amount]);
  }
  return out;
}
