import { statGroups } from './debug-format';
import type { DebugSnapshot } from './debug-snapshot';
import { IDLE_SUMMARY } from './frame-stats';

const SNAPSHOT: DebugSnapshot = {
  takenAt: '2026-12-31T12:00:00.000Z',
  model: 'test',
  frame: { frames: 61, fps: 62.5, avgMs: 16, p95Ms: 16.7, maxMs: 33.1, cpuAvgMs: 3.25, longFrames: 1, series: [16, 16.7, 33.1] },
  renderer: null,
  memory: { heapUsedBytes: null, heapLimitBytes: null, gpuBufferBytes: 42_600_000 },
  scene: {
    filesDone: 54,
    filesTotal: 54,
    filesFailed: 0,
    assemblies: 54,
    bytesDownloaded: 1_500_000,
    loadMs: 3210,
    slowestFiles: [{ file: 'a.glb', ms: 812.4, bytes: 1 }],
    batches: 37,
    partsTotal: 9002,
    partsLoaded: 9002,
    partsVisible: 9000,
    partsHidden: 2,
    partsIsolated: 0,
    trianglesLoaded: 8_100_000,
    trianglesRendered: 7_900_000,
    mode: 'xray',
    context: true,
    explode: 0.5,
    section: 'off',
  },
  picking: {
    passMs: null,
    roundTripMs: null,
    picks: 0,
    lastPicked: null,
    hovered: null,
    batchSlots: 37,
    batchSlotLimit: 4094,
    maxInstances: 1200,
    instanceLimit: 1048576,
    lineSlot: 4094,
    lineMeshes: 15,
  },
  rig: { present: false, steerDeg: 0, forkMm: 0, activeTracks: 0, tracks: 0, moversUpdated: 0, flexibleMorphing: 0, flexibleLoaded: 0, updateMs: null },
  camera: null,
};

function value(snapshot: DebugSnapshot, id: string): string | undefined {
  return statGroups(snapshot)
    .flatMap((g) => g.rows)
    .find((r) => r.id === id)?.value;
}

describe('statGroups', () => {
  it('lists the seven groups in order', () => {
    expect(statGroups(SNAPSHOT).map((g) => g.title)).toEqual(['Frame', 'Renderer', 'Memory', 'Scene', 'Picking', 'Rig', 'Camera']);
  });

  it('formats frame, scene and picking figures', () => {
    expect(value(SNAPSHOT, 'fps')).toBe('62.5 fps');
    expect(value(SNAPSHOT, 'frame-time')).toBe('16.0 / 16.7 / 33.1 ms');
    expect(value(SNAPSHOT, 'files')).toBe('54 / 54 (54 assemblies)');
    expect(value(SNAPSHOT, 'load-time')).toBe('3.21 s');
    expect(value(SNAPSHOT, 'slow-1')).toBe('a.glb 812 ms');
    expect(value(SNAPSHOT, 'mode')).toBe('xray + context');
    expect(value(SNAPSHOT, 'line-slot')).toBe('4094: 15 meshes');
    expect(value(SNAPSHOT, 'pick-pass')).toBe('n/a');
  });

  it('says what is missing instead of inventing it', () => {
    expect(value(SNAPSHOT, 'heap')).toBe('n/a (not reported by this browser)');
    expect(value(SNAPSHOT, 'renderer')).toBe('starting');
    expect(value(SNAPSHOT, 'rig')).toBe('none loaded');
    const idle = { ...SNAPSHOT, frame: IDLE_SUMMARY };
    expect(value(idle, 'fps')).toBe('idle (draws on demand)');
    expect(value(idle, 'frame-time')).toBe('n/a');
  });
});
