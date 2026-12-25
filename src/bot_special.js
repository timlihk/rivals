// The opponent's special weapons: the AI's per-round kit, minigun spin-up and its slowed movement, the
// flamethrower (only inside its range), crossbow / 40 mm launches with lead and drop compensation (the
// aim point comes from bot_aim_math.leadPoint), safety checks so it never fires a grenade it would be
// caught by, and the third-person look of the gun for both the AI and the other LAN player's puppet
// (spinning barrels, drum, loaded bolt, flame stream, scope glint, looping sounds; one voice per bot id).
import * as THREE from 'three';
import { AI, BOT_KITS, BOT_KITS_ARCADE, WEAPONS } from './config.js';
import { SpinState } from './spin_math.js';
import { emitFlame, flameDamage } from './flame.js';
import { poseSpecialParts } from './viewmodel_special.js';
import { ScopeGlint } from './scope_glint.js';
import { initBotGadgets, resetBotGadgets, botCanFireGadget, botGadgetShot, updateBotGadgets, remoteArc } from './bot_gadgets.js';

import { matchStyle } from './bot_roles.js';
import { STYLE_ROUTE } from './config_bot_team.js';
import { SERVICE_IDS } from './config_service.js';

export const BOT_GUNS = [...SERVICE_IDS, 'ar', 'shotgun', 'sniper', 'revolver', 'knife', 'minigun', 'gl', 'crossbow', 'flamer', 'tesla', 'freeze', 'sticky', 'disc', 'homing'];
const FLAME_AIM = 8;           // m: the flame stream converges on the aim at this distance
const launchDir = new THREE.Vector3();
const RANGE_KEEP = 0.85;       // fires the flamethrower only inside this share of its range
const SETTLED_GLINT = 0.4;     // s of settled aim before the AI's scope glints
const _w = new THREE.Vector3(), _m = new THREE.Vector3(), _a = new THREE.Vector3(), _hit = {};
const _o = { spin: 0, drum: 0, loaded: true, reloadF: -1, flame: false, dt: 0, firing: false, ammo: 0, lock: 0, charge: true, press: false };

export function initBotSpecial(bot) {
  bot.spin = new SpinState(WEAPONS.minigun);
  bot.glint = new ScopeGlint(bot.game);
  initBotGadgets(bot);
  resetBotSpecial(bot);
}

const pick = (a) => a[Math.floor(Math.random() * a.length)];

// a fresh kit each round; ROOKIE keeps the carbine. game.botGun (?botgun=id, tests) forces one weapon.
export function resetBotSpecial(bot) {
  matchStyle(bot);
  const kits = bot.game.settings?.botArcade === true ? BOT_KITS_ARCADE : BOT_KITS;
  bot.kit = bot.diff.simple ? { close: 'shotgun', mid: 'ar', long: 'sniper' } : { close: pick(kits.close), mid: pick(kits.mid), long: pick(kits.long) };
  if (bot.style && !bot.diff.simple && bot.game.tdm && Math.random() < STYLE_ROUTE.kitBias) bot.kit.mid = bot.style.mid;
  // the marksman style always carries the long gun its post is for (not a random rocket pod or crossbow)
  if (bot.style && !bot.diff.simple && bot.style.name === 'marksman' && bot.game.tdm) bot.kit.long = 'm82';
  bot._hookArm = false; bot.hookAim = null;
  bot.piloting = false;
  bot.specialSpawn = bot.game.time;
  bot._specThink = 0;
  bot.lifeShrinks = 0;
  const f = bot.game.botGun;
  bot.forceGun = BOT_GUNS.includes(f) ? f : null;
  bot.spin.reset();
  bot.drum = 0; bot.flameT = 0; bot.flameAcc = 0; bot.shotT = -9;
  resetBotGadgets(bot);
  stopFoeGun(bot);
}

// dead or reset: no glint, no spin / flame sound
export function stopFoeGun(bot) {
  bot.glint.hide();
  bot.flameT = 0;
  bot.game.audio.loop('spinFoe' + bot.id).set(0);
  bot.game.audio.loop('flameFoe' + bot.id).set(0);
  bot.game.audio.loop('arcFoe' + bot.id).set(0);
  bot.arcT = 0;
}

export function startGun(bot) {
  return bot.forceGun || (bot.diff.simple ? 'ar' : bot.kit.mid);
}

// movement multiplier: the weapon's own weight (WEAPONS[id].moveMul, as the arsenal applies it to the
// player in weapons_special.js), the turning minigun barrels, the freeze ray chill, the shrink ray and a
// Capture the Flag carrier's flag (ctfSlow, src/ctf_host.js)
export function botMoveMul(bot) {
  return (WEAPONS[bot.current]?.moveMul ?? 1) * (bot.current === 'minigun' ? bot.spin.moveMul() : 1) *
    (bot.chillMul || 1) * (bot.shrinkSpeed || 1) * (bot.ctfSlow || 1);
}

// spin the barrels while it has (or just had) a target with the minigun out
export function updateBotSpin(bot, dt, engaged) {
  bot.spin.update(dt, bot.current === 'minigun' && engaged && bot.switchCd <= 0);
  if (bot.flameT > 0) bot.flameT -= dt;
}

// may the AI pull the trigger with this weapon now? (eye: bot eye; aim: unit aim direction)
export function botCanFire(bot, d, dist, eye, aim) {
  if (d.spinUp && !bot.spin.ready) return false;
  if (d.flame) return dist <= d.flame.range * RANGE_KEEP;
  const gadget = botCanFireGadget(bot, d, dist, eye, aim);
  if (gadget !== undefined) return gadget;
  // Never fire explosive / launcher projectiles at point-blank or into a nearby wall
  if (d.projectile === 'nade40' || (d.projectile && d.radius > 0)) {
    const minR = d.projectile === 'nade40' ? AI.glMin : Math.max(AI.glMin, d.radius + AI.blastSafe);
    if (dist < minR || (d.projectile === 'nade40' && dist > AI.glMax)) return false;
    const safe = d.radius + AI.blastSafe;
    return !bot.game.physics.raycast(eye.x, eye.y, eye.z, aim.x, aim.y, aim.z, safe, _hit);
  }
  return true;
}

// Emit a special shot. dir: aim with spread applied. Returns false for ordinary bullet weapons.
export function botSpecialShot(bot, d, eye, dir, muzzle) {
  const g = bot.game, b = bot.body;
  if (d.flame) {
    bot.flameT = d.interval * 2.5;
    _w.copy(eye).addScaledVector(dir, FLAME_AIM).sub(muzzle).normalize();
    emitFlame(g, muzzle, _w, d);
    flameDamage(g, bot.id, eye, dir, d);
    return true;
  }
  // Projectiles originate at the rendered muzzle. Converge on the gunner's
  // noisy, spread-adjusted sight line at the perceived range just as a player does.
  if (d.projectile && d.projectile !== 'charge') {
    dir = launchDir.copy(eye).addScaledVector(dir, bot.senses.dist).sub(muzzle).normalize();
  }
  if (botGadgetShot(bot, d, eye, dir, muzzle)) { bot.shotT = g.time; g.audio.gunshot(d.id, g.distTo(b.x, b.z), g.panTo(b.x, b.z), muzzle); return true; }
  if (!d.projectile) return false;
  const vel = _a.copy(dir).multiplyScalar(d.speed);
  if (d.projectile === 'nade40') {
    g.spawnGrenade(muzzle, vel, bot.id, d);
    bot.drum += Math.PI / 3;
  } else g.spawnProjectile(d.projectile, muzzle, vel, d, bot.id);
  g.fx.shot({ id: bot.id, weapon: d.id, muzzle, dir, vx: b.vx, vz: b.vz }); // flash, light, smoke (src/fx_shot.js)
  bot.shotT = g.time;
  g.audio.gunshot(d.id, g.distTo(b.x, b.z), g.panTo(b.x, b.z), muzzle);
  return true;
}

// third-person gun parts, glint and looping sounds of the AI
export function updateFoeGun(bot, dt) {
  const st = bot.weapons[bot.current], d = st.def, gun = bot.model.guns[bot.current];
  bot.drumShown = (bot.drumShown || 0) + (bot.drum - (bot.drumShown || 0)) * Math.min(1, dt * 14);
  _o.spin = bot.spin.angle; _o.drum = bot.drumShown;
  _o.loaded = st.ammo > 0; _o.reloadF = st.reloading ? st.reloadT / st.reloadDur : -1;
  _o.flame = bot.flameT > 0;
  _o.dt = dt; _o.firing = bot.arcT > 0; _o.ammo = st.ammo; _o.lock = bot.lock.p; _o.charge = st.ammo > 0;
  if (gun) poseSpecialParts(gun, _o);
  bot.glint.update(bot.model, bot.current, !!d.glint && bot.alive && bot.gun.tracking && bot.gun.settleT > SETTLED_GLINT);
  updateBotGadgets(bot, dt);
  foeLoops(bot);
}

// the other LAN player's puppet: flags from their state message (net_special.js stateFx)
export function updateRemoteGun(bot, dt, fx) {
  const g = bot.game, d = WEAPONS[bot.current], gun = bot.model.guns[bot.current];
  bot.remoteFx = fx;
  remoteArc(bot, dt, fx, d);
  bot.spin.update(dt, !!(fx & 1) && bot.current === 'minigun');
  if (fx & 2 && d && d.flame && bot.alive) {
    bot.flameAcc -= dt;
    if (bot.flameAcc <= 0) {
      bot.flameAcc = d.interval;
      bot.flameT = d.interval * 2.5;
      bot.model.muzzleWorld(_m);
      bot.eye(_a);
      const cp = Math.cos(bot.pitch);
      _w.set(-Math.sin(bot.yaw) * cp, Math.sin(bot.pitch), -Math.cos(bot.yaw) * cp);
      _a.addScaledVector(_w, FLAME_AIM).sub(_m).normalize();
      emitFlame(g, _m, _a, d);
    }
  } else if (bot.flameT > 0) bot.flameT -= dt;
  bot.drumShown = (bot.drumShown || 0) + (bot.drum - (bot.drumShown || 0)) * Math.min(1, dt * 14);
  _o.spin = bot.spin.angle; _o.drum = bot.drumShown; _o.flame = bot.flameT > 0;
  _o.loaded = !(d && d.reload && g.time - bot.shotT < d.reload); _o.reloadF = bot.reloadF;
  _o.dt = dt; _o.firing = bot.arcT > 0; _o.ammo = d ? d.mag : 0; _o.lock = (fx & 32) ? 1 : (fx & 16) ? 0.5 : 0; _o.charge = true;
  if (gun) poseSpecialParts(gun, _o);
  bot.glint.update(bot.model, bot.current, !!(fx & 4) && bot.alive);
  foeLoops(bot);
}

function foeLoops(bot) {
  const g = bot.game, b = bot.body;
  const spin = bot.current === 'minigun' && bot.alive ? bot.spin.spin : 0;
  const flame = bot.flameT > 0, arc = bot.arcT > 0;
  if (!spin && !flame && !arc && !bot.loopOn) return;
  bot.loopOn = !!(spin || flame || arc);
  if (bot.loopId !== bot.id) {
    bot.loopId = bot.id;
    bot.spinLoop = 'spinFoe' + bot.id; bot.flameLoop = 'flameFoe' + bot.id; bot.arcLoop = 'arcFoe' + bot.id;
  }
  const att = 1 / (1 + g.distTo(b.x,b.z)*0.06), pan = g.panTo(b.x,b.z);
  g.audio.loop(bot.spinLoop).set(spin,pan,att);
  g.audio.loop(bot.flameLoop).set(flame ? 1 : 0,pan,att);
  g.audio.loop(bot.arcLoop).set(arc ? 1 : 0,pan,att);
}
