// The AI with the round-2 weapons (called from bot_special.js): the lightning gun only inside its reach,
// freeze orbs and discs with a clear line (no bank shots, so it rarely catches itself on a rebound), the
// homing pod only after a slower-than-the-player lock that the player is warned about, and remote charges
// thrown at mid range and set off only when the player is next to one and the AI is well clear of all.
// Also a puppet's lightning, drawn from it (its owner's client decides the damage). The target is the bot's
// focus (bot.foe); charges go off when any enemy is next to one.
import { length2, length3 } from './bot_math.js';
import * as THREE from 'three';
import { AI_SPECIAL, LOCK, STICKY } from './config.js';
import { LockState } from './homing_math.js';
import { lobAngle } from './arc_math.js';
import { arcEnd } from './arc_beam.js';
import { botDmgMul } from './bot_rules.js';

const _hit = {}, _v = new THREE.Vector3(), _m = new THREE.Vector3(), _a = new THREE.Vector3(), _w = new THREE.Vector3();
const LOB_FALLBACK = 0.6; // rad: charge throw elevation when the target is out of reach of a low arc

export function initBotGadgets(bot) { bot.lock = new LockState(LOCK); }
export function resetBotGadgets(bot) { bot.lock.reset(); bot.arcT = 0; bot.arcAcc = 0; bot.remoteFx = 0; }

// extra conditions for pulling the trigger with a round-2 weapon (undefined: not one of them)
export function botCanFireGadget(bot, d, dist, eye, aim) {
  const g = bot.game;
  if (d.arc) return dist <= d.arc.range * AI_SPECIAL.teslaKeep;
  if (d.projectile === 'homing') return bot.lock.locked && muzzleClear(bot);
  if (d.projectile === 'charge') return dist >= AI_SPECIAL.chargeMin && dist <= AI_SPECIAL.chargeMax && g.gadgets.stickies.count(bot.id) < STICKY.maxOut;
  if (d.projectile === 'disc') return !g.physics.raycast(eye.x, eye.y, eye.z, aim.x, aim.y, aim.z, Math.max(0.5, dist - AI_SPECIAL.discClear), _hit);
  return undefined;
}

// The homing rocket leaves the muzzle, well below the eye that made the lock: from behind low cover it
// would fly into the cover (warning the player, hurting no one). Only fire with a clear muzzle-to-chest line.
function muzzleClear(bot) {
  const g = bot.game;
  const foe = bot.foe;
  if (!foe) return false;
  bot.model.muzzleWorld(_m); foe.chest(_a);
  return g.physics.los(_m.x, _m.y, _m.z, _a.x, _a.y, _a.z);
}

// emit a round-2 shot; returns false when d is not one of these weapons
export function botGadgetShot(bot, d, eye, dir, muzzle) {
  const g = bot.game, b = bot.body;
  if (d.arc) {
    bot.arcT = d.interval * 2.5;
    const { end, c } = arcEnd(g, bot.id, eye, dir, d);
    g.gadgets.arcs.draw(bot.id, muzzle, end, d, !!c);
    if (c && g.state === 'live') g.hit(c.id, d.dmg * botDmgMul(g, bot.diff), 'body', end, d.id, bot.id, { flame: true, from: b });
    return true;
  }
  if (d.projectile === 'charge') {
    const foe = bot.foe;
    if (foe) foe.chest(_a); else _a.copy(eye).addScaledVector(dir, AI_SPECIAL.chargeMin);
    const dx = length2(_a.x - muzzle.x, _a.z - muzzle.z), dy = _a.y - 0.8 - muzzle.y;
    const ang = lobAngle(dx, dy, d.speed, d.gravity) ?? LOB_FALLBACK;
    const hx = (_a.x - muzzle.x) / (dx || 1), hz = (_a.z - muzzle.z) / (dx || 1);
    _v.set(hx * Math.cos(ang) * d.speed, Math.sin(ang) * d.speed, hz * Math.cos(ang) * d.speed);
    g.gadgets.stickies.spawn(muzzle, _v, bot.id, d);
    return true;
  }
  if (d.projectile === 'homing' || d.projectile === 'disc' || d.projectile === 'frost') {
    const target = d.projectile === 'homing' ? bot.foeId : null;
    if (target !== null) bot.lock.reset();
    g.spawnProjectile(d.projectile, muzzle, _v.copy(dir).multiplyScalar(d.speed), d, bot.id, target);
    g.fx.shot({ id: bot.id, weapon: d.id, muzzle, dir, vx: bot.body.vx, vz: bot.body.vz }); // flash, light, smoke (src/fx_shot.js)
    return true;
  }
  return false;
}

// per frame for the AI: lock-on progress (slower than the player's), charge detonation, the crackle loop
export function updateBotGadgets(bot, dt) {
  const g = bot.game, S = bot.senses;
  if (bot.arcT > 0) bot.arcT -= dt;
  const foe = S.focus.ent, aiming = bot.alive && bot.current === 'homing' && S.visible && bot.gun.tracking && !!foe && foe.alive;
  bot.lock.update(dt, aiming, AI_SPECIAL.lockMul);
  if (bot.alive) detonateIfWorth(bot);
}

// set the AI's charges off when an enemy is beside one and the AI is clear of all of them
function detonateIfWorth(bot) {
  const g = bot.game, S = bot.senses;
  if (!S.visible || g.state !== 'live') return;
  const list = g.gadgets.stickies.list;
  let near = false;
  for (let i = 0; i < list.length; i++) {
    const c = list[i];
    if (c.owner !== bot.id || c.age < STICKY.arm) continue;
    const p = c.pos, b = bot.body, m = S.mem;
    if (length3(p.x - b.x, p.y - b.y - 1, p.z - b.z) < c.def.radius + AI_SPECIAL.chargeSelf) return;
    if (length3(p.x - m.x, p.y - m.y - 1, p.z - m.z) < AI_SPECIAL.chargeTrigger) near = true;
  }
  if (near) g.gadgets.stickies.detonate(bot.id);
}

// the other LAN player's lightning (fx flag 8): drawn from their puppet towards their aim, visual only
export function remoteArc(bot, dt, fx, d) {
  const g = bot.game;
  if (!(fx & 8) || !d || !d.arc || !bot.alive) { if (bot.arcT > 0) bot.arcT -= dt; return; }
  bot.arcAcc -= dt;
  if (bot.arcAcc > 0) return;
  bot.arcAcc = d.interval;
  bot.arcT = d.interval * 2.5;
  bot.model.muzzleWorld(_m);
  bot.eye(_a);
  const cp = Math.cos(bot.pitch);
  _w.set(-Math.sin(bot.yaw) * cp, Math.sin(bot.pitch), -Math.cos(bot.yaw) * cp);
  const { end, target } = arcEnd(g, bot.id, _a, _w, d);
  g.gadgets.arcs.draw(bot.id, _m, end, d, target);
}
