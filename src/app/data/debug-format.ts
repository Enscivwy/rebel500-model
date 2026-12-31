/**
 * Turns a {@link DebugSnapshot} into the rows the debug stats window shows, as
 * plain text, so the window's components stay free of formatting logic and the
 * wording is unit-tested.
 */
import type { DebugSnapshot } from './debug-snapshot';
import { LONG_FRAME_MS } from './frame-stats';
import { formatCount, formatMb } from './format';

/** One label and value. `id` names the row for tests (`data-testid="stat-<id>"`). */
export interface StatRow {
  readonly id: string;
  readonly label: string;
  readonly value: string;
  /** Long text (GPU strings, extension lists): shown under its label across the window. */
  readonly wide?: boolean;
}

/** One titled group of rows. */
export interface StatGroup {
  readonly id: string;
  readonly title: string;
  readonly rows: readonly StatRow[];
}

const NA = 'n/a';

function ms(value: number | null, digits = 1): string {
  return value === null ? NA : `${value.toFixed(digits)} ms`;
}

function vec(v: readonly number[]): string {
  return `${v.map((x) => x.toFixed(3)).join(', ')} m`;
}

function ratio(a: number, b: number): string {
  return `${formatCount(a)} / ${formatCount(b)}`;
}

/** The frame group's rows. */
function frameRows(s: DebugSnapshot): StatRow[] {
  const f = s.frame;
  const idle = f.frames === 0;
  return [
    { id: 'fps', label: 'Frame rate', value: idle ? 'idle (draws on demand)' : f.fps > 0 ? `${f.fps.toFixed(1)} fps` : 'one frame' },
    {
      id: 'frame-time',
      label: 'Frame avg / p95 / max',
      value: idle || f.series.length === 0 ? NA : `${f.avgMs.toFixed(1)} / ${f.p95Ms.toFixed(1)} / ${f.maxMs.toFixed(1)} ms`,
    },
    { id: 'cpu', label: 'CPU per frame', value: idle ? NA : ms(f.cpuAvgMs, 2) },
    { id: 'long-frames', label: `Long frames (>${LONG_FRAME_MS} ms)`, value: formatCount(f.longFrames) },
    { id: 'frames', label: 'Frames in last 2 s', value: formatCount(f.frames) },
  ];
}

/** The renderer group's rows. */
function rendererRows(s: DebugSnapshot): StatRow[] {
  const r = s.renderer;
  if (!r) return [{ id: 'renderer', label: 'Renderer', value: 'starting' }];
  const supported = r.extensions.filter((e) => e.supported).map((e) => e.name);
  const missing = r.extensions.filter((e) => !e.supported).map((e) => e.name);
  return [
    { id: 'draw-calls', label: 'Draw calls', value: formatCount(r.drawCalls) },
    { id: 'triangles', label: 'Triangles', value: formatCount(r.triangles) },
    { id: 'points-lines', label: 'Points / lines', value: ratio(r.points, r.lines) },
    { id: 'gl-memory', label: 'Geometries / textures / programs', value: `${formatCount(r.geometries)} / ${formatCount(r.textures)} / ${formatCount(r.programs)}` },
    { id: 'pixel-ratio', label: 'Pixel ratio', value: String(Math.round(r.pixelRatio * 100) / 100) },
    { id: 'canvas', label: 'Canvas (CSS, buffer)', value: `${r.canvasCss[0]}×${r.canvasCss[1]}, ${r.canvasBuffer[0]}×${r.canvasBuffer[1]}` },
    { id: 'gl-version', wide: true, label: 'Context', value: r.glVersion },
    { id: 'gpu-vendor', wide: true, label: 'GPU vendor', value: r.gpuVendor },
    { id: 'gpu-renderer', wide: true, label: 'GPU renderer', value: r.gpuRenderer },
    { id: 'max-texture', label: 'Max texture size', value: formatCount(r.maxTextureSize) },
    { id: 'extensions', wide: true, label: 'Extensions', value: supported.length ? supported.join(', ') : 'none of the listed' },
    { id: 'extensions-missing', wide: true, label: 'Missing', value: missing.length ? missing.join(', ') : 'none' },
    { id: 'context-lost', label: 'Context lost', value: formatCount(r.contextLost) },
  ];
}

/** The memory group's rows. */
function memoryRows(s: DebugSnapshot): StatRow[] {
  const m = s.memory;
  const heap =
    m.heapUsedBytes === null || m.heapLimitBytes === null
      ? 'n/a (not reported by this browser)'
      : `${formatMb(m.heapUsedBytes)} of ${formatMb(m.heapLimitBytes)}`;
  return [
    { id: 'heap', label: 'JS heap', value: heap },
    { id: 'gpu-buffers', label: 'GPU buffers (estimate)', value: formatMb(m.gpuBufferBytes) },
  ];
}

/** The scene group's rows. */
function sceneRows(s: DebugSnapshot): StatRow[] {
  const c = s.scene;
  const failed = c.filesFailed ? `, ${formatCount(c.filesFailed)} failed` : '';
  const slow = c.slowestFiles.map((f, i) => ({ id: `slow-${i + 1}`, label: `Slowest ${i + 1}`, value: `${f.file} ${f.ms.toFixed(0)} ms` }));
  return [
    { id: 'files', label: 'Group files', value: `${ratio(c.filesDone, c.filesTotal)}${failed} (${formatCount(c.assemblies)} assemblies)` },
    { id: 'downloaded', label: 'Downloaded', value: formatMb(c.bytesDownloaded) },
    { id: 'load-time', label: 'Load time', value: c.loadMs === null ? NA : `${(c.loadMs / 1000).toFixed(2)} s` },
    ...slow,
    { id: 'batches', label: 'Batches', value: formatCount(c.batches) },
    { id: 'parts', label: 'Parts total / loaded', value: ratio(c.partsTotal, c.partsLoaded) },
    { id: 'parts-shown', label: 'Visible / hidden / isolated', value: `${formatCount(c.partsVisible)} / ${formatCount(c.partsHidden)} / ${formatCount(c.partsIsolated)}` },
    { id: 'scene-triangles', label: 'Triangles loaded / drawn', value: ratio(c.trianglesLoaded, c.trianglesRendered) },
    { id: 'mode', label: 'View mode', value: `${c.mode}${c.context ? ' + context' : ''}` },
    { id: 'explode', label: 'Explode', value: c.explode.toFixed(2) },
    { id: 'section', label: 'Section', value: c.section },
  ];
}

/** The picking group's rows. */
function pickingRows(s: DebugSnapshot): StatRow[] {
  const p = s.picking;
  return [
    { id: 'pick-pass', label: 'Last id pass / round trip', value: p.passMs === null ? NA : `${p.passMs.toFixed(2)} / ${ms(p.roundTripMs)}` },
    { id: 'picks', label: 'Picks', value: formatCount(p.picks) },
    { id: 'last-pick', label: 'Last picked', value: p.lastPicked ?? 'background' },
    { id: 'hovered', label: 'Hovered', value: p.hovered ?? 'none' },
    { id: 'pick-slots', label: 'Batch slots', value: ratio(p.batchSlots, p.batchSlotLimit) },
    { id: 'pick-instances', label: 'Largest batch', value: `${ratio(p.maxInstances, p.instanceLimit)} instances` },
    { id: 'line-slot', label: 'Flexible-line slot', value: `${p.lineSlot}: ${formatCount(p.lineMeshes)} meshes` },
  ];
}

/** The rig group's rows. */
function rigRows(s: DebugSnapshot): StatRow[] {
  const r = s.rig;
  if (!r.present) return [{ id: 'rig', label: 'Rig', value: 'none loaded' }];
  return [
    { id: 'steer', label: 'Steer', value: `${r.steerDeg.toFixed(1)}°` },
    { id: 'fork', label: 'Fork', value: `${r.forkMm.toFixed(1)} mm` },
    { id: 'tracks', label: 'Active tracks', value: ratio(r.activeTracks, r.tracks) },
    { id: 'movers', label: 'Rigid movers updated', value: formatCount(r.moversUpdated) },
    { id: 'flexible', label: 'Flexible lines morphing', value: ratio(r.flexibleMorphing, r.flexibleLoaded) },
    { id: 'rig-update', label: 'Pose update', value: ms(r.updateMs, 2) },
  ];
}

/** The camera group's rows. */
function cameraRows(s: DebugSnapshot): StatRow[] {
  const c = s.camera;
  if (!c) return [{ id: 'camera', label: 'Camera', value: 'starting' }];
  return [
    { id: 'cam-position', label: 'Position', value: vec(c.position) },
    { id: 'cam-target', label: 'Target', value: vec(c.target) },
    { id: 'cam-fov', label: 'Field of view', value: `${c.fov.toFixed(1)}°` },
    { id: 'cam-clip', label: 'Near / far', value: `${c.near.toPrecision(3)} / ${c.far.toPrecision(3)} m` },
    { id: 'cam-distance', label: 'Distance', value: `${c.distance.toFixed(3)} m` },
  ];
}

/**
 * Every group of the window, in order.
 * @param snapshot The latest snapshot.
 */
export function statGroups(snapshot: DebugSnapshot): StatGroup[] {
  return [
    { id: 'frame', title: 'Frame', rows: frameRows(snapshot) },
    { id: 'renderer', title: 'Renderer', rows: rendererRows(snapshot) },
    { id: 'memory', title: 'Memory', rows: memoryRows(snapshot) },
    { id: 'scene', title: 'Scene', rows: sceneRows(snapshot) },
    { id: 'picking', title: 'Picking', rows: pickingRows(snapshot) },
    { id: 'rig', title: 'Rig', rows: rigRows(snapshot) },
    { id: 'camera', title: 'Camera', rows: cameraRows(snapshot) },
  ];
}
