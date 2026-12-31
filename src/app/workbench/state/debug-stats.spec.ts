import { TestBed } from '@angular/core/testing';
import { DebugStats, SAMPLE_INTERVAL_MS, type RenderInfoLike } from './debug-stats';

/** A stand-in for `renderer.info`: counts draw calls until reset. */
function fakeInfo(): RenderInfoLike & { draw(calls: number, triangles: number): void; resets: number } {
  const render = { calls: 0, triangles: 0, points: 0, lines: 0 };
  return {
    autoReset: true,
    render,
    resets: 0,
    reset() {
      this.resets += 1;
      render.calls = 0;
      render.triangles = 0;
    },
    draw(calls: number, triangles: number) {
      render.calls += calls;
      render.triangles += triangles;
    },
  };
}

describe('DebugStats', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('does nothing per frame while closed', () => {
    const stats = TestBed.inject(DebugStats);
    const info = fakeInfo();
    stats.frameBegin(info, 0);
    info.draw(5, 100);
    stats.frameEnd(info, 2);
    expect(info.resets).toBe(0);
    expect(stats.snapshot()).toBeNull();
  });

  it('sums every pass of a frame and samples at 4 Hz', () => {
    const stats = TestBed.inject(DebugStats);
    const info = fakeInfo();
    stats.start();
    expect(stats.snapshot()?.frame.frames).toBe(0);
    const now = performance.now();
    for (let i = 0; i < 10; i++) {
      stats.frameBegin(info, now - 200 + i * 16);
      info.draw(3, 1000); // solid pass
      info.draw(1, 50); // ghost pass
      stats.frameEnd(info, now - 200 + i * 16 + 4);
    }
    // A pick drawn between frames is not counted: the next frame resets first.
    info.draw(1, 2);
    vi.advanceTimersByTime(SAMPLE_INTERVAL_MS);
    const snapshot = stats.snapshot();
    expect(snapshot?.frame.frames).toBe(10);
    expect(snapshot?.frame.avgMs).toBeCloseTo(16);
    expect(snapshot?.frame.cpuAvgMs).toBeCloseTo(4);
    expect(snapshot?.scene.trianglesRendered).toBe(1050);
    expect(snapshot?.renderer).toBeNull(); // no 3D view in a unit test
    expect(snapshot?.memory.gpuBufferBytes).toBe(0);
    expect(() => JSON.stringify(snapshot)).not.toThrow();
    stats.stop();
    expect(stats.snapshot()).toBeNull();
  });

  it('keeps the last pick and pose update', () => {
    const stats = TestBed.inject(DebugStats);
    stats.recordPick(0.4, 12, 'p1');
    stats.recordPick(0.5, 9, null);
    stats.recordPose(1.25, 42);
    stats.start();
    const snapshot = stats.snapshot();
    expect(snapshot?.picking).toMatchObject({ passMs: 0.5, roundTripMs: 9, picks: 2, lastPicked: null, lineSlot: 4094 });
    expect(snapshot?.rig).toMatchObject({ updateMs: 1.25, moversUpdated: 42, present: false });
    stats.stop();
  });
});
