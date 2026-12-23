// Kill-streak bookkeeping (pure: no THREE, no DOM, nothing mutated). The host alone runs it.
//   state { rows: { [id]: { n, t3, t5 } }, seq }
//   n: kills in a row without dying; t3: holds the small reward (air strike or crate); t5: holds the sentry.
// What counts: a kill of an enemy (the other team) with the player's own weapons, the drone
// included. Not counted: assists, team kills, suicides, and kills made by a reward itself (air strike, sentry).
// A death always sets n back to 0; an earned, unused reward is kept (STREAK.keepOnDeath).
import { STREAK, STREAK_DEFAULTS, STREAK_WEAPONS } from './config_streaks.js';

const REWARD_IDS = new Set(Object.values(STREAK_WEAPONS));
const isId = (x) => Number.isInteger(x) && x > 0 && x <= 1e6;
const isTeam = (t) => t === 0 || t === 1;
const EMPTY = Object.freeze({ n: 0, t3: false, t5: false });

export const newStreaks = () => ({ rows: {}, seq: 0 });
export const rowOf = (state, id) => (state && state.rows[id]) || EMPTY;
export const isRewardWeapon = (w) => REWARD_IDS.has(w);

// does this kill raise the killer's streak?
export function counts({ v, s, w, vTeam, sTeam } = {}) {
  return isId(s) && s !== v && isTeam(sTeam) && isTeam(vTeam) && sTeam !== vTeam && !REWARD_IDS.has(w);
}

// the rewards a streak of n grants on reaching it (only the exact counts: 3 and 5)
export function grants(n) {
  return { t3: n === STREAK.tier3, t5: n === STREAK.tier5 };
}

// one death: { v, s, w, vTeam, sTeam } -> { state, earned: [{ id, tier }] } (a new state when anything changed)
export function onKill(state, k = {}) {
  if (!isId(k.v)) return { state, earned: [] };
  const rows = { ...state.rows };
  const dead = rowOf(state, k.v);
  rows[k.v] = STREAK.keepOnDeath ? { ...dead, n: 0 } : { ...EMPTY };
  const earned = [];
  if (counts(k)) {
    const r = rowOf(state, k.s), n = Math.min(STREAK.maxCount, r.n + 1), g = grants(n);
    if (g.t3 && !r.t3) earned.push({ id: k.s, tier: 3 });
    if (g.t5 && !r.t5) earned.push({ id: k.s, tier: 5 });
    rows[k.s] = { n, t3: r.t3 || g.t3, t5: r.t5 || g.t5 };
  }
  return { state: { rows, seq: state.seq + 1 }, earned };
}

// the reward a use spends: 'strike' and 'crate' spend t3, 'sentry' spends t5
export const tierOf = (kind) => (kind === 'sentry' ? 't5' : kind === 'strike' || kind === 'crate' ? 't3' : null);

// spend a reward: the new state, or null when id does not hold it
export function consume(state, id, kind) {
  const tier = tierOf(kind), r = rowOf(state, id);
  if (!tier || !r[tier]) return null;
  return { rows: { ...state.rows, [id]: { ...r, [tier]: false } }, seq: state.seq + 1 };
}

// a player who left: no row
export function dropRow(state, id) {
  if (!state.rows[id]) return state;
  const rows = { ...state.rows };
  delete rows[id];
  return { rows, seq: state.seq + 1 };
}

// which reward the use key opens first: the sentry, then the small one; null with nothing held
export function nextUse(row) {
  if (!row) return null;
  return row.t5 ? 'sentry' : row.t3 ? 'call' : null;
}

// ---- the host switch (a rules field 'ks', present only when it differs from the preset's default) ----
const flag = (v) => (v === true || v === 1 ? true : v === false || v === 0 ? false : null);
export const presetDefault = (rp) => (Object.prototype.hasOwnProperty.call(STREAK_DEFAULTS, rp) ? STREAK_DEFAULTS[rp] : STREAK_DEFAULTS.standard);

// are rewards on for these match rules?
export function streaksOn(rules) {
  const r = rules && typeof rules === 'object' ? rules : {};
  const f = flag(r.ks);
  return f === null ? presetDefault(r.rp) : f;
}

// the field to carry on a rules object: { ks } only when it overrides the preset, else nothing
export function ksField(r) {
  const f = flag(r && r.ks);
  return f === null || f === presetDefault(r && r.rp) ? {} : { ks: f };
}

// rules with the switch set to on (normalised against the preset)
export function withStreaks(rules, on) {
  const { ks, ...rest } = rules || {};
  return { ...rest, ...ksField({ rp: rest.rp, ks: !!on }) };
}
