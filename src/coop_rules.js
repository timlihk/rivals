// Co-op Survival rules (pure: no THREE, no DOM). The host alone steps them; everyone else gets
// the state as a snapshot (src/coop_wire.js). Every function returns a new state.
//   state { phase, wave, kind, left, total, clock, score, best..., men: { [id]: { down, prog, rv, by } }, reds: { [id]: kind } }
//     phase  REST (clock: s to the next wave) -> FIGHT -> REST ... -> OVER; after the last wave of the mission
//            (COOP.last) FIGHT -> WON (clock: s of cheering on the field) -> OVER with `won` set
//     beacon null | { x, y, z, charge 0..1, in (people charging it now), done } (src/coop_beacon.js); beacons: charged so far
//     left   enemies of this wave still to beat (on the field and to come)
//     stand  s left of the last stand (every human down, a buddy bot still up); 0: not running
//     men    the blue team: down, revive progress 0..1, rv (how often this one was brought back: its page stands
//            up when rv grows), by (who is reviving)
import { COOP } from './config_coop.js';

export const PHASE = Object.freeze({ rest: 0, fight: 1, over: 2, won: 3 });
const EMPTY = Object.freeze({ down: false, prog: 0, rv: 0, by: 0, wait: 0 });

export const createCoop = () => ({
  phase: PHASE.rest, wave: 0, kind: 'mixed', left: 0, total: 0, clock: COOP.firstRest, score: 0, stand: 0, revives: 0, men: {}, reds: {},
  won: false, beacon: null, beacons: 0,
});

export const manOf = (st, id) => st.men[id] || EMPTY;
const withMan = (st, id, ch) => ({ ...st, men: { ...st.men, [id]: { ...manOf(st, id), ...ch } } });

// spot: { x, y, z } where this wave's beacon lies (the host picks it; none: the wave has no beacon)
export function startWave(st, plan, spot = null) {
  const beacon = plan.beacon && spot ? { x: spot.x, y: spot.y, z: spot.z, charge: 0, in: 0, done: false } : null;
  return { ...st, phase: PHASE.fight, wave: plan.n, kind: plan.kind, left: plan.queue.length, total: plan.queue.length, clock: 0, beacon };
}

export const isLast = (wave) => COOP.last > 0 && wave >= COOP.last;

// the last enemy fell: the bonus, a breather, and everybody who is down gets up. The mission's last wave: won
export function clearWave(st) {
  const men = Object.fromEntries(Object.entries(st.men).map(([id, m]) => [id, m.down ? { ...m, down: false, prog: 0, by: 0, rv: m.rv + 1, wait: COOP.reviveWait } : m]));
  const next = { ...st, left: 0, stand: 0, men, beacon: null, score: st.score + COOP.clearBonus + COOP.clearPerWave * st.wave };
  if (isLast(st.wave)) return { ...next, phase: PHASE.won, won: true, clock: COOP.winHold, score: next.score + COOP.winBonus };
  return { ...next, phase: PHASE.rest, clock: COOP.rest };
}

// the cheering after the last wave; end: time for the end screen
export function stepWon(st, dt) {
  if (st.phase !== PHASE.won) return { state: st, end: false };
  const clock = Math.max(0, st.clock - dt);
  return { state: { ...st, clock }, end: clock <= 0 };
}

export const pointsFor = (kind, head) => (COOP.kinds[kind] || COOP.kinds.soldier).points + (head ? COOP.headBonus : 0);
export const addKill = (st, kind, head) => ({ ...st, score: st.score + pointsFor(kind, head) });

export const over = (st) => ({ ...st, phase: PHASE.over, stand: 0, clock: 0 });

const reach = (a, b) => Math.abs(a.y - b.y) <= COOP.reviveDy && Math.hypot(a.x - b.x, a.z - b.z) <= COOP.reviveDist;

// The blue team for dt seconds. list: [{ id, human, here (playing, connected), alive, x, y, z }].
// -> { state, revived: [{ id, by }], fell: [id], over }
export function stepMen(st0, list, dt) {
  let st = st0;
  const revived = [], fell = [];
  const known = new Set(list.map((m) => m.id));
  if (Object.keys(st.men).some((id) => !known.has(Number(id)))) st = { ...st, men: Object.fromEntries(Object.entries(st.men).filter(([id]) => known.has(Number(id)))) };
  for (const m of list) {
    const r = manOf(st, m.id);
    if (m.alive) {
      if (r.down || r.wait > 0 || !st.men[m.id]) st = withMan(st, m.id, { down: false, prog: 0, by: 0, wait: 0 });
      continue;
    }
    if (r.wait > 0) { st = withMan(st, m.id, { wait: Math.max(0, r.wait - dt) }); continue; } // told to stand up, not up yet
    if (!r.down) { fell.push(m.id); st = withMan(st, m.id, { down: true, prog: 0, by: 0 }); }
    if (st.phase !== PHASE.fight) { // fell in a breather (or while cheering): up again at once
      st = withMan(st, m.id, { down: false, rv: manOf(st, m.id).rv + 1, wait: COOP.reviveWait });
      continue;
    }
    const cur = manOf(st, m.id), helper = m.here ? list.find((o) => o.id !== m.id && o.alive && o.here && reach(o, m)) : null;
    const prog = Math.min(1, Math.max(0, cur.prog + (helper ? dt : -dt * COOP.reviveDecay) / COOP.reviveTime));
    if (prog >= 1) {
      revived.push({ id: m.id, by: helper.id });
      st = { ...withMan(st, m.id, { down: false, prog: 0, by: 0, rv: cur.rv + 1, wait: COOP.reviveWait }), score: st.score + COOP.revivePoints, revives: st.revives + 1 };
    } else if (prog !== cur.prog || (helper ? helper.id : 0) !== cur.by) st = withMan(st, m.id, { prog, by: helper ? helper.id : 0 });
  }
  return { ...lastStand(st, list, dt), revived, fell };
}

// every human down: with a buddy still up a short last stand, else the run is over
function lastStand(st, list, dt) {
  if (st.phase !== PHASE.fight) return { state: st.stand ? { ...st, stand: 0 } : st, over: false };
  const up = (m) => m.here && (m.alive || manOf(st, m.id).wait > 0);
  if (list.some((m) => m.human && up(m))) return { state: st.stand ? { ...st, stand: 0 } : st, over: false };
  if (!list.some(up)) return { state: st, over: true };
  const stand = st.stand > 0 ? st.stand - dt : COOP.lastStand;
  // a rescue under way is never cut off by the clock
  if (stand <= 0 && !list.some((m) => manOf(st, m.id).by)) return { state: { ...st, stand: 0 }, over: true };
  return { state: { ...st, stand: Math.max(0.05, stand) }, over: false };
}

// the breather's clock; go: the next wave starts
export function stepRest(st, dt) {
  if (st.phase !== PHASE.rest) return { state: st, go: false };
  const clock = Math.max(0, st.clock - dt);
  return { state: { ...st, clock }, go: clock <= 0 };
}

// ---- the best run on this device ---------------------------------------------------------------------------
const count = (v) => (Number.isInteger(v) && v >= 0 && v <= 1e7 ? v : 0);
export function cleanBest(raw) {
  let o = raw;
  if (typeof raw === 'string') { try { o = JSON.parse(raw); } catch { o = null; } }
  return { wave: Math.min(COOP.waveMax, count(o && o.wave)), score: count(o && o.score) };
}
// -> { best, newWave, newScore }
export function mergeBest(best, run) {
  const b = cleanBest(best), r = cleanBest(run);
  return { best: { wave: Math.max(b.wave, r.wave), score: Math.max(b.score, r.score) }, newWave: r.wave > b.wave, newScore: r.score > b.score };
}
