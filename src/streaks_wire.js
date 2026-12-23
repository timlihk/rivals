// Wire format of the kill-streak state (pure: no THREE, no DOM). The host sends { t: 'ks', m, d, ts }: m the match
// id, d the snapshot below; every other client replaces its view with it. Requests go the other way as
// { t: 'ku', k, ... } (src/net_validate.js checks their fields; the host checks the rest: src/streaks_host.js).
//   d = { q: seq,
//         p: [[id, n, r]]                                       r: bit 1 holds the small reward, bit 2 the sentry
//         t: [[id, owner, team, x, y, z, yaw, aim, pitch, hp, left, tgt, firing, spot]]   sentries
//         c: [[id, owner, team, x, y, z, age, [used ids]]]       crates
//         a: [[id, owner, team, x, y, z, yaw, t0]] }             air strikes (t0: ms on the match clock)
// cleanKs(d) returns a fresh, checked copy or null: a list over its cap (NET_LIMITS ks*) refuses the whole snapshot,
// numbers finite and in range, combatant ids within NET_LIMITS.id; only the listed fields are copied.
import { STREAK, STREAK_NET as N, SENTRY } from './config_streaks.js';
import { NET_LIMITS as L } from './config_net.js';

export const KU_KINDS = Object.freeze(['strike', 'crate', 'sentry', 'take', 'hurt']);

const r2 = (v) => Math.round(v * 100) / 100;
const r1 = (v) => Math.round(v * 10) / 10;
const isId = (v) => Number.isInteger(v) && v > 0 && v <= 1e6;           // a reward's own id
const isWho = (v) => Number.isInteger(v) && v > 0 && v <= L.id;         // a combatant id
const isTeam = (v) => v === 0 || v === 1;
const isPos = (v) => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= N.pos;
const isAng = (v) => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= 10;
const inRange = (v, lo, hi) => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;
const isTime = (v) => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1e15;
const bit = (v) => v === 0 || v === 1;

export function encodeKs(S) {
  return {
    q: S.seq | 0,
    p: Object.entries(S.rows).slice(0, N.maxPlayers).map(([id, r]) => [Number(id), r.n, (r.t3 ? 1 : 0) | (r.t5 ? 2 : 0)]),
    t: S.turrets.slice(0, N.maxTurrets).map((s) => [s.id, s.owner, s.team, r2(s.x), r2(s.y), r2(s.z), r2(s.yaw), r2(s.aim), r2(s.pitch),
      Math.round(s.hp), r1(s.left), s.tgt | 0, s.firing ? 1 : 0, s.spot | 0]),
    c: S.crates.slice(0, N.maxCrates).map((c) => [c.id, c.owner, c.team, r2(c.x), r2(c.y), r2(c.z), r1(c.age), c.used.slice(0, N.maxUsed)]),
    a: S.strikes.slice(0, N.maxStrikes).map((a) => [a.id, a.owner, a.team, r2(a.x), r2(a.y), r2(a.z), r2(a.yaw), Math.round(a.t0)]),
  };
}

function rows(list, max, one) {
  if (!Array.isArray(list) || list.length > max) return null;
  const out = [];
  for (const x of list) {
    const c = Array.isArray(x) ? one(x) : null;
    if (!c) return null;
    out.push(c);
  }
  return out;
}

const player = (x) => (x.length === 3 && isWho(x[0]) && Number.isInteger(x[1]) && x[1] >= 0 && x[1] <= STREAK.maxCount &&
  Number.isInteger(x[2]) && x[2] >= 0 && x[2] <= 3 ? { id: x[0], n: x[1], t3: !!(x[2] & 1), t5: !!(x[2] & 2) } : null);

const turret = (x) => (x.length === 14 && isId(x[0]) && isWho(x[1]) && isTeam(x[2]) && isPos(x[3]) && isPos(x[4]) && isPos(x[5]) &&
  isAng(x[6]) && isAng(x[7]) && isAng(x[8]) && inRange(x[9], 0, SENTRY.hp) && inRange(x[10], 0, SENTRY.life) &&
  Number.isInteger(x[11]) && x[11] >= 0 && x[11] <= L.id && bit(x[12]) && Number.isInteger(x[13]) && x[13] >= 0 && x[13] <= 1e6
  ? { id: x[0], owner: x[1], team: x[2], x: x[3], y: x[4], z: x[5], yaw: x[6], aim: x[7], pitch: x[8], hp: x[9], left: x[10],
    tgt: x[11], firing: x[12] === 1, spot: x[13] } : null);

const crate = (x) => (x.length === 8 && isId(x[0]) && isWho(x[1]) && isTeam(x[2]) && isPos(x[3]) && isPos(x[4]) && isPos(x[5]) &&
  inRange(x[6], 0, 1e4) && Array.isArray(x[7]) && x[7].length <= N.maxUsed && x[7].every(isWho)
  ? { id: x[0], owner: x[1], team: x[2], x: x[3], y: x[4], z: x[5], age: x[6], used: x[7].slice() } : null);

const strike = (x) => (x.length === 8 && isId(x[0]) && isWho(x[1]) && isTeam(x[2]) && isPos(x[3]) && isPos(x[4]) && isPos(x[5]) &&
  isAng(x[6]) && isTime(x[7]) ? { id: x[0], owner: x[1], team: x[2], x: x[3], y: x[4], z: x[5], yaw: x[6], t0: x[7] } : null);

export function cleanKs(d) {
  if (!d || typeof d !== 'object' || Array.isArray(d) || !Number.isInteger(d.q) || d.q < 0 || d.q > 1e9) return null;
  const p = rows(d.p, N.maxPlayers, player), t = rows(d.t, N.maxTurrets, turret);
  const c = rows(d.c, N.maxCrates, crate), a = rows(d.a, N.maxStrikes, strike);
  if (!p || !t || !c || !a) return null;
  return { q: d.q, p, t, c, a };
}
