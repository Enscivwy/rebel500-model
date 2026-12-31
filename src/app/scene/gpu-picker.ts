import {
  DoubleSide,
  ShaderMaterial,
  WebGLRenderTarget,
  type BatchedMesh,
  type Object3D,
  type PerspectiveCamera,
  type Scene,
  type WebGLRenderer,
} from 'three';
import { MAX_INSTANCE_ID, MESH_SLOT, decodePickId, meshPickId, pickBatchBits, type PickId } from '../data/pick-id';
import { compilePass, drawPixel } from './pixel-pass';

/**
 * Writes each fragment's pick id (see `pick-id.ts`): for a batch, the batch's bits
 * from the `pickBatch` uniform plus the instance id three.js's batching chunk reads
 * for this draw; for a loose mesh (a posed flexible line), the whole id from
 * `pickBatch`. Positions go through the same batching, morph-target, projection and
 * depth chunks as the visible materials, and the same clipping planes, so what the
 * pick sees is what is on screen: a morphed mesh is picked in its blended shape,
 * with the influences three.js uploads for it on every draw.
 * @see https://github.com/mrdoob/three.js/blob/r187/src/renderers/shaders/ShaderChunk/batching_pars_vertex.glsl.js
 * @see https://github.com/mrdoob/three.js/blob/r187/src/renderers/shaders/ShaderChunk/morphtarget_vertex.glsl.js
 */
const VERTEX_SHADER = /* glsl */ `
  #include <common>
  #include <batching_pars_vertex>
  #include <morphtarget_pars_vertex>
  #include <logdepthbuf_pars_vertex>
  #include <clipping_planes_pars_vertex>
  uniform uint pickBatch;
  flat varying highp uint vPickId;
  void main() {
    #include <morphinstance_vertex>
    #include <batching_vertex>
    #include <begin_vertex>
    #include <morphtarget_vertex>
    #include <project_vertex>
    #include <logdepthbuf_vertex>
    #include <clipping_planes_vertex>
    #ifdef USE_BATCHING
      vPickId = pickBatch | uint(getIndirectIndex(gl_DrawID));
    #else
      vPickId = pickBatch;
    #endif
  }`;

const FRAGMENT_SHADER = /* glsl */ `
  #include <logdepthbuf_pars_fragment>
  #include <clipping_planes_pars_fragment>
  flat varying highp uint vPickId;
  void main() {
    #include <clipping_planes_fragment>
    #include <logdepthbuf_fragment>
    uvec4 bytes = (uvec4(vPickId) >> uvec4(24u, 16u, 8u, 0u)) & 255u;
    gl_FragColor = vec4(bytes) / 255.0;
  }`;

/**
 * Finds the part under a pixel on the GPU: draws instance ids for a 1×1 window
 * of the view, then reads the pixel back without blocking the main thread.
 *
 * The id pass reuses the scene through `scene.overrideMaterial`, so it draws the
 * same instances with the same visibility; see `drawPixel` for how the pass is
 * narrowed to one pixel and what it leaves stale. Every batch
 * material is made double-sided (see `BatchedParts`), so the pick material is too.
 * Loose meshes passed to {@link pick} read back as {@link MESH_SLOT} with their index
 * in that list; any other drawn object reads back as background.
 */
export class GpuPicker {
  /** CPU time spent issuing the last id pass, in milliseconds. */
  lastPassMs = 0;
  /**
   * Objects left out of the id pass, such as the selection overlay, which
   * redraws parts on top of their batches and would otherwise hide them.
   */
  excluded: readonly Object3D[] = [];

  private readonly material = new ShaderMaterial({
    name: 'PartPickId',
    uniforms: { pickBatch: { value: 0 } },
    vertexShader: VERTEX_SHADER,
    fragmentShader: FRAGMENT_SHADER,
    side: DoubleSide,
    // Honour the section plane, so a pick never lands on a part that is cut away.
    clipping: true,
  });
  private readonly target = new WebGLRenderTarget(1, 1);
  /** The `pickBatch` value of each batch of the model being picked. */
  private batchBits = new WeakMap<Object3D, number>();
  private slotsFor: readonly BatchedMesh[] | null = null;
  /** The whole pick id of each loose mesh of the current pick. */
  private meshIds = new WeakMap<Object3D, number>();

  /**
   * @param renderer The stage renderer.
   * @param scene The stage scene; its batches are drawn as ids.
   */
  constructor(
    private readonly renderer: WebGLRenderer,
    private readonly scene: Scene,
  ) {
    // Called per draw, before the program is bound: point the uniform at this batch.
    // uniformsNeedUpdate re-uploads it although the material does not change.
    // https://threejs.org/docs/#api/en/materials/ShaderMaterial.uniformsNeedUpdate
    this.material.onBeforeRender = (_renderer, _scene, _camera, _geometry, object) => {
      // Anything that is not one of the model's batches or loose meshes reads back as background.
      this.material.uniforms['pickBatch'].value = this.batchBits.get(object) ?? this.meshIds.get(object) ?? 0;
      this.material.uniformsNeedUpdate = true;
    };
  }

  /**
   * Draws the id pass for one CSS pixel of the view and reads it back.
   * Only one pick may be outstanding at a time.
   * @param camera The view camera, with its current clip planes.
   * @param batches The model's batches, in the order its pick ids use.
   * @param x Pixel column in CSS pixels from the canvas's left.
   * @param y Pixel row in CSS pixels from the canvas's top.
   * @param width Canvas width in CSS pixels.
   * @param height Canvas height in CSS pixels.
   * @param meshes Meshes drawn outside the batches that can be picked too, such as
   *   the rig's posed flexible lines; hidden ones are not drawn, so never picked.
   * @returns The id under the pixel, or `null` over the background. A loose mesh
   *   reads back as `{ batchIndex: MESH_SLOT, instanceId: <index in meshes> }`.
   * @throws RangeError when a batch holds more instances than a pick id carries,
   *   or there are so many batches that one would take the loose meshes' slot.
   * @throws Error when the read-back fails, such as after the context is lost.
   */
  async pick(
    camera: PerspectiveCamera,
    batches: readonly BatchedMesh[],
    x: number,
    y: number,
    width: number,
    height: number,
    meshes: readonly Object3D[] = [],
  ): Promise<PickId | null> {
    this.assignSlots(batches);
    const meshIds = new WeakMap<Object3D, number>();
    meshes.forEach((mesh, index) => meshIds.set(mesh, meshPickId(index)));
    this.meshIds = meshIds;
    const start = performance.now();
    this.drawIds(camera, batches, x, y, width, height);
    this.lastPassMs = performance.now() - start;
    const pixel = new Uint8Array(4);
    // Waits on a fence instead of stalling the pipeline like readPixels would.
    // https://threejs.org/docs/#api/en/renderers/WebGLRenderer.readRenderTargetPixelsAsync
    await this.renderer.readRenderTargetPixelsAsync(this.target, 0, 0, 1, 1, pixel);
    return decodePickId(pixel);
  }

  /**
   * Compiles the id shader ahead of the first pick (see `compilePass`).
   * @param batch Any batch of the model.
   * @param camera The view camera.
   */
  async compile(batch: BatchedMesh, camera: PerspectiveCamera): Promise<void> {
    await compilePass(this.renderer, this.scene, this.target, this.material, batch, camera);
  }

  /** Releases the id target and material. */
  dispose(): void {
    this.target.depthTexture?.dispose();
    this.target.dispose();
    this.material.dispose();
  }

  private assignSlots(batches: readonly BatchedMesh[]): void {
    if (batches === this.slotsFor) return;
    const bits = new WeakMap<Object3D, number>();
    batches.forEach((batch, index) => {
      if (index >= MESH_SLOT) {
        throw new RangeError(`Batch ${batch.name} would take pick slot ${index}, which is kept for loose meshes.`);
      }
      if (batch.maxInstanceCount > MAX_INSTANCE_ID + 1) {
        throw new RangeError(
          `Batch ${batch.name} has ${batch.maxInstanceCount} instances; a pick id carries ${MAX_INSTANCE_ID + 1}.`,
        );
      }
      bits.set(batch, pickBatchBits(index));
    });
    this.batchBits = bits;
    this.slotsFor = batches;
  }

  /** Renders the id pass into the 1×1 target. */
  private drawIds(
    camera: PerspectiveCamera,
    batches: readonly BatchedMesh[],
    x: number,
    y: number,
    width: number,
    height: number,
  ): void {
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
      clearColor: 0x000000,
      clearAlpha: 0,
    });
  }
}
