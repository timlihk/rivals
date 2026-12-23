// Frame-time statistics of the ?perf=1 readout (src/perf_report.js) and of tools/loadhitch.mjs.
// Inputs are frame intervals in ms; anything not finite or negative is ignored. Nothing here mutates its input.

const clean = (xs) => xs.filter((v) => Number.isFinite(v) && v >= 0);
const round2 = (v) => Math.round(v * 100) / 100;

// mean of the slowest fraction of the frames (at least one frame): "1 % low" as a frame time
export function lowMean(xs, fraction) {
  const s = clean(xs).sort((a, b) => b - a);
  if (!s.length) return null;
  const k = Math.max(1, Math.floor(s.length * fraction));
  let sum = 0;
  for (let i = 0; i < k; i++) sum += s[i];
  return sum / k;
}

export const countOver = (xs, ms) => xs.reduce((n, v) => n + (Number.isFinite(v) && v > ms ? 1 : 0), 0);

export function frameStats(xs) {
  const s = clean(xs);
  if (!s.length) return { n: 0, avg: null, low1: null, worst: null, over25: 0, over50: 0 };
  let sum = 0, worst = 0;
  for (const v of s) { sum += v; if (v > worst) worst = v; }
  return { n: s.length, avg: round2(sum / s.length), low1: round2(lowMean(s, 0.01)), worst: round2(worst), over25: countOver(s, 25), over50: countOver(s, 50) };
}

// [name, from, to] spans over a record of marks (ms); spans with a missing end are left out
export function phaseTimes(marks, spans) {
  const out = [];
  for (const [name, a, b] of spans) {
    if (!Number.isFinite(marks[a]) || !Number.isFinite(marks[b])) continue;
    out.push([name, Math.round(marks[b] - marks[a])]);
  }
  return out;
}
