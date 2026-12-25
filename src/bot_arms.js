// AI weapon handling: weapon choice by range with realistic switch times, reloads, grenades.
import { length2 } from './bot_math.js';
import * as THREE from 'three';
import { AI, AI_SPECIAL, GRENADE, NOISE, WEAPONS, rand } from './config.js';
import { COMBAT as C } from './config_combat.js';
import { fragSafe } from './bot_team.js';
import { STYLE_ROUTE, MARKSMAN } from './config_bot_team.js';
import { BOT_TUNING } from './bot_hooks.js';
import { isMarksman } from './bot_post.js';

const _from = new THREE.Vector3(), _vel = new THREE.Vector3();

// Weapon the bot wants at this range, from its kit for the round (bot_special.js). Thresholds have
// hysteresis so it does not flick between two guns. The grenade launcher is never chosen inside AI.glMin.
const usable = (W, id) => id === 'knife' || W[id].ammo > 0 || W[id].reserve > 0;

export function wantedWeapon(bot, dist) {
  const W = bot.weapons, cur = bot.current, K = bot.kit;
  let want = K.mid;
  if (bot.forceGun) want = bot.forceGun;
  else if (bot.diff.simple) want = 'ar';
  else if (dist < (cur === 'knife' ? 3.2 : 2.0)) want = 'knife';
  // a long gun rushed at close quarters: the sidearm is quicker than a bolt or a scope
  else if (isMarksman(bot) && dist < MARKSMAN.sidearm) want = 'revolver';
  else if (dist < closeRange(K.close, cur)) want = K.close;
  else if ((K.mid === 'freeze' || K.mid === 'tesla') && dist > (cur === K.long ? BOT_TUNING.utilityLongHold : BOT_TUNING.utilityLongRange)) want = K.long;
  else if (K.mid === 'freeze' && bot.senses.visible && bot.game?.gadgets?.chill.get(bot.foeId)?.level > 0) want = 'revolver';
  else if (bot.style?.name === 'marksman' && dist > (cur === K.long ? STYLE_ROUTE.marksmanHold : STYLE_ROUTE.marksmanSwitch)) want = K.long;
  else if (dist > (cur === K.long ? 24 : 30)) want = K.long;
  else if (K.mid === 'gl' && dist < AI.glMin + (cur === 'gl' ? 0 : 1.5)) want = 'revolver';
  else if (dist > midReach(K.mid, cur)) want = 'revolver'; // lightning / charges out of reach: the sidearm
  // out of rounds for the long gun: the kit's mid-range gun reaches further than the sidearm
  if (!usable(W, want)) want = want === K.long && !bot.forceGun && want !== K.mid && usable(W, K.mid) ? K.mid : 'revolver';
  // empty or reloading primary in the middle of a fight: the revolver is quicker than a reload
  if (want !== 'knife' && want !== 'revolver' && !bot.diff.simple && W[want].ammo === 0 && bot.senses.visible && usable(W, 'revolver') && W.revolver.ammo > 0) want = 'revolver';
  if (!usable(W, want)) want = 'knife';
  return want;
}

// distance under which the close-range weapon comes out (the flamethrower only inside its reach)
function closeRange(id, cur) {
  if (id === 'flamer') return AI.flameRange + (cur === 'flamer' ? 1.5 : 0);
  return cur === id ? 10 : 7;
}

// furthest the AI keeps a short-reach mid-range weapon out (the lightning gun, the remote charges)
function midReach(id, cur) {
  const hold = cur === id ? 1.5 : 0;
  if (id === 'tesla') return WEAPONS.tesla.arc.range * AI_SPECIAL.teslaKeep + hold;
  if (id === 'sticky') return AI_SPECIAL.chargeMax + hold;
  return Infinity;
}

export function switchTo(bot, id) {
  if (id === bot.current || bot.switchCd > 0) return false;
  const old = bot.weapons[bot.current];
  if (old.reloading) old.cancelReload();
  bot.current = id;
  bot.model.setGun(id);
  bot.switchCd = bot.diff.switchTime * (id === 'sniper' || id === 'minigun' || id === 'homing' ? 1.4 : id === 'knife' ? 0.6 : 1);
  bot.gun.burstLeft = 0; bot.gun.suppLeft = 0;
  bot.game.audio.swap(bot);
  return true;
}

export function reload(bot) {
  const st = bot.weapons[bot.current];
  if (!st.startReload()) return false;
  const g = bot.game, b = bot.body;
  if (g.noise && b) g.noise(b.x, b.y, b.z, NOISE.reload, bot.id);
  return true;
}

const bankHit = {};

// A canned side lob for a bot at the edge of cover. Only use the variant if
// the arena ray actually meets a side wall near the remembered map position.
export function bankAim(bot, origin, x, z, side) {
  const dx = x - origin.x, dz = z - origin.z, d = Math.hypot(dx, dz);
  if (!d) return null;
  _vel.set(dx - side*dz/d*C.bankOffset, 0, dz + side*dx/d*C.bankOffset);
  const reach = _vel.length();
  _vel.divideScalar(reach);
  if (!bot.game.physics.raycast(origin.x,origin.y,origin.z,_vel.x,0,_vel.z,reach,bankHit)) return null;
  if (bankHit.ny || bankHit.t < GRENADE.radius || reach - bankHit.t > C.bankClear) return null;
  const bx = origin.x + _vel.x*bankHit.t, bz = origin.z + _vel.z*bankHit.t;
  if (!fragSafe(bot,bx,origin.y-1,bz)) return null;
  return { x:bx, z:bz };
}

// Throw a frag toward (x, z) (a remembered position, already blurred by the caller).
export function throwGrenade(bot, x, z) {
  const g = bot.game;
  bot.grenades--;
  bot.nadeCd = rand(8, 13);
  const n = bot.heldFrag = g.nades.prime(bot, bot.id);
  const bank = bankAim(bot, bot.eye(_from), x, z, bot.brain.peekSide);
  n.goalX = x; n.goalZ = z; n.bank = bank;
  g.audio.pin(bot);
}

export function stepBotFrag(bot) {
  const n = bot.heldFrag;
  if (!n?.holder || n.fuse > GRENADE.fuse - C.botWindup) return;
  const g = bot.game, b = bot.body;
  const tx = n.bank?.x ?? n.goalX, tz = n.bank?.z ?? n.goalZ;
  const dx = tx - b.x, dz = tz - b.z, dl = length2(dx, dz) || 1;
  const ang = 0.5;
  const v = Math.min(24, Math.sqrt(19.5 * dl / Math.sin(2 * ang)));
  _vel.set((dx / dl) * Math.cos(ang) * v, Math.sin(ang) * v, (dz / dl) * Math.cos(ang) * v);
  // A teammate can enter the landing area during the windup. Keep holding and
  // recheck on the next frame while the same fuse continues ticking.
  if (!fragSafe(bot, n.goalX, b.y, n.goalZ) || (n.bank && !fragSafe(bot, tx, b.y, tz))) return;
  bot.eye(_from);
  g.nades.release(n, _from, _vel);
  bot.heldFrag = null;
  bot.throwT = g.time; // the soldier's throwing arm (soldier_glue.js)
  bot.senses.ownNadeT = g.time;
}
