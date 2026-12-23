// Move replication (src/move_net.js): quantised round trip, bit layout, validation.
// The code travels in one byte: 5 bits of lean (17 levels), 3 bits of vault phase (8 levels).
import test from 'node:test';
import assert from 'node:assert/strict';
import { MOVE_LAYOUT, MOVE_NET, decodeMove, encodeMove } from '../src/move_net.js';

const close = (a, b, eps = 1e-12) => assert.ok(Math.abs(a - b) <= eps, `${a} != ${b} (eps ${eps})`);
const LEAN_STEP = 2 / (MOVE_NET.leanLevels - 1);
const LEAN_HALF = LEAN_STEP / 2; // = MOVE_LAYOUT.leanError: the worst-case error of a quantised lean

test('the lean is fine enough to stop looking stepped, and keeps upright exactly 0', () => {
  assert.ok(MOVE_NET.leanLevels >= 15, 'at least 15 lean levels, got ' + MOVE_NET.leanLevels);
  assert.equal(MOVE_NET.leanLevels % 2, 1, 'an odd level count keeps 0 a code of its own');
  assert.equal(MOVE_NET.leanLevels, 17);
  assert.ok(LEAN_STEP <= 0.1251, 'the old 0.5 step is gone, now ' + LEAN_STEP.toFixed(4));
  // the middle code is exactly upright, with no offset from quantisation
  const neutral = decodeMove((MOVE_NET.leanLevels - 1) / 2);
  close(neutral.lean, 0); close(neutral.vaultPhase, 0);
});

test('lean and vault phase survive the round trip within half a quantisation step', () => {
  for (let i = 0; i <= 40; i++) {
    const lean = -1 + i / 20, phase = i / 40, code = encodeMove(lean, phase), d = decodeMove(code);
    assert.ok(Number.isInteger(code) && code >= 0 && code <= MOVE_LAYOUT.maxCode);
    assert.ok(d, 'code ' + code + ' decodes');
    assert.ok(Math.abs(d.lean - lean) <= LEAN_HALF + 1e-12, `lean ${lean} -> ${d.lean}`);
    assert.ok(Math.abs(d.vaultPhase - phase) <= MOVE_LAYOUT.vaultError, `phase ${phase} -> ${d.vaultPhase}`);
    assert.equal(encodeMove(d.lean, d.vaultPhase, d.kind), code, 're-encoding a decoded value is stable');
  }
});

test('the extremes are exact and the error bounds are half a step', () => {
  close(decodeMove(0).lean, -1); close(decodeMove(0).vaultPhase, 0);
  const full = decodeMove(encodeMove(1, 1));
  close(full.lean, 1); close(full.vaultPhase, 1);
  const left = decodeMove(encodeMove(-1, 0));
  close(left.lean, -1); close(left.vaultPhase, 0);
  close(MOVE_LAYOUT.leanError, LEAN_HALF);                                  // half a step, the worst case
  close(MOVE_LAYOUT.vaultError, 0.5 / (MOVE_NET.vaultLevels - 1));          // ... of a vault phase
  assert.ok(MOVE_LAYOUT.leanError <= 0.0626, 'a quarter of the old 0.25 error, got ' + MOVE_LAYOUT.leanError);
  // no lean is more than half a step from a code
  for (let i = 0; i <= 200; i++) {
    const lean = -1 + i / 100, d = decodeMove(encodeMove(lean, 0));
    assert.ok(Math.abs(d.lean - lean) <= LEAN_HALF + 1e-12, 'lean ' + lean);
  }
});

test('the code still fits one byte, and every code it can produce decodes finite and in range', () => {
  assert.ok(MOVE_LAYOUT.leanBits + MOVE_LAYOUT.vaultBits <= 8, 'one byte: ' + MOVE_LAYOUT.leanBits + '+' + MOVE_LAYOUT.vaultBits);
  assert.equal(MOVE_LAYOUT.leanBits, 5);
  assert.equal(MOVE_LAYOUT.vaultBits, 3);
  assert.equal(MOVE_LAYOUT.maxCode, (1 << (MOVE_LAYOUT.leanBits + MOVE_LAYOUT.vaultBits)) - 1);
  let decoded = 0;
  for (let code = 0; code <= MOVE_LAYOUT.maxCode; code++) {
    const d = decodeMove(code);
    const leanCode = code & MOVE_LAYOUT.leanMask, vaultCode = code >>> MOVE_LAYOUT.leanBits;
    if (leanCode > MOVE_NET.leanLevels + 1 || vaultCode >= MOVE_NET.vaultLevels) {
      assert.equal(d, null, 'unused code ' + code);
      continue;
    }
    decoded++;
    assert.ok(Number.isFinite(d.lean) && Number.isFinite(d.vaultPhase), 'finite at code ' + code);
    assert.ok(d.lean >= -1 && d.lean <= 1 && d.vaultPhase >= 0 && d.vaultPhase <= 1, 'in range at code ' + code);
    assert.equal(d.leanCode, d.kind ? (MOVE_NET.leanLevels - 1) / 2 : leanCode);
    assert.equal(d.vaultCode, vaultCode);
    assert.equal(encodeMove(d.lean, d.vaultPhase, d.kind), code);
  }
  assert.equal(decoded, (MOVE_NET.leanLevels + 2) * MOVE_NET.vaultLevels);
});

test('codes from the older 5 x 16 layout decode safely or are dropped, never throw or go out of range', () => {
  // MOVE_LAYOUT.legacyMaxCode is the largest code the 3 + 4 bit (5 lean x 16 vault) layout could produce.
  assert.equal(MOVE_LAYOUT.legacyMaxCode, 127);
  let kept = 0;
  for (let code = 0; code <= MOVE_LAYOUT.legacyMaxCode; code++) {
    const d = decodeMove(code);
    if (d === null) continue;
    kept++;
    assert.ok(Number.isFinite(d.lean) && Number.isFinite(d.vaultPhase), 'finite at legacy code ' + code);
    assert.ok(d.lean >= -1 && d.lean <= 1 && d.vaultPhase >= 0 && d.vaultPhase <= 1, 'in range at ' + code);
    assert.equal(encodeMove(d.lean, d.vaultPhase, d.kind), code, 'a legacy code that is still valid is stable');
  }
  assert.ok(kept > 0, 'some of the old range is still understood');
});

test('out-of-range values are clamped into the code, never wrapped', () => {
  assert.equal(encodeMove(9, -4), encodeMove(1, 0));
  assert.equal(encodeMove(-9, 9), encodeMove(-1, 1));
  const d = decodeMove(encodeMove(1e6, -1e6));
  close(d.lean, 1); close(d.vaultPhase, 0);
});

test('invalid input is rejected', () => {
  assert.throws(() => encodeMove(NaN, 0), TypeError);
  assert.throws(() => encodeMove(0, NaN), TypeError);
  assert.throws(() => encodeMove(Infinity, 0), TypeError);
  assert.throws(() => encodeMove(0, -Infinity), TypeError);
  assert.throws(() => encodeMove('0', 0), TypeError);
  for (const bad of [1.5, -1, MOVE_LAYOUT.maxCode + 1, 1e9, -1e9, NaN, Infinity, -Infinity, '7', null, undefined, {}, [0], true]) {
    assert.equal(decodeMove(bad), null, 'decode rejects ' + String(bad));
  }
});
