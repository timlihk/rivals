// Longest open sight lines between playable positions of a map (built in plain Node like the tests).
// Samples the main walkable nav area on a grid, tests eye-to-eye lines between every pair farther apart
// than --min metres, and prints the longest ones with their ends.
//   node tools/school-map-sightlines.mjs [--map=school] [--grid=3] [--min=60] [--top=12] [--json]
import { loadMaps } from '../test/helpers/map_harness.mjs';

const arg = (k, d) => { const a = process.argv.find((s) => s.startsWith('--' + k + '=')); return a ? a.slice(k.length + 3) : d; };
const MAP = arg('map', 'school'), GRID = Number(arg('grid', 3)), MIN = Number(arg('min', 60)), TOP = Number(arg('top', 12));
const EYE = 1.64;

// Grid samples of the main walkable area: one node per grid cell and level band (2 m).
export function samplePoints(nav, grid) {
  const pick = new Map();
  for (let i = 0; i < nav.count; i++) {
    if (!nav.main[i]) continue;
    const q = nav.node(i), key = Math.floor(q.x / grid) + ',' + Math.floor(q.z / grid) + ',' + Math.round(q.h / 2);
    if (!pick.has(key)) pick.set(key, [q.x, q.h, q.z]);
  }
  return [...pick.values()];
}

// The longest lines of sight between samples (eye height at both ends), longest first.
export function longestSightlines(physics, pts, min, top) {
  const out = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    for (let j = i + 1; j < pts.length; j++) {
      const c = pts[j], d = Math.hypot(a[0] - c[0], a[2] - c[2]);
      if (d < min) continue;
      if (physics.los(a[0], a[1] + EYE, a[2], c[0], c[1] + EYE, c[2])) out.push({ d, a, c });
    }
  }
  out.sort((p, q) => q.d - p.d);
  return out.slice(0, top);
}

if (import.meta.url === 'file://' + process.argv[1]) {
  const { build } = await loadMaps();
  const W = build(MAP), pts = samplePoints(W.nav, GRID);
  const lines = longestSightlines(W.physics, pts, MIN, TOP);
  if (process.argv.includes('--json')) process.stdout.write(JSON.stringify({ map: MAP, samples: pts.length, lines }) + '\n');
  else {
    process.stdout.write(`${MAP}: ${pts.length} samples, lines over ${MIN} m: ${lines.length ? '' : 'none'}\n`);
    for (const l of lines) process.stdout.write(`  ${l.d.toFixed(1)} m  (${l.a.map((v) => v.toFixed(1)).join(', ')}) -> (${l.c.map((v) => v.toFixed(1)).join(', ')})\n`);
  }
}
