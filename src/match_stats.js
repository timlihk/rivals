// Per-player stats of a team match for the end screen (pure: no THREE / DOM; tests in test/match_stats.test.mjs).
//   damage        credited by the victim's owner when a hit lands (the hp it really lost, overkill and refused
//                 hits left out): tally { [shooterId]: dmg }
//   shots / hits  counted by the shooter's owner: the local player's arsenal, the host's bots (countShot /
//                 countHit: at most one hit and one headshot per shot, like the arsenal's bullets)
// A client reports its totals to the host ('ps' { sh, hi, hd, dm: [[shooter, dmg], ...] }, cumulative, so a
// repeat or a late one is harmless). The host sums its own tally and every report into rows
// [id, dmg, shots, hits, heads] (statRows) and sends them with 'end' (st), plus one 'sc' with st when late
// reports change them. Every count is a whole number in 0..STAT_MAX; hits <= shots, heads <= hits.
// Nothing is mutated: every function returns a new object (or the same one when nothing changes).
import { TEAM } from './config_team.js';
import { NET_LIMITS } from './config_net.js';

export const STAT_MAX = 1e6;
const isId = (x) => Number.isInteger(x) && x > 0 && x <= NET_LIMITS.id;
const isCount = (x) => Number.isInteger(x) && x >= 0 && x <= STAT_MAX;
const ZERO = { sh: 0, hi: 0, hd: 0 };

// amount of damage that shooter s did to victim v (v === s: self damage, not credited)
export function addDamage(tally, s, amount, v) {
  if (!isId(s) || s === v || !(amount > 0) || !Number.isFinite(amount)) return tally;
  return { ...tally, [s]: Math.min(STAT_MAX, (tally[s] || 0) + amount) };
}

// shot counters of the combatants this client fires for: { [id]: { sh, hi, hd, hitAt, headAt } }
export function countShot(shots, id) {
  const r = shots[id] || { ...ZERO, hitAt: -1, headAt: -1 };
  return { ...shots, [id]: { ...r, sh: Math.min(STAT_MAX, r.sh + 1) } };
}

export function countHit(shots, id, head) {
  const r = shots[id];
  if (!r || !r.sh) return shots;
  const hit = r.hitAt !== r.sh, hd = head && r.headAt !== r.sh;
  if (!hit && !hd) return shots;
  return { ...shots, [id]: { ...r, hi: r.hi + (hit ? 1 : 0), hitAt: r.sh, hd: r.hd + (hd ? 1 : 0), headAt: hd ? r.sh : r.headAt } };
}

export const shotTotals = (shots, id) => { const r = shots[id]; return r ? { sh: r.sh, hi: r.hi, hd: r.hd } : { ...ZERO }; };

// hits never above shots, heads never above hits (the arsenal counts a flame's ticks as hits)
function clampShots(sh, hi, hd) {
  const h = Math.min(hi, sh);
  return { sh, hi: h, hd: Math.min(hd, h) };
}

const tallyList = (tally) => Object.keys(tally).map(Number).filter(isId).sort((a, b) => a - b)
  .map((id) => [id, Math.round(tally[id])]).filter((r) => isCount(r[1]));

// at most TEAM.scRowsMax entries (the host refuses more): after many human / bot replacements the shooters
// still in the match (keep) stay in the report, then the newest ones; the oldest go first
function fitTally(list, keep) {
  if (list.length <= TEAM.scRowsMax) return list;
  const inMatch = new Set(keep || []), newest = [...list].reverse();
  return [...newest.filter((r) => inMatch.has(r[0])), ...newest.filter((r) => !inMatch.has(r[0]))]
    .slice(0, TEAM.scRowsMax).sort((a, b) => a[0] - b[0]);
}

// a client's report: its own player's shots and the damage its combatants took, by shooter.
// keep: the ids of the shooters still in the match, which a capped report must not lose
export function psMsg(totals, tally, keep) {
  const s = clampShots(...[totals.sh, totals.hi, totals.hd].map((x) => Math.min(STAT_MAX, Math.max(0, Math.round(x || 0)))));
  return { t: 'ps', ...s, dm: fitTally(tallyList(tally), keep) };
}

export const psChanged = (a, b) => !a || a.sh !== b.sh || a.hi !== b.hi || a.hd !== b.hd || JSON.stringify(a.dm) !== JSON.stringify(b.dm);

// a 'ps' as received -> { sh, hi, hd, dm: { [shooter]: dmg } } or null
export function cleanPs(d) {
  if (!d || typeof d !== 'object' || Array.isArray(d) || !isCount(d.sh) || !isCount(d.hi) || !isCount(d.hd)) return null;
  const list = d.dm === undefined ? [] : d.dm;
  if (!Array.isArray(list) || list.length > TEAM.scRowsMax) return null;
  const dm = {};
  for (const r of list) {
    if (!Array.isArray(r) || r.length !== 2 || !isId(r[0]) || !isCount(r[1]) || dm[r[0]] !== undefined) return null;
    dm[r[0]] = r[1];
  }
  return { ...clampShots(d.sh, d.hi, d.hd), dm };
}

// the host's rows for the combatants in ids: own (its tally), shots (its player's and bots' totals),
// reports ({ [reporterId]: cleanPs result }: a reporter's shots are its own player's)
export function statRows({ ids, own = {}, shots = {}, reports = {} }) {
  return [...new Set(ids)].filter(isId).sort((a, b) => a - b).map((id) => {
    let dmg = own[id] || 0;
    for (const r of Object.values(reports)) dmg += r.dm[id] || 0;
    const s = reports[id] || shots[id] || ZERO;
    const c = clampShots(s.sh, s.hi, s.hd);
    return [id, Math.min(STAT_MAX, Math.round(dmg)), c.sh, c.hi, c.hd];
  });
}

// the st field of an 'end' / 'sc' -> rows or null
export function cleanStatRows(v) {
  if (!Array.isArray(v) || v.length > TEAM.scRowsMax) return null;
  const ids = new Set(), out = [];
  for (const r of v) {
    if (!Array.isArray(r) || r.length !== 5 || !isId(r[0]) || ids.has(r[0]) || !r.slice(1).every(isCount)) return null;
    ids.add(r[0]);
    const c = clampShots(r[2], r[3], r[4]);
    out.push([r[0], r[1], c.sh, c.hi, c.hd]);
  }
  return out;
}

// rows -> { [id]: { dmg, heads, acc } } for the end screen (acc 0..1, 0 with no shots)
export function statsById(rows) {
  const out = {};
  for (const [id, dmg, sh, hi, hd] of Array.isArray(rows) ? rows : []) out[id] = { dmg, heads: hd, acc: sh ? hi / sh : 0 };
  return out;
}
