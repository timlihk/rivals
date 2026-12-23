// Pure gentle aim-assist curve and live look-slowdown evaluator (zero snapping, zero wall-penetration).
// Slows the player's look speed smoothly when aiming near a visible hostile target:
//   - Never snaps or writes player.yaw / player.pitch.
//   - Never works through walls (requires physics.los) or smoke.
//   - Always OFF in the Realistic preset.
//   - Always OFF in multiplayer when the host forbids aim assist (rules.noAssist or mp.noAssist).
//   - Available on touch devices OR with the "beginner" player profile (off by default).
import { GENTLE_ASSIST } from './config_access.js';
import { isRealistic } from './rules.js';
import { smokeBetween } from './touch_assist.js';
import { hostForbidsAssist } from './access_ban.js';

export { hostForbidsAssist };

const DEG = Math.PI / 180;
const clamp01 = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x);
const smoothstep = (x) => { const t = clamp01(x); return t * t * (3 - 2 * t); };

// Pure eligibility gate.
export function canUseGentleAssist({ touchMode, profile, enabled, realistic, hostForbids }) {
  if (!enabled || realistic || hostForbids) return false;
  return !!touchMode || profile === 'beginner';
}

// Pure look-speed multiplier in [1 - maxSlow, 1.0]. Monotonic in angle and distance; never < 1 - maxSlow.
export function assistSlowdown(angleRad, distM, ads = false, cfg = GENTLE_ASSIST) {
  if (!Number.isFinite(angleRad) || !Number.isFinite(distM)) return 1;
  if (angleRad < 0 || distM < cfg.minRange || distM >= cfg.maxRange) return 1;
  const coneScale = ads ? cfg.adsConeScale : 1;
  const outer = cfg.coneDeg * DEG * coneScale;
  const inner = cfg.innerDeg * DEG * coneScale;
  if (angleRad >= outer) return 1;
  const angT = angleRad <= inner ? 1 : smoothstep(1 - (angleRad - inner) / Math.max(1e-6, outer - inner));
  const distT = distM <= cfg.rangeFadeStart
    ? 1
    : clamp01(1 - (distM - cfg.rangeFadeStart) / Math.max(1e-6, cfg.maxRange - cfg.rangeFadeStart));
  const reduction = clamp01(cfg.maxSlow) * angT * distT;
  return 1 - reduction;
}

// Pure per-target multiplier (plain {x,y,z}; no THREE): the slowdown for one target point seen from eye along the
// unit direction dir, 1 when it is behind, out of range or outside the cone. The angle is measured to the edge of
// the torso, so aiming anywhere on the torso reaches full slowdown.
export function targetSlow(eye, dir, x, y, z, ads = false, cfg = GENTLE_ASSIST) {
  const dx = x - eye.x, dy = y - eye.y, dz = z - eye.z;
  const dist = Math.hypot(dx, dy, dz);
  if (dist < cfg.minRange || dist >= cfg.maxRange) return 1;
  const dot = (dx * dir.x + dy * dir.y + dz * dir.z) / dist;
  if (dot <= 0) return 1;
  const angle = Math.max(0, Math.acos(Math.min(1, dot)) - Math.atan2(cfg.targetRadiusM, dist));
  return assistSlowdown(angle, dist, ads, cfg);
}

// Scratch objects reused per frame (zero allocations in steady state).
const _eye = { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; } };
const _dir = { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; } };
const _pt = { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; } };
const _ray = { x: 0, y: 0, z: 0 };

// Per-frame live hook called from Player.update before scaling mdx/mdy. Returns 1 immediately when off.
export function computeGentleAimSlow(game, player, settings) {
  if (!game || !player || !settings || settings.gentleAimAssist !== true) return 1; // off: no work per frame
  if (!canUseGentleAssist({
    touchMode: !!game.touchMode,
    profile: settings.playProfile,
    enabled: settings.gentleAimAssist === true,
    realistic: isRealistic(game),
    hostForbids: hostForbidsAssist(game),
  })) return 1;
  if (game.state !== 'live' || !player.alive || !game.roster || !game.physics) return 1;
  const list = game.roster.list;
  if (!list || list.length < 2) return 1;

  player.eyePos(_eye);
  player.aimDir(_dir);
  const ads = (player.ads || 0) > 0.35;
  const myId = game.myId ?? game.roster.localId;
  const now = game.time || 0;
  let bestMul = 1;
  for (let i = 0; i < list.length; i++) {
    const c = list[i];
    if (!c || !c.ent || !c.ent.alive || c.ent === player) continue;
    if (!game.roster.hostile(myId, c.id, false)) continue;
    if (c.ent.protectedUntil > now || typeof c.ent.chest !== 'function') continue;
    c.ent.chest(_pt);
    const mul = targetSlow(_eye, _dir, _pt.x, _pt.y, _pt.z, ads);
    if (mul >= bestMul) continue; // only a stronger slowdown pays for the wall and smoke checks
    if (!game.physics.los(_eye.x, _eye.y, _eye.z, _pt.x, _pt.y, _pt.z)) continue; // never through walls
    const dist = Math.hypot(_pt.x - _eye.x, _pt.y - _eye.y, _pt.z - _eye.z);
    _ray.x = (_pt.x - _eye.x) / dist; _ray.y = (_pt.y - _eye.y) / dist; _ray.z = (_pt.z - _eye.z) / dist;
    if (game.fx?.particles?.normal && smokeBetween(game, _eye, _ray, dist)) continue; // nor through smoke
    bestMul = mul;
  }
  return bestMul;
}
