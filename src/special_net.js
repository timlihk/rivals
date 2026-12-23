// Replication codecs for the three specials (pure: no THREE, no DOM). Compact records a later job can drop
// into the messages that already exist; this file does not send anything and does not import the relay.
//
// Who is authoritative, and which message each record rides on:
//   grapple, world rope  — the shooter's client owns the swing (it is their movement, already in `st`).
//                          The record is a visual extra on that `st`. The host only rejects a record that
//                          fails decodeGrapple.
//   grapple, enemy pull  — the shooter reports the hook with `hit` (w: 'grapple'). The HOST decides the
//                          damage, the stun and the pull, and ignores any distance the client claims.
//   drone pose           — the pilot's client owns the flight. The record rides on the pilot's `st`.
//                          The host drops a pose outside the range bubble around that `st` position.
//   drone shot / dive    — `hit`, with the drone flagged, and one `hit` per splash victim. The host
//                          checks the splash against the last pose it accepted.
//   drone mark           — `hit` with no damage. The host checks range, team and the drone's aim, then
//                          puts the mark on the victim.
//   shrink               — `hit` (w: 'shrink'). The HOST runs the meter. Scale and time ride back on the
//                          victim's `st`. A team-mate is rejected by the host, not by this codec.
//
// encode* throws on a value this program itself built wrong. decode* never throws: a hostile record is
// null. Every accepted number is finite and inside SPECIALS_NET.
import { DRONE, DRONE_PHASES, GRAPPLE_KINDS, GRAPPLE_PHASES, SHRINK, SHRINK_PHASES, SPECIALS_NET as N } from './config_specials.js';
import { clamp01 } from './mathx.js';

const PHASE_G = GRAPPLE_PHASES;
const KIND_G = GRAPPLE_KINDS;
const PHASE_D = DRONE_PHASES;
const PHASE_S = SHRINK_PHASES;

/**
 * @param {object} state a grapple reducer state (only the replicated fields are read)
 * @returns {{t:'g', p:number, k:number, a:[number,number,number]|null, i:number, n:number, c:number, f:number}}
 */
export function encodeGrapple(state) {
  const rec = grappleOf(state);
  if (!rec) throw new TypeError('special_net: grapple state is not replicable');
  return rec;
}

/**
 * @param {object} state a drone reducer state
 * @returns {object}
 */
export function encodeDrone(state) {
  const rec = droneOf(state);
  if (!rec) throw new TypeError('special_net: drone state is not replicable');
  return rec;
}

/**
 * @param {object} state a shrink reducer state
 * @returns {object}
 */
export function encodeShrink(state) {
  const rec = shrinkOf(state);
  if (!rec) throw new TypeError('special_net: shrink state is not replicable');
  return rec;
}

/**
 * @param {unknown} msg
 * @returns {null|{phase:string, kind:string, anchor:{x:number,y:number,z:number}|null, targetId:number, length:number, cooldown:number, fallGuard:number}}
 */
export function decodeGrapple(msg) {
  if (!isObj(msg) || msg.t !== 'g') return null;
  const p = idx(msg.p, PHASE_G.length);
  const k = idx(msg.k, KIND_G.length);
  if (p == null || k == null) return null;
  const phase = PHASE_G[p], kind = KIND_G[k];
  const anchor = msg.a == null ? null : vec(msg.a, N.posLimit, N.posStep);
  if (anchor === BAD) return null;
  if ((phase === 'attached' || phase === 'reeling') && !anchor) return null;
  if ((kind === 'world' || kind === 'enemy') && phase !== 'idle' && phase !== 'flying' && !anchor && phase !== 'released') return null;
  const id = integer(msg.i, 0, N.idLimit);
  const length = quant(msg.n, 0, N.maxLength, N.lengthStep);
  const cooldown = quant(msg.c, 0, N.maxTime, N.timeStep);
  const fallGuard = quant(msg.f, 0, N.maxTime, N.timeStep);
  if (id == null || length == null || cooldown == null || fallGuard == null) return null;
  if (kind === 'enemy' && id <= 0 && (phase === 'attached' || phase === 'reeling')) return null;
  if (kind === 'world' && id !== 0) return null;
  return {
    phase, kind,
    anchor: anchor ? { x: anchor[0], y: anchor[1], z: anchor[2] } : null,
    targetId: id, length, cooldown, fallGuard,
  };
}

/**
 * @param {unknown} msg
 * @returns {null|object}
 */
export function decodeDrone(msg) {
  if (!isObj(msg) || msg.t !== 'd') return null;
  const p = idx(msg.p, PHASE_D.length);
  if (p == null) return null;
  const pos = vec([msg.x, msg.y, msg.z], N.posLimit, N.posStep);
  const vel = vec([msg.vx, msg.vy, msg.vz], N.velLimit, N.velStep);
  if (pos === BAD || vel === BAD) return null;
  const yaw = quant(msg.yaw, -N.yawLimit, N.yawLimit, N.yawStep);
  const pitch = quant(msg.pitch, -N.pitchLimit, N.pitchLimit, N.pitchStep);
  const hp = integer(msg.hp, 0, N.maxHp);
  const share = quant(msg.b, 0, 1, N.levelStep);
  const signal = quant(msg.s, 0, 1, N.levelStep);
  const cooldown = quant(msg.c, 0, N.maxTime, N.timeStep);
  if (yaw == null || pitch == null || hp == null || share == null || signal == null || cooldown == null) return null;
  const marks = marksOf(msg.m);
  if (marks === BAD) return null;
  // g: the drone still carries its grenade (1) or has dropped it (0); a record from before the grenade has none
  if (msg.g !== undefined && msg.g !== 0 && msg.g !== 1) return null;
  return {
    phase: PHASE_D[p], pos: { x: pos[0], y: pos[1], z: pos[2] }, vel: { x: vel[0], y: vel[1], z: vel[2] },
    yaw, pitch, hp, battery: share * DRONE.batteryMax, signal, cooldown, marks, bomb: msg.g !== 0,
  };
}

/**
 * @param {unknown} msg
 * @returns {null|{phase:string, scale:number, timeLeft:number, meter:number, immuneLeft:number}}
 */
export function decodeShrink(msg) {
  if (!isObj(msg) || msg.t !== 's') return null;
  const p = idx(msg.p, PHASE_S.length);
  if (p == null) return null;
  const scale = quant(msg.sc, SHRINK.minScale, 1, N.scaleStep);
  // a full-size combatant is scale 1, which is above minScale; quant() accepts it. a value between
  // minScale and 1 is the shrink. exactly 1 must also pass, so the lower bound is minScale.
  const scaleOk = scale != null && (scale === 1 || (scale >= SHRINK.minScale && scale <= 1));
  const timeLeft = quant(msg.tm, 0, N.maxTime, N.timeStep);
  const immuneLeft = quant(msg.i, 0, N.maxTime, N.timeStep);
  const step = integer(msg.m, 0, N.meterSteps);
  if (!scaleOk || timeLeft == null || immuneLeft == null || step == null) return null;
  return { phase: PHASE_S[p], scale, timeLeft, meter: step / N.meterSteps, immuneLeft };
}

// ------------------------------------------------------------------------- helpers

const BAD = Symbol('bad');

function isObj(v) {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}

function q(v, step) {
  const n = Math.round(v / step) * step;
  return Object.is(n, -0) ? 0 : n;
}

function finiteIn(v, lo, hi) {
  return typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;
}

function idx(v, n) {
  return Number.isInteger(v) && v >= 0 && v < n ? v : null;
}

function integer(v, lo, hi) {
  return Number.isInteger(v) && v >= lo && v <= hi ? v : null;
}

// the value must already lie in [lo, hi]; the returned value is the quantised one, still in range
function quant(v, lo, hi, step) {
  if (!finiteIn(v, lo, hi)) return null;
  const n = q(v, step);
  if (!Number.isFinite(n) || n < lo - 1e-9 || n > hi + 1e-9) return null;
  return n < lo ? lo : n > hi ? hi : n;
}

function vec(v, lim, step) {
  if (!Array.isArray(v) || v.length !== 3) return BAD;
  const out = [];
  for (const x of v) {
    const n = quant(x, -lim, lim, step);
    if (n == null) return BAD;
    out.push(n);
  }
  return out;
}

function marksOf(v) {
  if (!Array.isArray(v) || v.length > N.maxMarks) return BAD;
  const out = [];
  for (const row of v) {
    if (!Array.isArray(row) || row.length !== 5) return BAD;
    const id = integer(row[0], 1, N.idLimit);
    const life = quant(row[1], 0, N.maxTime, N.markStep);
    const p = vec([row[2], row[3], row[4]], N.posLimit, N.posStep);
    if (id == null || life == null || p === BAD) return BAD;
    out.push({ id, life, x: p[0], y: p[1], z: p[2] });
  }
  return out;
}

function grappleOf(state) {
  if (!isObj(state)) return null;
  const p = PHASE_G.indexOf(state.phase);
  const k = KIND_G.indexOf(state.kind || '');
  if (p < 0 || k < 0) return null;
  let anchor = null;
  if (state.anchor != null) {
    const a = vec([state.anchor.x, state.anchor.y, state.anchor.z], N.posLimit, N.posStep);
    if (a === BAD) return null;
    anchor = a;
  }
  if ((state.phase === 'attached' || state.phase === 'reeling') && !anchor) return null;
  const id = Number.isInteger(state.targetId) ? state.targetId : 0;
  if (integer(id, 0, N.idLimit) == null) return null;
  const length = quant(Number.isFinite(state.length) ? state.length : 0, 0, N.maxLength, N.lengthStep);
  const cooldown = quant(Number.isFinite(state.cooldown) ? state.cooldown : 0, 0, N.maxTime, N.timeStep);
  const fallGuard = quant(Number.isFinite(state.fallGuard) ? state.fallGuard : 0, 0, N.maxTime, N.timeStep);
  if (length == null || cooldown == null || fallGuard == null) return null;
  return { t: 'g', p, k, a: anchor, i: id, n: length, c: cooldown, f: fallGuard };
}

function droneOf(state) {
  if (!isObj(state) || !state.pos || !state.vel) return null;
  const p = PHASE_D.indexOf(state.phase);
  if (p < 0) return null;
  const pos = vec([state.pos.x, state.pos.y, state.pos.z], N.posLimit, N.posStep);
  const vel = vec([state.vel.x, state.vel.y, state.vel.z], N.velLimit, N.velStep);
  if (pos === BAD || vel === BAD) return null;
  const yaw = quant(state.yaw || 0, -N.yawLimit, N.yawLimit, N.yawStep);
  const pitch = quant(state.pitch || 0, -N.pitchLimit, N.pitchLimit, N.pitchStep);
  const hp = integer(Math.round(Number.isFinite(state.hp) ? state.hp : 0), 0, N.maxHp);
  const share = quant(clamp01((state.battery || 0) / DRONE.batteryMax), 0, 1, N.levelStep);
  const signal = quant(clamp01(Number.isFinite(state.signal) ? state.signal : 0), 0, 1, N.levelStep);
  const cooldown = quant(Math.max(0, state.cooldown || 0), 0, N.maxTime, N.timeStep);
  if (yaw == null || pitch == null || hp == null || share == null || signal == null || cooldown == null) return null;
  const marks = [];
  const list = Array.isArray(state.marks) ? state.marks : [];
  if (list.length > N.maxMarks) return null;
  for (const m of list) {
    if (!m || !Number.isInteger(m.id)) return null;
    const life = quant(m.life, 0, N.maxTime, N.markStep);
    const at = vec([m.x, m.y, m.z], N.posLimit, N.posStep);
    if (integer(m.id, 1, N.idLimit) == null || life == null || at === BAD) return null;
    marks.push([m.id, life, at[0], at[1], at[2]]);
  }
  return {
    t: 'd', p, x: pos[0], y: pos[1], z: pos[2], vx: vel[0], vy: vel[1], vz: vel[2],
    yaw, pitch, hp, b: share, s: signal, c: cooldown, m: marks, g: state.bomb && state.bomb.left > 0 ? 1 : 0,
  };
}

function shrinkOf(state) {
  if (!isObj(state)) return null;
  const p = PHASE_S.indexOf(state.phase);
  if (p < 0) return null;
  const raw = Number.isFinite(state.scale) ? state.scale : NaN;
  if (!Number.isFinite(raw)) return null;
  // full size is 1; a shrink is at least minScale. clamp, then quantise inside that range.
  const scale = quant(Math.min(1, Math.max(SHRINK.minScale, raw)), SHRINK.minScale, 1, N.scaleStep);
  if (scale == null) return null;
  const timeLeft = quant(Math.max(0, state.timeLeft || 0), 0, N.maxTime, N.timeStep);
  const immuneLeft = quant(Math.max(0, state.immuneLeft || 0), 0, N.maxTime, N.timeStep);
  const meter = Number.isFinite(state.meter) ? state.meter : NaN;
  if (!Number.isFinite(meter) || meter < 0 || meter > 1 || timeLeft == null || immuneLeft == null) return null;
  const step = Math.round(clamp01(meter) * N.meterSteps);
  return { t: 's', p, sc: scale, tm: timeLeft, m: step, i: immuneLeft };
}
