import test from 'node:test';
import assert from 'node:assert/strict';
import { Player } from '../src/player.js';
import { MOVE_PROFILE_STANDARD, MOVE_PROFILE_NATURAL, moveProfile, isNaturalMove, setStandardPresetProfileForTest, updateMovePresentation, createMovePresentation, resetMovePresentation } from '../src/move_profile.js';
import { makeWorld, makePad, DEFAULT_SETTINGS } from './helpers/move_trace.mjs';

const floor = { minX: -40, maxX: 40, minY: -2, maxY: 0, minZ: -40, maxZ: 40 };

test('moveProfile follows matchRules without client-side overrides: natural in both presets by default', () => {
  // design decision 2026-12-13: Standard plays the natural profile (STANDARD_PRESET_PROFILE).
  assert.equal(moveProfile(makeWorld([floor], 'standard')), MOVE_PROFILE_NATURAL);
  assert.equal(isNaturalMove(makeWorld([floor], 'standard')), true);
  assert.equal(moveProfile(makeWorld([floor], 'realistic')), MOVE_PROFILE_NATURAL);
  assert.equal(isNaturalMove(makeWorld([floor], 'realistic')), true);
  // The legacy profile (the one-constant switch back) changes Standard only.
  const prev = setStandardPresetProfileForTest(MOVE_PROFILE_STANDARD);
  try {
    assert.equal(moveProfile(makeWorld([floor], 'standard')), MOVE_PROFILE_STANDARD);
    assert.equal(isNaturalMove(makeWorld([floor], 'standard')), false);
    assert.equal(moveProfile(makeWorld([floor], 'realistic')), MOVE_PROFILE_NATURAL);
  } finally {
    setStandardPresetProfileForTest(prev);
  }
});

test('movePresentation reports speed=0, forward=0, blocked=true when sprinting into a wall in both rule sets', () => {
  const wall = { minX: -5, maxX: 5, minY: 0, maxY: 3, minZ: -1.35, maxZ: -0.35 };
  for (const rules of ['standard', 'realistic']) {
    const g = makeWorld([floor, wall], rules);
    const p = new Player(g);
    g.player = p;
    p.reset(0, 0, 0, 0);
    const ref = p.movePresentation;
    const input = makePad({ keys: ['KeyW', 'ShiftLeft'] });
    for (let i = 0; i < 60; i++) {
      g.time += 1 / 60;
      p.update(1 / 60, input, DEFAULT_SETTINGS);
    }
    assert.equal(p.movePresentation, ref, 'preallocated record identity preserved');
    assert.equal(p.movePresentation.speed, 0, `${rules}: blocked wall speed`);
    assert.equal(p.movePresentation.forward, 0, `${rules}: blocked wall forward`);
    assert.equal(p.movePresentation.blocked, true, `${rules}: blocked flag`);
    assert.equal(p.movePresentation.hitWall, true, `${rules}: hitWall flag`);
    assert.equal(p.movePresentation.grounded, true, `${rules}: grounded flag`);
  }
});

test('movePresentation lateral speed tracks actual velocity sign during reversal', () => {
  for (const rules of ['standard', 'realistic']) {
    const g = makeWorld([floor], rules);
    const p = new Player(g);
    g.player = p;
    p.reset(0, 0, 0, 0);
    const dt = 1 / 60;
    for (let i = 0; i < 30; i++) {
      g.time += dt;
      p.update(dt, makePad({ keys: ['KeyD'] }), DEFAULT_SETTINGS);
    }
    assert.ok(p.movePresentation.lateral >= 4.5, `rightward lateral ${p.movePresentation.lateral}`);
    for (let i = 0; i < 4; i++) {
      g.time += dt;
      p.update(dt, makePad({ keys: ['KeyA'] }), DEFAULT_SETTINGS);
      assert.equal(Math.sign(p.movePresentation.lateral), Math.sign(p.body.vx), 'lateral sign matches actual vx');
    }
    assert.ok(p.movePresentation.accelLateral < -15, `braking accelLateral ${p.movePresentation.accelLateral}`);
  }
});

test('updateMovePresentation wraps yawRate across +-PI and resets cleanly', () => {
  const rec = createMovePresentation();
  resetMovePresentation(rec, Math.PI - 0.05);
  const body = { vx: 0, vz: 0, onGround: true, hitWall: false };
  updateMovePresentation(rec, body, Math.PI - 0.05, 1 / 60, 0, 0);
  assert.equal(rec.yawRate, 0);
  updateMovePresentation(rec, body, -Math.PI + 0.05, 1 / 60, 0, 0);
  assert.ok(Math.abs(rec.yawRate - 0.1 * 60) < 1e-9, `wrapped yawRate ${rec.yawRate}`);
  resetMovePresentation(rec, 0);
  assert.equal(rec.hasPrev, false);
  assert.equal(rec.yawRate, 0);
});
