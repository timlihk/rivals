// Bots cannot see through smoke. The particle batch holds hundreds of puffs of every kind, so the smoke
// puffs are gathered once per game frame into a pooled list and each sight line tests only those. Weather
// smoke (rare) still goes through the full touch-assist test (touch_assist.smokeBetween).
//   smokeBlocks(game, o, dir, ray)   o: eye, dir: unit vector, ray.end: m to the target
import { MOBILE } from './config_touch.js';
import { smokeBetween } from './touch_assist.js';

const puffs = [];
let frameT = NaN, count = 0;

function gather(game) {
  frameT = game.time; count = 0;
  const batch = game.fx?.particles?.normal;
  if (!batch) return;
  const tile = MOBILE.assist.smokeTile;
  for (let i = 0; i < batch.n; i++) if (batch.parts[i].tile === tile) puffs[count++] = batch.parts[i];
}

// ray: { end } the distance to the target (an object, not a double: see the note in bot_senses.js sightLine)
export function smokeBlocks(game, o, v, ray) {
  const end = ray.end;
  if (game.weather?.atmos?.smoke?.visible) return smokeBetween(game, o, v, end);
  if (game.time !== frameT) gather(game);
  for (let i = 0; i < count; i++) {
    const p = puffs[i], x = p.x - o.x, y = p.y - o.y, z = p.z - o.z;
    const t = Math.max(0, Math.min(end, x * v.x + y * v.y + z * v.z));
    const r = Math.max(p.size0, p.size1) * 0.5, dx = x - v.x * t, dy = y - v.y * t, dz = z - v.z * t;
    if (dx * dx + dy * dy + dz * dz < r * r) return true;
  }
  return false;
}
