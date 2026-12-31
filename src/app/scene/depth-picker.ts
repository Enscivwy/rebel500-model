import {
  DoubleSide,
  MeshDepthMaterial,
  RGBADepthPacking,
  Vector3,
  WebGLRenderTarget,
  type BatchedMesh,
  type Object3D,
  type PerspectiveCamera,
  type Scene,
  type WebGLRenderer,
} from 'three';
import { compilePass, drawPixel } from './pixel-pass';

/**
 * Weights that turn the four bytes of a packed depth back into a value in
 * 0 to 1, mirroring three.js's `unpackRGBAToDepth` for `RGBADepthPacking`.
 * @see https://github.com/mrdoob/three.js/blob/r187/src/renderers/shaders/ShaderChunk/packing.glsl.js
 */
const UNPACK_DOWNSCALE = 255 / 256;
const UNPACK_FACTORS = [UNPACK_DOWNSCALE, UNPACK_DOWNSCALE / 256, UNPACK_DOWNSCALE / 65536, 1 / 16777216] as const;

/**
 * Turns a packed depth pixel back into window depth.
 * @param pixel Four bytes, R to A, as read back.
 * @returns Depth from 0 (near plane) to 1 (far plane); 1 or more means nothing was drawn.
 */
export function unpackDepth(pixel: ArrayLike<number>): number {
  let depth = 0;
  for (let i = 0; i < 4; i++) depth += (pixel[i] / 255) * UNPACK_FACTORS[i];
  return depth;
}

/** Depths at or past this are the cleared background. */
const FAR_DEPTH = 0.999999;

/**
 * Finds the surface point under a pixel: draws packed depth for a 1×1 window of
 * the view (with the section plane applied), reads it back without blocking,
 * and unprojects it. This is the measurement tool's snap to the surface: the
 * point lies on the triangle under the pointer, at depth-buffer precision,
 * which the per-frame near and far refit keeps well under a millimetre.
 */
export class DepthPicker {
  /** Objects left out of the pass, such as the measurement markers. */
  excluded: readonly Object3D[] = [];

  private readonly material = new MeshDepthMaterial({ depthPacking: RGBADepthPacking, side: DoubleSide });
  private readonly target = new WebGLRenderTarget(1, 1);

  /**
   * @param renderer The stage renderer.
   * @param scene The stage scene.
   */
  constructor(
    private readonly renderer: WebGLRenderer,
    private readonly scene: Scene,
  ) {}

  /**
   * The model surface under a pixel.
   * @param camera The view camera, with its current clip planes.
   * @param batches The model's batches.
   * @param x Pixel column in CSS pixels.
   * @param y Pixel row in CSS pixels.
   * @param width Canvas width in CSS pixels.
   * @param height Canvas height in CSS pixels.
   * @returns The point in model space (metres), or `null` over the background.
   */
  async pick(
    camera: PerspectiveCamera,
    batches: readonly BatchedMesh[],
    x: number,
    y: number,
    width: number,
    height: number,
  ): Promise<Vector3 | null> {
    drawPixel({
      renderer: this.renderer,
      scene: this.scene,
      camera,
      target: this.target,
      material: this.material,
      batches,
      excluded: this.excluded,
      x,
      y,
      width,
      height,
      clearColor: 0xffffff,
      clearAlpha: 1,
    });
    // Capture the camera now: it may move while the read-back is in flight.
    const projectionInverse = camera.projectionMatrixInverse.clone();
    const world = camera.matrixWorld.clone();
    const pixel = new Uint8Array(4);
    await this.renderer.readRenderTargetPixelsAsync(this.target, 0, 0, 1, 1, pixel);
    const depth = unpackDepth(pixel);
    if (depth >= FAR_DEPTH) return null;
    const ndc = new Vector3(((x + 0.5) / width) * 2 - 1, -(((y + 0.5) / height) * 2 - 1), depth * 2 - 1);
    return ndc.applyMatrix4(projectionInverse).applyMatrix4(world);
  }

  /**
   * Compiles the depth shader ahead of the first pick (see `compilePass`).
   * @param batch Any batch of the model.
   * @param camera The view camera.
   */
  async compile(batch: BatchedMesh, camera: PerspectiveCamera): Promise<void> {
    await compilePass(this.renderer, this.scene, this.target, this.material, batch, camera);
  }

  /** Releases the target and material. */
  dispose(): void {
    this.target.dispose();
    this.material.dispose();
  }
}
