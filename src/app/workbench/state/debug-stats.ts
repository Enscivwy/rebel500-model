import { DestroyRef, Service, inject, signal, untracked } from '@angular/core';
import type { BufferGeometry, Camera, Mesh, Object3D, PerspectiveCamera, Scene, Vector3, WebGLRenderer } from 'three';
import {
  countActiveTracks,
  describeSection,
  slowest,
  type CameraSnapshot,
  type DebugSnapshot,
  type MemorySnapshot,
  type PickingSnapshot,
  type RendererSnapshot,
  type RigSnapshot,
  type SceneSnapshot,
} from '../../data/debug-snapshot';
import { FrameSampler } from '../../data/frame-stats';
import { MAX_BATCH_INDEX, MAX_INSTANCE_ID, MESH_SLOT } from '../../data/pick-id';
import type { Vec3 } from '../../data/types';
import { BikeLayout } from './bike-layout';
import { DisplayStore } from './display-store';
import { ExplodeStore } from './explode-store';
import { ModelData } from './model-data';
import { ModelLoader } from './model-loader';
import { RigStore } from './rig-store';
import { SceneRegistry } from './scene-registry';
import { SectionStore } from './section-store';
import { SelectionStore } from './selection-store';
import { VisibilityStore } from './visibility-store';

/** How often the window's figures update: 4 Hz, so the window does not distort the frame rate. */
export const SAMPLE_INTERVAL_MS = 250;

/** Extensions worth knowing about for this app (batched multi-draw, float targets, timers, compressed textures). */
export const KEY_EXTENSIONS = [
  'WEBGL_multi_draw',
  'EXT_color_buffer_float',
  'OES_texture_float_linear',
  'EXT_disjoint_timer_query_webgl2',
  'KHR_parallel_shader_compile',
  'EXT_texture_filter_anisotropic',
  'WEBGL_compressed_texture_s3tc',
  'WEBGL_compressed_texture_astc',
  'WEBGL_debug_renderer_info',
] as const;

/**
 * The parts of `renderer.info` the frame hooks use. With `autoReset` off, every
 * `render()` of a frame (the solid, paint and ghost passes) adds to the counters, and
 * the hooks reset them once per frame.
 * @see https://threejs.org/docs/#api/en/renderers/WebGLRenderer.info
 */
export interface RenderInfoLike {
  autoReset: boolean;
  readonly render: { readonly calls: number; readonly triangles: number; readonly points: number; readonly lines: number };
  reset(): void;
}

/** What the 3D view hands over so the sampler can read the renderer and camera. */
export interface DebugStage {
  readonly gl: WebGLRenderer;
  readonly scene: Scene;
  /** The current camera (read each sample: the default camera can be replaced). */
  camera(): Camera;
  /** The orbit target, or `null` before the controls are up. */
  target(): Vector3 | null;
  /** The canvas size in CSS pixels. */
  cssSize(): readonly [number, number];
}

/** Masked and unmasked GPU strings and limits, read once per context. */
interface GpuInfo {
  readonly glVersion: string;
  readonly vendor: string;
  readonly renderer: string;
  readonly maxTextureSize: number;
  readonly extensions: readonly { readonly name: string; readonly supported: boolean }[];
}

/** `performance.memory`: Chromium only, and not in any standard. */
interface HeapMemory {
  readonly usedJSHeapSize: number;
  readonly jsHeapSizeLimit: number;
}

/**
 * Measures the workbench for the debug stats window.
 *
 * Costs nothing while the window is closed: the scene's frame hooks return at once,
 * and the instrumentation calls ({@link recordPick}, {@link recordPose}) only store
 * a few numbers. While open ({@link start}), the hooks time each frame and sum the
 * renderer's counters over all of its passes, and a 4 Hz timer turns everything into
 * one {@link DebugSnapshot}.
 *
 * @example
 * const stats = inject(DebugStats);
 * stats.start();
 * effect(() => console.log(stats.snapshot()?.frame.fps));
 */
@Service()
export class DebugStats {
  private readonly display = inject(DisplayStore);
  private readonly data = inject(ModelData);
  private readonly loader = inject(ModelLoader);
  private readonly registry = inject(SceneRegistry);
  private readonly visibility = inject(VisibilityStore);
  private readonly selection = inject(SelectionStore);
  private readonly explode = inject(ExplodeStore);
  private readonly section = inject(SectionStore);
  private readonly rig = inject(RigStore);
  private readonly layout = inject(BikeLayout);

  private readonly frames = new FrameSampler();
  private stage: DebugStage | null = null;
  private gpu: GpuInfo | null = null;
  private timer: ReturnType<typeof setInterval> | undefined;
  private frameStart = Number.NaN;
  private lastRender = { calls: 0, triangles: 0, points: 0, lines: 0 };
  private contextLost = 0;
  private pick: { passMs: number; roundTripMs: number; partId: string | null; count: number } | null = null;
  private pose: { ms: number; movers: number } | null = null;
  private trianglesCache = { version: -1, partsLoaded: 0, triangles: 0 };

  /** Whether the window is open and frames are being measured. */
  active = false;

  /** The latest snapshot; `null` while closed. */
  readonly snapshot = signal<DebugSnapshot | null>(null);

  constructor() {
    inject(DestroyRef).onDestroy(() => this.stop());
  }

  /** Starts measuring: per-frame timing, summed renderer counters and 4 Hz snapshots. */
  start(): void {
    if (this.active) return;
    this.active = true;
    this.frames.clear();
    if (this.stage) this.stage.gl.info.autoReset = false;
    this.sample();
    this.timer = setInterval(() => this.sample(), SAMPLE_INTERVAL_MS);
  }

  /** Stops measuring and gives the renderer back its own counter resets. */
  stop(): void {
    if (!this.active) return;
    this.active = false;
    clearInterval(this.timer);
    this.timer = undefined;
    if (this.stage) this.stage.gl.info.autoReset = true;
    this.snapshot.set(null);
  }

  /**
   * Connects the 3D view. Counts lost contexts from now on.
   * @param stage The renderer, scene, camera and size.
   * @returns Disconnects again.
   */
  attach(stage: DebugStage): () => void {
    this.stage = stage;
    this.gpu = null;
    if (this.active) stage.gl.info.autoReset = false;
    const element = stage.gl.domElement;
    const onLost = (): void => {
      this.contextLost += 1;
    };
    const onRestored = (): void => {
      this.gpu = null;
    };
    element.addEventListener('webglcontextlost', onLost);
    element.addEventListener('webglcontextrestored', onRestored);
    return () => {
      element.removeEventListener('webglcontextlost', onLost);
      element.removeEventListener('webglcontextrestored', onRestored);
      stage.gl.info.autoReset = true;
      if (this.stage === stage) this.stage = null;
    };
  }

  /**
   * Frame hook, before anything renders: starts the frame's clock and zeroes the
   * counters, so the end hook reads this frame's passes only (picks and screenshots
   * drawn between frames are left out).
   * @param info The renderer's `info`.
   * @param now `performance.now()`.
   */
  frameBegin(info: RenderInfoLike, now: number): void {
    if (!this.active) return;
    this.frameStart = now;
    info.reset();
  }

  /**
   * Frame hook, after the last pass has rendered: records the frame's time and its
   * draw counters.
   * @param info The renderer's `info`.
   * @param now `performance.now()`.
   */
  frameEnd(info: RenderInfoLike, now: number): void {
    if (!this.active || Number.isNaN(this.frameStart)) return;
    this.frames.record(this.frameStart, now - this.frameStart);
    const { calls, triangles, points, lines } = info.render;
    this.lastRender = { calls, triangles, points, lines };
    this.frameStart = Number.NaN;
  }

  /**
   * Notes a finished pick.
   * @param passMs CPU time issuing the id pass.
   * @param roundTripMs Time from the request to the pixel read back.
   * @param partId What it found.
   */
  recordPick(passMs: number, roundTripMs: number, partId: string | null): void {
    this.pick = { passMs, roundTripMs, partId, count: (this.pick?.count ?? 0) + 1 };
  }

  /**
   * Notes a pose update of the batched parts.
   * @param ms How long it took.
   * @param movers How many parts it placed away from their installed position.
   */
  recordPose(ms: number, movers: number): void {
    this.pose = { ms, movers };
  }

  /** Builds the snapshot now (the timer calls this four times a second). */
  sample(): void {
    if (!this.active) return;
    this.snapshot.set(untracked(() => this.build(performance.now())));
  }

  /** Everything the window shows, as plain data. */
  private build(now: number): DebugSnapshot {
    const model = this.data.catalog()?.model;
    return {
      takenAt: new Date().toISOString(),
      model: model ? `${model.label} (${model.code}) ${model.revision}, ${model.source}` : 'not loaded',
      frame: this.frames.summarise(now),
      renderer: this.rendererSnapshot(),
      memory: this.memorySnapshot(),
      scene: this.sceneSnapshot(),
      picking: this.pickingSnapshot(),
      rig: this.rigSnapshot(),
      camera: this.cameraSnapshot(),
    };
  }

  private rendererSnapshot(): RendererSnapshot | null {
    const stage = this.stage;
    if (!stage) return null;
    const gl = stage.gl;
    const gpu = (this.gpu ??= readGpuInfo(gl));
    const css = stage.cssSize();
    return {
      drawCalls: this.lastRender.calls,
      triangles: this.lastRender.triangles,
      points: this.lastRender.points,
      lines: this.lastRender.lines,
      geometries: gl.info.memory.geometries,
      textures: gl.info.memory.textures,
      programs: gl.info.programs?.length ?? 0,
      pixelRatio: gl.getPixelRatio(),
      canvasCss: [Math.round(css[0]), Math.round(css[1])],
      canvasBuffer: [gl.domElement.width, gl.domElement.height],
      glVersion: gpu.glVersion,
      gpuVendor: gpu.vendor,
      gpuRenderer: gpu.renderer,
      maxTextureSize: gpu.maxTextureSize,
      extensions: gpu.extensions,
      contextLost: this.contextLost,
    };
  }

  private memorySnapshot(): MemorySnapshot {
    const heap = (performance as Performance & { memory?: HeapMemory }).memory;
    return {
      heapUsedBytes: heap?.usedJSHeapSize ?? null,
      heapLimitBytes: heap?.jsHeapSizeLimit ?? null,
      gpuBufferBytes: this.stage ? geometryBytes(this.stage.scene) : 0,
    };
  }

  private sceneSnapshot(): SceneSnapshot {
    const catalog = this.data.catalog();
    const progress = this.loader.progress();
    const timings = this.loader.timings();
    const partsTotal = catalog?.parts.length ?? 0;
    const visible = this.visibility.shownCount();
    const loaded = this.loadedTriangles();
    return {
      filesDone: progress.filesDone,
      filesTotal: progress.filesTotal,
      filesFailed: progress.failed.length,
      assemblies: catalog?.assemblies.length ?? 0,
      bytesDownloaded: progress.bytesDone,
      loadMs: timings.totalMs,
      slowestFiles: slowest(timings.files.map((f) => ({ ...f, file: f.file.slice(f.file.lastIndexOf('/') + 1) }))),
      batches: this.registry.parts.batches.length,
      partsTotal,
      partsLoaded: loaded.partsLoaded,
      partsVisible: visible,
      partsHidden: partsTotal - visible,
      partsIsolated: this.visibility.state().isolated?.length ?? 0,
      trianglesLoaded: loaded.triangles,
      trianglesRendered: this.lastRender.triangles,
      mode: this.display.mode(),
      context: this.display.context(),
      explode: this.explode.factor(),
      section: describeSection(this.section.state()),
    };
  }

  private pickingSnapshot(): PickingSnapshot {
    const batches = this.registry.parts.batches;
    return {
      passMs: this.pick?.passMs ?? null,
      roundTripMs: this.pick?.roundTripMs ?? null,
      picks: this.pick?.count ?? 0,
      lastPicked: this.pick?.partId ?? null,
      hovered: this.selection.hovered(),
      batchSlots: batches.length,
      batchSlotLimit: MAX_BATCH_INDEX,
      maxInstances: batches.reduce((n, b) => Math.max(n, b.instanceCount), 0),
      instanceLimit: MAX_INSTANCE_ID + 1,
      lineSlot: MESH_SLOT,
      lineMeshes: this.registry.pickMeshes.length,
    };
  }

  private rigSnapshot(): RigSnapshot {
    const rig = this.data.rig();
    const lines = this.registry.pickMeshes;
    return {
      present: rig !== null,
      steerDeg: this.rig.steer(),
      forkMm: this.rig.fork(),
      activeTracks: rig ? countActiveTracks(this.layout.rigDeltas().keys(), rig.partTrack) : 0,
      tracks: rig?.tracks.length ?? 0,
      moversUpdated: this.pose?.movers ?? 0,
      flexibleMorphing: lines.filter((line) => shownInScene(line) && hasInfluence(line)).length,
      flexibleLoaded: lines.length,
      updateMs: this.pose?.ms ?? null,
    };
  }

  private cameraSnapshot(): CameraSnapshot | null {
    const stage = this.stage;
    if (!stage) return null;
    const camera = stage.camera() as PerspectiveCamera;
    const target = stage.target();
    const position = camera.position.toArray() as unknown as Vec3;
    return {
      position,
      target: target ? (target.toArray() as unknown as Vec3) : [0, 0, 0],
      fov: camera.fov,
      near: camera.near,
      far: camera.far,
      distance: target ? camera.position.distanceTo(target) : 0,
    };
  }

  /** Loaded parts and their catalogue triangles, recounted only when geometry arrives. */
  private loadedTriangles(): { partsLoaded: number; triangles: number } {
    const parts = this.registry.parts;
    if (this.trianglesCache.version !== parts.version) {
      let partsLoaded = 0;
      let triangles = 0;
      for (const part of this.data.catalog()?.parts ?? []) {
        if (!parts.has(part.id)) continue;
        partsLoaded += 1;
        triangles += part.triangles;
      }
      this.trianglesCache = { version: parts.version, partsLoaded, triangles };
    }
    return this.trianglesCache;
  }
}

/** Reads the GPU strings, limits and extension support of a renderer's context. */
function readGpuInfo(gl: WebGLRenderer): GpuInfo {
  const context = gl.getContext();
  const supported = new Set(context.getSupportedExtensions() ?? []);
  // Unmasked strings need this extension; Firefox has them in RENDERER directly and deprecates it.
  // https://developer.mozilla.org/en-US/docs/Web/API/WEBGL_debug_renderer_info
  const debugInfo = supported.has('WEBGL_debug_renderer_info') ? context.getExtension('WEBGL_debug_renderer_info') : null;
  const text = (value: unknown): string => (typeof value === 'string' && value ? value : 'n/a');
  return {
    glVersion: text(context.getParameter(context.VERSION)),
    vendor: text(context.getParameter(debugInfo ? debugInfo.UNMASKED_VENDOR_WEBGL : context.VENDOR)),
    renderer: text(context.getParameter(debugInfo ? debugInfo.UNMASKED_RENDERER_WEBGL : context.RENDERER)),
    maxTextureSize: gl.capabilities.maxTextureSize,
    extensions: KEY_EXTENSIONS.map((name) => ({ name, supported: supported.has(name) })),
  };
}

/**
 * Bytes of every geometry's attributes, morph attributes and index in the scene,
 * each geometry counted once: an estimate of what the GPU buffers hold.
 */
export function geometryBytes(root: Object3D): number {
  const seen = new Set<BufferGeometry>();
  let bytes = 0;
  root.traverse((object) => {
    const geometry = (object as Partial<Mesh>).geometry;
    if (!geometry || seen.has(geometry)) return;
    seen.add(geometry);
    for (const attribute of Object.values(geometry.attributes)) bytes += attribute.array.byteLength;
    for (const list of Object.values(geometry.morphAttributes)) for (const attribute of list) bytes += attribute.array.byteLength;
    bytes += geometry.index?.array.byteLength ?? 0;
  });
  return bytes;
}

/** Whether an object and all of its ancestors are visible. */
function shownInScene(object: Object3D): boolean {
  for (let node: Object3D | null = object; node; node = node.parent) if (!node.visible) return false;
  return true;
}

/** Whether a mesh has a non-zero morph influence. */
function hasInfluence(object: Object3D): boolean {
  return (object as Partial<Mesh>).morphTargetInfluences?.some((v) => v !== 0) ?? false;
}
