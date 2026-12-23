// The AI under the match's rule preset (src/rules.js): the same rules as the players.
//   botDmgMul(game, D)            the difficulty's damage scale under the match's preset (src/rules.js botDamageScale)
//   botRealSway(bot, A, f, d, a)  realistic aim: the bot's muzzle moves on the same figure-eight as a player's
//                                 (src/aim_sway.js), stepped to now; a: unit aim vector (THREE), turned in place
//   botCrouchStep(bot, target, dt) the crouch fraction the pose, eye and hit volumes share: the AI's old damped
//                                 crouch, or on the natural movement profile (or in a preset with eye-tied hit boxes)
//                                 the player's eye curve (crouch_view.js)
import { rulesOf, botDamageScale } from './rules.js';
import { createRealSway, realSwayStep, realSwayShot } from './aim_sway.js';
import { createCrouchEase, crouchEaseStep } from './crouch_view.js';
import { AI, damp } from './config.js';
import { REAL_MOVE } from './config_move.js';
import { isNaturalMove } from './move_profile.js';

export const botDmgMul = (game, D) => botDamageScale(rulesOf(game), D);

const PHASE = 1.37; // s of figure-eight phase between bot ids, so two bots never sway in step

export function botRealSway(bot, A, f, d, a) {
  const now = bot.game.time;
  const s = bot.realSway || (bot.realSway = { ...createRealSway(bot.id * PHASE), at: now });
  const o = s.input || (s.input = {});
  o.ads = f.ads; o.scoped = !!d.scope; o.crouched = !!bot.crouching; o.speed = f.speed;
  o.airborne = !f.grounded; o.stamina = 1; o.holding = false;
  realSwayStep(A, s, o, Math.max(0, now - s.at));
  s.at = now;
  const yaw = s.x / 1000, pitch = s.y / 1000;
  const c = Math.cos(yaw), sn = Math.sin(yaw), x = a.x, z = a.z;
  a.x = x * c + z * sn; a.z = -x * sn + z * c; // turn about +Y by yaw (left for a positive offset)
  a.y += pitch * Math.hypot(a.x, a.z);
  a.normalize();
  realSwayShot(A, s);
  return a;
}

export function botCrouchStep(bot, target, dt) {
  // The natural profile's 300 / 250 ms crouch (review item 11) is shared by player, bots and remote avatars in
  // either preset; only the legacy profile keeps the AI's old damped crouch.
  if (!rulesOf(bot.game).eyeHitbox && !isNaturalMove(bot.game)) { bot.crouchEase = null; return damp(bot.crouchT, target, AI.crouchRate, dt); }
  const e = bot.crouchEase || (bot.crouchEase = createCrouchEase(bot.crouchT));
  if (isNaturalMove(bot.game)) {
    const dur = target ? REAL_MOVE.crouchDownTime : REAL_MOVE.crouchUpTime;
    return crouchEaseStep(e, target, dt, dur);
  }
  return crouchEaseStep(e, target, dt);
}
