import test from 'node:test';
import assert from 'node:assert/strict';
import { makePad, DEFAULT_SETTINGS } from './helpers/move_trace.mjs';
import { makePlayer, measureAltDrift } from './helpers/move_alt_drift.mjs';
import { useLegacyStandardProfile } from './helpers/standard_profile.mjs';

// Pins the legacy movement profile (Standard played it until 2026-12-13); Realistic is unaffected.
useLegacyStandardProfile();

function measureStop(rules, sprint, hz = 60) {
  const p = makePlayer(rules, hz);
  const dt = 1 / hz;
  const runKeys = sprint ? ['KeyW', 'ShiftLeft'] : ['KeyW'];
  for (let i = 0; i < Math.ceil(hz * 1.0); i++) {
    p.game.time += dt;
    p.update(dt, makePad({ keys: runKeys }), DEFAULT_SETTINGS);
  }
  const z0 = p.body.z;
  let frames = 0;
  for (let i = 0; i < hz * 2; i++) {
    p.game.time += dt;
    p.update(dt, makePad(), DEFAULT_SETTINGS);
    frames++;
    if (Math.hypot(p.body.vx, p.body.vz) < 1e-6) break;
  }
  return { ms: (frames * dt) * 1000, distCm: (z0 - p.body.z) * 100 };
}

function measureReversal(rules, hz = 60) {
  const p = makePlayer(rules, hz);
  const dt = 1 / hz;
  for (let i = 0; i < hz; i++) {
    p.game.time += dt;
    p.update(dt, makePad({ keys: ['KeyD'] }), DEFAULT_SETTINGS);
  }
  const x0 = p.body.x;
  let maxX = x0;
  let pos200 = 0;
  let vel200 = 0;
  let revFrames = 0;
  const f200 = Math.round(0.2 * hz);
  for (let i = 1; i <= hz * 2; i++) {
    p.game.time += dt;
    p.update(dt, makePad({ keys: ['KeyA'] }), DEFAULT_SETTINGS);
    if (p.body.x > maxX) maxX = p.body.x;
    if (i === f200) {
      pos200 = (p.body.x - x0) * 100;
      vel200 = p.body.vx;
    }
    if (revFrames === 0 && p.body.vx <= -4.999) revFrames = i;
  }
  return {
    ms: (revFrames * dt) * 1000,
    overshootCm: (maxX - x0) * 100,
    pos200Cm: pos200,
    vel200,
  };
}

test('legacy movement profile (Standard preset) preserves review baseline braking and 3.60 m alternating drift', () => {
  const walkStop = measureStop('standard', false, 60);
  assert.ok(Math.abs(walkStop.ms - 300) < 1, `walk stop ms ${walkStop.ms}`);
  assert.ok(Math.abs(walkStop.distCm - 69.44) < 0.2, `walk stop cm ${walkStop.distCm}`);

  const sprintStop = measureStop('standard', true, 60);
  assert.ok(Math.abs(sprintStop.ms - 450) < 1, `sprint stop ms ${sprintStop.ms}`);
  assert.ok(Math.abs(sprintStop.distCm - 163.6) < 0.3, `sprint stop cm ${sprintStop.distCm}`);

  const rev = measureReversal('standard', 60);
  assert.ok(Math.abs(rev.ms - 416.7) < 1, `rev ms ${rev.ms}`);
  assert.ok(Math.abs(rev.overshootCm - 48.0) < 0.2, `overshoot ${rev.overshootCm}`);

  for (const hz of [30, 60, 120]) {
    const d = measureAltDrift('standard', hz, 0.1, 3.0, 'KeyD');
    assert.ok(Math.abs(d - 3.60) < 0.02, `Standard drift @${hz}: ${d}`);
  }
});

import { groundMoveNatural } from '../src/move_natural.js';

function measureStandaloneReversal(hz = 60) {
  const b = { x: 0, z: 0, vx: 5.0, vz: 0 };
  const dt = 1 / hz;
  let maxX = 0, pos200 = 0, vel200 = 0, revFrames = 0;
  const f200 = Math.round(0.2 * hz);
  for (let i = 1; i <= hz * 2; i++) {
    groundMoveNatural(b, -5.0, 0, dt);
    b.x += b.vx * dt;
    if (b.x > maxX) maxX = b.x;
    if (i === f200) { pos200 = b.x * 100; vel200 = b.vx; }
    if (revFrames === 0 && b.vx <= -4.999) revFrames = i;
  }
  return { ms: (revFrames * dt) * 1000, overshootCm: maxX * 100, pos200Cm: pos200, vel200 };
}

test('Realistic controlled braking & reversal drops alternating drift from the legacy profile\'s 3.60 m to ~0.33 m', () => {
  const walkStop = measureStop('realistic', false, 60);
  assert.ok(Math.abs(walkStop.ms - 233.33) < 1, `Realistic walk stop ms ${walkStop.ms}`);
  assert.ok(Math.abs(walkStop.distCm - 52.72) < 0.3, `Realistic walk stop cm ${walkStop.distCm}`);

  const sprintStop = measureStop('realistic', true, 60);
  assert.ok(Math.abs(sprintStop.ms - 350) < 1, `Realistic sprint stop ms ${sprintStop.ms}`);
  assert.ok(Math.abs(sprintStop.distCm - 125.0) < 0.3, `Realistic sprint stop cm ${sprintStop.distCm}`);

  // Standalone 5.0 m/s -> -5.0 m/s reversal matching the review's Item 2 probe
  const rev5 = measureStandaloneReversal(60);
  assert.ok(Math.abs(rev5.ms - 350) < 1, `Standalone rev ms ${rev5.ms}`);
  assert.ok(Math.abs(rev5.overshootCm - 30.67) < 0.3, `Standalone overshoot ${rev5.overshootCm}`);
  assert.ok(Math.abs(rev5.pos200Cm - 24.89) < 0.3, `Standalone pos200 ${rev5.pos200Cm}`);
  assert.ok(Math.abs(rev5.vel200 - (-1.47)) < 0.03, `Standalone vel200 ${rev5.vel200}`);

  // Integrated Player lateral reversal (with Item 8 4.5 m/s lateral cap)
  const rev = measureReversal('realistic', 60);
  assert.ok(rev.ms <= 350, `Player lateral rev ms ${rev.ms}`);
  assert.ok(rev.overshootCm < 26, `Player lateral overshoot ${rev.overshootCm}`);

  const d30 = measureAltDrift('realistic', 30, 0.1, 3.0, 'KeyD');
  const d60 = measureAltDrift('realistic', 60, 0.1, 3.0, 'KeyD');
  const d120 = measureAltDrift('realistic', 120, 0.1, 3.0, 'KeyD');
  assert.ok(Math.abs(d30 - 0.318) < 0.02, `Realistic drift @30: ${d30}`);
  assert.ok(Math.abs(d60 - 0.327) < 0.02, `Realistic drift @60: ${d60}`);
  assert.ok(Math.abs(d120 - 0.333) < 0.02, `Realistic drift @120: ${d120}`);

  // Symmetric from A first, and reduced across 150ms / 200ms holds too
  const d60Left = measureAltDrift('realistic', 60, 0.1, 3.0, 'KeyA');
  assert.ok(Math.abs(d60Left + d60) < 1e-6, `symmetric left/right: ${d60Left} vs ${d60}`);
  const d150Std = measureAltDrift('standard', 60, 0.15, 3.0, 'KeyD');
  const d150Real = measureAltDrift('realistic', 60, 0.15, 3.0, 'KeyD');
  assert.ok(d150Std > 5.0 && d150Real < 0.85, `150ms drift std=${d150Std} real=${d150Real}`);
  const d200Std = measureAltDrift('standard', 60, 0.2, 3.0, 'KeyD');
  const d200Real = measureAltDrift('realistic', 60, 0.2, 3.0, 'KeyD');
  assert.ok(d200Std > 7.0 && d200Real < 1.5, `200ms drift std=${d200Std} real=${d200Real}`);
});

test('Realistic braking reduces jump distance 100ms after walk release (against the legacy profile) and is continuous across 90deg', () => {
  const measureEarlyJump = (rules) => {
    const p = makePlayer(rules, 60);
    const dt = 1 / 60;
    for (let i = 0; i < 60; i++) {
      p.game.time += dt;
      p.update(dt, makePad({ keys: ['KeyW'] }), DEFAULT_SETTINGS);
    }
    for (let i = 0; i < 6; i++) {
      p.game.time += dt;
      p.update(dt, makePad(), DEFAULT_SETTINGS);
    }
    const zStart = p.body.z;
    p.game.time += dt;
    p.update(dt, makePad({ hits: ['Space'] }), DEFAULT_SETTINGS);
    while (!p.body.onGround) {
      p.game.time += dt;
      p.update(dt, makePad(), DEFAULT_SETTINGS);
    }
    return zStart - p.body.z;
  };
  const jStd = measureEarlyJump('standard');
  const jReal = measureEarlyJump('realistic');
  assert.ok(Math.abs(jStd - 2.061) < 0.05, `Standard early jump ${jStd}`);
  assert.ok(jReal < jStd - 0.3, `Realistic early jump ${jReal} vs ${jStd}`);

  // Continuity across dot = 0: slightly ahead of 90deg vs slightly behind 90deg differ smoothly
  const pA = makePlayer('realistic', 60), pB = makePlayer('realistic', 60);
  pA.body.vx = 5; pA.body.vz = 0;
  pB.body.vx = 5; pB.body.vz = 0;
  const dt = 1 / 60;
  pA.game.time += dt; pB.game.time += dt;
  pA.update(dt, makePad({ keys: ['KeyW'] }), DEFAULT_SETTINGS); // 90 deg (dot = 0)
  pB.body.vx = 4.99; pB.body.vz = 0.05; // tiny positive z -> dot slightly negative with -z target
  pB.update(dt, makePad({ keys: ['KeyW'] }), DEFAULT_SETTINGS);
  assert.ok(Math.hypot(pA.body.vx - pB.body.vx, pA.body.vz - pB.body.vz) < 0.1);
});
