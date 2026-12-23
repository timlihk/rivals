// Text of the ?perf=1 readout (src/perf_report.js): one plain block the owner can copy and send. Pure.
import { frameStats, phaseTimes } from './perf_stats.js';
import { worldScaleLines } from './perf_world.js';

const LOAD_SPANS = [
  ['page received', 'nav', 'html'], ['script running', 'nav', 'script'], ['first menu frame', 'nav', 'menu'],
];
const MATCH_SPANS = [
  ['waiting for packs', 'deploy', 'arenaStart'], ['arena build', 'arenaStart', 'arenaEnd'],
  ['deploy -> first arena frame', 'deploy', 'arena'], ['deploy -> fight', 'deploy', 'live'],
];
const ms = (v) => (v === null || v === undefined ? '-' : (Math.round(v * 10) / 10) + ' ms');

// r: { build, when, ua, device, tier, autoQuality, fpsCap, dpr, canvas: [w, h], chain: [w, h], scale, map, mode,
//      marks: { nav, html, script, menu, deploy, arenaStart, arenaEnd, arena, live }, frames: number[] (ms),
//      worstFrames: [{ atS, ms }], world?: worldScaleStats(), worldMode?: string, limit?: limitVerdict() }
export function reportText(r) {
  const s = frameStats(r.frames || []), L = [];
  L.push(`RIVALS perf report  build ${r.build}  ${r.when}`);
  L.push(`device ${r.device}  tier ${r.tier}${r.autoQuality ? ' (auto)' : ''}  fps cap ${r.fpsCap}  dpr ${r.dpr}`);
  const world = r.worldNow !== undefined && r.worldNow < 1 ? `  world now ${r.worldNow} of it` : '';
  L.push(`canvas ${r.canvas[0]}x${r.canvas[1]}  internal ${r.chain[0]}x${r.chain[1]} (chain scale ${r.scale})${world}`);
  L.push(`browser ${r.ua}`);
  L.push('', 'load (from opening the page)');
  for (const [k, v] of phaseTimes(r.marks, LOAD_SPANS)) L.push(`  ${k.padEnd(28)} ${v} ms`);
  L.push('', `match  map ${r.map}  mode ${r.mode}`);
  const mt = phaseTimes(r.marks, MATCH_SPANS);
  if (!mt.length) L.push('  (no deploy timed in this page)');
  for (const [k, v] of mt) L.push(`  ${k.padEnd(28)} ${v} ms`);
  L.push('', `frames in the fight  n ${s.n}`);
  L.push(`  average ${ms(s.avg)}  1% low ${ms(s.low1)}  worst ${ms(s.worst)}`);
  L.push(`  over 25 ms ${s.over25}  over 50 ms ${s.over50}`);
  if (r.worstFrames && r.worstFrames.length) L.push('  longest at ' + r.worstFrames.map((f) => `${f.atS} s (${Math.round(f.ms)} ms)`).join(', '));
  if (r.limit) L.push('  ' + r.limit.text);
  if (r.worldMode) for (const line of worldScaleLines(r.world, r.worldMode)) L.push('  ' + line);
  return L.join('\n');
}

// the k longest frames with their time in the fight (s), longest first
export function worstFrames(frames, times, k) {
  const idx = frames.map((v, i) => i).filter((i) => Number.isFinite(frames[i])).sort((a, b) => frames[b] - frames[a]).slice(0, k);
  return idx.map((i) => ({ atS: Math.round(times[i] * 10) / 10, ms: frames[i] }));
}
