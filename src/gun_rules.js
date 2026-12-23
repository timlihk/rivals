// Small pure rules shared by the local player, remote players and bots (no THREE / DOM).
import { GUNS } from './config_gunfeel.js';

// Is this a tracer round? Every n-th round of a gun (GUNS[id].tracer, 0 never); of a shotgun shell only
// the first pellet. shot: the shooter's running shot count, pellet: index within the shot.
export function tracerRound(d, shot, pellet) {
  const g = GUNS[d.id];
  const n = g ? g.tracer : d.tracerEvery || 0;
  if (!n) return false;
  return pellet === 0 && shot % n === 0;
}

// Draw this spent case? The minigun at lower quality presets keeps only some (GUNS[id].castEvery).
export function castThis(gun, q, rnd = Math.random) {
  const every = gun && gun.castEvery ? gun.castEvery[q] || 1 : 1;
  return every <= 1 || rnd() * every < 1;
}

// Per-shooter running shot counts for shooters whose messages carry none (remote players).
export class ShotCounter {
  constructor() { this.n = new Map(); }
  next(id) { const k = (this.n.get(id) || 0) + 1; this.n.set(id, k); return k; }
  clear() { this.n.clear(); }
}
