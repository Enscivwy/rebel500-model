import { FrameSampler, IDLE_SUMMARY, percentile, summariseFrames } from './frame-stats';

describe('percentile', () => {
  it('uses the nearest rank', () => {
    expect(percentile([5, 1, 4, 2, 3], 0.5)).toBe(3);
    expect(percentile([5, 1, 4, 2, 3], 1)).toBe(5);
    expect(percentile([5, 1, 4, 2, 3], 0)).toBe(1);
    const hundred = Array.from({ length: 100 }, (_, i) => i + 1);
    expect(percentile(hundred, 0.95)).toBe(95);
    expect(percentile([10, 20], 0.95)).toBe(20);
  });

  it('leaves its input alone and handles no values', () => {
    const values = [3, 1, 2];
    percentile(values, 0.5);
    expect(values).toEqual([3, 1, 2]);
    expect(percentile([], 0.95)).toBe(0);
  });

  it('rejects fractions outside 0 to 1', () => {
    expect(() => percentile([1], 95)).toThrow(RangeError);
    expect(() => percentile([1], Number.NaN)).toThrow(RangeError);
  });
});

describe('FrameSampler', () => {
  it('summarises steady frames', () => {
    const sampler = new FrameSampler();
    for (let i = 0; i <= 60; i++) sampler.record(1000 + i * 16, 4);
    const s = sampler.summarise(1000 + 60 * 16);
    expect(s.frames).toBe(61);
    expect(s.series).toHaveLength(60);
    expect(s.avgMs).toBeCloseTo(16);
    expect(s.fps).toBeCloseTo(62.5);
    expect(s.p95Ms).toBeCloseTo(16);
    expect(s.cpuAvgMs).toBeCloseTo(4);
    expect(s.longFrames).toBe(0);
  });

  it('keeps only the trailing window', () => {
    const sampler = new FrameSampler();
    for (let i = 0; i < 300; i++) sampler.record(i * 10, 1);
    const s = sampler.summarise(2990, 2000);
    expect(s.frames).toBe(201);
  });

  it('leaves idle gaps out of the timing but counts slow frames', () => {
    const sampler = new FrameSampler();
    sampler.record(0, 1);
    sampler.record(16, 1);
    sampler.record(5000, 1); // after an idle gap
    sampler.record(5016, 1);
    sampler.record(5100, 1); // an 84 ms frame
    sampler.record(5116, 60); // CPU-heavy frame
    const s = sampler.summarise(5116, 10_000);
    expect(s.series).toEqual([16, 16, 84, 16]);
    expect(s.maxMs).toBe(84);
    expect(s.longFrames).toBe(2);
  });

  it('wraps without losing order', () => {
    const sampler = new FrameSampler(4);
    for (let i = 0; i < 10; i++) sampler.record(i * 10, i);
    expect(sampler.samples(90, 1000).map((f) => f.cpuMs)).toEqual([6, 7, 8, 9]);
    sampler.clear();
    expect(sampler.summarise(90)).toEqual(IDLE_SUMMARY);
  });

  it('rejects a ring with no room', () => {
    expect(() => new FrameSampler(0)).toThrow(RangeError);
  });
});

describe('summariseFrames', () => {
  it('reports idle for no frames, and no rate for a lone frame', () => {
    expect(summariseFrames([])).toEqual(IDLE_SUMMARY);
    const lone = summariseFrames([{ at: 0, intervalMs: null, cpuMs: 2 }]);
    expect(lone.frames).toBe(1);
    expect(lone.fps).toBe(0);
    expect(lone.cpuAvgMs).toBe(2);
  });
});
