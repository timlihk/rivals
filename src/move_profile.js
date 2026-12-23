// Movement profile selector and preallocated movement presentation record.
// Nothing in the simulation reads movePresentation; Camera / Viewmodel / Audio (Package B) consume it.
import { isRealistic } from './rules.js';
import { SLIDE, REAL_SLIDE } from './config_move.js';

// 'standard' names the legacy movement profile (what the Standard preset played until 2026-12-13).
export const MOVE_PROFILE_STANDARD = 'standard';
export const MOVE_PROFILE_NATURAL = 'natural';

// Profile the Standard preset plays with. design decision 2026-12-13: natural movement in both presets.
// MOVE_PROFILE_STANDARD here restores the earlier Standard movement (the legacy profile; its code stays).
export const STANDARD_PRESET_PROFILE = MOVE_PROFILE_NATURAL;

// Current Standard-preset profile. Only setStandardPresetProfileForTest changes it.
let standardPresetProfile = STANDARD_PRESET_PROFILE;

// TEST ONLY: lets unit tests replay the legacy profile under the Standard preset (golden traces, baselines).
// Not reachable from settings, URL flags or the network; no production module may call it.
// Returns the previous value so tests can restore it in after/afterEach.
export function setStandardPresetProfileForTest(profile) {
  if (profile !== MOVE_PROFILE_STANDARD && profile !== MOVE_PROFILE_NATURAL) {
    throw new Error(`unknown movement profile: ${profile}`);
  }
  const prev = standardPresetProfile;
  standardPresetProfile = profile;
  return prev;
}

// Single-line movement profile selector: Realistic always natural, Standard per standardPresetProfile.
export function moveProfile(game) {
  return isRealistic(game) ? MOVE_PROFILE_NATURAL : standardPresetProfile;
}

export function isNaturalMove(game) {
  return moveProfile(game) === MOVE_PROFILE_NATURAL;
}

export function slideConfig(game) {
  return isNaturalMove(game) ? REAL_SLIDE : SLIDE;
}

export function createMovePresentation() {
  return {
    vx: 0,
    vz: 0,
    prevVx: 0,
    prevVz: 0,
    speed: 0,
    forward: 0,
    lateral: 0,
    ax: 0,
    az: 0,
    accelForward: 0,
    accelLateral: 0,
    accelMag: 0,
    yawRate: 0,
    prevYaw: 0,
    hasPrev: false,
    grounded: false,
    blocked: false,
    hitWall: false,
    moving: false,
    sliding: false,
    vaulting: false,
    crouching: false,
    sprinting: false,
    wantSpeed: 0,
  };
}

export function resetMovePresentation(rec, yaw = 0) {
  if (!rec) return rec;
  rec.vx = 0;
  rec.vz = 0;
  rec.prevVx = 0;
  rec.prevVz = 0;
  rec.speed = 0;
  rec.forward = 0;
  rec.lateral = 0;
  rec.ax = 0;
  rec.az = 0;
  rec.accelForward = 0;
  rec.accelLateral = 0;
  rec.accelMag = 0;
  rec.yawRate = 0;
  rec.prevYaw = Number.isFinite(yaw) ? yaw : 0;
  rec.hasPrev = false;
  rec.grounded = false;
  rec.blocked = false;
  rec.hitWall = false;
  rec.moving = false;
  rec.sliding = false;
  rec.vaulting = false;
  rec.crouching = false;
  rec.sprinting = false;
  rec.wantSpeed = 0;
  return rec;
}

export function updateMovePresentation(rec, body, yaw, dt, wantSpeed, dist, flags) {
  if (!rec || !body) return rec;
  const vx = Number.isFinite(body.vx) ? body.vx : 0;
  const vz = Number.isFinite(body.vz) ? body.vz : 0;
  const speed = Math.hypot(vx, vz);
  const y = Number.isFinite(yaw) ? yaw : 0;
  const sy = Math.sin(y);
  const cy = Math.cos(y);

  rec.vx = vx;
  rec.vz = vz;
  rec.speed = speed;
  rec.forward = (-vx * sy - vz * cy) || 0;
  rec.lateral = (vx * cy - vz * sy) || 0;

  if (rec.hasPrev && dt > 0 && Number.isFinite(dt)) {
    const ax = (vx - rec.prevVx) / dt;
    const az = (vz - rec.prevVz) / dt;
    rec.ax = ax;
    rec.az = az;
    rec.accelForward = (-ax * sy - az * cy) || 0;
    rec.accelLateral = (ax * cy - az * sy) || 0;
    rec.accelMag = Math.hypot(ax, az);
    const dy = y - rec.prevYaw;
    rec.yawRate = (Math.atan2(Math.sin(dy), Math.cos(dy)) / dt) || 0;
  } else {
    rec.ax = 0;
    rec.az = 0;
    rec.accelForward = 0;
    rec.accelLateral = 0;
    rec.accelMag = 0;
    rec.yawRate = 0;
  }

  rec.prevVx = vx;
  rec.prevVz = vz;
  rec.prevYaw = y;
  rec.hasPrev = true;

  const wSpeed = Number.isFinite(wantSpeed) ? Math.max(0, wantSpeed) : 0;
  const hitWall = !!body.hitWall;
  rec.grounded = !!body.onGround;
  rec.hitWall = hitWall;
  rec.blocked = hitWall && (wSpeed > 0.5 ? speed < Math.min(0.5, wSpeed * 0.25) : speed < 0.1);
  rec.moving = (Number.isFinite(dist) && dist > 1e-5) || speed > 0.05;
  rec.sliding = !!(flags && flags.sliding);
  rec.vaulting = !!(flags && flags.vaulting);
  rec.crouching = !!(flags && flags.crouching);
  rec.sprinting = !!(flags && flags.sprinting);
  rec.wantSpeed = wSpeed;
  return rec;
}

// Names the touch-input package uses for the same selector.
export const MOVE_PROFILE = Object.freeze({ STANDARD: MOVE_PROFILE_STANDARD, NATURAL: MOVE_PROFILE_NATURAL });
export const STANDARD_MOVE_PROFILE = STANDARD_PRESET_PROFILE; // the shipped default; does not follow the test hook
export const isNaturalMovement = isNaturalMove;
