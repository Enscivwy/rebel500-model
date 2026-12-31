import { Service, signal } from '@angular/core';
import type { Object3D } from 'three';
import type { CameraState, Vec3 } from '../../data/types';
import { BatchedParts } from '../../scene/batched-parts';

/** A camera move asked of the scene. */
export type CameraRequest =
  | { readonly kind: 'pose'; readonly position: Vec3; readonly target: Vec3; readonly up?: Vec3; readonly fov?: number }
  | { readonly kind: 'box'; readonly box: readonly number[]; readonly direction?: Vec3 };

/** What the screenshot tool asks the canvas for. */
export type ScreenshotHandler = (scale: number) => Promise<Blob>;

/**
 * The bridge between the stores and the angular-three scene: the bike's
 * {@link BatchedParts}, the renderer's `invalidate`, camera requests and the
 * screenshot hook. Scene components register what they own here; the loader adds
 * geometry here; stores never touch three.js objects directly.
 */
@Service()
export class SceneRegistry {
  /** Every loaded part, batched by finish. */
  readonly parts = new BatchedParts();
  /**
   * Meshes drawn outside the batches that picking also reads, each carrying its
   * part id (see `partIdOf`): the rig's flexible lines, set once they load.
   */
  pickMeshes: readonly Object3D[] = [];
  private invalidateFn: () => void = () => undefined;
  private screenshotFn: ScreenshotHandler | null = null;
  private serial = 0;

  /** Bumped after geometry arrives, so draw states and poses are re-applied. */
  readonly geometryVersion = signal(0);
  /** The latest camera request, with a serial so equal requests still fire. */
  readonly cameraRequest = signal<{ readonly serial: number; readonly request: CameraRequest } | null>(null);
  /** The camera as the user left it, for the URL and bookmarks. */
  readonly cameraState = signal<CameraState | null>(null);
  /** Whether the WebGL canvas is up (screenshots need it). */
  readonly canvasReady = signal(false);

  /** Lets the canvas hand over its `invalidate`. */
  setInvalidate(fn: () => void): void {
    this.invalidateFn = fn;
  }

  /** Asks for a new frame (the canvas renders on demand). */
  invalidate(): void {
    this.invalidateFn();
  }

  /** Asks the camera rig to move. */
  requestCamera(request: CameraRequest): void {
    this.cameraRequest.set({ serial: ++this.serial, request });
  }

  /** Signals that geometry was added. */
  geometryAdded(): void {
    this.geometryVersion.update((v) => v + 1);
    this.invalidate();
  }

  /** Lets the canvas register how it takes a screenshot. */
  setScreenshotHandler(fn: ScreenshotHandler | null): void {
    this.screenshotFn = fn;
    this.canvasReady.set(fn !== null);
  }

  /**
   * Renders the view to a PNG.
   * @param scale 1 or 2 times the canvas size.
   * @throws Error when the canvas is not ready.
   */
  screenshot(scale: number): Promise<Blob> {
    if (!this.screenshotFn) return Promise.reject(new Error('The 3D view is not ready yet.'));
    return this.screenshotFn(scale);
  }
}
