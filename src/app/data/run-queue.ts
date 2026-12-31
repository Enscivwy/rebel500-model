/**
 * Runs an async task for every item with at most `concurrency` in flight,
 * starting them in order. A failed item does not stop the others.
 * @param items Items to process.
 * @param concurrency Most tasks running at once; at least 1.
 * @param task Work for one item.
 * @returns One settled result per item, in item order.
 * @example
 * await runQueue(files, 4, (file) => load(file));
 */
export async function runQueue<T, R>(
  items: readonly T[],
  concurrency: number,
  task: (item: T, index: number) => Promise<R>,
): Promise<PromiseSettledResult<R>[]> {
  const results: PromiseSettledResult<R>[] = new Array(items.length);
  let next = 0;
  const worker = async (): Promise<void> => {
    while (next < items.length) {
      const index = next++;
      try {
        results[index] = { status: 'fulfilled', value: await task(items[index], index) };
      } catch (reason: unknown) {
        results[index] = { status: 'rejected', reason };
      }
    }
  };
  const workers = Math.max(1, Math.min(Math.floor(concurrency), items.length));
  await Promise.all(Array.from({ length: workers }, worker));
  return results;
}
