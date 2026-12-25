import { length3 } from './bot_math.js';
import { ROUNDS } from './config_ballistics.js';
import { energyFractionAtRange } from './ballistics_flight.js';
import { coverTag } from './ballistics_cover.js';
import { resolveImpact } from './penetration.js';
import { makeLiveVaultQuery, landingOk, pathFree } from './player_vault.js';
import { VAULT, detectVault, vaultStart, vaultStep } from './move_vault.js';
import { boxExit } from './ballistics_math.js';

// Feature flags (may be toggled at runtime by tests or when the corresponding worker wires its system)
export const BOT_HOOKS = {
  lean: true,              // peek around corners via lean offset
  vault: true,             // vault thin low walls (0.5-1.2 m) instead of jumping
  penetration: true,        // avoid firing at targets behind thick/impenetrable cover
  destructibleCover: true,  // prefer permanent cover over breakable props, react when cover breaks
  audioEvents: true,        // accept structured audio events via bot.onAudioEvent / senses.onAudioEvent
  alertRealism: true,       // per-difficulty alert perception, hearing pause, unseen-hit reaction, LKP hold, opening flow
};

// Shared realism tunables for the bot subsystem (avoids editing src/config.js owned by other workers)
export const BOT_TUNING = {
  escapeRays: 12, escapeProbe: 0.25, escapeDistance: 2, escapeDrop: 1.5,
  escapeTime: 0.8, escapeSpeed: 4, escapeDelay: 0.45, badGoalTime: 4, flameAvoid: 10,
  focusSupport: 4, retreatHealth: 0.24, flankChance: 0.35,
  moveMargin: 3, lowVisionHz: 15,
  jumpStepMargin: 0.03,     // m over PLAYER.stepHeight where a path waypoint becomes a jump (bot_move.js)
  bearingRange: 14,
  dangerTime: 1.3,
  coverCommit: 2.5,
  flinchRecovery: 0.9,    // minimum time before another hit can interrupt the trigger
  braceRange: 11, braceLead: 0.14, braceShots: 3, // briefly settle the opening part of a ranged burst
  blockedShot: 1.8, unblockReach: 7, unblockTime: 4, // s in sight with the shot blocked before it moves; m searched for an open line; s given to the move
  sightCheckT: 0.14,        // s between checks of "torso behind cover, head showing" (bot_aim.js)
  utilityLongRange: 17, utilityLongHold: 14, // use the long slot beyond a support weapon’s reach
  lateralStepMax: 4,      // metres of cross-lane displacement rewarded per position decision
  // Perception
  velTau: { ROOKIE: 0.36, VETERAN: 0.24, ELITE: 0.15 }, // s, human lag estimating target velocity
  occlQuietMul: 0.55,       // hearing radius multiplier for quiet sounds (steps/reloads) through walls
  occlShotMul: 0.82,        // ... for gunshots through walls
  occlErrMul: 1.4,          // position error multiplier for occluded sounds
  unseenConeDeg: { ROOKIE: 28, VETERAN: 20, ELITE: 14 }, // deg half-cone bearing uncertainty when hit unseen
  flashWindow: 0.45,        // s after firing that muzzle flash aids spotting
  lightMul: { clear: 1, rain: 1.08, storm: 1.18, snow: 1.05, fog: 1.15, dusk: 1.22, night: 1.45 },
  shadeMul: 1.12,           // extra notice-time multiplier when target stands in shadow on clear day
  // Aim & recoil
  distErrStart: 12,         // m beyond which visual acuity error grows
  distErrPerM: 0.009,       // fractional sigma increase per metre beyond distErrStart
  burstBloom: 0.06,         // fractional sigma increase per shot inside an auto burst
  recoilFatigue: 0.14,      // recoil-control degradation per shot inside an auto burst
  punchDeg: { ROOKIE: 2.2, VETERAN: 1.6, ELITE: 1.1 }, // deg aim punch when taking a hit
  // Tactics & movement
  exposedCoverT: 2.6,       // s fighting in the open before taking a brief cover break (VETERAN/ELITE)
  flankDist: [10, 18],      // m perpendicular lane offset for flanking moves
  cornerDot: 0.78,          // cos(~38 deg): sharper path turns slow the bot down
  cornerSlowDist: 2.6,      // m before a sharp corner to begin decelerating
  cornerMinMul: 0.62,       // speed multiplier right at a sharp corner
  weaveGain: 0.85,          // m/s lateral evasive weave across open ground under fire
  stuckLongT: 3.0,          // s window for rolling net-displacement stuck detector
  stuckLongDist: 0.7,       // m minimum net movement over stuckLongT
  // Team play
  coverMateDist: 13,        // m range to provide overwatch for a reloading teammate
  // Lean / vault / destructibles
  leanDist: 0.42,           // m (mirrors LEAN_MOVE.dist)
  leanDrop: 0.06,           // m (mirrors LEAN_MOVE.drop)
  leanRate: 11,             // 1/s (mirrors LEAN_MOVE.rate)
  fragileCoverPenalty: 2.2, // score penalty for breakable cover vs permanent solid cover
};

const _hit = {};
const _ex = {};
const impact = { seed: 1 }, result = {};

// ------------------------------------------------------------------ 1. Lean around cover hook
// Probes left/right head clearance and LOS from leaned eye positions to decide lean (-1 | 0 | 1).
export function decideBotLean(bot, tx, ty, tz) {
  if (!BOT_HOOKS.lean || !bot.alive || bot.sliding || !bot.body.onGround) return 0;
  const g = bot.game, phys = g.physics, b = bot.body;
  const ey = b.y + (bot.crouching ? 1.0 : 1.62);
  // Already have clear centre LOS: no need to lean
  if (phys.los(b.x, ey, b.z, tx, ty, tz)) return 0;
  const rx = Math.cos(bot.yaw), rz = -Math.sin(bot.yaw);
  const off = BOT_TUNING.leanDist, dy = BOT_TUNING.leanDrop;
  for (let side = 1; side >= -1; side -= 2) {
    const lx = b.x + rx * off * side, lz = b.z + rz * off * side;
    if (!phys.boxFree(lx, ey - 0.18 - dy, lz, 0.16, 0.32)) continue;
    if (phys.los(lx, ey - dy, lz, tx, ty, tz)) return side;
  }
  return 0;
}

// Smoothly step bot.lean (-1..1) and return world eye offset { x, y, z } into out.
export function stepBotLean(bot, want, dt, out) {
  if (!BOT_HOOKS.lean) { bot.lean = 0; out.x = 0; out.y = 0; out.z = 0; return out; }
  if (!bot.body.onGround || bot.sliding || bot.vaultState?.active) want = 0;
  const cur = bot.lean || 0;
  const next = cur + (want - cur) * (1 - Math.exp(-BOT_TUNING.leanRate * dt));
  bot.lean = Math.abs(next) < 1e-3 && want === 0 ? 0 : next;
  if (!bot.lean) { out.x = out.y = out.z = 0; return out; }
  const side = BOT_TUNING.leanDist * bot.lean;
  out.x = Math.cos(bot.yaw) * side;
  out.y = -BOT_TUNING.leanDrop * Math.abs(bot.lean);
  out.z = -Math.sin(bot.yaw) * side;
  const b = bot.body, phys = bot.game.physics;
  const eyeY = b.y + (bot.crouching ? 1.0 : 1.62);
  if (!phys.boxFree(b.x + out.x, eyeY - 0.18 + out.y, b.z + out.z, 0.16, 0.32) ||
      (phys.raycast && phys.raycast(b.x, eyeY, b.z, out.x / Math.abs(side), 0, out.z / Math.abs(side), Math.abs(side)))) {
    bot.lean = 0; out.x = out.y = out.z = 0;
  }
  return out;
}

// ------------------------------------------------------------------ 2. Vault low walls hook
// The same detector, path clearance and landing bounds as the player.
export function tryBotVault(bot, wp) {
  if (!BOT_HOOKS.vault || bot.game.time < bot.vaultReadyAt || bot.vaultState?.active) return false;
  const b = bot.body;
  bot.vaultQuery ||= makeLiveVaultQuery(() => bot.game.physics);
  const plan = detectVault(b, Math.atan2(b.x-wp.x,b.z-wp.z), b, bot.vaultQuery);
  if (!plan.ok || plan.kind !== 'vault' || !landingOk(plan,bot.game.physics,b.r,bot.game.map.bounds) ||
      !pathFree(plan,bot.vaultQuery)) return false;
  bot.vaultState = vaultStart(null,plan);
  return true;
}

export function stepBotVault(bot, dt) {
  if (!bot.vaultState?.active) return false;
  const state = vaultStep(bot.vaultState, bot.vaultInput ||= {query:bot.vaultQuery}, dt);
  bot.vaultState = state;
  const b = bot.body;
  b.x = state.pos.x; b.y = state.pos.y; b.z = state.pos.z;
  b.vx = b.vy = b.vz = 0; b.onGround = state.ended === 'done';
  if (!state.active) {
    // vaultStep checked clearance at pos.y + footEps. A rounded-down floor hit can otherwise
    // start the next horizontal move inside the landing slab and eject the body across it.
    b.y += VAULT.footEps;
    bot.vaultReadyAt = bot.game.time + state.cooldown;
  }
  return true;
}

// ------------------------------------------------------------------ 4. Penetration / thick-cover check
// True when a bullet of weapon `def` can plausibly penetrate the single obstacle between eye and target.
// Concrete, stone, and thick obstacles return false so bots never waste ammo into solid walls.
export function canPenetrateCover(phys, ox, oy, oz, tx, ty, tz, def) {
  if (!BOT_HOOKS.penetration || !phys || !def) return false;
  const dx = tx - ox, dy = ty - oy, dz = tz - oz;
  const len = length3(dx, dy, dz);
  if (len < 2 || len > 55) return false;
  const ux = dx / len, uy = dy / len, uz = dz / len;
  if (!phys.raycast(ox, oy, oz, ux, uy, uz, len, _hit)) return false;
  const c = _hit.solid;
  if (!c) return false;
  const profile = ROUNDS[def.id];
  if (!profile) return false;
  impact.material = coverTag(c);
  if (impact.material === 'concrete' || impact.material === 'steel plate') return false;
  const ix = ox + ux * (_hit.t + 0.001), iy = oy + uy * (_hit.t + 0.001), iz = oz + uz * (_hit.t + 0.001);
  boxExit(c, ix, iy, iz, ux, uy, uz, _ex);
  const thick = _ex.t;
  if (!(thick > 0)) return false;
  impact.calibre = profile.calibre;
  impact.energyFraction = energyFractionAtRange(_hit.t, profile.muzzleVel, profile.dragRate);
  impact.incidence = Math.acos(Math.min(1, Math.abs(ux*_hit.nx + uy*_hit.ny + uz*_hit.nz)));
  impact.thickness = thick;
  if (!resolveImpact(impact,result).penetrates || result.damageMultiplier < 0.2) return false;
  // Must have clear LOS from exit of this single layer to target (never shoot through multiple walls)
  return phys.los(ix + ux * (thick + 0.01), iy + uy * (thick + 0.01), iz + uz * (thick + 0.01), tx, ty, tz);
}

// ------------------------------------------------------------------ 5. Destructible cover awareness
// Returns a score penalty (> 0) when the blocker hiding a cover node from the threat is a breakable prop.
export function coverFragilityPenalty(game, nx, ny, nz, tx, ty, tz) {
  if (!BOT_HOOKS.destructibleCover || !game || !game.destruct || !game.destruct.byCollider) return 0;
  const phys = game.physics;
  const dx = tx - nx, dy = ty - ny, dz = tz - nz;
  const len = length3(dx, dy, dz);
  if (len < 0.5) return 0;
  if (!phys.raycast(nx, ny, nz, dx / len, dy / len, dz / len, len, _hit)) return 0;
  const solid = _hit.solid;
  if (!solid) return 0;
  const id = game.destruct.byCollider.get(solid);
  if (id === undefined) return 0;
  const st = game.destruct.state;
  const dmgFrac = st && st.level ? (st.level[id] || 0) : 0;
  return BOT_TUNING.fragileCoverPenalty * (1 + dmgFrac * 0.5);
}
