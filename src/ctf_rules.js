// Capture the Flag rules (pure: no DOM, no three.js, no network).
//   createState({ bases: [[x, y, z] blue, [x, y, z] red], rules: { caps, dur } })
//   step(state, inputs, dt, place?)   one host tick; inputs [{ id, team, alive, can, x, y, z }]
//     can:   this combatant may pick up the enemy flag (not spawn-protected, not piloting a drone)
//     place: (x, y, z) -> [x, y, z] | null   where a dropped flag comes to rest (the nav grid's ground);
//            null (water, the void) sends the flag home at once. Omitted: it stays where the carrier was.
// Flag i belongs to team i and stands at bases[i]. The enemy takes it by touching it; the carrier scores at
// its own base while its own flag is home. A carrier who dies, or whose player is gone (disconnected), drops
// it; its own team returns a dropped flag by touching it, the enemy picks it up, and after CTF.returnTime it
// goes home by itself. First to rules.caps, or the most captures at the clock; level at the clock is
// overtime (the next capture wins) and a draw when overtime runs out.
// step() mutates the state (the host ticks it 20 times a second; nothing is allocated per tick).
import { CTF } from './config_ctf.js';

export const FLAG = Object.freeze({ home: 0, carried: 1, dropped: 2 });
export const PHASE = Object.freeze({ live: 0, overtime: 1, over: 2 });
export const DRAW = 2; // state.win: -1 running, 0 blue, 1 red, 2 draw
// the last thing that happened to a flag (flag.ev): what a guest's announcer says when flag.seq moves on
export const EV = Object.freeze({ none: 0, take: 1, pick: 2, drop: 3, ret: 4, auto: 5, capture: 6 });
export const EV_NAME = ['none', 'take', 'pick', 'drop', 'return', 'auto', 'capture'];

const US = 1e6;
const finite = Number.isFinite;
const isTeam = (t) => t === 0 || t === 1;

export function normRules(r = {}) {
  const caps = Number.isInteger(r.caps) && r.caps >= 1 && r.caps <= CTF.capsMax ? r.caps : CTF.caps;
  const dur = finite(r.dur) && r.dur >= CTF.durationMin ? Math.round(r.dur) : CTF.duration;
  const ot = finite(r.ot) && r.ot >= 0 ? Math.round(r.ot) : CTF.overtime;
  return { caps, dur, ot, durUs: dur * US, otUs: ot * US };
}

const newFlag = (b) => ({ s: FLAG.home, by: 0, x: b[0], y: b[1], z: b[2], back: 0, seq: 0, ev: EV.none, evId: 0 });

export function createState({ bases, rules } = {}) {
  const b = [0, 1].map((i) => {
    const p = bases && bases[i];
    return Array.isArray(p) && p.every(finite) ? [p[0], p[1], p[2]] : [i ? 20 : -20, 0, 0];
  });
  const ev = [];
  for (let i = 0; i < 8; i++) ev.push({ type: '', flag: -1, team: -1, id: 0 });
  return {
    rules: normRules(rules), bases: b, us: 0, phase: PHASE.live, win: -1, score: [0, 0],
    flags: [newFlag(b[0]), newFlag(b[1])], ev, evN: 0,
  };
}

function emit(st, type, flag, team, id) {
  if (st.evN >= st.ev.length) st.ev.push({ type: '', flag: -1, team: -1, id: 0 });
  const e = st.ev[st.evN++];
  e.type = type; e.flag = flag; e.team = team; e.id = id;
}

function mark(f, ev, id) { f.seq = (f.seq + 1) & 0xffff; f.ev = ev; f.evId = id; }

function goHome(st, i, ev, id) {
  const f = st.flags[i], b = st.bases[i];
  f.s = FLAG.home; f.by = 0; f.back = 0; f.x = b[0]; f.y = b[1]; f.z = b[2];
  mark(f, ev, id);
}

const near = (p, x, y, z, r) => {
  const dx = p.x - x, dz = p.z - z;
  return dx * dx + dz * dz <= r * r && Math.abs(p.y - y) <= CTF.touchDy;
};

function inputOf(inputs, id) {
  for (let k = 0; k < inputs.length; k++) if (inputs[k] && inputs[k].id === id) return inputs[k];
  return null;
}

// the nearest living combatant of `team` touching (x, y, z); `need` also asks for p.can
function toucher(inputs, team, x, y, z, need) {
  let best = null, bd = Infinity;
  for (let k = 0; k < inputs.length; k++) {
    const p = inputs[k];
    if (!p || !p.alive || p.team !== team || (need && !p.can) || !near(p, x, y, z, CTF.touch)) continue;
    const d = (p.x - x) * (p.x - x) + (p.z - z) * (p.z - z);
    if (d < bd) { bd = d; best = p; }
  }
  return best;
}

// is `id` already carrying a flag? (one flag at a time; only the enemy one can be carried anyway)
const carrying = (st, id) => st.flags.some((f) => f.s === FLAG.carried && f.by === id);

function dropFlag(st, i, place) {
  const f = st.flags[i], id = f.by;
  const at = place ? place(f.x, f.y, f.z) : [f.x, f.y, f.z];
  if (!at) { goHome(st, i, EV.auto, 0); emit(st, 'drop', i, 1 - i, id); emit(st, 'return', i, i, 0); return; }
  f.s = FLAG.dropped; f.by = 0; f.x = at[0]; f.y = at[1]; f.z = at[2];
  f.back = st.us + CTF.returnTime * US;
  mark(f, EV.drop, id);
  emit(st, 'drop', i, 1 - i, id);
}

// carried flags follow their carriers; a carrier who died or is gone drops it; dropped flags time out
function moveFlags(st, inputs, place) {
  for (let i = 0; i < 2; i++) {
    const f = st.flags[i];
    if (f.s === FLAG.carried) {
      const p = inputOf(inputs, f.by);
      // a dead carrier drops it where it fell; a vanished one where it was last seen
      if (p && p.team === 1 - i) { f.x = p.x; f.y = p.y; f.z = p.z; }
      if (!p || !p.alive || p.team !== 1 - i) dropFlag(st, i, place);
    } else if (f.s === FLAG.dropped && st.us >= f.back) {
      goHome(st, i, EV.auto, 0);
      emit(st, 'return', i, i, 0);
    }
  }
}

function touches(st, inputs) {
  for (let i = 0; i < 2; i++) {
    const f = st.flags[i];
    if (f.s === FLAG.carried) continue;
    if (f.s === FLAG.dropped) {
      // a defender touching its own dropped flag returns it (and beats an attacker touching it the same tick)
      const own = toucher(inputs, i, f.x, f.y, f.z, false);
      if (own) { goHome(st, i, EV.ret, own.id); emit(st, 'return', i, i, own.id); continue; }
    }
    const foe = toucher(inputs, 1 - i, f.x, f.y, f.z, true);
    if (!foe || carrying(st, foe.id)) continue;
    const ev = f.s === FLAG.home ? EV.take : EV.pick;
    f.s = FLAG.carried; f.by = foe.id; f.back = 0; f.x = foe.x; f.y = foe.y; f.z = foe.z;
    mark(f, ev, foe.id);
    emit(st, ev === EV.take ? 'take' : 'pick', i, 1 - i, foe.id);
  }
}

function end(st, win) {
  st.phase = PHASE.over; st.win = win;
  emit(st, 'win', -1, win, 0);
}

function captures(st) {
  for (let i = 0; i < 2 && st.phase !== PHASE.over; i++) {
    const f = st.flags[i], team = 1 - i, home = st.bases[team];
    if (f.s !== FLAG.carried || st.flags[team].s !== FLAG.home) continue;
    const dx = f.x - home[0], dz = f.z - home[2];
    if (dx * dx + dz * dz > CTF.capture * CTF.capture || Math.abs(f.y - home[1]) > CTF.touchDy) continue;
    const id = f.by;
    st.score[team] = Math.min(255, st.score[team] + 1);
    goHome(st, i, EV.capture, id);
    emit(st, 'capture', i, team, id);
    if (st.score[team] >= st.rules.caps || st.phase === PHASE.overtime) end(st, team);
  }
}

function clock(st) {
  if (st.phase === PHASE.live && st.us >= st.rules.durUs) {
    const [b, r] = st.score;
    if (b !== r) end(st, b > r ? 0 : 1);
    else if (st.rules.otUs > 0) { st.phase = PHASE.overtime; emit(st, 'overtime', -1, -1, 0); }
    else end(st, DRAW);
  } else if (st.phase === PHASE.overtime && st.us >= st.rules.durUs + st.rules.otUs) end(st, DRAW);
}

export function step(st, inputs, dt, place) {
  if (!st) return st;
  st.evN = 0;
  if (st.phase === PHASE.over) return st;
  st.us += Math.max(0, Math.round((finite(dt) ? dt : 0) * US));
  const list = Array.isArray(inputs) ? inputs : [];
  moveFlags(st, list, place);
  touches(st, list);
  captures(st);
  if (st.phase !== PHASE.over) clock(st);
  return st;
}

// seconds left on the clock (overtime counts its own two minutes)
export function timeLeft(st) {
  if (!st) return 0;
  const end = st.rules.durUs + (st.phase === PHASE.overtime ? st.rules.otUs : 0);
  return Math.max(0, (end - st.us) / US);
}

// seconds until a dropped flag goes home by itself (0 otherwise)
export const returnLeft = (st, i) => (st && st.flags[i].s === FLAG.dropped ? Math.max(0, (st.flags[i].back - st.us) / US) : 0);

// the combatant carrying team `team`'s flag (0: nobody)
export const carrierOf = (st, team) => (st && isTeam(team) && st.flags[team].s === FLAG.carried ? st.flags[team].by : 0);

// which flag (if any) combatant `id` carries: -1 none
export function carriedBy(st, id) {
  if (!st || !id) return -1;
  for (let i = 0; i < 2; i++) if (st.flags[i].s === FLAG.carried && st.flags[i].by === id) return i;
  return -1;
}
