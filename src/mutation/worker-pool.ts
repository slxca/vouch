/**
 * Processes `items` with a fixed set of workers: each worker repeatedly takes
 * the next unclaimed item, so at most `workers.length` tasks run at once.
 * Results keep the order of `items`. `task` should not throw; a thrown error
 * rejects the whole pool.
 */
export async function runWorkerPool<Worker, Item, Result>(
  workers: readonly Worker[],
  items: readonly Item[],
  task: (worker: Worker, item: Item) => Promise<Result>,
): Promise<readonly Result[]> {
  // One iterator shared by every worker: each `next()` claims a distinct item.
  const queue = items.entries();
  const finished: (readonly [number, Result])[] = [];
  const work = async (worker: Worker): Promise<void> => {
    for (const [index, item] of queue) {
      finished.push([index, await task(worker, item)]);
    }
  };
  await Promise.all(workers.map(work));
  return finished.sort(([a], [b]) => a - b).map(([, result]) => result);
}
