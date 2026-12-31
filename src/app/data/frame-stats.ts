/**
 * Frame timing for the debug stats window, as pure code so it is unit-tested: a
 * fixed-size ring of recent frames and the summary the window shows (rate, average,
 * 95th percentile and worst frame time, long frames) over a trailing window.
 *
 * The canvas renders on demand, so frames arrive in bursts with idle gaps between
 * them. A gap longer than {@link IDLE_GAP_MS} is not a frame time: the frame after it
 * is counted, but its interval is left out of the timing figures.
 */

/** Trailing window the summary covers. */
export const FRAME_WINDOW_MS = 2000;
/** Frames longer than this count as long frames (the RAIL budget for a response). */
export const LONG_FRAME_MS = 50;
/** An interval longer than this is idle time between bursts, not a slow frame. */
export const IDLE_GAP_MS = 250;
/** Frames the ring keeps; enough for the window at 240 Hz. */
export const FRAME_RING_SIZE = 512;

/** One drawn frame. */
export interface FrameSample {
  /** When the frame started, `performance.now()` milliseconds. */
  readonly at: number;
  /** Time since the previous frame, or `null` after an idle gap (or for the first frame). */
  readonly intervalMs: number | null;
  /** CPU time spent in the frame's render callbacks and draw submission. */
  readonly cpuMs: number;
}

/** What the window shows about recent frames. */
export interface FrameSummary {
  /** Frames drawn in the window. */
  readonly frames: number;
  /** Frames per second while drawing: 1000 / average interval; 0 when idle. */
  readonly fps: number;
  /** Frame interval average, 95th percentile and maximum, ms; 0 when idle. */
  readonly avgMs: number;
  readonly p95Ms: number;
  readonly maxMs: number;
  /** Average CPU time per frame, ms. */
  readonly cpuAvgMs: number;
  /** Frames whose interval or CPU time passed {@link LONG_FRAME_MS}. */
  readonly longFrames: number;
  /** Frame intervals in the window, oldest first, for the sparkline. */
  readonly series: readonly number[];
}

/** The summary of a window with no frames. */
export const IDLE_SUMMARY: FrameSummary = {
  frames: 0,
  fps: 0,
  avgMs: 0,
  p95Ms: 0,
  maxMs: 0,
  cpuAvgMs: 0,
  longFrames: 0,
  series: [],
};

/**
 * The value below which a fraction of the values fall, by the nearest-rank method
 * (the smallest value with at least `p` of the values at or below it).
 * @param values Any order; not modified.
 * @param p Fraction from 0 to 1, such as 0.95.
 * @returns The percentile, or 0 for no values.
 * @throws RangeError when `p` is outside 0 to 1.
 * @example percentile([5, 1, 4, 2, 3], 0.5) // 3
 */
export function percentile(values: readonly number[], p: number): number {
  if (!(p >= 0 && p <= 1)) throw new RangeError(`A percentile is a fraction from 0 to 1, got ${p}.`);
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const rank = Math.max(1, Math.ceil(p * sorted.length));
  return sorted[rank - 1];
}

/**
 * Records frames into a fixed ring (no allocation per frame) and summarises the
 * trailing window on demand, so recording is cheap and summarising happens only at
 * the window's update rate.
 */
export class FrameSampler {
  private readonly at: Float64Array;
  private readonly interval: Float64Array;
  private readonly cpu: Float64Array;
  private next = 0;
  private count = 0;
  private last = Number.NaN;

  /**
   * @param size Frames kept.
   * @throws RangeError when the size is not a positive whole number.
   */
  constructor(private readonly size = FRAME_RING_SIZE) {
    if (!Number.isInteger(size) || size < 1) throw new RangeError(`A frame ring holds at least one frame, got ${size}.`);
    this.at = new Float64Array(size);
    this.interval = new Float64Array(size);
    this.cpu = new Float64Array(size);
  }

  /**
   * Records one frame.
   * @param start When the frame started, ms.
   * @param cpuMs CPU time the frame took, ms.
   */
  record(start: number, cpuMs: number): void {
    const gap = start - this.last;
    this.at[this.next] = start;
    // NaN marks "no interval": the first frame, or the first after an idle gap.
    this.interval[this.next] = gap > 0 && gap <= IDLE_GAP_MS ? gap : Number.NaN;
    this.cpu[this.next] = cpuMs;
    this.last = start;
    this.next = (this.next + 1) % this.size;
    this.count = Math.min(this.count + 1, this.size);
  }

  /** Forgets every frame. */
  clear(): void {
    this.next = 0;
    this.count = 0;
    this.last = Number.NaN;
  }

  /**
   * The frames that started within the window before `now`, oldest first.
   * @param now The window's end, ms.
   * @param windowMs The window's length.
   */
  samples(now: number, windowMs = FRAME_WINDOW_MS): FrameSample[] {
    const out: FrameSample[] = [];
    for (let i = 0; i < this.count; i++) {
      const index = (this.next - this.count + i + this.size) % this.size;
      const at = this.at[index];
      if (now - at > windowMs || at > now) continue;
      const interval = this.interval[index];
      out.push({ at, intervalMs: Number.isNaN(interval) ? null : interval, cpuMs: this.cpu[index] });
    }
    return out;
  }

  /**
   * Summarises the trailing window.
   * @param now The window's end, ms.
   * @param windowMs The window's length.
   */
  summarise(now: number, windowMs = FRAME_WINDOW_MS): FrameSummary {
    return summariseFrames(this.samples(now, windowMs));
  }
}

/**
 * Summarises a list of frames (see {@link FrameSummary}).
 * @param samples Frames, oldest first.
 */
export function summariseFrames(samples: readonly FrameSample[]): FrameSummary {
  if (samples.length === 0) return IDLE_SUMMARY;
  const series = samples.flatMap((s) => (s.intervalMs === null ? [] : [s.intervalMs]));
  const sum = series.reduce((a, b) => a + b, 0);
  const avgMs = series.length ? sum / series.length : 0;
  const cpuAvgMs = samples.reduce((a, s) => a + s.cpuMs, 0) / samples.length;
  const longFrames = samples.filter((s) => (s.intervalMs ?? 0) > LONG_FRAME_MS || s.cpuMs > LONG_FRAME_MS).length;
  return {
    frames: samples.length,
    fps: avgMs > 0 ? 1000 / avgMs : 0,
    avgMs,
    p95Ms: percentile(series, 0.95),
    maxMs: series.length ? Math.max(...series) : 0,
    cpuAvgMs,
    longFrames,
    series,
  };
}
