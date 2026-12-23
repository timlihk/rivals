// Unit tests for gentle aim assist curve, wall/smoke occlusion, realistic preset & host forbid (src/access_assist.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { GENTLE_ASSIST } from '../src/config_access.js';
import {
  assistSlowdown, canUseGentleAssist, hostForbidsAssist, targetSlow, computeGentleAimSlow,
} from '../src/access_assist.js';
import { RULE_PRESETS } from '../src/config_rules.js';

const DEG = Math.PI / 180;

test('assistSlowdown curve is smooth, monotonic, bounded and never snaps', () => {
  const minMul = 1 - GENTLE_ASSIST.maxSlow;
  // Dead centre at close range reaches max slowdown (never below 1 - maxSlow)
  assert.ok(Math.abs(assistSlowdown(0, 10) - minMul) < 1e-9);
  // Outside outer cone -> strictly 1.0 (no effect)
  assert.equal(assistSlowdown((GENTLE_ASSIST.coneDeg + 0.1) * DEG, 10), 1);
  // Beyond maxRange -> strictly 1.0
  assert.equal(assistSlowdown(0, GENTLE_ASSIST.maxRange), 1);
  assert.equal(assistSlowdown(0, GENTLE_ASSIST.maxRange + 10), 1);
  // Invalid inputs -> strictly 1.0
  assert.equal(assistSlowdown(NaN, 10), 1);
  assert.equal(assistSlowdown(-1, 10), 1);

  // Monotonically increases toward 1.0 as angle increases from 0 to coneDeg
  let prev = 0;
  for (let a = 0; a <= GENTLE_ASSIST.coneDeg + 1; a += 0.5) {
    const m = assistSlowdown(a * DEG, 12);
    assert.ok(m >= minMul - 1e-9 && m <= 1, `out of range at ${a} deg: ${m}`);
    assert.ok(m >= prev - 1e-9, `not monotonic at ${a} deg: ${m} < ${prev}`);
    prev = m;
  }

  // Monotonically increases toward 1.0 as distance goes from rangeFadeStart to maxRange
  prev = 0;
  for (let d = 5; d <= GENTLE_ASSIST.maxRange + 5; d += 5) {
    const m = assistSlowdown(0, d);
    assert.ok(m >= minMul - 1e-9 && m <= 1);
    assert.ok(m >= prev - 1e-9, `not monotonic at ${d} m: ${m} < ${prev}`);
    prev = m;
  }

  // ADS uses a narrower angular cone
  const midAngle = GENTLE_ASSIST.coneDeg * 0.8 * DEG;
  assert.ok(assistSlowdown(midAngle, 15, false) < 1, 'active in hip cone');
  assert.equal(assistSlowdown(midAngle, 15, true), 1, 'inactive outside narrower ADS cone');
});

test('canUseGentleAssist enforces touch/beginner gating, realistic off, and host forbid', () => {
  // Off by default
  assert.equal(canUseGentleAssist({ touchMode: true, profile: 'beginner', enabled: false, realistic: false, hostForbids: false }), false);
  // Desktop standard profile cannot use it
  assert.equal(canUseGentleAssist({ touchMode: false, profile: 'standard', enabled: true, realistic: false, hostForbids: false }), false);
  // Desktop beginner profile CAN use it
  assert.equal(canUseGentleAssist({ touchMode: false, profile: 'beginner', enabled: true, realistic: false, hostForbids: false }), true);
  // Touch CAN use it even on standard profile
  assert.equal(canUseGentleAssist({ touchMode: true, profile: 'standard', enabled: true, realistic: false, hostForbids: false }), true);
  // Realistic preset ALWAYS disables it
  assert.equal(canUseGentleAssist({ touchMode: true, profile: 'beginner', enabled: true, realistic: true, hostForbids: false }), false);
  // Multiplayer host forbid ALWAYS disables it
  assert.equal(canUseGentleAssist({ touchMode: true, profile: 'beginner', enabled: true, realistic: false, hostForbids: true }), false);

  assert.equal(hostForbidsAssist({ tdm: { rules: { noAssist: true } } }), true);
  assert.equal(hostForbidsAssist({ mp: { noAssist: true } }), true);
  assert.equal(hostForbidsAssist({ tdm: { rules: {} } }), false);
});

test('targetSlow: full slowdown on the torso ahead, none behind, beyond range or well off to the side', () => {
  const eye = { x: 0, y: 1.6, z: 0 };
  const dir = { x: 0, y: 0, z: -1 };
  assert.equal(targetSlow(eye, dir, 0, 1.6, 15), 1, 'behind');
  assert.equal(targetSlow(eye, dir, 0, 1.6, -60), 1, 'beyond max range');
  assert.equal(targetSlow(eye, dir, 6, 1.6, -15), 1, 'outside the cone');
  assert.ok(Math.abs(targetSlow(eye, dir, 0.2, 1.6, -15) - 0.55) < 1e-9, 'on the torso: the strongest slowdown');
  assert.ok(targetSlow(eye, dir, 1.2, 1.6, -15) > 0.55 && targetSlow(eye, dir, 1.2, 1.6, -15) < 1, 'near the edge: partial');
});

test('computeGentleAimSlow never works through walls, never fires in Realistic or host-forbidden matches, and never mutates yaw/pitch', () => {
  let hasLos = true;
  const foe = {
    alive: true,
    protectedUntil: 0,
    chest(out) { out.set(0, 1.4, -14); return out; },
  };
  const player = {
    alive: true,
    ads: 0,
    yaw: 0,
    pitch: 0,
    eyePos(out) { out.set(0, 1.4, 0); return out; },
    aimDir(out) { out.set(0, 0, -1); return out; },
  };
  const game = {
    state: 'live',
    time: 10,
    touchMode: false,
    myId: 1,
    matchRules: RULE_PRESETS.standard,
    physics: { los: () => hasLos },
    roster: {
      localId: 1,
      list: [{ id: 1, ent: player }, { id: 100, ent: foe }],
      hostile: (a, b) => a !== b,
    },
    tdm: null,
    mp: null,
  };
  const settings = { playProfile: 'beginner', gentleAimAssist: true };

  // Clear LOS -> slows look speed without touching yaw/pitch
  const mClear = computeGentleAimSlow(game, player, settings);
  assert.ok(mClear < 0.7 && mClear >= 1 - GENTLE_ASSIST.maxSlow);
  assert.equal(player.yaw, 0);
  assert.equal(player.pitch, 0);

  // Wall blocks LOS -> strictly 1.0
  hasLos = false;
  assert.equal(computeGentleAimSlow(game, player, settings), 1);
  hasLos = true;

  // Realistic preset -> strictly 1.0
  game.matchRules = RULE_PRESETS.realistic;
  assert.equal(computeGentleAimSlow(game, player, settings), 1);
  game.matchRules = RULE_PRESETS.standard;

  // Multiplayer host forbids -> strictly 1.0
  game.tdm = { rules: { noAssist: true } };
  assert.equal(computeGentleAimSlow(game, player, settings), 1);
  game.tdm = null;

  // Spawn-protected enemy -> strictly 1.0
  foe.protectedUntil = 20;
  assert.equal(computeGentleAimSlow(game, player, settings), 1);
  foe.protectedUntil = 0;

  // Friendly teammate -> strictly 1.0
  game.roster.hostile = () => false;
  assert.equal(computeGentleAimSlow(game, player, settings), 1);
});
