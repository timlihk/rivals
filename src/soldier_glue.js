// Glue between the game's events and the soldier model (called from bot.js): turns a hit (zone, point, weapon,
// shooter or blast centre) into a directional hit reaction and remembers it so the death that follows knows
// where and how hard the killing shot landed; and feeds the weapon-handling layer (shots, reload, throw).
//   noteHit(bot, amount, zone, point, weaponId, shooterId)   from Bot.damage; bot.hitFrom = { x, z } (a blast's
//     centre, set by hits.js) wins over the shooter's position
//   deathInfo(bot, weaponId)   -> the info object for model.die(dir, env, info)
//   deathDir(bot, fallback)    -> the push direction { x, z }: the remembered hit's, else fallback
//   remoteHp(bot, hp)          a puppet's health from its owner's state: a drop nobody here caused still shows
//   handling(bot)              once per frame before model.update: shots (bot.recoil), reload progress (the
//                              AI's own weapon state; a puppet has none), throws (bot.throwT)
import { WEAPONS } from './config.js';
import { BLAST } from './config_combat.js';
import { HIT_INFO } from './soldier_config.js';

const _info = { vel: { x: 0, y: 0, z: 0 }, zone: 'body', point: null, power: 1, blast: false, from: null };
const _dir = { x: 0, z: 0 };

const isBlast = (id) => { const d = WEAPONS[id]; return id === 'grenade' || id === 'dronebomb' || !!(d && d.radius); };

// push strength of one hit, relative to a rifle round: by damage, shotguns and blasts by their own weight
function power(amount, weaponId) {
  const H = HIT_INFO;
  const p = Math.min(H.maxPower, Math.max(H.minPower, amount / H.refDamage));
  return weaponId === 'knife' ? H.knife : p;
}

export function noteHit(bot, amount, zone, point, weaponId, shooterId) {
  const g = bot.game, b = bot.body, blast = isBlast(weaponId);
  const sc = shooterId ? g.roster.get(shooterId) : null;
  const src = bot.hitFrom || (sc && sc.ent && sc.ent !== bot ? sc.ent.body : null);
  bot.hitFrom = null;
  let dx = 0, dz = 0;
  if (src) { dx = b.x - src.x; dz = b.z - src.z; }
  const l = Math.hypot(dx, dz);
  if (l > 1e-4) { dx /= l; dz /= l; } else { dx = Math.sin(bot.yaw); dz = Math.cos(bot.yaw); } // from the front
  const h = bot.lastImpact || (bot.lastImpact = { dx: 0, dz: 0, zone: 'body', point: null, has: false, power: 1, blast: false, t: -9, fx: 0, fz: 0 });
  h.dx = dx; h.dz = dz; h.zone = zone || 'body'; h.blast = blast; h.t = g.time;
  h.has = !!point; if (point) { h.px = point.x; h.py = point.y; h.pz = point.z; }
  h.power = power(amount, weaponId) * (blast ? Math.min(1.6, 0.6 + amount / HIT_INFO.blastRef) : 1);
  h.fx = src ? src.x : b.x; h.fy = src && Number.isFinite(src.y) ? src.y : b.y; h.fz = src ? src.z : b.z; h.src = !!src;
  if (bot.model.hit) bot.model.hit(h.zone, h.has ? h : null, dx, dz, amount, blast);
}

const recent = (bot) => { const h = bot.lastImpact; return h && bot.game.time - h.t < HIT_INFO.memory ? h : null; };
const recentBlast = (bot) => { const bl = bot._lastBlast; return bl && bot.game.time - bl.t < BLAST.ragdollMemory ? bl : null; };

export function deathDir(bot, fallback) {
  const h = recent(bot);
  if (h) { _dir.x = h.dx; _dir.z = h.dz; return _dir; }
  const bl = recentBlast(bot);
  if (bl) {
    const dx = bot.body.x - bl.x, dz = bot.body.z - bl.z, l = Math.hypot(dx, dz);
    if (l > 1e-4) { _dir.x = dx / l; _dir.z = dz / l; return _dir; }
  }
  return fallback;
}

export function deathInfo(bot, weaponId) {
  const b = bot.body, h = recent(bot), bl = recentBlast(bot), o = _info, blast = isBlast(weaponId);
  o.vel.x = b.vx; o.vel.z = b.vz; o.vel.y = b.onGround ? 0 : Math.max(-12, Math.min(8, b.vy || 0));
  o.zone = h ? h.zone : 'body';
  o.point = h && h.has ? { x: h.px, y: h.py, z: h.pz } : null;
  o.blast = blast || !!(h && h.blast) || !!bl;
  const bigMul = bl && bl.big ? HIT_INFO.blastBigMul : 1;
  o.power = (h ? h.power : o.blast ? 1.2 : weaponId === 'knife' ? HIT_INFO.knife : 1) * (o.blast ? bigMul : 1);
  if (o.blast && h && h.src) o.from = { x: h.fx, y: Number.isFinite(h.fy) ? h.fy : b.y, z: h.fz };
  else if (o.blast && bl) o.from = { x: bl.x, y: bl.y, z: bl.z };
  else o.from = null;
  return o;
}

// A puppet lost health to a hit this client did not make (another player's shot): a reaction from the front.
export function remoteHp(bot, hp) {
  const seen = bot.hpSeen;
  bot.hpSeen = hp;
  if (!(hp < seen) || !bot.model.hit) return;
  const h = bot.lastImpact;
  if (h && bot.game.time - h.t < HIT_INFO.memory) return; // our own hit already showed
  bot.model.hit('body', null, Math.sin(bot.yaw), Math.cos(bot.yaw), seen - hp, false);
}

export function handling(bot) {
  const m = bot.model;
  if (!m.fired) return;
  if (bot.recoil > (bot.recoilSeen || 0) + HIT_INFO.shotRise) m.fired();
  bot.recoilSeen = bot.recoil;
  const ws = bot.remote ? null : bot.weapons[bot.current];
  m.reloading(bot.reloadF >= 0 ? bot.reloadF : ws && ws.reloading && ws.reloadDur > 0 ? ws.reloadT / ws.reloadDur : -1, !!(WEAPONS[bot.current]?.shellReload));
  if (bot.throwT !== bot.throwSeen) { bot.throwSeen = bot.throwT; if (bot.throwT !== undefined) m.throwNow(); }
}
