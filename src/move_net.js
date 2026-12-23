// Lean and traversal in the optional mv byte of a human or host-bot snapshot.
import { numerics, clamp } from './mathx.js';

export const MOVE_NET = {
  leanLevels: 17,   // lean codes 0..16 -> -1, -0.875, ... 0 ... 0.875, 1
  vaultLevels: 8,   // vault phase codes 0..7 -> 0, 1/7, ... 1
};

// derived from MOVE_NET: the bit layout and the worst-case quantisation error of each value
const LEAN_BITS = Math.ceil(Math.log2(MOVE_NET.leanLevels));
const VAULT_BITS = Math.ceil(Math.log2(MOVE_NET.vaultLevels));

/**
 * Bit layout derived from MOVE_NET.
 * @type {{ leanBits: number, vaultBits: number, leanMask: number, maxCode: number, legacyMaxCode: number,
 *   leanError: number, vaultError: number }}
 */
export const MOVE_LAYOUT = Object.freeze({
  leanBits: LEAN_BITS,                              // low bits: the lean code
  vaultBits: VAULT_BITS,                            // high bits: the vault phase code
  leanMask: (1 << LEAN_BITS) - 1,
  maxCode: (1 << (LEAN_BITS + VAULT_BITS)) - 1,     // largest valid code
  legacyMaxCode: 127,                               // largest code of the older 5 lean x 16 vault layout
  leanError: 1 / (MOVE_NET.leanLevels - 1),         // half a step: worst-case error of a lean (-1..1)
  vaultError: 0.5 / (MOVE_NET.vaultLevels - 1),     // ... of a vault phase (0..1)
});

const { finite } = numerics('move_net');

/**
 * Pack a lean amount and a vault phase into one integer code. Out-of-range values are clamped into
 * -1..1 and 0..1; non-finite ones are a caller mistake and throw.
 * @param {number} lean eased lean amount, -1 .. 1
 * @param {number} vaultPhase animation phase of a running move, 0 .. 1 (0 when none is running)
 * @returns {number} integer code, 0 .. MOVE_LAYOUT.maxCode
 */
export function encodeMove(lean, vaultPhase, kind = '') {
  finite(lean, 'lean');
  finite(vaultPhase, 'vaultPhase');
  const leanCode = Math.round(((clamp(lean, -1, 1) + 1) / 2) * (MOVE_NET.leanLevels - 1));
  const vaultCode = Math.round(clamp(vaultPhase, 0, 1) * (MOVE_NET.vaultLevels - 1));
  // Traversal locks the lean. Separate action codes identify even its first and last phase.
  const pose = kind === 'mantle' ? MANTLE : kind === 'vault' ? VAULT : leanCode;
  return pose | (vaultCode << LEAN_BITS);
}

const VAULT = MOVE_NET.leanLevels, MANTLE = VAULT + 1;
export const NEUTRAL_MOVE = encodeMove(0, 0);

export function validMove(code) {
  return Number.isInteger(code) && code >= 0 && code <= MOVE_LAYOUT.maxCode &&
    (code & MOVE_LAYOUT.leanMask) <= MANTLE;
}

export function decodeMove(code, out = {}) {
  if (!validMove(code)) return null;
  const pose = code & MOVE_LAYOUT.leanMask;
  out.leanCode = pose >= VAULT ? NEUTRAL_MOVE : pose;
  out.vaultCode = code >>> LEAN_BITS;
  out.lean = out.leanCode * 2 / (MOVE_NET.leanLevels - 1) - 1;
  out.vaultPhase = out.vaultCode / (MOVE_NET.vaultLevels - 1);
  out.kind = pose === VAULT ? 'vault' : pose === MANTLE ? 'mantle' : '';
  return out;
}

// Blend decoded values on the receiver's existing presentation clock. A kind change is discrete.
const nextPose = {};
export function sampleMove(code, next, mix, out) {
  if (!decodeMove(code, out)) return null;
  if (mix > 0 && decodeMove(next, nextPose) && out.kind === nextPose.kind) {
    out.lean += (nextPose.lean - out.lean) * mix;
    out.vaultPhase += (nextPose.vaultPhase - out.vaultPhase) * mix;
  }
  return out;
}
