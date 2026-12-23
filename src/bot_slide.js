// The opponent's slide. AI (VETERAN / ELITE only): now and then slides the last metres into cover while
// sprinting there under fire, with the same rules as the player (src/slide_math.js, SLIDE in
// src/config_move.js). LAN: the remote player's avatar crouches while they crouch or slide (state flags
// 64 / 128, src/net_special.js) and makes the slide's sound and dust.
// Sets on the bot: sliding (bool), slide (0..1 strength) and keeps crouching / crouchT in step.
import { botCrouchStep } from './bot_rules.js';
import { length2 } from './bot_math.js';
import { AI, PLAYER, damp } from './config.js';
import { SLIDE, MV, REAL_MOVE } from './config_move.js';
import { isNaturalMove, slideConfig } from './move_profile.js';
import * as S from './slide_math.js';
import { surfaceAt, slideDust, slideSound, snapDown } from './slide_fx.js';

export function initBotSlide(bot) {
  bot.slideS = S.createSlide();
  resetBotSlide(bot);
}

export function resetBotSlide(bot) {
  S.resetSlide(bot.slideS);
  if (bot.slideSnd) bot.slideSnd.stop();
  bot.sliding = false; bot.slide = 0; bot.slideCheckT = 0; bot.slideDustT = 0; bot.slideSnd = null; bot.slideSurf = '';
  bot.forceSlide = false; // test hook: slide at the next chance regardless of goal and dice
}

// sprinting toward a cover spot a few metres off, under fire, at speed, and the dice agree
export function wantSlide(bot, dt) {
  const cfg = slideConfig(bot.game), A = cfg.ai, b = bot.body, sp = length2(b.vx, b.vz);
  if (!b.onGround || bot.crouching) return false;
  if (bot.forceSlide && sp > 3) { bot.forceSlide = false; return true; }
  const chance = bot.diff.simple ? 0 : A.chance[bot.diff.label] || 0;
  bot.slideCheckT -= dt;
  if (!chance || bot.slideCheckT > 0) return false;
  bot.slideCheckT = A.check;
  const br = bot.brain, n = br.coverNode || (br.goal === 'retreat' ? br.dest : null), sn = bot.senses;
  if ((br.goal !== 'cover' && br.goal !== 'retreat') || !n || sp < A.minSpeed) return false;
  if (bot.game.time - sn.hurtT > A.hurtWithin && sn.suppression < A.suppressed) return false;
  const dx = n.x - b.x, dz = n.z - b.z, d = length2(dx, dz);
  if (d < A.minDist || d > A.maxDist || (dx * b.vx + dz * b.vz) / (d * sp) < 0.8) return false;
  return Math.random() < chance;
}

function begin(bot, cfg) {
  const g = bot.game, b = bot.body, s = bot.slideS;
  bot.crouching = true; b.h = PLAYER.crouchHeight;
  bot.slideSurf = surfaceAt(g.physics, b.x, b.y, b.z, g);
  if (bot.slideSnd) bot.slideSnd.stop();
  bot.slideSnd = slideSound(g.audio, bot.slideSurf, (s.speed - cfg.endSpeed) / cfg.friction, g.distTo(b.x, b.z), g.panTo(b.x, b.z));
  bot.slideDustT = 0;
}

function end(bot, reason, cfg) {
  S.finish(cfg, bot.slideS, reason);
  bot.sliding = false;
  if (bot.slideSnd && reason !== 'slow') bot.slideSnd.stop();
  bot.slideSnd = null;
}

// steer toward the next waypoint, moving the path index along as the slide passes them
function follow(bot, dt, cfg) {
  const b = bot.body, s = bot.slideS, path = bot.path;
  if (!path || bot.pi >= path.length) return;
  let wp = path[bot.pi], dx = wp.x - b.x, dz = wp.z - b.z, d = length2(dx, dz);
  while (d < 0.6 && bot.pi < path.length - 1) { bot.pi++; wp = path[bot.pi]; dx = wp.x - b.x; dz = wp.z - b.z; d = length2(dx, dz); }
  if (d > 0.3) S.steer(cfg, s, dx / d, dz / d, dt);
}

function dust(bot, dt, cfg) {
  const b = bot.body, s = bot.slideS;
  bot.slideDustT -= dt;
  if (bot.slideDustT > 0 || !b.onGround) return;
  bot.slideDustT = cfg.dustEvery * 1.5;
  slideDust(bot.game.fx, b.x, b.y, b.z, s.dx, s.dz, S.intensity(cfg, s), bot.slideSurf);
}

// AI only, from bot._move after the crouch update: runs the slide's movement and physics this frame and
// returns true, or returns false (no slide) and leaves movement to the path follower.
export function botSlideMove(bot, dt) {
  const s = bot.slideS, b = bot.body, g = bot.game, cfg = slideConfig(g);
  S.tickCooldown(s, dt);
  if (!s.active) {
    if (!wantSlide(bot, dt) || !S.start(cfg, s, b.vx, b.vz)) { bot.slide = damp(bot.slide, 0, cfg.rate, dt); return false; }
    begin(bot, cfg);
  }
  bot.sliding = true;
  follow(bot, dt, cfg);
  const px = b.x, py = b.y, pz = b.z;
  S.step(cfg, s, dt, b.onGround);
  b.vx = s.dx * s.speed; b.vz = s.dz * s.speed;
  if (isNaturalMove(g)) {
    g.physics.moveNatural(b, dt, PLAYER.stepHeight, REAL_MOVE.gravity, REAL_MOVE.airStepHeight);
  } else {
    b.vy -= PLAYER.gravity * dt;
    g.physics.mv[MV.DT] = dt; g.physics.mv[MV.STEP] = PLAYER.stepHeight;
    g.physics.moveScratch(b);
  }
  if (b.y < -30) { b.y = 5; b.vy = 0; }
  bot.slide = damp(bot.slide, 0.4 + 0.6 * S.intensity(cfg, s), cfg.rate, dt);
  if (b.hitWall && !S.wallContact(cfg, s, b.vx, b.vz)) { end(bot, 'wall', cfg); return true; }
  if (snapDown(g.physics, b, cfg.snapDown) || b.onGround) S.measureGrade(cfg, s, b.y - py, length2(b.x - px, b.z - pz), dt);
  const why = S.endReason(cfg, s);
  if (why) { end(bot, why, cfg); return true; }
  dust(bot, dt, cfg);
  return true;
}

// LAN avatar: crouch for the crouch / slide flags; a new slide makes its sound, a running one its dust.
// Returns the crouch amount (0..1) for the soldier model.
export function remoteSlide(bot, dt, fx) {
  const g = bot.game, b = bot.body, cfg = slideConfig(g), sliding = !!(fx & 128), crouch = sliding || !!(fx & 64);
  if (sliding && !bot.sliding) {
    bot.slideSurf = surfaceAt(g.physics, b.x, b.y, b.z, g);
    bot.slideSnd = slideSound(g.audio, bot.slideSurf, (length2(b.vx, b.vz) - cfg.endSpeed) / cfg.friction, g.distTo(b.x, b.z), g.panTo(b.x, b.z));
  } else if (!sliding && bot.sliding && bot.slideSnd) { bot.slideSnd.stop(); bot.slideSnd = null; }
  bot.sliding = sliding;
  if (sliding) {
    bot.slideDustT -= dt;
    if (bot.slideDustT <= 0 && b.onGround) {
      bot.slideDustT = cfg.dustEvery * 1.5;
      const sp = length2(b.vx, b.vz) || 1;
      slideDust(g.fx, b.x, b.y, b.z, b.vx / sp, b.vz / sp, Math.min(1, sp / cfg.maxStart), bot.slideSurf);
    }
  }
  bot.slide = damp(bot.slide, sliding ? 1 : 0, cfg.rate, dt);
  bot.crouching = crouch;
  bot.crouchT = botCrouchStep(bot, crouch ? 1 : 0, dt); // src/bot_rules.js
  return bot.crouchT;
}
