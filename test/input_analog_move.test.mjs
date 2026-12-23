// Tests for Item 4: raw analog movement magnitude/direction exposure & moveProfile(game).
import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import zlib from 'node:zlib';
import { createInputHarness, runControllerScenario, firstTraceDiff } from './helpers/movement_replay.mjs';
import { useLegacyStandardProfile } from './helpers/standard_profile.mjs';

const { TOUCH } = await import('../src/config_touch.js');
const { matchRules } = await import('../src/rules.js');
const touchLookMod = await import('../src/touch_look.js');
const moveProfileMod = await import('../src/move_profile.js').catch(() => null);

test('stickAnalog preserves stickVector 4-key shape and exposes pre/post deadzone magnitude & unit direction', () => {
  const R = TOUCH.stick.radius;
  const dead = TOUCH.stick.dead;
  assert.deepEqual(touchLookMod.stickVector(0, 0, R), { x: 0, y: 0, kx: 0, ky: 0 });
  assert.equal(typeof touchLookMod.stickAnalog, 'function', 'stickAnalog must be exported');

  const out = { active: false, mag: 0, rawMag: 0, x: 0, y: 0, rawX: 0, rawY: 0, kx: 0, ky: 0 };

  // Inside dead zone (4 px forward): rawMag > 0, mag = 0, unit dir = 0, knob still follows
  const ret4 = touchLookMod.stickAnalog(0, -4, R, dead, out);
  assert.equal(ret4, out);
  assert.equal(out.active, true);
  assert.ok(Math.abs(out.rawMag - 4 / R) < 1e-9);
  assert.equal(out.mag, 0);
  assert.equal(out.x, 0);
  assert.equal(out.y, 0);
  assert.equal(out.rawX, 0);
  assert.equal(out.rawY, 0);
  assert.ok(out.ky < 0);

  // 58 px and 59 px forward: unit dir (0, 1), rawY === mag
  for (const px of [58, 59, 62]) {
    touchLookMod.stickAnalog(0, -px, R, dead, out);
    const expectedMag = Math.min(1, (Math.min(1, px / R) - dead) / (1 - dead));
    assert.ok(Math.abs(out.rawMag - px / R) < 1e-9);
    assert.ok(Math.abs(out.mag - expectedMag) < 1e-9);
    assert.equal(out.x, 0);
    assert.equal(out.y, 1);
    assert.ok(Math.abs(out.rawY - expectedMag) < 1e-9);
  }

  // 45 deg diagonal at full radius: mag = 1, unit vector (SQRT1_2, SQRT1_2)
  touchLookMod.stickAnalog(R * Math.SQRT1_2, -R * Math.SQRT1_2, R, dead, out);
  assert.ok(Math.abs(out.mag - 1) < 1e-9);
  assert.ok(Math.abs(out.x - Math.SQRT1_2) < 1e-9);
  assert.ok(Math.abs(out.y - Math.SQRT1_2) < 1e-9);
  assert.ok(Math.abs(out.rawX - Math.SQRT1_2) < 1e-9);
  assert.ok(Math.abs(out.rawY - Math.SQRT1_2) < 1e-9);
});

test('Input.moveAnalog & getMoveAnalog update in place, respect keyboard overrides, and keep movementAxis unchanged', () => {
  const h = createInputHarness({ touch: true });
  try {
    const { input } = h;
    assert.equal(typeof input.getMoveAnalog, 'function', 'input.getMoveAnalog must exist');
    const ref = input.moveAnalog;
    assert.deepEqual(ref, { active: false, mag: 0, rawMag: 0, x: 0, y: 0, rawX: 0, rawY: 0 });

    // Real touch stick drag at 58 px forward
    h.touchStart(1, 200, 300);
    h.touchMove(1, 200, 300 - 58);
    assert.equal(input.moveAnalog, ref, 'must mutate moveAnalog in place (zero allocation)');
    assert.equal(ref.active, true);
    assert.ok(Math.abs(ref.mag - 0.930) < 0.002);
    assert.ok(Math.abs(ref.rawMag - 58 / 62) < 1e-9);
    assert.equal(ref.x, 0);
    assert.equal(ref.y, 1);
    assert.equal(touchLookMod.movementAxis(input, input.moveY, 'KeyW', 'ArrowUp', 'KeyS', 'ArrowDown'), input.moveY);
    assert.equal(input.down('ShiftLeft'), false);

    // Keyboard override while stick is deflected: readAnalogMove reports keyboard intent while stick state stays intact
    const out = { active: false, mag: 0, rawMag: 0, x: 0, y: 0, rawX: 0, rawY: 0 };
    h.keyDown('KeyA');
    assert.equal(input.getMoveAnalog(out), out);
    assert.equal(out.active, false);
    assert.equal(out.mag, 1);
    assert.equal(out.x, -1);
    assert.equal(out.y, 0);
    assert.equal(touchLookMod.movementAxis(input, input.moveX, 'KeyD', 'ArrowRight', 'KeyA', 'ArrowLeft'), -1);
    h.keyUp('KeyA');

    // End touch -> resets moveAnalog in place
    h.touchEnd(1, 200, 300 - 58);
    assert.equal(input.moveAnalog, ref);
    assert.deepEqual(ref, { active: false, mag: 0, rawMag: 0, x: 0, y: 0, rawX: 0, rawY: 0 });

    // Synthetic moveX/moveY fallback
    input.moveX = 0.3; input.moveY = 0.4;
    input.getMoveAnalog(out);
    assert.equal(out.active, true);
    assert.ok(Math.abs(out.mag - 0.5) < 1e-9);
    assert.ok(Math.abs(out.x - 0.6) < 1e-9);
    assert.ok(Math.abs(out.y - 0.8) < 1e-9);
    input.releaseAll();
    assert.deepEqual(input.moveAnalog, { active: false, mag: 0, rawMag: 0, x: 0, y: 0, rawX: 0, rawY: 0 });
  } finally {
    h.restore();
  }
});

test('move_profile selects natural for Standard rules by default (legacy via the test hook) and natural for Realistic rules', () => {
  assert.ok(moveProfileMod, 'src/move_profile.js must exist');
  const { MOVE_PROFILE, STANDARD_MOVE_PROFILE, moveProfile, isNaturalMovement, setStandardPresetProfileForTest } = moveProfileMod;
  // design decision 2026-12-13: Standard plays the natural profile.
  assert.equal(STANDARD_MOVE_PROFILE, MOVE_PROFILE.NATURAL);
  assert.equal(moveProfile(null), 'natural');
  assert.equal(moveProfile({}), 'natural');
  assert.equal(moveProfile({ matchRules: matchRules('standard') }), 'natural');
  assert.equal(isNaturalMovement({ matchRules: matchRules('standard') }), true);
  assert.equal(moveProfile({ matchRules: matchRules('realistic') }), 'natural');
  assert.equal(isNaturalMovement({ matchRules: matchRules('realistic') }), true);
  const prev = setStandardPresetProfileForTest(MOVE_PROFILE.STANDARD);
  try {
    assert.equal(moveProfile(null), 'standard');
    assert.equal(moveProfile({}), 'standard');
    assert.equal(moveProfile({ matchRules: matchRules('standard') }), 'standard');
    assert.equal(isNaturalMovement({ matchRules: matchRules('standard') }), false);
    assert.equal(moveProfile({ matchRules: matchRules('realistic') }), 'natural');
  } finally {
    setStandardPresetProfileForTest(prev);
  }
});

describe('analog movement exposure under the legacy movement profile', () => {
  useLegacyStandardProfile();

  test('legacy movement profile controller replay stays bit-exact after analog movement exposure', () => {
    const baseline = JSON.parse(zlib.gunzipSync(fs.readFileSync(new URL('./fixtures/movement_standard_baseline.json.gz', import.meta.url))));
    const expected = baseline.scenarios['60'].touch_stick_sweep.trace;
    const actual = runControllerScenario({
      scenario: 'touch_stick_sweep',
      hz: 60,
      touch: true,
      frames: expected.length,
      stepFn({ frame, h }) {
        const steps = [4, 8, 20, 46.5, 58, 59, 62, 58, 59, 58, 59];
        const seg = Math.min(steps.length - 1, Math.floor((frame / 60) * 5));
        const ox = 200, oy = 300;
        if (frame === 0) h.touchStart(1, ox, oy);
        else if (frame === expected.length - 1) h.touchEnd(1, ox, oy);
        else h.touchMove(1, ox, oy - steps[seg]);
      },
    });
    assert.equal(firstTraceDiff(expected, actual, { exact: true }), null);
  });
});
