// Contextual device decisions. All targets are observations or upcoming route
// nodes. The room switch and a shared per-bot cooldown apply to every device.
import { AI_SPECIALS as T, SHRINK } from './config_specials.js';
import { WeaponState } from './weapon_state.js';
import { scoutContact, launchScout } from './bot_drone.js';
import { DRONEHUNT } from './config_bot_dronehunt.js';

const hit = {};

function arm(bot, id) {
  if (!bot.weapons[id]) {
    bot.weapons[id] = new WeaponState(id);
    bot.weaponTimers?.push(bot.weapons[id]);
  }
  bot.current = id;
  bot.model?.setGun(id);
}

export function rankOf(bot) {
  return bot.diff.rank || bot.diff.label || (bot.diff.simple ? 'ROOKIE' : bot.diff.suppressFire ? 'ELITE' : 'VETERAN'); // rank: TRAINEE shares ROOKIE's rows
}

// Look along the route for an elevated landing and confirm its front face is
// actually hookable from here. A flat lane never calls for a grapple.
export function hookAngle(bot) {
  const path = bot.path, b = bot.body;
  if (!path || !b.onGround) return false;
  for (let i = bot.pi; i < Math.min(path.length, bot.pi + T.hookSteps); i++) {
    const n = path[i], rise = n.h - b.y;
    if (!(rise > T.hookRise)) continue;
    const dx = n.x-b.x, dz = n.z-b.z, horizontal = Math.sqrt(dx*dx+dz*dz);
    if (horizontal < T.grappleMin || horizontal > T.grappleMax) continue;
    const eye = bot.eye(bot.game.specials._v);
    const dy = n.h - T.hookEdge - eye.y, length = Math.sqrt(dx*dx + dy*dy + dz*dz);
    if (!bot.game.physics.raycast(eye.x,eye.y,eye.z,dx/length,dy/length,dz/length,length,hit) ||
        eye.y + dy/length * hit.t < b.y + T.hookRise - T.hookEdge) continue;
    // the point to hook: the bot turns to it at its own turn rate (hookLook below) and fires when on it. It
    // used to face the ledge within one frame, a turn of thousands of degrees a second on a walking soldier.
    bot.hookAim = { x: n.x, y: n.h - T.hookEdge, z: n.z, until: bot.game.time + T.hookTurn };
    return true;
  }
  return false;
}

export function equipDevice(bot, id, rate, hold) {
  bot.specialReturn = bot.current;
  arm(bot,id);
  bot.gun.burstLeft = 0;
  bot.switchCd = hold;
  bot.specialReady = bot.game.time + rate.cooldown;
  bot.specialUses[id]++;
  bot.protectedUntil = 0;
}

export function thinkSpecials(bot, dt) {
  const g = bot.game, sp = g.specials;
  if (bot.current === 'drone' || bot.current === 'shrink' || bot.current === 'grapple') {
    if (bot.piloting) return;
    if (bot.switchCd > 0 && sp.allowed(bot) && (bot.shrinkBody || 1) >= 0.75) return;
    arm(bot,bot.specialReturn || 'ar');
  }
  if (bot.forceGun || !sp.allowed(bot) || bot.specialReady > g.time || !bot.specialUses ||
      g.time - bot.specialSpawn < T.deployDelay || (bot.shrinkBody || 1) < 0.75) return;
  bot._specThink -= dt;
  if (bot._specThink > 0) return;
  bot._specThink = T.think;
  const rate = T.rates[rankOf(bot)];
  const s = bot.senses;
  if (s.visible && bot.gun.react <= 0 && s.dist < SHRINK.range*T.shrinkKeep &&
      (s.focus.ent?.shrinkBody || 1) >= 1 && (bot.lifeShrinks || 0) < T.shrinkPerLife &&
      Math.random() < rate.shrink) {
    bot.lifeShrinks = (bot.lifeShrinks || 0) + 1;
    equipDevice(bot,'shrink',rate,T.shrinkHold);
  } else if (scoutContact(bot) && Math.random() < rate.drone && !(bot.droneReady > g.time)) {
    equipDevice(bot,'drone',rate,T.droneMax);
    sp.slot(bot).drone.cooldown = 0;
    launchScout(bot);
  } else if (!s.visible && bot.path && Math.random() < rate.grapple && hookAngle(bot)) {
    equipDevice(bot,'grapple',rate,T.hookHold + T.hookTurn);
  }
}

// While a hook point is set: where the view wants to be (out.y / out.p), or null once it is dropped (time up,
// the device put away, an enemy in sight).
export function hookLook(bot, now, eye, out) {
  const h = bot.hookAim;
  if (!h) return null;
  if (now > h.until || bot.current !== 'grapple' || bot.senses.visible) { bot.hookAim = null; return null; }
  const dx = h.x - eye.x, dz = h.z - eye.z;
  out.y = Math.atan2(-dx, -dz); out.p = Math.atan2(h.y - eye.y, Math.sqrt(dx * dx + dz * dz));
  return out;
}

// The view has come within `tol` rad of the hook point: the last sliver is taken up and the hook is fired
// (src/specials_play_grapple.js reads _hookArm on its next step).
export function hookReady(bot, wantY, wantP, tol) {
  let dy = wantY - bot.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
  if (Math.abs(dy) > tol || Math.abs(wantP - bot.pitch) > tol) return false;
  bot.yaw = wantY; bot.pitch = wantP;
  bot.hookAim = null; bot._hookArm = true; bot.switchCd = T.hookHold;
  return true;
}

export function shrinkHeld(bot) {
  return bot.current === 'shrink' && bot.senses.visible && bot.gun.react <= 0 &&
    bot.senses.dist <= SHRINK.range * T.shrinkKeep;
}

// the old aim at the visible focus's own drone; src/bot_dronehunt.js replaces it while DRONEHUNT is on
export function watchDrone(bot,out) {
  if (DRONEHUNT.enabled) return false;
  const g = bot.game, pose = g.specials?.dronePose(bot.senses.focusId);
  if (!pose || (Math.floor(g.time)+bot.id)%2 || !g.physics.los(bot.body.x,bot.body.y+1.4,bot.body.z,pose.x,pose.y,pose.z)) return false;
  out.copy(pose); return true;
}
