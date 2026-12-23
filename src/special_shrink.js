// Shrink ray (pure: no THREE, no DOM, no game state). One reducer per combatant: a beam fills a meter,
// a full meter shrinks them, and they grow back only when a callback says there is room. The game scales
// the soldier, the hitboxes and the audio from `factors`; it does not happen here. Distances in metres,
// times in seconds. The reducer never writes its arguments. Tuning: SHRINK in src/config_specials.js.
// See the design notes.
import { SHRINK, SHRINK_PHASES } from './config_specials.js';
import { numerics, clamp } from './mathx.js';

/** Output clamps. A wild tuning value or a corrupt scale cannot leave these. */
export const SHRINK_BOUNDS = Object.freeze({
  scale: Object.freeze([SHRINK.minScale, 1]),
  speed: Object.freeze([0.5, 2]),
  dmg: Object.freeze([0.05, 1]),
  pitch: Object.freeze([0.5, 3]),
  jump: Object.freeze([0.5, 2]),
});

/**
 * @typedef {'normal'|'small'|'blocked'|'growing'|'immune'} ShrinkPhase
 * @typedef {{x:number,y:number,z:number}} Vec3
 * @typedef {{ok:boolean, spot?:Vec3|null}} RoomAnswer
 * @typedef {() => (boolean|RoomAnswer)} RoomToGrow
 *
 * @typedef {object} ShrinkFactors
 * @property {number} scale rendered scale, SHRINK.minScale..1
 * @property {number} hitbox multiply the hitbox by this
 * @property {number} eye multiply the eye height by this
 * @property {number} capsule multiply the collision capsule by this
 * @property {number} speed move-speed multiplier
 * @property {number} dmg damage-dealt multiplier
 * @property {number} pitch voice and footstep pitch
 * @property {number} jump jump-speed multiplier
 * @property {boolean} canDrone false while shrunk far enough, unless SHRINK.allowDrone
 * @property {boolean} canGrapple false while shrunk far enough, unless SHRINK.allowGrapple
 * @property {number} k 0 normal .. 1 fully shrunk
 *
 * @typedef {object} ShrinkInput
 * @property {boolean} [beam] the beam is on this combatant this frame (already allowed by the host)
 * @property {boolean} [ally] a team-mate: the beam does nothing
 * @property {boolean} [friendly] same as ally
 * @property {boolean} [self] the shooter: the beam does nothing
 * @property {RoomToGrow} [roomToGrow] when it is time to grow. missing means there is room, so a forgotten
 *   wire cannot trap someone small. false / {ok:false} waits. {ok:false, spot} is the nudge target.
 *
 * @typedef {object} ShrinkState
 * @property {ShrinkPhase} phase
 * @property {number} meter 0..1
 * @property {number} scale
 * @property {number} timeLeft seconds of the shrink still to run
 * @property {number} blockT seconds spent waiting for room, toward SHRINK.blockCap
 * @property {number} sinceCheck seconds since the last room check
 * @property {number} immuneLeft
 * @property {number} decayWait seconds before a partial meter starts to drain
 * @property {number} nudges nudges already used
 * @property {Vec3|null} nudge where to move them this frame, or null
 * @property {ShrinkFactors} factors
 * @property {{phase:ShrinkPhase, meter:number, scale:number, timeLeft:number, immuneLeft:number}} hud
 * @property {Array<{type:string}>} events
 */

/**
 * Multipliers for a rendered scale. Non-finite input is rejected. The result stays inside SHRINK_BOUNDS.
 * @param {number} scale
 * @returns {ShrinkFactors}
 */
export function shrinkFactors(scale) {
  const s = clamp(finite(scale, 'scale'), SHRINK_BOUNDS.scale[0], SHRINK_BOUNDS.scale[1]);
  const span = Math.max(SHRINK.eps, 1 - SHRINK.scale);
  const k = clamp((1 - s) / span, 0, 1);
  const mix = (full) => 1 + (full - 1) * k;
  const small = k > SHRINK.smallAt;
  return {
    scale: s, hitbox: s, eye: s, capsule: s, k,
    speed: clamp(mix(SHRINK.speedMul), SHRINK_BOUNDS.speed[0], SHRINK_BOUNDS.speed[1]),
    dmg: clamp(mix(SHRINK.dmgMul), SHRINK_BOUNDS.dmg[0], SHRINK_BOUNDS.dmg[1]),
    pitch: clamp(mix(SHRINK.pitchMul), SHRINK_BOUNDS.pitch[0], SHRINK_BOUNDS.pitch[1]),
    jump: clamp(mix(SHRINK.jumpMul), SHRINK_BOUNDS.jump[0], SHRINK_BOUNDS.jump[1]),
    canDrone: !small || SHRINK.allowDrone, canGrapple: !small || SHRINK.allowGrapple,
  };
}

/**
 * Fresh target: full size, empty meter.
 * @returns {ShrinkState}
 */
export function createShrink() {
  return pack('normal', 0, 1, 0, 0, 0, 0, 0, 0, null, []);
}

/**
 * One frame. Pure reducer: the arguments are never written, a new state is returned.
 *
 * normal --beam fills the meter--> small (for SHRINK.duration) --timer--> growing, or blocked when
 * roomToGrow says no. blocked --room, or a nudge after SHRINK.blockCap--> growing --> immune --> normal.
 * A beam does not extend a shrink that is already running, and it does nothing to a team-mate, to the
 * shooter, or during the immunity window.
 * @param {ShrinkState|null} state
 * @param {ShrinkInput} [input]
 * @param {number} dt seconds, >= 0
 * @returns {ShrinkState}
 */
export function shrinkStep(state, input, dt) {
  finite(dt, 'dt');
  if (dt < 0) throw new RangeError('special_shrink: dt must be >= 0, got ' + dt);
  const inp = readInput(input);
  let s = copyState(state);
  const events = [];
  let nudge = null;

  if (s.phase === 'immune') {
    s = { ...s, immuneLeft: s.immuneLeft - dt };
    if (s.immuneLeft > 0) return pack(s.phase, s.meter, s.scale, s.timeLeft, s.blockT, s.sinceCheck, s.immuneLeft, s.decayWait, s.nudges, null, events);
    s = { ...s, phase: 'normal', immuneLeft: 0 };
  }

  let entered = false;
  if (s.phase === 'normal') {
    const filled = fill(s, inp, dt);
    s = filled.state;
    if (filled.full && !inp.safe) {
      s = { ...s, phase: 'small', timeLeft: SHRINK.duration, meter: 1 };
      events.push({ type: 'shrink' });
      entered = true;
    }
  }

  if (s.phase === 'small') {
    const timeLeft = entered ? s.timeLeft : s.timeLeft - dt;
    const scale = approach(s.scale, SHRINK.scale, dt, false);
    s = { ...s, timeLeft, scale };
    if (timeLeft <= 0) {
      const room = askRoom(inp.roomToGrow);
      if (room.ok) s = { ...s, phase: 'growing', timeLeft: 0 };
      else {
        s = { ...s, phase: 'blocked', timeLeft: 0, blockT: 0, sinceCheck: 0 };
        entered = true; // this frame only discovered the block; the wait starts next frame
      }
    }
  }

  if (s.phase === 'blocked' && !entered) {
    let blockT = s.blockT + dt;
    let sinceCheck = s.sinceCheck + dt;
    let nudges = s.nudges;
    let phase = s.phase;
    if (blockT >= SHRINK.blockCap && nudges < SHRINK.maxNudges) {
      const room = askRoom(inp.roomToGrow);
      nudges += 1;
      blockT = 0;
      if (room.ok) phase = 'growing';
      else if (room.spot) {
        phase = 'growing';
        nudge = v3(room.spot.x, room.spot.y, room.spot.z);
        events.push({ type: 'nudge' });
      }
    } else if (sinceCheck >= SHRINK.retryEvery) {
      sinceCheck = 0;
      if (askRoom(inp.roomToGrow).ok) phase = 'growing';
    }
    s = { ...s, phase, blockT, sinceCheck, nudges, scale: approach(s.scale, SHRINK.scale, dt, false) };
  } else if (s.phase === 'blocked') {
    s = { ...s, scale: approach(s.scale, SHRINK.scale, dt, false) };
  }

  if (s.phase === 'growing') {
    const scale = approach(s.scale, 1, dt, true);
    if (scale >= 1 - SHRINK.eps) {
      s = { ...s, phase: 'immune', scale: 1, meter: 0, timeLeft: 0, immuneLeft: SHRINK.immunity, blockT: 0 };
      events.push({ type: 'grow' });
    } else s = { ...s, scale };
  }

  return pack(s.phase, s.meter, s.scale, s.timeLeft, s.blockT, s.sinceCheck, s.immuneLeft, s.decayWait, s.nudges, nudge, events);
}

// ------------------------------------------------------------------------- helpers

const { finite } = numerics('special_shrink');
function v3(x, y, z) { return { x, y, z }; }

function pack(phase, meter, scale, timeLeft, blockT, sinceCheck, immuneLeft, decayWait, nudges, nudge, events) {
  const sc = clamp(Number.isFinite(scale) ? scale : 1, SHRINK_BOUNDS.scale[0], SHRINK_BOUNDS.scale[1]);
  const m = clamp(Number.isFinite(meter) ? meter : 0, 0, 1);
  const factors = shrinkFactors(sc);
  return {
    phase, meter: m, scale: sc,
    timeLeft: Math.max(0, Number.isFinite(timeLeft) ? timeLeft : 0),
    blockT: Math.max(0, blockT || 0), sinceCheck: Math.max(0, sinceCheck || 0),
    immuneLeft: Math.max(0, Number.isFinite(immuneLeft) ? immuneLeft : 0),
    decayWait: Math.max(0, Number.isFinite(decayWait) ? decayWait : 0),
    nudges: Math.max(0, nudges || 0),
    nudge: nudge ? v3(nudge.x, nudge.y, nudge.z) : null,
    factors, hud: { phase, meter: m, scale: sc, timeLeft: Math.max(0, timeLeft || 0), immuneLeft: Math.max(0, immuneLeft || 0) },
    events: events.slice(),
  };
}

function copyState(state) {
  if (state == null || typeof state !== 'object') return createShrink();
  const phase = SHRINK_PHASES.includes(state.phase) ? state.phase : 'normal';
  const scale = Number.isFinite(state.scale) ? state.scale : (phase === 'normal' || phase === 'immune' ? 1 : SHRINK.scale);
  return {
    phase, meter: Number.isFinite(state.meter) ? state.meter : 0, scale,
    timeLeft: Math.max(0, Number.isFinite(state.timeLeft) ? state.timeLeft : 0),
    blockT: Math.max(0, Number.isFinite(state.blockT) ? state.blockT : 0),
    sinceCheck: Math.max(0, Number.isFinite(state.sinceCheck) ? state.sinceCheck : 0),
    immuneLeft: Math.max(0, Number.isFinite(state.immuneLeft) ? state.immuneLeft : 0),
    decayWait: Math.max(0, Number.isFinite(state.decayWait) ? state.decayWait : 0),
    nudges: Math.max(0, Number.isFinite(state.nudges) ? state.nudges : 0),
  };
}

function readInput(input) {
  if (input == null) input = {};
  if (typeof input !== 'object') throw new TypeError('special_shrink: input must be an object');
  const safe = input.ally === true || input.friendly === true || input.self === true;
  return { beam: input.beam === true && !safe, safe, roomToGrow: input.roomToGrow };
}

function fill(s, inp, dt) {
  let meter = s.meter;
  let decayWait = s.decayWait;
  if (inp.beam) {
    meter = Math.min(1, meter + (SHRINK.exposeTime > 0 ? dt / SHRINK.exposeTime : 1));
    decayWait = SHRINK.decayDelay;
  } else if (decayWait > 0) {
    const used = Math.min(decayWait, dt);
    decayWait -= used;
    const rest = dt - used;
    if (rest > 0) meter = Math.max(0, meter - SHRINK.decayRate * rest);
  } else meter = Math.max(0, meter - SHRINK.decayRate * dt);
  return { state: { ...s, meter, decayWait }, full: meter >= 1 };
}

function approach(scale, target, dt, growing) {
  const dur = growing ? SHRINK.growTime : SHRINK.shrinkTime;
  const span = Math.abs(1 - SHRINK.scale);
  const step = dur > 0 ? (span * dt) / dur : span;
  if (Math.abs(scale - target) <= step) return target;
  return scale < target ? scale + step : scale - step;
}

function askRoom(fn) {
  if (typeof fn !== 'function') return { ok: true, spot: null };
  let raw;
  try { raw = fn(); } catch (err) { return { ok: false, spot: null }; }
  if (raw === true) return { ok: true, spot: null };
  if (raw === false || raw == null) return { ok: false, spot: null };
  if (typeof raw === 'object') {
    const spot = raw.spot && Number.isFinite(raw.spot.x) && Number.isFinite(raw.spot.y) && Number.isFinite(raw.spot.z)
      ? { x: raw.spot.x, y: raw.spot.y, z: raw.spot.z } : null;
    return { ok: !!raw.ok, spot };
  }
  return { ok: false, spot: null };
}
