// Align profiler and timeline with performance.now() via a UserTiming mark on CrRendererMain.
// Distinguish observed work from unexplained scheduling gaps. Do not assign a gap to
// compilation just because the frame linked a program.
const round = x => Math.round(x * 100) / 100;
const sum = xs => xs.reduce((a, b) => a + b, 0);
const top = map => [...map].sort((a, b) => b[1] - a[1]);
const bucket = (m, name) => m.set(name, (m.get(name) || 0) + 1);

function samples(profile, zero) {
  const nodes = new Map(profile.nodes.map(n => [n.id, n]));
  const parents = new Map();
  for (const n of nodes.values()) for (const c of n.children || []) parents.set(c, n.id);
  const stack = id => {
    const names = [];
    while (id) {
      const f = nodes.get(id).callFrame;
      names.push((f.functionName || '<anonymous>') + (f.lineNumber < 0 ? '' : '@' + (f.lineNumber + 1) + ':' + (f.columnNumber + 1)));
      id = parents.get(id);
    }
    return names.join(' ← ');
  };
  let time = profile.startTime - zero;
  const all = profile.samples.map((id, i) => ({ id, t: (time += profile.timeDeltas[i]) / 1000 }));
  all.sort((a, b) => a.t - b.t);
  return (start, end) => {
    let lo = 0, hi = all.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (all[mid].t < start) lo = mid + 1; else hi = mid;
    }
    const counts = new Map();
    for (let i = lo; i < all.length && all[i].t < end; i++) {
      const id = all[i].id;
      if (nodes.get(id).callFrame.functionName !== '(idle)') bucket(counts, id);
    }
    return top(counts).slice(0, 4).map(([id, n]) => [stack(id), n]);
  };
}

export function timeline(F, tl, profile, trace, origin) {
  const ref = trace.find(e => e.name === 'fm-origin');
  if (!ref) throw new Error('missing trace clock mark');
  const zero = ref.ts - origin * 1000;
  const stacks = samples(profile, zero);
  const end = tl.t.end, start = F.start;
  for (const k of ['layout', 'style', 'gc', 'image', 'main']) F[k] = start.map(() => 0);
  const tasks = [], gc = [];
  const cols = { Layout: 'layout', UpdateLayoutTree: 'style', MajorGC: 'gc', MinorGC: 'gc',
    'Decode Image': 'image', ImageDecodeTask: 'image', RunTask: 'main' };
  for (const e of trace) {
    const col = cols[e.name];
    if (!col || e.pid !== ref.pid || e.tid !== ref.tid) continue;
    const t = (e.ts - zero) / 1000, dur = e.dur / 1000, stop = t + dur;
    if (stop <= start[0] || t >= end) continue;
    if (col === 'main' && dur > 50) tasks.push({ start: t, dur });
    if (col === 'gc') gc.push({ start: t, dur, kind: e.name });
    let lo = 0, hi = start.length;
    while (lo < hi) {
      const m = (lo + hi) >> 1;
      if (start[m] <= t) lo = m + 1; else hi = m;
    }
    for (let i = Math.max(0, lo - 1); i < start.length && start[i] < stop; i++)
      F[col][i] += Math.min(stop, start[i + 1] ?? end) - Math.max(start[i], t);
  }
  for (const task of tl.longTasks) {
    if (task.start + task.dur <= start[0] || task.start >= end || task.dur <= 50) continue;
    if (!tasks.some(e => e.start < task.start + task.dur && e.start + e.dur > task.start)) tasks.push(task);
  }
  for (const task of tasks) task.samples = stacks(task.start, task.start + task.dur);
  return { tasks, gc, stacks };
}

export function rank(F, tl, stacks) {
  const groups = {}, over = [];
  for (let i = 0; i < F.gap.length; i++) {
    const gap = F.gap[i];
    if (gap <= 33) continue;
    const gpu = F.getBufferSubDataMs[i] + F.clientWaitSyncMs[i] + F.readPixelsMs[i];
    const style = F.style[i] + F.layout[i];
    const costs = {
      'shader API': F.shader[i], 'read API': gpu, uploads: F.buf[i] + F.tex[i], 'audio nodes': F.audio[i],
      'style/layout': style, GC: F.gc[i], 'image decode': F.image[i], navigation: F.nav[i],
      HUD: F.hud[i] - style, update: F.update[i] - F.hud[i] - F.nav[i] - F.audio[i],
      render: F.render[i] - F.shader[i] - gpu - F.tex[i] - F.buf[i],
      'other main': F.main[i] - F.work[i] - style - F.gc[i], driver: F.driver[i],
    };
    const [largest, duration] = top(Object.entries(costs))[0];
    const cause = duration < gap / 3 && F.main[i] < gap / 2 ? 'unresolved gap' : largest;
    const group = groups[cause] ||= { cause, frames: 0, total: 0, worst: 0 };
    group.frames++; group.total += gap; group.worst = Math.max(group.worst, gap);
    over.push({ i, cause, samples: stacks(F.start[i], F.start[i + 1] ?? tl.t.end) });
  }
  const ranked = Object.values(groups).sort((a, b) => b.total - a.total);
  for (const g of ranked) { g.total = round(g.total); g.worst = round(g.worst); }
  return { ranked, over };
}

export function summarize(F, tl, profile, trace, origin) {
  const { tasks, gc, stacks } = timeline(F, tl, profile, trace, origin);
  const gaps = [...F.gap].sort((a, b) => a - b);
  const first60s = { frames: gaps.length, over33: gaps.filter(x => x > 33).length, over50: gaps.filter(x => x > 50).length,
    worst: gaps.at(-1), median: gaps[gaps.length >> 1], p95: gaps[Math.floor(gaps.length * .95)],
    links: sum(F.links), syncReads: sum(F.syncReads), tasks: tasks.length, deploy: round(tl.t.live - tl.t.deploy) };
  return { first60s, tasks, gc, ...rank(F, tl, stacks) };
}
