// Lean / peek maths (pure: no THREE, no DOM, no game state). Foundation for a later pass that moves the
// Q / E lean of src/player.js into a reducer: the wanted direction, the eased lean amount, the camera
// offset and roll, the head / chest offsets to report for hits, the movement and spread multipliers, the
// automatic cancel while sprinting, sliding or airborne, and the clamp against the free space beside the
// head so the camera never goes through a wall. Distances in metres, angles in radians, times in seconds,
// rates in 1/s. Every function returns a new value; the reducer never writes its arguments.

import { numerics, clampSym, damp } from './mathx.js';

/**
 * Game tuning for the lean. Mirrors LEAN in src/config.js where the two overlap, so the game can move over
 * to this module without a change in feel.
 */
export const LEAN_MOVE = {
  dist: 0.42,        // m sideways eye offset at full lean (LEAN.dist)
  drop: 0.06,        // m the eye drops at full lean (LEAN.drop)
  roll: 0.16,        // rad camera roll at full lean (LEAN.roll)
  rate: 11,          // 1/s how fast the lean follows the key (LEAN.rate)
  wallMargin: 0.04,  // m kept between the head box and a wall
  openFree: 5,       // m of free space to a side that counts as "no wall there"
  headShare: 1,      // share of the sideways offset the head hitbox takes (player.head)
  chestShare: 0.5,   // ... the chest (player.chest)
  speedMul: 0.55,    // movement speed multiplier at full lean
  spreadMul: 1.3,    // weapon spread multiplier at full lean
  snapEps: 1e-4,     // an amount below this, with no key held, snaps back to exactly 0
};

/**
 * @typedef {object} LeanState
 * @property {number} target lean the reducer heads for after the cancel rules, -1 | 0 | 1
 * @property {number} amount eased lean, -1 (left) .. 1 (right)
 * @property {number} side camera-space sideways offset, m (+ right)
 * @property {number} drop camera-space drop of the eye, m (>= 0)
 * @property {number} roll camera roll to add, rad
 * @property {number} headX world x offset of the head hitbox, m
 * @property {number} headY world y offset of the head hitbox, m (<= 0)
 * @property {number} headZ world z offset of the head hitbox, m
 * @property {number} speedMul movement speed multiplier
 * @property {number} spreadMul weapon spread multiplier
 * @property {boolean} cancelled the wanted lean was refused this frame (sprint / slide / airborne)
 */

/**
 * @typedef {object} LeanInput
 * @property {number} [want] -1 (left) .. 1 (right) from the lean keys; 0 = none
 * @property {number} [yaw] view yaw, rad (the game's convention: forward = (-sin yaw, -cos yaw))
 * @property {number} [freeL] m of free space to the left of the head before a wall
 * @property {number} [freeR] m of free space to the right of the head before a wall
 * @property {boolean} [sprinting] sprinting cancels the lean
 * @property {boolean} [sliding] sliding cancels the lean
 * @property {boolean} [airborne] off the ground cancels the lean
 */

// ------------------------------------------------------------------------- helpers

const { finite, opt } = numerics('move_lean');

// a lean amount as the module uses it: finite, clamped to -1..1
function leanAmount(amount) {
  return clampSym(finite(amount, 'amount'), 1);
}

// free space to one side, m; a present but negative value is a caller mistake
function freeSide(input, key) {
  const v = opt(input, key, LEAN_MOVE.openFree);
  if (v < 0) throw new RangeError('move_lean: ' + key + ' must be >= 0, got ' + v);
  return v;
}

// ------------------------------------------------------------------------- offsets

/**
 * Camera-space effect of a lean amount: how far the eye moves sideways, how far it drops and how much
 * roll to add to the camera (the sign matches player.applyCamera: roll -= lean * LEAN.roll).
 * @param {number} amount lean, -1 .. 1 (clamped)
 * @returns {{ side: number, drop: number, roll: number }} m, m, rad
 */
export function leanCamera(amount) {
  const a = leanAmount(amount), c = LEAN_MOVE;
  return { side: c.dist * a, drop: c.drop * Math.abs(a), roll: -c.roll * a };
}

/**
 * World-space sideways offset of a camera-space sideways distance at a view yaw, in the game's
 * convention (player._lean: leanX = cos(yaw) * k, leanZ = -sin(yaw) * k, + k = to the right).
 * @param {number} side camera-space sideways distance, m (+ right)
 * @param {number} yaw view yaw, rad
 * @returns {{ x: number, z: number }} m
 */
export function leanWorld(side, yaw) {
  finite(side, 'side');
  finite(yaw, 'yaw');
  return { x: Math.cos(yaw) * side, z: -Math.sin(yaw) * side };
}

/**
 * Offset of the head hitbox from the body centre for a lean amount: the full sideways offset plus the
 * drop of the eye (player.head / the head box of player.raycast).
 * @param {number} amount lean, -1 .. 1 (clamped)
 * @param {number} yaw view yaw, rad
 * @returns {{ x: number, y: number, z: number }} m
 */
export function leanHeadOffset(amount, yaw) {
  const cam = leanCamera(amount), w = leanWorld(cam.side * LEAN_MOVE.headShare, yaw);
  return { x: w.x, y: -cam.drop, z: w.z };
}

/**
 * Offset of the chest from the body centre for a lean amount (player.chest: half the sideways offset, no
 * drop).
 * @param {number} amount lean, -1 .. 1 (clamped)
 * @param {number} yaw view yaw, rad
 * @returns {{ x: number, y: number, z: number }} m
 */
export function leanChestOffset(amount, yaw) {
  const w = leanWorld(leanCamera(amount).side * LEAN_MOVE.chestShare, yaw);
  return { x: w.x, y: 0, z: w.z };
}

// -------------------------------------------------------------------------- state

/**
 * Fresh lean state: upright, nothing wanted.
 * @returns {LeanState}
 */
export function createLean() {
  return {
    target: 0, amount: 0, side: 0, drop: 0, roll: 0, headX: 0, headY: 0, headZ: 0,
    speedMul: 1, spreadMul: 1, cancelled: false,
  };
}

/**
 * One frame of the lean. Pure reducer: the arguments are never written, a new state is returned.
 *
 * The wanted direction is dropped while sprinting, sliding or airborne; the amount then eases toward its
 * target at LEAN_MOVE.rate (an exponential approach, so it is bounded and never overshoots) and is finally
 * clamped to the free space beside the head, so a wall stops the camera short of it. A corrupted state is
 * healed to finite values, and no field can leave -1..1 (amount) or the configured offsets.
 * @param {LeanState|null} state previous state (null starts from createLean())
 * @param {LeanInput} input the lean keys, the view yaw, the free space to each side and the cancel flags
 * @param {number} dt frame time, s, >= 0
 * @returns {LeanState} new state
 */
export function leanStep(state, input, dt) {
  return leanStepInto(state, input, dt, createLean());
}

/**
 * Zero-allocation variant of leanStep writing into `out` (returns `out`).
 */
export function leanStepInto(state, input, dt, out) {
  finite(dt, 'dt');
  if (dt < 0) throw new RangeError('move_lean: dt must be >= 0, got ' + dt);
  const c = LEAN_MOVE, prev = state || createLean();
  const want = opt(input, 'want', 0);
  if (Math.abs(want) > 1) throw new RangeError('move_lean: want must be within -1..1, got ' + want);
  const yaw = opt(input, 'yaw', 0);
  const freeL = freeSide(input, 'freeL'), freeR = freeSide(input, 'freeR');
  const cancelled = !!(input && (input.sprinting || input.sliding || input.airborne));
  const target = cancelled ? 0 : Math.sign(want);

  const amount0 = Number.isFinite(prev.amount) ? clampSym(prev.amount, 1) : 0;
  let amount = damp(amount0, target, c.rate, dt);
  if (target === 0 && Math.abs(amount) < c.snapEps) amount = 0;
  // never lean further than the free space on that side allows
  const room = amount >= 0 ? freeR : freeL;
  const maxAmount = Math.max(0, room - c.wallMargin) / c.dist;
  if (Math.abs(amount) > maxAmount) amount = amount > 0 ? maxAmount : -maxAmount;

  const side = c.dist * amount;
  const k = Math.abs(amount);
  const drop = c.drop * k;
  out.target = target;
  out.amount = amount;
  out.side = side;
  out.drop = drop;
  out.roll = -c.roll * amount;
  out.headX = Math.cos(yaw) * side * c.headShare;
  out.headY = -drop;
  out.headZ = -Math.sin(yaw) * side * c.headShare;
  out.speedMul = 1 - (1 - c.speedMul) * k;
  out.spreadMul = 1 + (c.spreadMul - 1) * k;
  out.cancelled = cancelled;
  return out;
}
