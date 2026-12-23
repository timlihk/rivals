// The Standard rule preset plays the natural movement profile (design decision 2026-12-13; the switch is
// STANDARD_PRESET_PROFILE in src/move_profile.js). This file runs with default settings and no profile hook,
// except the test of the hook itself, which restores what it changed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { PLAYER } from '../src/config.js';
import { SLIDE, REAL_SLIDE } from '../src/config_move.js';
import { matchRules } from '../src/rules.js';
import {
  moveProfile, isNaturalMove, slideConfig, setStandardPresetProfileForTest,
  STANDARD_PRESET_PROFILE, MOVE_PROFILE_STANDARD, MOVE_PROFILE_NATURAL,
} from '../src/move_profile.js';
import { moveBot } from '../src/bot_move.js';
import { initBotSlide, resetBotSlide, remoteSlide } from '../src/bot_slide.js';
import { botCrouchStep } from '../src/bot_rules.js';
import { makeWorld } from './helpers/move_trace.mjs';
import { measureAltDrift } from './helpers/move_alt_drift.mjs';

const floor = { minX: -80, maxX: 80, minY: -2, maxY: 0, minZ: -80, maxZ: 80 };

test('the Standard preset defaults to the natural movement profile; Realistic stays natural', () => {
  assert.equal(STANDARD_PRESET_PROFILE, MOVE_PROFILE_NATURAL);
  for (const g of [null, {}, { matchRules: matchRules('standard') }, makeWorld([floor], 'standard')]) {
    assert.equal(moveProfile(g), MOVE_PROFILE_NATURAL);
    assert.equal(isNaturalMove(g), true);
    assert.equal(slideConfig(g), REAL_SLIDE);
  }
  const unknown = makeWorld([floor], 'hardcore');
  assert.equal(unknown.matchRules.id, 'standard', 'an unknown preset id plays as standard');
  assert.equal(moveProfile(unknown), MOVE_PROFILE_NATURAL);
  const real = makeWorld([floor], 'realistic');
  assert.equal(moveProfile(real), MOVE_PROFILE_NATURAL);
  assert.equal(slideConfig(real), REAL_SLIDE);
});

test('setStandardPresetProfileForTest switches only Standard, returns the previous value and restores', () => {
  const std = makeWorld([floor], 'standard'), real = makeWorld([floor], 'realistic');
  const prev = setStandardPresetProfileForTest(MOVE_PROFILE_STANDARD);
  try {
    assert.equal(prev, STANDARD_PRESET_PROFILE);
    assert.equal(moveProfile(std), MOVE_PROFILE_STANDARD);
    assert.equal(slideConfig(std), SLIDE);
    assert.equal(moveProfile(real), MOVE_PROFILE_NATURAL, 'Realistic ignores the hook');
    assert.equal(setStandardPresetProfileForTest(MOVE_PROFILE_STANDARD), MOVE_PROFILE_STANDARD);
    assert.throws(() => setStandardPresetProfileForTest('fast'), /unknown movement profile/);
    assert.equal(moveProfile(std), MOVE_PROFILE_STANDARD, 'a rejected value changes nothing');
  } finally {
    assert.equal(setStandardPresetProfileForTest(prev), MOVE_PROFILE_STANDARD);
  }
  assert.equal(moveProfile(std), STANDARD_PRESET_PROFILE);
});

test('only tests call the profile hook: no source module references it', async () => {
  const fs = await import('node:fs');
  const dir = new URL('../src/', import.meta.url);
  const users = fs.readdirSync(dir, { recursive: true })
    .filter((f) => /\.m?js$/.test(f) && f !== 'move_profile.js')
    .filter((f) => fs.readFileSync(new URL(f, dir), 'utf8').includes('setStandardPresetProfileForTest'));
  assert.deepEqual(users, []);
});

test('Standard player: the review alternating-key probe drifts ~0.33 m (legacy profile: 3.60 m)', () => {
  // Same expectations as the Realistic integrated probe in move_item2_braking.test.mjs (4.5 m/s sideways walk).
  const d30 = measureAltDrift('standard', 30, 0.1, 3.0, 'KeyD');
  const d60 = measureAltDrift('standard', 60, 0.1, 3.0, 'KeyD');
  const d120 = measureAltDrift('standard', 120, 0.1, 3.0, 'KeyD');
  assert.ok(Math.abs(d30 - 0.318) < 0.02, `Standard drift @30: ${d30}`);
  assert.ok(Math.abs(d60 - 0.327) < 0.02, `Standard drift @60: ${d60}`);
  assert.ok(Math.abs(d120 - 0.333) < 0.02, `Standard drift @120: ${d120}`);
  assert.ok(Math.abs(measureAltDrift('standard', 60, 0.1, 3.0, 'KeyA') + d60) < 1e-6, 'symmetric left/right');
});

function makeBot(g, yaw, targetX, targetZ) {
  const bot = {
    id: 100, game: g,
    body: { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, r: PLAYER.radius, h: PLAYER.height, onGround: true, stair: null, support: null, gradeX: 0, gradeZ: 0 },
    yaw, pitch: 0, alive: true, diff: { label: 'ELITE', strafe: 0, bracePace: 1, openingBrace: 0, simple: true },
    crouching: false, crouchT: 0, crouchEase: null, sliding: false, slide: 0, lean: 0,
    hurtSlow: 0, shrinkBody: 1, escapeUntil: 0, switchCd: 1, current: 'ar',
    weapons: { ar: { def: { moveMul: 1 }, reloading: false, ammo: 30, cooldown: 0 } },
    senses: { visible: true, hurtT: 0, passT: 0, suppression: 0, mem: { valid: false } },
    brain: { goal: 'engage', crouch: false, speed: PLAYER.walk, coverNode: null, dest: null, relocating: false, ctx: { underFire: false } },
    gun: { react: 0, settleT: 0, burstLeft: 0, burstShot: 0 },
    path: [{ x: targetX, z: targetZ, h: 0 }], pi: 0, vaultState: null, vaultReadyAt: 0,
  };
  initBotSlide(bot); resetBotSlide(bot);
  return bot;
}

test('Standard bots move on the natural profile: facing-relative walk speeds and the natural slide', () => {
  const g = makeWorld([floor], 'standard');
  const steady = (x, z) => {
    const bot = makeBot(g, 0, x, z);
    for (let i = 0; i < 60; i++) { bot.body.x = 0; bot.body.z = 0; moveBot(bot, 1 / 60); }
    return Math.hypot(bot.body.vx, bot.body.vz);
  };
  const fwd = steady(0, -10), side = steady(10, 0), back = steady(0, 10);
  assert.ok(Math.abs(fwd - 5.0) < 0.05, `bot fwd ${fwd}`);
  assert.ok(Math.abs(side - 4.5) < 0.05, `bot side ${side}`);
  assert.ok(Math.abs(back - 4.1) < 0.05, `bot back ${back}`);
  assert.equal(slideConfig(makeBot(g, 0, 0, -10).game), REAL_SLIDE);
});

test('Standard bots and remote avatars crouch on the natural 300 ms / 250 ms curve, like the player', () => {
  const dt = 1 / 60;
  const bot = makeBot(makeWorld([floor], 'standard'), 0, 0, -10);
  for (let i = 0; i < 18; i++) bot.crouchT = botCrouchStep(bot, 1, dt);
  assert.ok(Math.abs(bot.crouchT - 1) < 0.002, `bot 300 ms crouchT=${bot.crouchT}`);
  for (let i = 0; i < 15; i++) bot.crouchT = botCrouchStep(bot, 0, dt);
  assert.ok(bot.crouchT < 0.002, `bot 250 ms stand crouchT=${bot.crouchT}`);

  const rem = makeBot({ ...makeWorld([floor], 'standard'), audio: {}, distTo: () => 0, panTo: () => 0 }, 0, 0, 0);
  for (let i = 0; i < 18; i++) remoteSlide(rem, dt, 64);
  assert.ok(Math.abs(rem.crouchT - 1) < 0.002, `remote 300 ms crouchT=${rem.crouchT}`);
});
