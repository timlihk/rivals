// Capture the Flag numbers for the match-end screen (pure: no DOM, no three.js).
// The host counts, per player, what the rules (src/ctf_rules.js) and its own kill scoring already decide:
//   cap  flag captures (a 'capture' event names the carrier)
//   ret  returns of the player's own dropped flag by touch (a 'return' event with an id; id 0 is the timer)
//   ck   kills of an enemy flag carrier (the victim carried a flag when the host scored the kill)
// They ride the existing match-end row 'mx' in the Hold slots [cap, def, holdS] = [cap, ret, ck], so no new wire
// field is needed and the row's bounds (MATCHEND.mxMaxVal / mxMaxTimeS) still hold.
import { FLAG } from './ctf_rules.js';

export const newCtfTally = () => ({ cap: {}, ret: {}, ck: {} });

const isId = (id) => Number.isInteger(id) && id > 0;
const bump = (tally, key, id) => ({ ...tally, [key]: { ...tally[key], [id]: (tally[key][id] || 0) + 1 } });

// the events of the rules' last step (st.ev[0 .. st.evN)) -> a new tally
export function tallyCtfEvents(tally, st) {
  let out = tally;
  const n = st && Number.isInteger(st.evN) ? st.evN : 0;
  for (let i = 0; i < n; i++) {
    const e = st.ev[i];
    if (!e || !isId(e.id)) continue;
    if (e.type === 'capture') out = bump(out, 'cap', e.id);
    else if (e.type === 'return') out = bump(out, 'ret', e.id);
  }
  return out;
}

// true when combatant id carries a flag in state st
export function carriesFlag(st, id) {
  return !!(st && Array.isArray(st.flags) && isId(id) && st.flags.some((f) => f && f.s === FLAG.carried && f.by === id));
}

// a kill k { v, s } the host scored: one carrier kill for the shooter when the victim carried a flag
export function tallyCarrierKill(tally, st, k, hostile) {
  if (!k || !isId(k.s) || k.s === k.v || !hostile || !carriesFlag(st, k.v)) return tally;
  return bump(tally, 'ck', k.s);
}

// the board packExtraRows (src/matchend_net.js) reads for the [cap, def, holdS] slots
export function ctfBoard(tally) {
  if (!tally) return null;
  const ids = new Set([...Object.keys(tally.cap), ...Object.keys(tally.ret), ...Object.keys(tally.ck)]);
  const byId = {};
  for (const id of ids) byId[id] = { cap: tally.cap[id] || 0, def: tally.ret[id] || 0, time: tally.ck[id] || 0 };
  return { byId };
}

// a merged match-end row of a CTF match: the Hold slots read as CTF numbers
export const ctfRow = (r) => (r ? { ...r, ret: r.def, ck: r.holdS } : r);
