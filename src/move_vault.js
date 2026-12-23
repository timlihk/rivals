// Vault / mantle maths (pure: no THREE, no DOM, no game state). Foundation for a later pass that lets the
// player climb over low walls and onto ledges: a detector that decides, from the capsule, the facing, the
// velocity and a small collision query, whether a vault (obstacle top 0.5-1.2 m, thin, clear landing
// beyond) or a mantle (ledge 1.2-2.1 m with standing room on top) is possible and where the move starts,
// peaks and ends; and a reducer that plays the move along a smooth curve, locks the other inputs, and
// validates every sample with the same query so it never ends inside geometry. Distances in metres, angles
// in radians, times in seconds. Every function returns a new value; the reducer never writes its arguments.

import { numerics, clamp, clamp01, lerp } from './mathx.js';

/**
 * Game tuning for the vault and the mantle.
 */
export const VAULT = {
  radius: 0.34,        // m default capsule radius (PLAYER.radius)
  // ---- detection
  reach: 0.55,         // m from the capsule surface to the obstacle face at a standstill
  reachPerSpeed: 0.04, // m of extra reach per m/s of approach speed
  reachSpeedCap: 6,    // m/s beyond which the reach stops growing
  maxRetreat: 0.5,     // m/s: moving away from the obstacle faster than this is not a vault
  probeLow: 0.45,      // m above the feet: height of the horizontal probe (above PLAYER.stepHeight)
  faceTol: 0.05,       // m the highest probe may reach past the face before the obstacle counts as too tall
  probeAbove: 0.2,     // m above mantleMax where the search for the obstacle top starts
  topInset: 0.06,      // m past the face where the top is measured
  underTop: 0.1,       // m below the top where the thickness probe box sits
  thickProbeH: 0.05,   // m height of the thickness probe box
  probeR: 0.06,        // m radius of the thickness probe box
  thickStep: 0.08,     // m between thickness samples
  maxThick: 1.1,       // m: an obstacle deeper than this cannot be vaulted
  vaultMin: 0.5,       // m: lowest obstacle top a vault accepts (below it the player just steps up)
  vaultMax: 1.2,       // m: highest obstacle top a vault accepts
  mantleMax: 2.1,      // m: highest ledge a mantle accepts
  clear: 0.12,         // m the feet stay above the obstacle top while passing over it
  landGap: 0.15,       // m between the obstacle's far face and the landing capsule
  mantleInset: 0.25,   // m the capsule ends past the ledge face
  maxDrop: 1.6,        // m the landing may lie below the feet the move started from
  bodyH: 1.2,          // m capsule height while passing over / climbing (tucked)
  standH: 1.8,         // m standing capsule height needed at the landing / on the ledge
  footEps: 0.02,       // m the free-space checks lift the feet off the floor
  eps: 1e-6,           // tolerance of the "did the ray hit" comparisons
  // ---- timing
  vaultTime: 0.42,     // s a vault takes before the height term
  mantleTime: 0.62,    // s a mantle takes before the height term
  timePerMetre: 0.22,  // s added per metre of obstacle top
  cooldown: 0.35,      // s after a move before the next can start
  commitPhase: 0.35,   // phase before which an abort still stops the move
  // ---- camera / weapon
  dip: 0.22,           // m the camera dips at the middle of the move
  roll: 0.07,          // rad camera roll at the middle of the move
  lowIn: 0.25,         // phase share over which the weapon is brought down
  lowOut: 0.2,         // phase share over which it comes back up
  fireLock: 0.5,       // weaponLow above which firing is locked
  lockLook: false,     // looking stays free during the move
};

/**
 * The collision queries the detector and the reducer need; the game answers them from src/physics.js.
 * @typedef {object} VaultQuery
 * @property {(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, maxDist: number) => number}
 *   raycast distance to the first solid along a unit direction, or maxDist when nothing is hit
 *   (physics.raycast fills hit.t with exactly that).
 * @property {(x: number, y: number, z: number, r: number, h: number) => boolean} boxFree true when the box
 *   [x-r, x+r] x [y, y+h] x [z-r, z+r] is free of solids (physics.boxFree).
 */

/**
 * @typedef {object} VaultPlan
 * @property {true} ok
 * @property {'vault'|'mantle'} kind
 * @property {{x: number, y: number, z: number}} start feet position the move starts from
 * @property {{x: number, y: number, z: number}} apex feet position at the middle of the flat part
 * @property {{x: number, y: number, z: number}} end feet position the move ends on
 * @property {number} dirX unit direction of travel on x
 * @property {number} dirZ unit direction of travel on z
 * @property {number} length horizontal length of the move, m
 * @property {number} riseEnd share of the length over which the feet rise to the apex height
 * @property {number} flatEnd share of the length over which the feet stay at the apex height
 * @property {number} top obstacle top above the start feet, m
 * @property {number} thickness obstacle depth along the direction of travel, m (Infinity for a mantle)
 * @property {number} duration s the move takes
 * @property {number} radius capsule radius the plan was made for, m
 */

/**
 * @typedef {object} VaultState
 * @property {boolean} active a move is running
 * @property {'vault'|'mantle'|''} kind
 * @property {number} t s the move has run
 * @property {number} duration s the move takes
 * @property {number} phase animation phase, 0..1
 * @property {{x: number, y: number, z: number}|null} pos feet position now (null while idle)
 * @property {number} camDip m the camera dips (>= 0)
 * @property {number} camRoll rad camera roll
 * @property {number} weaponLow 0..1 how far the weapon is lowered
 * @property {{move: boolean, jump: boolean, lean: boolean, look: boolean, fire: boolean}} locks inputs the
 *   move has taken over
 * @property {number} cooldown s before the next move may start
 * @property {''|'done'|'cancel'|'abort'|'blocked'|'cooldown'} ended why the last move stopped
 * @property {VaultPlan|null} plan the plan being played
 */

// ------------------------------------------------------------------------- helpers

const { finite, positive, opt } = numerics('move_vault');
const smooth = (t) => t * t * (3 - 2 * t); // 0..1 with no slope at either end
const num = (x) => (Number.isFinite(x) ? x : 0);   // heals a corrupted state field
const hitBefore = (dist, max) => dist < max - VAULT.eps;

function checkQuery(query, needRay) {
  if (!query || typeof query !== 'object') throw new TypeError('move_vault: query must be an object');
  if (typeof query.boxFree !== 'function') throw new TypeError('move_vault: query.boxFree must be a function');
  if (needRay && typeof query.raycast !== 'function') throw new TypeError('move_vault: query.raycast must be a function');
  return query;
}

const fail = (reason) => ({ ok: false, reason });

const FREE_LOCKS = { move: false, jump: false, lean: false, look: false, fire: false };

// ------------------------------------------------------------------------ detector

/**
 * Unit horizontal direction a view yaw looks along, in the game's convention (player.aimDir: forward =
 * (-sin yaw, -cos yaw)).
 * @param {number} yaw view yaw, rad
 * @returns {{x: number, z: number}}
 */
export function facingDir(yaw) {
  finite(yaw, 'yaw');
  return { x: -Math.sin(yaw), z: -Math.cos(yaw) };
}

// depth of the obstacle along the direction of travel, measured just under its top with a thin probe box
function thicknessOf(q, x, y, z, dir, dFront, top) {
  const c = VAULT, py = y + top - c.underTop - c.thickProbeH, end = dFront + c.maxThick;
  for (let d = dFront; d < end; d += c.thickStep) {
    if (q.boxFree(x + dir.x * d, py, z + dir.z * d, c.probeR, c.thickProbeH)) return Math.max(0, d - c.probeR - dFront);
  }
  return Infinity;
}

/**
 * Decide whether the player can vault or mantle what is in front of them.
 *
 * A vault needs an obstacle whose top is VAULT.vaultMin..VAULT.vaultMax above the feet, no deeper than
 * VAULT.maxThick, room to pass over it and a clear landing beyond it. A mantle needs a ledge whose top is
 * above VAULT.vaultMax up to VAULT.mantleMax with standing room on top. The feet rise before the capsule
 * reaches the obstacle face and stay at the apex height until it has passed it, so the path never dips
 * into the obstacle.
 * @param {{x: number, y: number, z: number, r?: number, onGround?: boolean}} body feet centre and radius of
 *   the player capsule
 * @param {number} facing view yaw, rad
 * @param {{vx?: number, vz?: number}} vel current velocity, m/s
 * @param {VaultQuery} query collision queries
 * @returns {VaultPlan|{ok: false, reason: string}} the plan, or why there is none:
 *   'airborne' | 'retreat' | 'none' | 'too-high' | 'too-low' | 'thick' | 'no-landing' | 'no-room' | 'blocked'
 */
export function detectVault(body, facing, vel, query) {
  const c = VAULT, q = checkQuery(query, true);
  if (!body || typeof body !== 'object') throw new TypeError('move_vault: body must be an object');
  const x = finite(body.x, 'body.x'), y = finite(body.y, 'body.y'), z = finite(body.z, 'body.z');
  const r = body.r === undefined || body.r === null ? c.radius : positive(body.r, 'body.r');
  const dir = facingDir(facing);
  const approach = opt(vel, 'vx', 0) * dir.x + opt(vel, 'vz', 0) * dir.z;
  if (body.onGround === false) return fail('airborne');
  if (approach < -c.maxRetreat) return fail('retreat');

  // 1. the face of the obstacle, probed above the step height
  const maxFront = r + c.reach + c.reachPerSpeed * clamp(approach, 0, c.reachSpeedCap);
  const dFront = q.raycast(x, y + c.probeLow, z, dir.x, 0, dir.z, maxFront);
  if (!hitBefore(dFront, maxFront)) return fail('none');

  // 2. taller than the highest mantle? a second probe at that height must still be clear at the face
  const highMax = dFront + c.faceTol;
  if (hitBefore(q.raycast(x, y + c.mantleMax, z, dir.x, 0, dir.z, highMax), highMax)) return fail('too-high');

  // 3. the top of the obstacle, measured just past the face
  const topFrom = y + c.mantleMax + c.probeAbove, topMax = topFrom - y;
  const dTop = q.raycast(x + dir.x * (dFront + c.topInset), topFrom, z + dir.z * (dFront + c.topInset), 0, -1, 0, topMax);
  if (!hitBefore(dTop, topMax)) return fail('none');
  const top = topFrom - dTop - y;
  if (top < c.vaultMin) return fail('too-low');
  if (top > c.mantleMax) return fail('too-high');

  const start = { x, y, z }, apexY = y + top + c.clear;
  const plan = (kind, length, riseEnd, flatEnd, endY, thickness, duration) => {
    const mid = ((riseEnd + flatEnd) / 2) * length;
    return {
      ok: true, kind, start, apex: { x: x + dir.x * mid, y: apexY, z: z + dir.z * mid },
      end: { x: x + dir.x * length, y: endY, z: z + dir.z * length },
      dirX: dir.x, dirZ: dir.z, length, riseEnd, flatEnd, top, thickness, duration, radius: r,
    };
  };

  if (top <= c.vaultMax) {
    // 4a. vault: a thin obstacle with a clear landing beyond it
    const thickness = thicknessOf(q, x, y, z, dir, dFront, top);
    if (!(thickness <= c.maxThick)) return fail('thick');
    const dBack = dFront + thickness, length = dBack + r + c.landGap;
    const ex = x + dir.x * length, ez = z + dir.z * length;
    const floorMax = apexY - y + c.maxDrop;   // m: how far below the apex the landing may lie
    const dFloor = q.raycast(ex, apexY, ez, 0, -1, 0, floorMax);
    if (!hitBefore(dFloor, floorMax)) return fail('no-landing');
    const floorY = apexY - dFloor;
    if (!q.boxFree(ex, floorY + c.footEps, ez, r, c.standH)) return fail('no-room');
    if (!q.boxFree(ex, apexY, ez, r, c.bodyH)) return fail('blocked');
    const mid = dFront + thickness / 2;
    if (!q.boxFree(x + dir.x * mid, apexY, z + dir.z * mid, r, c.bodyH)) return fail('blocked');
    const riseEnd = clamp01((dFront - r) / length), flatEnd = clamp01((dBack + r) / length);
    if (!(flatEnd > riseEnd && flatEnd < 1)) return fail('no-landing');
    return plan('vault', length, riseEnd, flatEnd, floorY, thickness, c.vaultTime + c.timePerMetre * top);
  }

  // 4b. mantle: a ledge with standing room on top
  const length = dFront + r + c.mantleInset;
  const ex = x + dir.x * length, ez = z + dir.z * length;
  if (!q.boxFree(ex, y + top + c.footEps, ez, r, c.standH)) return fail('no-room');
  const riseEnd = clamp01((dFront - r) / length), flatEnd = clamp01((dFront + r) / length);
  if (!(flatEnd > riseEnd && flatEnd < 1)) return fail('no-room');
  const mid = ((riseEnd + flatEnd) / 2) * length;
  if (!q.boxFree(x + dir.x * mid, apexY, z + dir.z * mid, r, c.bodyH)) return fail('blocked');
  return plan('mantle', length, riseEnd, flatEnd, y + top, Infinity, c.mantleTime + c.timePerMetre * top);
}

// --------------------------------------------------------------------------- path

// feet height at horizontal progress u (0..1): rise to the apex, hold it over the obstacle, come down
function profileY(plan, u) {
  const { start, end, riseEnd, flatEnd } = plan, apexY = plan.apex.y;
  if (u >= 1) return end.y;   // the path lands exactly on the planned end point
  if (u <= riseEnd) return riseEnd > 0 ? lerp(start.y, apexY, smooth(u / riseEnd)) : apexY;
  if (u <= flatEnd) return apexY;
  const span = 1 - flatEnd;
  return span > 0 ? lerp(apexY, end.y, smooth((u - flatEnd) / span)) : end.y;
}

/**
 * Feet position on a plan's path at an animation phase.
 * @param {VaultPlan} plan a plan from detectVault
 * @param {number} phase 0..1 (clamped)
 * @returns {{x: number, y: number, z: number}}
 */
export function vaultPoint(plan, phase) {
  if (!plan || plan.ok !== true) throw new RangeError('move_vault: plan must be an ok plan from detectVault');
  const u = smooth(clamp01(finite(phase, 'phase'))), d = u * plan.length;
  return { x: plan.start.x + plan.dirX * d, y: profileY(plan, u), z: plan.start.z + plan.dirZ * d };
}

// ------------------------------------------------------------------------ reducer

/**
 * Idle vault state: nothing running, no cooldown.
 * @returns {VaultState}
 */
export function createVault() {
  return {
    active: false, kind: '', t: 0, duration: 0, phase: 0, pos: null, camDip: 0, camRoll: 0, weaponLow: 0,
    locks: { ...FREE_LOCKS }, cooldown: 0, ended: '', plan: null,
  };
}

/**
 * May a move start now?
 * @param {VaultState|null} state
 * @returns {boolean}
 */
export function vaultReady(state) {
  return !state || (!state.active && !(num(state.cooldown) > 0));
}

/**
 * Begin a move from a plan. Returns the state unchanged while a move is already running, and a state
 * marked 'cooldown' while the previous move's cooldown lasts.
 * @param {VaultState|null} state previous state (null starts from createVault())
 * @param {VaultPlan} plan a plan from detectVault
 * @returns {VaultState} new state
 */
export function vaultStart(state, plan) {
  const prev = state || createVault();
  if (!plan || plan.ok !== true) throw new RangeError('move_vault: plan must be an ok plan from detectVault');
  if (prev.active) return prev;
  if (!vaultReady(prev)) return { ...prev, ended: 'cooldown' };
  return {
    active: true, kind: plan.kind, t: 0, duration: positive(plan.duration, 'plan.duration'), phase: 0,
    pos: { x: plan.start.x, y: plan.start.y, z: plan.start.z }, camDip: 0, camRoll: 0, weaponLow: 0,
    locks: { ...FREE_LOCKS }, cooldown: 0, ended: '', plan,
  };
}

function stop(prev, pos, reason) {
  return {
    ...createVault(), kind: prev.kind === 'vault' || prev.kind === 'mantle' ? prev.kind : '',
    phase: num(prev.phase), pos, cooldown: VAULT.cooldown, ended: reason,
  };
}

/**
 * One frame of the move. Pure reducer: the arguments are never written, a new state is returned.
 *
 * The phase advances by dt / duration; the feet follow the plan's path. Every sample the move commits to
 * is validated with query.boxFree first (the standing height at the very end), so the move can never end
 * inside geometry: a blocked sample stops it where it stands, with ended 'blocked'. input.cancel stops it
 * at any time ('cancel'); input.abort stops it before VAULT.commitPhase only ('abort'). An idle state just
 * ticks its cooldown. A corrupted state is healed to finite values.
 * @param {VaultState|null} state previous state (null starts from createVault())
 * @param {{query: VaultQuery, cancel?: boolean, abort?: boolean}} input the collision query and the
 *   cancel / abort requests this frame
 * @param {number} dt frame time, s, >= 0
 * @returns {VaultState} new state
 */
export function vaultStep(state, input, dt) {
  finite(dt, 'dt');
  if (dt < 0) throw new RangeError('move_vault: dt must be >= 0, got ' + dt);
  const c = VAULT, prev = state || createVault();
  const cooldown = Math.max(0, num(prev.cooldown) - dt);
  if (!prev.active || !prev.plan) {
    // idle: keep where the last move stopped, so the caller can still read it
    return {
      ...createVault(), pos: prev.pos || null, cooldown,
      ended: typeof prev.ended === 'string' ? prev.ended : '',
    };
  }
  const plan = prev.plan, q = checkQuery(input && input.query, false);
  const phase0 = clamp01(num(prev.phase)), lastPos = prev.pos || plan.start;
  if (input.cancel) return stop(prev, lastPos, 'cancel');
  if (input.abort && phase0 < c.commitPhase) return stop(prev, lastPos, 'abort');

  const t = num(prev.t) + dt, phase = Math.min(1, t / plan.duration);
  const next = vaultPoint(plan, phase);
  const h = phase >= 1 ? c.standH : c.bodyH;
  if (!q.boxFree(next.x, next.y + c.footEps, next.z, plan.radius, h)) return stop(prev, lastPos, 'blocked');
  if (phase >= 1) return stop({ ...prev, phase }, next, 'done');

  const bump = Math.sin(Math.PI * phase);
  const weaponLow = clamp01(Math.min(phase / c.lowIn, (1 - phase) / c.lowOut));
  return {
    active: true, kind: plan.kind, t, duration: plan.duration, phase, pos: next,
    camDip: c.dip * bump, camRoll: c.roll * bump, weaponLow,
    locks: { move: true, jump: true, lean: true, look: c.lockLook, fire: weaponLow > c.fireLock },
    cooldown: 0, ended: '', plan,
  };
}
