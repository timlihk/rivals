// Two lines of the ?perf=1 readout (src/perf_report.js): the desktop world scale over the fight (time
// at each level, number of changes) and what limits the frame (the synced GPU cost against the frame interval).
// Pure: inputs are plain arrays, nothing is mutated (tests: test/perf_world.test.mjs).

const med = (xs) => { const s = xs.filter(Number.isFinite).sort((a, b) => a - b); return s.length ? s[(s.length - 1) >> 1] : null; };
const r1 = (v) => Math.round(v * 10) / 10;

// frames: drawn-frame intervals (ms); scales: the world scale each frame was drawn at. Time at each level (s, and
// its share of the fight), highest level first, and the number of level changes.
export function worldScaleStats(frames, scales) {
  const by = new Map();
  let total = 0, changes = 0, prev = null;
  for (let i = 0; i < frames.length; i++) {
    const ms = frames[i], s = Math.round((scales[i] ?? 1) * 100) / 100;
    if (!Number.isFinite(ms) || ms < 0) continue;
    by.set(s, (by.get(s) || 0) + ms);
    total += ms;
    if (prev !== null && s !== prev) changes++;
    prev = s;
  }
  const levels = [...by.entries()].sort((a, b) => b[0] - a[0]).map(([scale, ms]) => ({ scale, secs: r1(ms / 1000), share: total ? Math.round((ms / total) * 100) : 0 }));
  return { levels, changes, secs: r1(total / 1000) };
}

// readings: [gpu ms, frame interval ms] pairs from the probe; frames: the fight's intervals; capMs: the frame cap's
// interval. kind: 'cap' (held at the cap), 'gpu' (the GPU needs about the whole interval), 'cpu' (the frame takes
// longer than the GPU needs: the main thread or the driver), 'none' (this browser gave no GPU timing).
export function limitVerdict(readings, frames, capMs) {
  const gpu = med(readings.map((r) => r[0])), iv = med(frames);
  if (gpu === null || iv === null) return { kind: 'none', gpu, frame: iv, text: 'limit: unknown (no GPU timing in this browser)' };
  const g = r1(gpu), f = r1(iv), cap = r1(capMs);
  if (iv <= capMs * 1.06) {
    const room = gpu < capMs * 0.8;
    return { kind: 'cap', gpu: g, frame: f, text: `limit: at the frame cap (${cap} ms); the GPU needs ${g} ms of it${room ? ', room to spare' : ', close to its limit'}` };
  }
  if (gpu >= iv * 0.8) return { kind: 'gpu', gpu: g, frame: f, text: `limit: GPU-limited; the GPU needs ${g} ms per frame, frames take ${f} ms` };
  return { kind: 'cpu', gpu: g, frame: f, text: `limit: CPU-limited; the GPU needs ${g} ms, frames take ${f} ms (the rest is the main thread or the driver)` };
}

// The readout's lines for the world scale: 'off' / not applicable, or the time per level and the changes.
export function worldScaleLines(w, mode) {
  if (mode !== 'dynamic') return [`world scale: ${mode}`];
  const per = w.levels.map((l) => `${l.scale}: ${l.secs} s (${l.share}%)`).join('  ');
  const perMin = w.secs > 0 ? r1(w.changes / (w.secs / 60)) : 0;
  return [`world scale: dynamic  changes ${w.changes} (${perMin} per minute)`, `  ${per || 'no frames'}`];
}
