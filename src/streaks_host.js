// The host's authority over the streak rewards. Every function takes the Streaks
// runtime (src/streaks_play.js) as sk; sk.S is the state { rows, seq, turrets, crates, strikes }.
//   hostKill(sk, k)              a death from the match's kill events: streaks and rewards
//   request(sk, fromId, q)       a use / take / hurt from a player (the host's own, a bot's, or a 'ku' message)
//   hostStep(sk, dt, now)        sentries think and fire, crates age, strikes expire, leavers' things go
// Nothing a client sends is taken on trust: the reward must be held, the spot must be in range and in sight of the
// player's position as the host sees it, a crate must be close, and requests are rate limited per player.
import * as T from 'three';
import { CRATE, SENTRY, STREAK_NET as N, STRIKE, STREAK_WEAPONS } from './config_streaks.js';
import { onKill, consume, dropRow, rowOf } from './streaks_rules.js';
import { createTurret, stepTurret, hurtTurret, sensor } from './streaks_turret.js';
import { createCrate, ageCrate, canTake, take, crateExpired, emptied } from './streaks_crate.js';
import { strikeOver, callInRange } from './streaks_strike.js';
import { sentrySpot, floorAt, seesSpot } from './streaks_place.js';
import { smokeBlocks } from './bot_smoke.js';
import { maxDamage } from './net_validate.js';
import { shotCost, takeBudget } from './net_rate.js';
import { NET_LIMITS as L } from './config_net.js';

const _e = new T.Vector3(), _c = new T.Vector3(), _d = new T.Vector3(), _ray = { end: 0 };
const EYE_FALLBACK = 1.55, REMOTE_PLACE_SLACK = 1.5;

export const eyeOf = (ent, out) => (ent.eyePos ? ent.eyePos(out) : ent.eye ? ent.eye(out) : out.set(ent.body.x, ent.body.y + EYE_FALLBACK, ent.body.z));
const teamOf = (sk, id) => sk.g.roster.teamOf(id);

export function hostKill(sk, k) {
  const { state } = onKill(sk.S, { v: k.v, s: k.s, w: k.w, vTeam: teamOf(sk, k.v), sTeam: teamOf(sk, k.s) });
  if (state === sk.S) return;
  sk.S = { ...sk.S, rows: state.rows, seq: sk.S.seq + 1 };
  sk.dirty = true;
}

function spend(sk, id, kind) {
  const next = consume(sk.S, id, kind);
  if (!next) return false;
  sk.S = { ...sk.S, rows: next.rows, seq: sk.S.seq + 1 };
  return true;
}

const newId = (sk) => (sk.nextId = (sk.nextId % 1e6) + 1);

function useStrike(sk, c, q) {
  const p = q.p && { x: q.p[0], y: q.p[1], z: q.p[2] };
  if (!p || sk.S.strikes.length >= N.maxStrikes) return 'full';
  const eye = eyeOf(c.ent, _e), slack = c.kind === 'remote' ? REMOTE_PLACE_SLACK : 0;
  if (!callInRange(eye, p, STRIKE.range + slack * 4)) return 'range';
  if (!seesSpot(sk.g.physics, eye, p, 0.4 + slack)) return 'sight';
  if (!spend(sk, c.id, 'strike')) return 'held';
  const yaw = Number.isFinite(q.y) ? q.y : c.ent.yaw || 0;
  sk.S = { ...sk.S, strikes: [...sk.S.strikes, { id: newId(sk), owner: c.id, team: c.team, x: p.x, y: p.y, z: p.z, yaw, t0: sk.now() }] };
  return 'ok';
}

function useCrate(sk, c) {
  if (sk.S.crates.length >= N.maxCrates) return 'full';
  const b = c.ent.body, y = floorAt(sk.g.physics, b.x, b.y, b.z) ?? b.y;
  if (!spend(sk, c.id, 'crate')) return 'held';
  sk.S = { ...sk.S, crates: [...sk.S.crates, createCrate({ id: newId(sk), owner: c.id, team: c.team, x: b.x, y, z: b.z })] };
  return 'ok';
}

function useSentry(sk, c, q) {
  if (sk.S.turrets.length >= N.maxTurrets || sk.S.turrets.some((s) => s.owner === c.id)) return 'full';
  const yaw = Number.isFinite(q.y) ? q.y : c.ent.yaw || 0, b = c.ent.body;
  const at = sentrySpot(sk.g.physics, b, yaw);
  if (q.p && c.kind === 'remote') { // a remote player's own spot: near its body as the host sees it, and it must fit
    const p = { x: q.p[0], y: q.p[1], z: q.p[2] };
    if (Math.hypot(p.x - b.x, p.z - b.z) > SENTRY.placeMax + REMOTE_PLACE_SLACK) return 'range';
    const fit = sentrySpot(sk.g.physics, { x: p.x + Math.sin(yaw) * SENTRY.place, y: p.y, z: p.z + Math.cos(yaw) * SENTRY.place }, yaw);
    if (!fit.ok) return 'spot';
    Object.assign(at, fit);
  } else if (!at.ok) return 'spot';
  if (!spend(sk, c.id, 'sentry')) return 'held';
  sk.S = { ...sk.S, turrets: [...sk.S.turrets, createTurret({ id: newId(sk), owner: c.id, team: c.team, x: at.x, y: at.y, z: at.z, yaw })] };
  return 'ok';
}

function useTake(sk, c, q) {
  const crate = sk.S.crates.find((x) => x.id === q.i), b = c.ent.body;
  if (!crate || !canTake(crate, { id: c.id, team: c.team, x: b.x, y: b.y, z: b.z }, c.kind === 'remote' ? CRATE.hostSlack : 0)) return 'refused';
  sk.S = { ...sk.S, crates: sk.S.crates.map((x) => (x === crate ? take(x, c.id) : x)) };
  if (c.kind === 'bot') refillBot(c.ent);
  return 'ok';
}

function useHurt(sk, from, q) {
  const s = sk.S.turrets.find((t) => t.owner === q.o), shooter = sk.g.roster.get(q.s);
  if (!s || !shooter || shooter.team === s.team) return 'refused';
  if (q.s !== from && !(shooter.kind === 'bot' && from === sk.g.roster.me)) return 'refused'; // itself, or the host for its bots
  if (!(q.dmg >= 0) || q.dmg > Math.max(maxDamage(q.w), maxDamage('grenade'))) return 'refused';
  if (!takeBudget(sk.hurtBudget, q.s, sk.g.time * 1000, shotCost(q.w, q.dmg), L.hitRate, L.hitBurst)) return 'rate';
  sk.S = { ...sk.S, turrets: sk.S.turrets.map((t) => (t === s ? hurtTurret(t, q.dmg) : t)) };
  return 'ok';
}

// q: { k: 'strike' | 'crate' | 'sentry' | 'take' | 'hurt', p, y, i, o, s, dmg, w } -> 'ok' or a refusal reason
// Per-sender budgets (maps keyed by combatant id, so never larger than the roster; emptied with the match):
// damage to a sentry costs its shooter the seconds of shooting it stands for (src/net_rate.js shotCost, as the
// victim-side hit budget), every other request one token of NET_LIMITS.kuRate / kuBurst, and uses are spaced STREAK_NET.reqGap.
export function request(sk, fromId, q) {
  if (!sk.g.isHost || !q) return 'host';
  const c = sk.g.roster.get(fromId), ms = sk.g.time * 1000;
  if (!c) return 'who';
  if (q.k === 'hurt') { const r = useHurt(sk, fromId, q); if (r === 'ok') sk.dirty = true; return r; }
  if (!takeBudget(sk.reqBudget, fromId, ms, 1, L.kuRate, L.kuBurst)) return 'rate';
  if (q.k !== 'take') {
    const last = sk.lastReq.get(fromId) ?? -1e9;
    if (sk.g.time - last < N.reqGap) return 'rate';
    sk.lastReq.set(fromId, sk.g.time);
  }
  if (!c.ent || !c.ent.alive) return 'dead';
  const r = q.k === 'strike' ? useStrike(sk, c, q) : q.k === 'crate' ? useCrate(sk, c) : q.k === 'sentry' ? useSentry(sk, c, q)
    : q.k === 'take' ? useTake(sk, c, q) : 'kind';
  if (r === 'ok') sk.dirty = true;
  return r;
}

// ---- refills ---------------------------------------------------------------------------------------------
export function refillBot(bot) {
  for (const st of Object.values(bot.weapons || {})) if (st && !st.reloading && st.reset) st.reset();
  bot.grenades = bot.diff?.grenades ?? bot.grenades;
  if (bot.alive) bot.hp = Math.max(bot.hp, CRATE.heal);
}

// ---- the sentries' eyes and guns ----------------------------------------------------------------------------
function sees(sk, s, ent) {
  const e = sensor(s), c = ent.chest(_c), g = sk.g;
  if (!g.physics.los(e.x, e.y, e.z, c.x, c.y, c.z)) return false;
  _e.set(e.x, e.y, e.z); _d.subVectors(c, _e); _ray.end = _d.length(); _d.divideScalar(_ray.end || 1);
  return !smokeBlocks(g, _e, _d, _ray);
}

function targetsFor(sk, s) {
  const out = [];
  for (const c of sk.g.roster.list) {
    const e = c.ent;
    if (!e || !e.alive || c.team === s.team || c.team < 0) continue;
    if (e.protectedUntil > sk.g.time) continue; // spawn protection: not a target
    const p = e.chest(_c);
    out.push({ id: c.id, x: p.x, y: p.y, z: p.z, vx: e.body.vx || 0, vz: e.body.vz || 0, ent: e });
  }
  return out;
}

const hitWorld = {};
function fire(sk, s, dir) {
  const g = sk.g, e = sensor(s), range = SENTRY.range + 4;
  const wall = g.physics.raycast(e.x, e.y, e.z, dir.x, dir.y, dir.z, range, hitWorld, true) ? hitWorld.t : range;
  const h = g.roster.rayHit(s.owner, e.x, e.y, e.z, dir.x, dir.y, dir.z, wall);
  if (!h || h.zone === 'drone' || h.zone === 'turret') return;
  const zone = h.zone === 'limb' ? 'limb' : 'body', dmg = zone === 'limb' ? SENTRY.dmg * 0.7 : SENTRY.dmg;
  g.hit(h.c.id, dmg, zone, h.point, STREAK_WEAPONS.sentry, s.owner, { from: { x: s.x, z: s.z } });
}

function stepSentries(sk, dt) {
  const keep = [];
  for (const s of sk.S.turrets) {
    const targets = targetsFor(sk, s);
    const r = stepTurret(s, dt, { time: sk.g.time, targets, sees: (id) => { const t = targets.find((x) => x.id === id); return !!t && sees(sk, s, t.ent); }, rng: Math.random });
    if (r.dead) { sk.dirty = true; sk.onSentryGone?.(s, r.dead); continue; }
    for (const d of r.shots) fire(sk, r.state, d);
    if (r.spotted || r.state.firing !== s.firing || r.state.tgt !== s.tgt) sk.dirty = true;
    keep.push(r.state);
  }
  return keep;
}

export function hostStep(sk, dt, now) {
  const R = sk.g.roster, here = (id) => !!R.get(id);
  let rows = sk.S.rows;
  for (const id of Object.keys(rows).map(Number)) if (!here(id)) rows = dropRow({ rows, seq: 0 }, id).rows;
  for (const id of sk.botMemo.keys()) if (!here(id)) sk.botMemo.delete(id); // bots that left
  const turrets = stepSentries(sk, dt).filter((s) => here(s.owner));
  const crates = sk.S.crates.map((c) => ageCrate(c, dt)).filter((c) => here(c.owner) && !crateExpired(c) &&
    !emptied(c, R.list.filter((m) => m.team === c.team).map((m) => m.id)));
  const strikes = sk.S.strikes.filter((a) => here(a.owner) && !strikeOver(a, now));
  if (crates.length !== sk.S.crates.length || strikes.length !== sk.S.strikes.length || turrets.length !== sk.S.turrets.length || rows !== sk.S.rows) sk.dirty = true;
  sk.S = { ...sk.S, rows, turrets, crates, strikes };
}

export const heldBy = (sk, id) => rowOf(sk.S, id);
