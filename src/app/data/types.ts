/**
 * Value types shared by the stores, the URL codec and the scene. Everything here is
 * immutable data: stores replace values, never mutate them.
 */

/** A point or direction: metres, glTF Y-up (car frame unless a model frame is named). */
export type Vec3 = readonly [number, number, number];

/** Where the camera is and what it looks at, in the car frame. */
export interface CameraState {
  readonly position: Vec3;
  readonly target: Vec3;
  /** Vertical field of view in degrees. */
  readonly fov: number;
}

/**
 * Which parts are shown, on top of what the active view contains. A part is shown
 * when it is in `isolated` (or nothing is isolated), its group is not hidden and it is
 * not hidden itself.
 */
export interface VisibilityState {
  /** Part ids that are the only ones shown, or `null` when nothing is isolated. */
  readonly isolated: readonly string[] | null;
  /** Group keys (system names) whose parts are all hidden. */
  readonly hiddenGroups: readonly string[];
  /** Part ids hidden one by one. */
  readonly hiddenParts: readonly string[];
}

/** Every part shown. */
export const ALL_VISIBLE: VisibilityState = { isolated: null, hiddenGroups: [], hiddenParts: [] };

/** An axis-aligned box, metres: [minX, minY, minZ, maxX, maxY, maxZ]. */
export type Bounds = readonly [number, number, number, number, number, number];

/** Which axis a section plane is normal to. */
export type SectionAxis = 'x' | 'y' | 'z';

/** A section plane. */
export interface SectionState {
  readonly axis: SectionAxis;
  /** Unit normal of the plane; for x, y and z the matching axis. */
  readonly normal: Vec3;
  /** Signed distance of the plane from the origin along `normal`, in metres. */
  readonly offset: number;
  /** Whether the kept side is swapped. */
  readonly flipped: boolean;
}

/** How parts are drawn. */
export type DisplayMode = 'shaded' | 'xray' | 'wireframe';
