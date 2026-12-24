// The beacon of Survive together (pure): a ring near the team in some waves. People standing
// in it charge it; two charge twice as fast. Full, it sends a shock wave that takes every enemy of the wave and pays
// a bonus. It is a short cut that asks the team to stand together, never a duty: the wave also ends the usual way.
//   inBeacon(b, m)            m { alive, here, x, y, z } stands in the ring
//   stepBeacon(st, list, dt)  -> { state, charged }   list as coop_rules.stepMen; charged: it became full just now
//   beaconPoints(wave)        what a charged beacon pays
import { COOP } from './config_coop.js';
import { PHASE } from './coop_rules.js';

const B = COOP.beacon;

export const inBeacon = (b, m) => !!b && !!m.alive && m.here !== false && Math.abs(m.y - b.y) <= B.dy && Math.hypot(m.x - b.x, m.z - b.z) <= B.radius;
export const beaconPoints = (wave) => B.points + B.perWave * wave;
// people who count: a buddy bot helps, but only next to a person (it never charges a beacon by itself)
export const charging = (b, list) => (list.some((m) => m.human && inBeacon(b, m)) ? list.filter((m) => inBeacon(b, m)).length : 0);

export function stepBeacon(st, list, dt) {
  const b = st.beacon;
  if (!b || b.done || st.phase !== PHASE.fight) return { state: st, charged: false };
  const n = charging(b, list), charge = Math.min(1, b.charge + (Math.min(B.rate, n) * dt) / B.need);
  if (charge >= 1) return { state: { ...st, beacon: { ...b, charge: 1, in: n, done: true }, beacons: st.beacons + 1, score: st.score + beaconPoints(st.wave) }, charged: true };
  if (charge === b.charge && n === b.in) return { state: st, charged: false };
  return { state: { ...st, beacon: { ...b, charge, in: n } }, charged: false };
}
