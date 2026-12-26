// A small work pool for the tools that drive several pages at once.

// Runs work(item) for every item, at most `jobs` at a time; resolves when all are done. The first error is
// thrown after the rest have finished (no page is left running behind a rejected promise).
export async function pool(items, jobs, work) {
  const queue = items.slice(), errors = [];
  const worker = async () => { while (queue.length) { const item = queue.shift(); try { await work(item); } catch (e) { errors.push(e); } } };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(jobs | 0, items.length)) }, worker));
  if (errors.length) throw errors[0];
}
