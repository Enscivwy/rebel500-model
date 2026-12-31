import {
  Color,
  type BatchedMesh,
  type Material,
  type Object3D,
  type PerspectiveCamera,
  type Scene,
  type WebGLRenderTarget,
  type WebGLRenderer,
} from 'three';

/** What a one-pixel pass draws, and with what. */
export interface PixelPassOptions {
  readonly renderer: WebGLRenderer;
  readonly scene: Scene;
  readonly camera: PerspectiveCamera;
  /** A 1×1 target to draw into. */
  readonly target: WebGLRenderTarget;
  /** Material every object is drawn with (`scene.overrideMaterial`). */
  readonly material: Material;
  /** The model's batches; they cull per instance for the pass. */
  readonly batches: readonly BatchedMesh[];
  /** Objects left out of the pass, such as overlays and markers. */
  readonly excluded: readonly Object3D[];
  /** The pixel, in CSS pixels from the canvas's top left. */
  readonly x: number;
  readonly y: number;
  /** The canvas size in CSS pixels. */
  readonly width: number;
  readonly height: number;
  /** Colour the target is cleared to, read back where nothing is drawn. */
  readonly clearColor: number;
  readonly clearAlpha: number;
}

const savedClearColor = new Color();

/**
 * Draws the scene for one pixel of the view into a 1×1 target, then restores
 * everything it changed.
 *
 * A view offset narrows the projection to that pixel, so only what is under it
 * is rasterised; per-instance frustum culling is forced on for the pass, so the
 * batches only draw the instances near it. That rewrites the batches' draw
 * lists, which the caller must treat as stale (see `CullingSwitch.invalidate`).
 * The view offset changes only the x and y rows of the projection, so depth
 * values match the full view's.
 * @see https://threejs.org/docs/#api/en/cameras/PerspectiveCamera.setViewOffset
 */
export function drawPixel(options: PixelPassOptions): void {
  const { renderer, scene, camera, batches, excluded } = options;
  const background = scene.background;
  const overrideMaterial = scene.overrideMaterial;
  const previousTarget = renderer.getRenderTarget();
  renderer.getClearColor(savedClearColor);
  const clearAlpha = renderer.getClearAlpha();
  const culling = batches.map((batch) => batch.perObjectFrustumCulled);
  const excludedVisible = excluded.map((object) => object.visible);

  camera.setViewOffset(options.width, options.height, options.x, options.y, 1, 1);
  scene.overrideMaterial = options.material;
  scene.background = null;
  renderer.setClearColor(options.clearColor, options.clearAlpha);
  renderer.setRenderTarget(options.target);
  for (const batch of batches) batch.perObjectFrustumCulled = true;
  for (const object of excluded) object.visible = false;
  try {
    renderer.render(scene, camera);
  } finally {
    excluded.forEach((object, index) => (object.visible = excludedVisible[index]));
    batches.forEach((batch, index) => (batch.perObjectFrustumCulled = culling[index]));
    renderer.setRenderTarget(previousTarget);
    renderer.setClearColor(savedClearColor, clearAlpha);
    scene.background = background;
    scene.overrideMaterial = overrideMaterial;
    camera.clearViewOffset();
  }
}

/**
 * Compiles a pass material's shader ahead of its first pass, without drawing.
 * The program depends on the object (batching defines), the target and the
 * renderer's clipping planes, so it is compiled against one batch wearing the
 * material, with the pass's target bound. Every batch shares that program.
 * @param renderer The stage renderer.
 * @param scene The stage scene.
 * @param target The pass's target.
 * @param material The pass material.
 * @param batch Any batch of the model.
 * @param camera The view camera.
 * @see https://threejs.org/docs/#api/en/renderers/WebGLRenderer.compileAsync
 */
export async function compilePass(
  renderer: WebGLRenderer,
  scene: Scene,
  target: WebGLRenderTarget,
  material: Material,
  batch: BatchedMesh,
  camera: PerspectiveCamera,
): Promise<void> {
  const original = batch.material;
  const previousTarget = renderer.getRenderTarget();
  batch.material = material;
  renderer.setRenderTarget(target);
  let ready: Promise<unknown>;
  try {
    // compileAsync creates the program synchronously, then only waits for it.
    ready = renderer.compileAsync(batch, camera, scene);
  } finally {
    batch.material = original;
    renderer.setRenderTarget(previousTarget);
  }
  await ready;
}
