/** Near and far clip distances for a perspective camera, in model units (metres). */
export interface ClipPlanes {
  readonly near: number;
  readonly far: number;
}

/**
 * Slack added around the model's bounding sphere, as a fraction of its radius,
 * so faces on the sphere itself are never clipped by rounding.
 */
const SPHERE_MARGIN = 0.02;

/**
 * Smallest near distance, in metres. Below a millimetre nothing in a motorcycle
 * model is worth resolving, and a tiny near plane only wastes depth precision.
 */
export const MIN_NEAR = 0.001;

/**
 * Largest far / near ratio used when the camera is inside the model's bounding
 * sphere. With the canvas's 24-bit depth buffer, 10^4 keeps millimetre-scale
 * gaps resolved a few metres from the lens.
 */
export const MAX_DEPTH_RATIO = 1e4;

/**
 * Fits the clip planes as tightly as possible around a bounding sphere, so the
 * depth buffer spends its precision only where there is geometry. Recompute it
 * whenever the camera or the model moves.
 *
 * - Camera outside the sphere: near sits just in front of the sphere and far just
 *   behind it; this is the largest near plane that clips nothing.
 * - Camera inside the sphere: anything may be right in front of the lens, so near
 *   drops to `far / MAX_DEPTH_RATIO` (never below {@link MIN_NEAR}).
 *
 * @param distanceToCenter Distance from the camera to the sphere's centre.
 * @param radius The sphere's radius; must be positive.
 * @returns Near and far distances, with `0 < near < far`.
 * @throws RangeError when the radius is not a positive finite number or the
 *   distance is negative or not finite.
 * @example
 * const { near, far } = fitClipPlanes(camera.position.distanceTo(sphere.center), sphere.radius);
 */
export function fitClipPlanes(distanceToCenter: number, radius: number): ClipPlanes {
  if (!Number.isFinite(radius) || radius <= 0)
    throw new RangeError(`Bounding radius must be positive, got ${radius}.`);
  if (!Number.isFinite(distanceToCenter) || distanceToCenter < 0) {
    throw new RangeError(`Camera distance must be zero or more, got ${distanceToCenter}.`);
  }
  const padded = radius * (1 + SPHERE_MARGIN);
  const far = distanceToCenter + padded;
  const gap = distanceToCenter - padded;
  // The minimum yields to far / 2 for a sub-millimetre model, so near stays in front of far.
  const near = Math.max(gap, far / MAX_DEPTH_RATIO, Math.min(MIN_NEAR, far / 2));
  return { near, far };
}
