// Team Deathmatch rules: score keeping for the host, snapshots for everyone else (pure: no THREE / DOM).
//   state { rules: { kills, mins, ff }, k: [blue, red], tab: { [id]: { k, d } }, seen: { 'v:l': 1 }, seq }
// The victim's owner reports each death once per life ('kill' { v, s, l }); the host applies it here
// (idempotent per victim and life), then broadcasts snapshot() as 'sc'. Clients merge() the snapshots.
// Every function returns a new state (or the same one when nothing changes); nothing is mutated.
import { TEAM } from './config_team.js';
import { wireRules } from './rules.js';
import { killcamRule } from './killcam_plan.js';
import { ksField } from './streaks_rules.js';
import { wireDrone } from './drone_rules.js';

const MAX_INT = 1e6;   // larger counters in a snapshot are garbage
const isCount = (x) => Number.isInteger(x) && x >= 0 && x <= MAX_INT;
const isId = (x) => Number.isInteger(x) && x > 0 && x <= MAX_INT;
const isTeam = (t) => t === 0 || t === 1;

// Rules from the network or the lobby: only the allowed options; friendly fire stays off.

export function normRules(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  return {
    kills: TEAM.killOptions.includes(r.kills) ? r.kills : TEAM.kills,
    mins: TEAM.minOptions.includes(r.mins) ? r.mins : TEAM.mins,
    ff: false,
    ...(r.companions === true ? { companions:true } : {}),
    ...(r.noAssist === true ? { noAssist: true } : {}),
    ...(Number.isInteger(r.caps) ? { caps: r.caps } : {}), // Capture the Flag's limit (range-checked in ctf_rules.js)
    specials: !(r.specials === false || r.specials === 0),
    ...killcamRule(r), // the host switched the kill replay off: kc false (src/killcam_plan.js)
    ...wireRules(r), // rule preset rp (+ rff): only when not standard (src/rules.js)
    ...wireDrone(r), // the drone rule: only when not the default (src/drone_rules.js)
    ...ksField({ ks: r.ks, rp: wireRules(r).rp }), // kill-streak switch: only when not the preset's default
  };
}

export function newMatch(rules = {}) {
  return { rules: normRules(rules), k: [0, 0], tab: {}, seen: {}, seq: 0 };
}

// ms left on the clock (t0, serverNow: server ms)
export const timeLeft = (t0, dur, serverNow) => Math.max(0, t0 + dur - serverNow);

const row = (tab, id) => tab[id] || { k: 0, d: 0 };

// A death: { v victim, s shooter (0 / missing / v = suicide), l victim's life counter, vTeam, sTeam }.
// The victim always gets a death; an enemy shooter gets a kill and +1 for their team. Suicides and
// teamkills change no score.
export function applyKill(state, { v, s, l, vTeam, sTeam } = {}) {
  if (!isId(v) || !isCount(l)) return state;
  const key = `${v}:${l}`;
  if (state.seen[key]) return state;
  const tab = { ...state.tab, [v]: { ...row(state.tab, v), d: row(state.tab, v).d + 1 } };
  let k = state.k;
  const scores = isId(s) && s !== v && isTeam(sTeam) && isTeam(vTeam) && sTeam !== vTeam;
  if (scores) {
    tab[s] = { ...row(state.tab, s), k: row(state.tab, s).k + 1 };
    k = sTeam === 0 ? [k[0] + 1, k[1]] : [k[0], k[1] + 1];
  }
  return { ...state, k, tab, seen: { ...state.seen, [key]: 1 }, seq: state.seq + 1 };
}

// null while the match runs, else { win: 0 | 1 | 'draw' }: the kill limit, then the clock
export function verdict(state, msLeft) {
  const [b, r] = state.k, lim = state.rules.kills;
  if (b >= lim || r >= lim) return { win: b === r ? 'draw' : (b > r ? 0 : 1) };
  if (msLeft > 0) return null;
  return { win: b === r ? 'draw' : (b > r ? 0 : 1) };
}

// the host's 'sc' message: rows sorted by id; pings: { [id]: ms }
export function snapshot(state, pings = {}) {
  const tab = Object.keys(state.tab).map(Number).sort((a, b) => a - b).map((id) => {
    const p = pings[id];
    return [id, state.tab[id].k, state.tab[id].d, Number.isFinite(p) && p >= 0 ? Math.round(p) : 0];
  });
  return { k: [...state.k], tab, seq: state.seq };
}

export function validSc(sc) {
  if (!sc || typeof sc !== 'object' || !isCount(sc.seq)) return false;
  if (!Array.isArray(sc.k) || sc.k.length !== 2 || !sc.k.every(isCount)) return false;
  if (!Array.isArray(sc.tab) || sc.tab.length > TEAM.scRowsMax) return false;
  return sc.tab.every((r) => Array.isArray(r) && r.length === 4 && isId(r[0]) && r.slice(1).every(isCount));
}

// a client takes the host's snapshot when it is valid and not older than what it has
export function merge(state, sc) {
  if (!validSc(sc) || sc.seq < state.seq) return state;
  const tab = {};
  for (const [id, k, d] of sc.tab) tab[id] = { k, d };
  return { ...state, k: [sc.k[0], sc.k[1]], tab, seq: sc.seq };
}

// id with the most kills (ties: fewer deaths, then lower id), 0 when nobody has a row
export function mvp(stateOrTab) {
  const tab = stateOrTab && stateOrTab.tab ? stateOrTab.tab : (stateOrTab || {});
  let best = 0, bk = -1, bd = 0;
  for (const id of Object.keys(tab).map(Number).sort((a, b) => a - b)) {
    const { k, d } = tab[id];
    if (k > bk || (k === bk && d < bd)) { best = id; bk = k; bd = d; }
  }
  return best;
}

// a joiner's empty row (the scoreboard lists everyone, even before their first kill or death)
export function addPlayer(state, id) {
  if (!isId(id) || state.tab[id]) return state;
  return { ...state, tab: { ...state.tab, [id]: { k: 0, d: 0 } }, seq: state.seq + 1 };
}

// a leaver's row goes; the team score they earned stays
export function dropPlayer(state, id) {
  if (!state.tab[id]) return state;
  const { [id]: _gone, ...tab } = state.tab;
  return { ...state, tab, seq: state.seq + 1 };
}
