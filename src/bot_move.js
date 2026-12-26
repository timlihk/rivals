// AI body movement (from bot.js): crouching, path following with separation from teammates, stuck recovery,
// footsteps (heard by the enemy bots) and paths through the squad's A* budget on the large maps.
//   moveBot(bot, dt)   unstick(bot, dt)   footsteps(bot, dt)   recover(bot)
//   setPath(bot, node) -> true when the bot has a path to node or one is queued (large maps, bot_squad.js)
//   pumpPath(bot)      runs a queued path search when the squad allows one this frame
import { STRIDE } from './config_steps.js';
import { directionScale } from './step_cadence.js';
import { botCrouchStep } from './bot_rules.js';
import { length2 } from './bot_math.js';
import { AI, NOISE, PLAYER, damp } from './config.js';
import { DEFAULT_EXPAND } from './nav.js';
import { PATH_PENDING } from './nav_search.js';
import { botSlideMove } from './bot_slide.js';
import { botMoveMul } from './bot_special.js';
import { steerApart } from './bot_team.js';
import { BOT_TUNING, tryBotVault, stepBotVault } from './bot_hooks.js';

import { COMBAT as C } from './config_combat.js';
import { movementPhysics } from './bot_collision.js';
import { onFlight, stairBlend, stairPace, stairRunSound, stairStride, station, stairHeight } from './stair_motion.js';
import { MV, STAIR, REAL_MOVE } from './config_move.js';
import { isNaturalMove } from './move_profile.js';
import { airAccelNatural, directionalBaseSpeed } from './move_natural.js';
import { escapeStep } from './bot_escape.js';
import { offGridStart } from './bot_offgrid.js';
import { wadeQuery, stepWadeWake } from './wade.js';

const _sep = { x: 0, z: 0 }, _wade = { depth: 0, kind: 'none', surfaceY: 0, mul: 1 };

// Pure corner slowdown multiplier: decelerates when approaching a sharp bend (< cornerDot) within cornerSlowDist.
export function cornerSpeedMul(dx, dz, d, nx, nz, T = BOT_TUNING) {
  if (!(d > 0.05) || d >= T.cornerSlowDist) return 1;
  const nl = length2(nx, nz);
  if (!(nl > 0.05)) return 1;
  const dot = (dx * nx + dz * nz) / (d * nl);
  if (dot >= T.cornerDot) return 1;
  const turn = Math.min(1, (T.cornerDot - dot) / T.cornerDot);
  const prox = 1 - d / T.cornerSlowDist;
  return 1 - turn * prox * (1 - T.cornerMinMul);
}

// Pure lateral evasive weave velocity (m/s) when moving across open ground under sight.
export function evasiveWeave(vx, vz, time, seed, gain, out) {
  const sp = length2(vx, vz);
  if (sp < 2) { out.x = 0; out.z = 0; return out; }
  const w = Math.sin(time * 2.7 + seed * 1.7) * gain;
  out.x = (-vz / sp) * w;
  out.z = (vx / sp) * w;
  return out;
}

export function setPath(bot, node) {
  const g = bot.game, sq = g.squad, nav = g.nav, large = !!(g.map && g.map.large);
  const reuse = bot.routeBuffer || (bot.routeBuffer = { nodes: [], path: [], pool: [] });
  // Hold hops short distances and wanders on a failed route (src/dom_bot_goal.js), so it keeps the tight
  // default cap and its deterministic sim; every other mode uses the map's cap (large maps raise it) and
  // spreads a long search over frames (src/nav_search.js: a route over the largest map is 10-25 ms at once).
  const hold = g.mode === 'hold', cap = hold ? DEFAULT_EXPAND : undefined;
  const sliced = !hold && !!sq && Number.isFinite(sq.frame) && !!nav.findPathSliced;
  if (sliced && nav.pathBusy(reuse, sq.frame)) { bot.pathWant = node; return true; } // another bot's search is under way
  if (sq && sq.grantPath && !sq.grantPath(large)) { bot.pathWant = node; return true; } // queued: keep the old path a frame
  const b = bot.body;
  const from = b.onGround ? offGridStart(nav, g.physics, b) : null; // feet off the grid: walk to it first
  const sx = from ? from.x : b.x, sy = from ? from.h : b.y, sz = from ? from.z : b.z;
  const path = sliced ? nav.findPathSliced(sx, sy, sz, node.x, node.h, node.z, cap, reuse, sq.frame)
    : nav.findPath(sx, sy, sz, node.x, node.h, node.z, cap, reuse);
  if (path === PATH_PENDING) { bot.pathWant = node; return true; } // not known yet: keep the old path, go on next frame
  bot.pathWant = null;
  bot.path = path;
  bot.pi = path && path.length > 1 && !from ? 1 : 0;
  return !!path;
}

export function pumpPath(bot) {
  if (bot.pathWant) setPath(bot, bot.pathWant);
}

// crouch toward the brain's wish (standing up needs head room)
function crouch(bot, dt) {
  const b = bot.body, want = bot.brain.crouch || bot.sliding;
  const sc = bot.shrinkBody > 0 ? bot.shrinkBody : 1;
  if (want && !bot.crouching) bot.crouching = true;
  else if (!want && bot.crouching && bot.game.physics.boxFree(b.x, b.y, b.z, PLAYER.radius * sc, PLAYER.height * sc)) bot.crouching = false;
  b.r = PLAYER.radius * sc;
  b.h = (bot.crouching ? PLAYER.crouchHeight : PLAYER.height) * sc;
  bot.crouchT = botCrouchStep(bot, bot.crouching ? 1 : 0, dt); // src/bot_rules.js
}

// A waypoint this far above the feet needs the legs to leave the ground (the vault hook gets first refusal):
// the body's own step height from config plus the margin a bot keeps over the lip.
export function needsJump(wp, y, step = PLAYER.stepHeight, margin = BOT_TUNING.jumpStepMargin) {
  return !!wp.jump || wp.h > y + step + margin;
}

// target velocity along the path into out {x, z} (jumps when the next waypoint needs it)
function follow(bot, out) {
  const b = bot.body;
  out.x = 0; out.z = 0;
  if (!bot.path || bot.pi >= bot.path.length) return;
  const engaging = bot.brain.goal === 'engage' && bot.senses.visible;
  const natural = isNaturalMove(bot.game);
  let wp = bot.path[bot.pi], dx = wp.x - b.x, dz = wp.z - b.z, d = length2(dx, dz);
  while (d < 0.34 && bot.pi < bot.path.length - 1) {
    bot.pi++;
    wp = bot.path[bot.pi];
    dx = wp.x - b.x; dz = wp.z - b.z; d = length2(dx, dz);
  }
  if (d < 0.26 && bot.pi >= bot.path.length - 1) { bot.pi = bot.path.length; return; }
  let pace;
  if (natural) {
    const ux = dx / d, uz = dz / d;
    const fx = -Math.sin(bot.yaw), fz = -Math.cos(bot.yaw);
    const rx = Math.cos(bot.yaw), rz = -Math.sin(bot.yaw);
    const lf = ux * fx + uz * fz, ls = ux * rx + uz * rz;
    const dirCap = directionalBaseSpeed(lf, ls, REAL_MOVE);
    if (bot.crouching) pace = REAL_MOVE.crouch;
    else if (engaging) pace = dirCap;
    else if (bot.brain.speed > REAL_MOVE.walkForward) {
      const t = lf > 0.5 ? Math.min(1, (lf - 0.5) / 0.5) : 0;
      pace = dirCap + (Math.min(bot.brain.speed, REAL_MOVE.sprint) - dirCap) * t;
    } else {
      pace = Math.min(dirCap, bot.brain.speed);
    }
  } else {
    pace = bot.crouching ? PLAYER.crouch : engaging ? PLAYER.walk : bot.brain.speed;
  }
  const flat = Math.min(pace, bot.brain.speed);
  const speed = flat * botMoveMul(bot);
  const last = bot.pi >= bot.path.length - 1;
  let sp = last ? Math.min(speed, 1.2 + d * 3.5) : speed;
  if (!last) {
    const nxt = bot.path[bot.pi + 1];
    sp *= cornerSpeedMul(dx, dz, d, nxt.x - wp.x, nxt.z - wp.z);
  }
  if (b.onGround && b.stair) {
    sp *= stairPace(b, dx/d, dz/d, flat > PLAYER.walk, flat);
  }
  out.x = (dx / d) * sp; out.z = (dz / d) * sp;
  // A string-pulled waypoint can be metres higher while every individual riser is walkable.
  const f = b.stair;
  const s = f ? station(f, wp.x, wp.z) : 0;
  const onSlope = f && s >= -STAIR.approach && s <= f.length + STAIR.approach && Math.abs((wp.x-f.x)*f.dz-(wp.z-f.z)*f.dx) <= f.halfWidth &&
    Math.abs(wp.h - stairHeight(f, s)) <= PLAYER.stepHeight;
  if (!onSlope && needsJump(wp, b.y) && b.onGround && d < 1.3 && !bot.crouching) {
    if (!tryBotVault(bot, wp)) { b.vy = isNaturalMove(bot.game) ? REAL_MOVE.jumpVel : PLAYER.jumpVel; b.onGround = false; }
  }
}

const _v = { x: 0, z: 0 }, _wv = { x: 0, z: 0 };
export function moveBot(bot, dt) {
  const g = bot.game, b = bot.body;
  crouch(bot, dt);
  if (stepBotVault(bot, dt)) return; // vault hook (flag-gated in bot_hooks.js)
  if (botSlideMove(bot, dt)) return; // a slide into cover moves the bot itself (bot_slide.js)
  const wasGrounded = b.onGround;
  follow(bot, _v);
  // Subtle serpentine weave when exposed under fire so bots don't jog in laser-straight lines
  const br = bot.brain;
  if (bot.senses.visible && bot.diff.strafe >= 0.5 && !bot.crouching && (br.goal === 'engage' || br.goal === 'cover' || br.goal === 'retreat')) {
    evasiveWeave(_v.x, _v.z, g.time, bot.id || 1, BOT_TUNING.weaveGain * bot.diff.strafe, _wv);
    _v.x += _wv.x; _v.z += _wv.z;
  }
  // Between steps, settle a ranged opening burst. A scoped shooter that
  // keeps jogging never reaches the gunner's speed threshold to take the shot.
  // A bot that has decided to move to a new angle (a marksman's post, bot_post.js) keeps walking.
  if (!bot.diff.simple && br.goal === 'engage' && !br.relocating && bot.senses.visible &&
      bot.senses.dist >= BOT_TUNING.braceRange && bot.switchCd <= 0 && bot.gun.react <= 0) {
    const st = bot.weapons[bot.current];
    if (!st.reloading && st.ammo > 0 && st.cooldown <= BOT_TUNING.braceLead) {
      const scoped = st.def.scope && !st.def.auto;
      const opening = bot.gun.settleT < bot.diff.openingBrace;
      if (scoped || (st.def.auto && !br.ctx.underFire && (opening ||
          (bot.gun.burstLeft > 0 && bot.gun.burstShot <= BOT_TUNING.braceShots)))) {
        const pace = scoped ? 0 : bot.diff.bracePace;
        _v.x *= pace; _v.z *= pace;
      }
    }
  }
  if (g.time < bot.escapeUntil) {
    const dx = bot.escapeX-b.x, dz = bot.escapeZ-b.z, d = length2(dx,dz);
    const k = Math.min(BOT_TUNING.escapeSpeed / Math.max(0.01,d), 1/dt);
    _v.x = dx*k; _v.z = dz*k;
  }
  if (bot.hurtSlow > 0) { _v.x *= C.limp; _v.z *= C.limp; }
  const wade = wasGrounded
    ? wadeQuery(g.fx?.water, g.mapKey, g.weather?.grid, b.x, b.y, b.z, _wade)
    : (_wade.kind = 'none', _wade.mul = 1, _wade);
  bot.wadeKind = wade.kind;
  if (wade.mul < 1) { _v.x *= wade.mul; _v.z *= wade.mul; }
  steerApart(bot, _sep);
  if (isNaturalMove(g) && !wasGrounded) {
    const tx = _v.x + _sep.x, tz = _v.z + _sep.z;
    const tLen = length2(tx, tz);
    const airSteer = bot._airSteer || (bot._airSteer = { x: 0, z: 0 });
    if (tLen > 1e-6) airAccelNatural(b, airSteer, tx / tLen, tz / tLen, dt, REAL_MOVE, Math.min(tLen, REAL_MOVE.airWishCap));
  } else {
    if (bot._airSteer) { bot._airSteer.x = 0; bot._airSteer.z = 0; }
    b.vx = damp(b.vx, _v.x + _sep.x, 11, dt);
    b.vz = damp(b.vz, _v.z + _sep.z, 11, dt);
  }
  const oldX = b.x, oldZ = b.z;
  const phys = movementPhysics(bot,dt);
  if (isNaturalMove(g)) {
    phys.moveNatural(b, dt, PLAYER.stepHeight, REAL_MOVE.gravity, REAL_MOVE.airStepHeight);
  } else {
    b.vy -= PLAYER.gravity * dt;
    phys.mv[MV.DT] = dt; phys.mv[MV.STEP] = PLAYER.stepHeight;
    phys.moveScratch(b);
  }
  if (b.onGround) stepWadeWake(bot, length2(b.x - oldX, b.z - oldZ), b.vx, b.vz, wade, g.fx);
  if (b.y < -30) { b.y = 5; b.vy = 0; }
}

// Measure displacement across goal changes, including a bot that keeps cancelling its own path.
export function unstick(bot, dt) {
  const b = bot.body, g = bot.game, s = bot.senses;
  const pressure = g.time - Math.max(s.hurtT,s.passT) < BOT_TUNING.dangerTime;
  const walking = !!bot.path && bot.pi < bot.path.length;
  if (!walking && !pressure) {
    bot.stuckT = bot.stuckLongT = 0;
    bot.sx = bot.sx3 = b.x; bot.sz = bot.sz3 = b.z;
    return;
  }
  // A side-to-side weave can move a quarter metre on every pass while making no progress.
  if (length2(b.x - bot.sx3, b.z - bot.sz3) >= BOT_TUNING.stuckLongDist) {
    bot.stuckLongT = 0; bot.sx3 = b.x; bot.sz3 = b.z;
  }
  bot.stuckLongT += dt;
  if (length2(b.x - bot.sx, b.z - bot.sz) >= BOT_TUNING.escapeProbe) {
    bot.stuckT = 0; bot.sx = b.x; bot.sz = b.z;
  }
  bot.stuckT += dt;
  const delay = pressure ? BOT_TUNING.escapeDelay : BOT_TUNING.stuckLongT / 2;
  if (bot.stuckT < delay && bot.stuckLongT < BOT_TUNING.stuckLongT) return;
  bot.stuckLongT = 0; bot.sx3 = b.x; bot.sz3 = b.z;
  const m = s.mem, wp = bot.path?.[bot.pi];
  const dx = pressure && m.valid ? b.x-m.x : wp ? b.x-wp.x : Math.cos(bot.yaw);
  const dz = pressure && m.valid ? b.z-m.z : wp ? b.z-wp.z : -Math.sin(bot.yaw);
  if (!escapeStep(bot,dx,dz) && b.onGround) { b.vy = isNaturalMove(g) ? REAL_MOVE.jumpVel : PLAYER.jumpVel; b.onGround = false; }
  bot.stuckT = 0;
}

// footstep sounds for the player, and for the enemy bots' ears (crouch-walking is silent)
export function footsteps(bot, dt) {
  const g = bot.game, b = bot.body;
  const sp = length2(b.vx, b.vz);
  const f = onFlight(b.stair, b.x, b.z) ? b.stair : null;
  if (!b.onGround || sp <= (f ? 0.03 : 1) || bot.crouching) return;
  const flatThreshold = bot.remote ? 5 : 5.5;
  const running = f ? stairRunSound(f, b.vx, b.vz, flatThreshold) : sp > flatThreshold;
  const stride = stairStride(b.stair, b.vx, b.vz, sp, isNaturalMove(g) ? STRIDE.bot * directionScale(b.vx, b.vz, bot.yaw) : STRIDE.bot, stairBlend(b.stair, b.x, b.z));
  bot.stepDist += sp * dt / stride;
  if (bot.stepDist < 1) return;
  bot.stepDist %= 1;
  g.audio.step(running, g.panTo(b.x, b.z), g.distTo(b.x, b.z), bot);
  if (bot.remote || g.mode !== 'duel') g.noise(b.x, b.y, b.z, (f ? running : sp > 5) ? NOISE.sprintStep : NOISE.walkStep, bot.id);
}

// should never happen; if a NaN ever sneaks in, put the bot back on the nearest walkable node
export function recover(bot) {
  const b = bot.body, n = bot.game.nav.nodeAt(bot.sx, 0, bot.sz, 6) || bot.game.nav.randomSpot();
  b.x = n.x; b.y = n.h; b.z = n.z; b.vx = b.vy = b.vz = 0;
  if (!Number.isFinite(bot.yaw)) bot.yaw = 0;
  if (!Number.isFinite(bot.pitch)) bot.pitch = 0;
  bot.gun.reset(); bot.path = null; bot.pathWant = null;
}
