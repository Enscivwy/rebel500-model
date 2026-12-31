/**
 * The debug stats window's data: one plain, JSON-ready snapshot of the workbench,
 * taken a few times a second by `DebugStats`, and the pure helpers that fill it.
 * "Copy JSON" copies exactly this object.
 */
import type { FrameSummary } from './frame-stats';
import type { DisplayMode, Vec3 } from './types';

/** Draw figures of the last drawn frame, summed over every pass of that frame. */
export interface RendererSnapshot {
  readonly drawCalls: number;
  readonly triangles: number;
  readonly points: number;
  readonly lines: number;
  /** Geometries, textures and shader programs the renderer holds. */
  readonly geometries: number;
  readonly textures: number;
  readonly programs: number;
  readonly pixelRatio: number;
  /** Canvas size in CSS pixels, and its drawing buffer in device pixels. */
  readonly canvasCss: readonly [number, number];
  readonly canvasBuffer: readonly [number, number];
  readonly glVersion: string;
  /** Unmasked GPU vendor and renderer when the browser exposes them, else the masked ones. */
  readonly gpuVendor: string;
  readonly gpuRenderer: string;
  readonly maxTextureSize: number;
  /** Extensions that matter to this app, and whether the context supports each. */
  readonly extensions: readonly { readonly name: string; readonly supported: boolean }[];
  readonly contextLost: number;
}

/** Memory figures. `null` where the browser does not report them. */
export interface MemorySnapshot {
  readonly heapUsedBytes: number | null;
  readonly heapLimitBytes: number | null;
  /** Bytes of every geometry attribute (and index) in the scene: an estimate of GPU buffers. */
  readonly gpuBufferBytes: number;
}

/** One group file's load. */
export interface FileTiming {
  readonly file: string;
  readonly ms: number;
  readonly bytes: number;
}

/** What is loaded and how it is shown. */
export interface SceneSnapshot {
  readonly filesDone: number;
  readonly filesTotal: number;
  readonly filesFailed: number;
  readonly assemblies: number;
  readonly bytesDownloaded: number;
  /** From the first request to the last file parsed; `null` until a file has finished. */
  readonly loadMs: number | null;
  readonly slowestFiles: readonly FileTiming[];
  readonly batches: number;
  readonly partsTotal: number;
  readonly partsLoaded: number;
  readonly partsVisible: number;
  readonly partsHidden: number;
  /** Parts in the isolation, or 0 when nothing is isolated. */
  readonly partsIsolated: number;
  /** Triangles of the loaded parts (catalogue figures), against those drawn last frame. */
  readonly trianglesLoaded: number;
  readonly trianglesRendered: number;
  readonly mode: DisplayMode;
  readonly context: boolean;
  readonly explode: number;
  /** `off`, or axis, offset in mm and whether flipped, such as `z 12.0 mm flipped`. */
  readonly section: string;
}

/** GPU picking. */
export interface PickingSnapshot {
  /** CPU time to issue the last id pass, ms; `null` before the first pick. */
  readonly passMs: number | null;
  /** Time from asking to reading the pixel back, ms. */
  readonly roundTripMs: number | null;
  readonly picks: number;
  readonly lastPicked: string | null;
  readonly hovered: string | null;
  /** Batch slots in use, out of those a pick id can carry below the reserved slot. */
  readonly batchSlots: number;
  readonly batchSlotLimit: number;
  /** Largest instance count of one batch, out of what a pick id carries. */
  readonly maxInstances: number;
  readonly instanceLimit: number;
  /** The slot kept for loose meshes (the posed flexible lines) and how many it holds. */
  readonly lineSlot: number;
  readonly lineMeshes: number;
}

/** The front-end rig. */
export interface RigSnapshot {
  readonly present: boolean;
  readonly steerDeg: number;
  readonly forkMm: number;
  /** Tracks away from identity at this pose, out of all tracks. */
  readonly activeTracks: number;
  readonly tracks: number;
  /** Rigid parts the last pose update moved (rig and explode). */
  readonly moversUpdated: number;
  /** Flexible lines drawn with a non-zero morph influence, out of those loaded. */
  readonly flexibleMorphing: number;
  readonly flexibleLoaded: number;
  /** Time of the last pose update (rig deltas, explode offsets, instance matrices), ms. */
  readonly updateMs: number | null;
}

/** The view camera. */
export interface CameraSnapshot {
  readonly position: Vec3;
  readonly target: Vec3;
  readonly fov: number;
  readonly near: number;
  readonly far: number;
  readonly distance: number;
}

/** Everything the window shows. */
export interface DebugSnapshot {
  /** ISO time the snapshot was taken. */
  readonly takenAt: string;
  readonly model: string;
  readonly frame: FrameSummary;
  /** `null` until the 3D view is up. */
  readonly renderer: RendererSnapshot | null;
  readonly memory: MemorySnapshot;
  readonly scene: SceneSnapshot;
  readonly picking: PickingSnapshot;
  readonly rig: RigSnapshot;
  readonly camera: CameraSnapshot | null;
}

/**
 * The slowest loads, slowest first.
 * @param timings Every finished file.
 * @param count How many to keep.
 */
export function slowest(timings: readonly FileTiming[], count = 3): FileTiming[] {
  return [...timings].sort((a, b) => b.ms - a.ms).slice(0, count);
}

/**
 * The section plane in a few words.
 * @param section The plane, or `null` when off.
 */
export function describeSection(section: { readonly axis: string; readonly offset: number; readonly flipped: boolean } | null): string {
  if (!section) return 'off';
  return `${section.axis} ${(section.offset * 1000).toFixed(1)} mm${section.flipped ? ' flipped' : ''}`;
}

/**
 * Counts the rig tracks a pose moves: the distinct tracks of the parts with a delta.
 * @param movedParts Part ids with a non-identity delta.
 * @param partTrack Part id -> track index.
 */
export function countActiveTracks(movedParts: Iterable<string>, partTrack: ReadonlyMap<string, number>): number {
  const tracks = new Set<number>();
  for (const id of movedParts) {
    const track = partTrack.get(id);
    if (track !== undefined) tracks.add(track);
  }
  return tracks.size;
}
