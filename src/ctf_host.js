// Capture the Flag host-side glue shared by the game (src/mode_ctf.js) and the headless bot match
// (test/helpers/ctf_sim.mjs). No DOM, no three.js, no network.
//   ctfInputs(game, out, away)   one rules input per combatant: alive, may pick up (not spawn-protected, not
//                                piloting a drone), position. A remote player whose page is away stands frozen
//                                and counts as not there (its flag drops), as in Hold.
//   dropPlace(nav)               where a dropped flag comes to rest: the nav grid's ground under the carrier,
//                                or null (water, the void: the flag goes home)
//   noteKnown(D, now)            the ping: where each team last heard its carried flag was
//   applyCarriers(game, st)      ent.ctfCarrier / ent.ctfSlow on every combatant this page has
import { CTF } from './config_ctf.js';
import { FLAG, PHASE } from './ctf_rules.js';

const DROP_SNAP = 6;   // nav cells searched under a dead carrier
const DROP_DY = 4;     // m: ground farther below than this (a fall into the harbour) is not ground

export function ctfInputs(game, out, away) {
  let n = 0;
  const now = Number.isFinite(game.time) ? game.time : 0, sp = game.specials;
  for (const c of game.roster.list) {
    const e = c.ent, p = out[n] || (out[n] = { id: 0, team: -1, alive: false, can: false, x: 0, y: 0, z: 0 });
    p.id = c.id; p.team = c.team;
    const gone = !!(e && e.remote && (!c.seen || (away && away.has(c.owner))));
    p.alive = !!(e && e.alive && !gone);
    p.can = p.alive && !((e.protectedUntil || 0) > now) && !e.piloting && !e.pilotLocked && !(sp && sp.remoteFlying(c.id));
    const b = e && e.body;
    p.x = b ? b.x : 0; p.y = b ? b.y : 0; p.z = b ? b.z : 0;
    if (gone) p.id = -c.id; // not in the inputs at all for the rules: a carrier who is away drops the flag
    n++;
  }
  out.length = n;
  return out;
}

export function dropPlace(nav) {
  if (!nav || typeof nav.nodeAt !== 'function') return undefined;
  return (x, y, z) => {
    const n = nav.nodeAt(x, y, z, DROP_SNAP);
    if (!n || n.h < y - DROP_DY || Math.hypot(n.x - x, n.z - z) > DROP_SNAP * 0.5 + 0.5) return null;
    return [n.x, n.h, n.z];
  };
}

export function createKnown() { return [null, null]; }

// a carried flag is "heard" when it is taken and then every CTF.ping s (where its carrier is at that moment)
export function noteKnown(D, now) {
  const st = D.st;
  if (!D.known) D.known = createKnown();
  if (!D.pingAt) D.pingAt = [0, 0];
  for (let t = 0; t < 2; t++) {
    const f = st.flags[t];
    if (f.s !== FLAG.carried) { D.known[t] = null; D.pingAt[t] = 0; continue; }
    if (!D.known[t] || now >= D.pingAt[t]) {
      D.known[t] = { x: f.x, y: f.y, z: f.z, t: now };
      D.pingAt[t] = now + CTF.ping;
    }
  }
  return D.known;
}

export function applyCarriers(game, st) {
  for (const c of game.roster.list) {
    const e = c.ent;
    if (!e) continue;
    const carries = !!st && st.phase !== PHASE.over && ((st.flags[0].s === FLAG.carried && st.flags[0].by === c.id)
      || (st.flags[1].s === FLAG.carried && st.flags[1].by === c.id));
    e.ctfCarrier = carries;
    e.ctfSlow = carries ? CTF.carrierSpeed : 1;
  }
}

export function clearCarriers(game) {
  for (const c of game.roster.list) if (c.ent) { c.ent.ctfCarrier = false; c.ent.ctfSlow = 1; }
}
