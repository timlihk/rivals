// Co-op Survival host-side glue shared by the game (src/mode_coop.js) and the headless runs (test/helpers/coop_sim.mjs).
// No DOM, no network.
//   restSpot(nav, b)                 where a fallen team-mate is reached and stands up again: the walkable ground
//                                    nearest to the body (a body in the harbour is reached from the quay)
//   blueList(game, D, away)          the blue team as coop_rules.stepMen wants it
//   enemySpot(game, D)               [x, y, z, yaw] where an enemy arrives: out of sight, not next to anyone
//   dressEnemy(game, c, item, n)     a soldier becomes this wave's rusher / marksman / pilot / leader (before its spawn)
//   armEnemy(c)                      its weapon (after its spawn, which picks a kit)
//   lostEnemy(game, c, blues)        true when it got stuck far from everybody
//   flyPilot(game, c, blues)         a drone pilot's launch
//   beaconSpot(game, blues)          { x, y, z } open ground near the team for a wave's beacon, or null
//   clearCoopBots(game)              every pooled soldier is an ordinary one again
import { COOP } from './config_coop.js';
import { BOT_STYLES } from './config_bot_team.js';
import { AI_SPECIALS } from './config_specials.js';
import { DIFFICULTY } from './config.js';
import { enemyDiff, takenOf } from './coop_waves.js';
import { equipDevice, rankOf } from './bot_specials.js';
import { launchScout } from './bot_drone.js';
import { teamSpawnSet } from './maps.js';
import { sizeSoldier } from './coop_looks.js';

const EYE = 1.6;
const REST = { near: 6, far: 40, dy: 3 }; // nav cells, nav cells, m
const styleNamed = (name) => BOT_STYLES.find((s) => s.name === name) || BOT_STYLES[0];
const STYLE = { rusher: 'rusher', marksman: 'marksman', leader: 'anchor', pilot: 'anchor', heavy: 'anchor' };

export function restSpot(nav, b) {
  if (!nav || !nav.nodeAt) return { x: b.x, y: b.y, z: b.z };
  const ok = (n) => n && (!nav.main || nav.main[n.id]);
  const near = nav.nodeAt(b.x, b.y, b.z, REST.near);
  if (ok(near) && Math.abs(near.h - b.y) < REST.dy) return { x: near.x, y: near.h, z: near.z };
  const far = nav.nodeAt(b.x, b.y, b.z, REST.far);
  return ok(far) ? { x: far.x, y: far.h, z: far.z } : near ? { x: near.x, y: near.h, z: near.z } : { x: b.x, y: b.y, z: b.z };
}

// the spot of a fallen combatant, worked out once per death
export function fallenAt(game, D, c) {
  const life = c.ent.life, old = D.rest.get(c.id);
  if (old && old.life === life) return old;
  const s = { ...restSpot(game.nav, c.ent.body), life };
  D.rest.set(c.id, s);
  return s;
}

export function blueList(game, D, away) {
  const out = [];
  for (const c of game.roster.list) {
    if (c.team !== 0 || !c.ent || !c.ent.body) continue;
    const e = c.ent, here = !(e.remote && (!c.seen || (away && away.has(c.owner))));
    if (e.alive && D.rest.has(c.id)) D.rest.delete(c.id);
    const at = e.alive ? e.body : fallenAt(game, D, c);
    out.push({ id: c.id, human: c.kind !== 'bot', here, alive: !!e.alive, x: at.x, y: at.y, z: at.z });
  }
  return out;
}

const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
export function nearest(p, list) {
  let best = null, bd = Infinity;
  for (const o of list) { const d = dist(p, o); if (d < bd) { bd = d; best = o; } }
  return best ? { o: best, d: bd } : null;
}
export const living = (blues) => blues.filter((m) => m.alive && m.here);
const facing = (from, to) => Math.atan2(-(to.x - from[0]), -(to.z - from[2]));

function seenBy(physics, q, list, range) {
  return list.some((m) => Math.hypot(m.x - q[0], m.z - q[2]) < range && physics.los(m.x, m.y + EYE, m.z, q[0], q[1] + EYE, q[2]));
}

export function enemySpot(game, blues, rnd = Math.random) {
  const S = COOP.spawn, nav = game.nav, list = living(blues).length ? living(blues) : blues, ph = game.physics;
  const reds = game.roster.list.filter((c) => c.team === COOP.redTeam && c.ent && c.ent.alive).map((c) => c.ent.body);
  let best = null, bestScore = -Infinity;
  const consider = (q, bonus) => {
    const near = nearest({ x: q[0], z: q[2] }, list);
    if (!near || near.d < S.clear || reds.some((r) => Math.hypot(r.x - q[0], r.z - q[2]) < S.apart)) return false;
    const seen = seenBy(ph, q, list, S.seen);
    const score = bonus - (seen ? 100 : 0) - Math.max(0, Math.abs(q[1] - near.o.y) - S.yBand) * 2 - Math.max(0, near.d - S.ring[1]) * 0.5 + rnd() * 6;
    if (score > bestScore) { bestScore = score; best = [q[0], q[1], q[2], facing(q, near.o)]; }
    return !seen;
  };
  let good = 0;
  for (let i = 0; i < S.tries && good < 4 && nav && nav.nodeAt; i++) {
    const m = list[Math.floor(rnd() * list.length)], a = rnd() * Math.PI * 2, r = S.ring[0] + rnd() * (S.ring[1] - S.ring[0]);
    const n = nav.nodeAt(m.x + Math.cos(a) * r, m.y, m.z + Math.sin(a) * r, 3);
    if (n && (!nav.main || nav.main[n.id]) && consider([n.x, n.h, n.z], 10)) good++;
  }
  if (!good) for (const team of [0, 1]) for (const p of teamSpawnSet(game.map, team).points) consider(p, 0);
  if (best) return best;
  // nothing passed (the team stands near every candidate): the map's spawn point furthest from the nearest player
  // (until 2026-12-26 the red team's first point, wherever the players were: 8 m from one on the Bridge)
  let p = teamSpawnSet(game.map, 1).points[0], far = -1;
  for (const team of [1, 0]) for (const q of teamSpawnSet(game.map, team).points) {
    const near = nearest({ x: q[0], z: q[2] }, list), d = near ? near.d : 0;
    if (d > far) { far = d; p = q; }
  }
  return [p[0], p[1], p[2], list[0] ? facing(p, list[0]) : 0];
}

// length of the walk between two points over the nav grid (Infinity: no way)
function walkLen(nav, a, b) {
  const path = nav.findPath && nav.findPath(a.x, a.y, a.z, b.x, b.y, b.z);
  if (!path || !path.length) return Infinity;
  let len = 0, px = a.x, pz = a.z;
  for (const q of path) { len += Math.hypot(q.x - px, q.z - pz); px = q.x; pz = q.z; }
  return len + Math.hypot(b.x - px, b.z - pz);
}

// near the team but not under its feet, on the main walkable ground, at the team's own height, and near to walk to
// as well: a point 9 m away behind a wall or across the water can be a minute's walk. Of the points
// that pass, one the player can see from where they stand is taken first.
export function beaconSpot(game, blues, rnd = Math.random) {
  const B = COOP.beacon, nav = game.nav, up = living(blues), humans = up.filter((m) => m.human), list = humans.length ? humans : up;
  if (!B || !nav || !nav.randomNear || !list.length) return null;
  const m = list[Math.floor(rnd() * list.length)], ph = game.physics;
  let fair = null;
  for (let i = 0; i < 10; i++) {
    const n = nav.randomNear(m.x, m.y, m.z, B.near[0], B.near[1], 8);
    if (!n || (nav.main && !nav.main[n.id]) || Math.abs(n.h - m.y) > B.dy) continue;
    const spot = { x: n.x, y: n.h, z: n.z };
    if (B.walk > 0 && walkLen(nav, m, spot) > B.walk * Math.max(B.near[0], Math.hypot(n.x - m.x, n.z - m.z))) continue;
    if (!ph || !ph.los || ph.los(m.x, m.y + EYE, m.z, n.x, n.h + EYE, n.z)) return spot;
    fair = fair || spot;
  }
  return fair;
}

export function dressEnemy(game, c, item, wave) {
  const e = c.ent, kind = item.kind;
  e.coopKind = kind;
  e.diff = enemyDiff(kind, item.diff, DIFFICULTY);
  e.coopTaken = takenOf(kind, wave);
  // bot_roles.js matchStyle deals a style once per match; a kind that fights its own way gets that one
  if (e.styleMatch !== game.tdm) { e.styleMatch = game.tdm; e.specialUses = { drone: 0, grapple: 0, shrink: 0 }; e.scoutStart = -Infinity; e.specialReady = e.droneReady = 0; }
  e.style = STYLE[kind] ? styleNamed(STYLE[kind]) : styleNamed(['anchor', 'flanker'][c.id % 2]);
  e.coopMove = null; e.coopGoT = 0;
}

export function armEnemy(game, c) {
  const e = c.ent, gun = (COOP.kinds[e.coopKind] || {}).gun, S = COOP.pilot;
  if (gun && !game.botGun) { e.forceGun = gun; e.current = gun; e.model.setGun(gun); }
  e.protectedUntil = game.time + COOP.spawn.protect;
  if (e.coopKind === 'pilot') e.coopFlyAt = game.time + S.first[0] + Math.random() * (S.first[1] - S.first[0]);
}

// no progress for a while: far away, or hidden for much longer (a corner of the map the route search does not solve)
export function lostEnemy(game, c, blues) {
  const e = c.ent, b = e.body, L = COOP.lost, m = e.coopMove;
  if (!m || Math.hypot(b.x - m.x, b.z - m.z) > L.moved || e.senses.visible || e.piloting) { e.coopMove = { x: b.x, z: b.z, t: game.time }; return false; }
  const idle = game.time - m.t, near = nearest(b, living(blues));
  if (!near || idle < L.after) return false;
  return near.d > L.dist || idle > 2 * L.after;
}

export function flyPilot(game, c, blues) {
  const e = c.ent, sp = game.specials;
  if (e.coopKind !== 'pilot' || !e.alive || e.piloting || game.time < (e.coopFlyAt || 0) || !sp || !sp.allowed(e)) return false;
  const near = nearest(e.body, living(blues));
  if (!near || near.d < COOP.pilot.min || !e.body.onGround || e.senses.visible) return false;
  e.coopFlyAt = game.time + COOP.pilot.every;
  sp.stock.forget(c.id); // the wave brings its own drones
  e.senses.inform(near.o.id, near.o.x, near.o.y, near.o.z, 0.9, 2);
  if (!e.senses.mem.valid || !e.specialUses) return false;
  equipDevice(e, 'drone', AI_SPECIALS.rates[rankOf(e)], AI_SPECIALS.droneMax);
  sp.slot(e).drone.cooldown = 0;
  launchScout(e);
  return true;
}

const plain = (e) => { if (e) { e.coopKind = null; e.coopTaken = 0; e.coopMove = null; e.coopAim = null; e.coopHelp = null; sizeSoldier(e, null); } };
export function clearCoopBots(game) {
  for (const e of (game.pool && game.pool.all) || []) plain(e);
  if (game.player) game.player.coopTaken = 0;
  for (const c of (game.roster && game.roster.list) || []) if (c.kind === 'bot') plain(c.ent);
}
