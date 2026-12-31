import { runQueue } from './run-queue';

describe('runQueue', () => {
  it('keeps at most the given number of tasks in flight and keeps order', async () => {
    let running = 0;
    let peak = 0;
    const results = await runQueue([30, 10, 20, 5, 1], 2, async (ms) => {
      running++;
      peak = Math.max(peak, running);
      await new Promise((resolve) => setTimeout(resolve, ms));
      running--;
      return ms * 2;
    });
    expect(peak).toBe(2);
    expect(results.map((result) => (result.status === 'fulfilled' ? result.value : null))).toEqual([60, 20, 40, 10, 2]);
  });

  it('records failures without stopping the rest', async () => {
    const results = await runQueue(['a', 'b'], 4, async (item) => {
      if (item === 'a') throw new Error('broken');
      return item;
    });
    expect(results[0].status).toBe('rejected');
    expect(results[1]).toEqual({ status: 'fulfilled', value: 'b' });
  });

  it('handles an empty list', async () => {
    expect(await runQueue([], 3, async () => 1)).toEqual([]);
  });
});
