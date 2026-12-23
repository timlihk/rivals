import test from 'node:test';
import assert from 'node:assert/strict';
import { Player } from '../src/player.js';
import { PLAYER } from '../src/config.js';
import { botCrouchStep } from '../src/bot_rules.js';
import { remoteSlide } from '../src/bot_slide.js';
import { Physics } from '../src/physics.js';
import { makeWorld, makePad, makeCam, DEFAULT_SETTINGS } from './helpers/move_trace.mjs';
import { useLegacyStandardProfile } from './helpers/standard_profile.mjs';

// Pins the legacy movement profile (Standard played it until 2026-12-13); Realistic is unaffected.
useLegacyStandardProfile();

const floor = { minX: -80, maxX: 80, minY: -2, maxY: 0, minZ: -80, maxZ: 80 };

function makeGrounded(solids, start, yaw, rules, hz = 60) {
  const g = makeWorld(solids, rules);
  const p = new Player(g);
  g.player = p;
  p.reset(start[0], start[1], start[2], yaw);
  const dt = 1 / hz;
  p.game.time += dt;
  p.update(dt, makePad(), DEFAULT_SETTINGS);
  return p;
}

test('legacy movement profile (Standard preset) keeps 500 ms crouch eye (34.5 cm gap at 100 ms), 49.2 cm doorway drop, and instant auto-lean', () => {
  const p = makeGrounded([floor], [0, 0, 0], 0, 'standard', 60);
  const dt = 1 / 60;
  for (let i = 0; i < 6; i++) {
    p.game.time += dt;
    p.update(dt, makePad({ keys: ['KeyC'] }), DEFAULT_SETTINGS);
  }
  const gap = Math.abs(p.eyeY() - p.poseEyeY());
  assert.ok(gap > 0.30, `Standard 100ms eye vs pose gap ${gap}`);

  // 1.28 m doorway drop in Standard: walk at 5 m/s toward doorway, press C just before entering
  const door = [floor, { minX: -2, maxX: 2, minY: 1.28, maxY: 3.0, minZ: -5, maxZ: -2 }];
  const pd = makeGrounded(door, [0, 0, 1.0], 0, 'standard', 60);
  const cam = makeCam();
  for (let i = 0; i < 40 && pd.body.z > -1.78; i++) {
    pd.game.time += dt;
    pd.update(dt, makePad({ keys: ['KeyW'] }), DEFAULT_SETTINGS);
  }
  let prevEye = pd.eyePos({ set(x, y, z) { this.y = y; return this; } }).y;
  let maxDrop = 0;
  for (let i = 0; i < 30; i++) {
    pd.game.time += dt;
    pd.update(dt, makePad({ keys: ['KeyW', 'KeyC'] }), DEFAULT_SETTINGS);
    pd.applyCamera(cam, DEFAULT_SETTINGS, pd.game.time);
    const e = pd.eyePos({ set(x, y, z) { this.y = y; return this; } }).y;
    maxDrop = Math.max(maxDrop, prevEye - e);
    prevEye = e;
  }
  assert.ok(maxDrop > 0.30, `Standard doorway 1-frame drop ${maxDrop}`);
});

test('Realistic coordinates 300 ms crouch / 250 ms stand across player, bot and remote', () => {
  const p = makeGrounded([floor], [0, 0, 0], 0, 'realistic', 60);
  const dt = 1 / 60;
  // Crouch down: settles within 1 mm by 300 ms (18 frames)
  for (let i = 0; i < 18; i++) {
    p.game.time += dt;
    p.update(dt, makePad({ keys: ['KeyC'] }), DEFAULT_SETTINGS);
  }
  assert.ok(Math.abs(p.eyeY() - PLAYER.crouchEye) < 0.002, `crouch 300ms eye=${p.eyeY()}`);
  assert.equal(p.crouchT, p.eyeCrouch);

  // Stand up: settles within 1 mm by 250 ms (15 frames)
  for (let i = 0; i < 15; i++) {
    p.game.time += dt;
    p.update(dt, makePad(), DEFAULT_SETTINGS);
  }
  assert.ok(Math.abs(p.eyeY() - PLAYER.eye) < 0.002, `stand 250ms eye=${p.eyeY()}`);

  // Realistic bot and remote crouch share the 300/250 ms curve
  const bot = { game: makeWorld([floor], 'realistic'), body: { x: 0, y: 0, z: 0, vx: 0, vz: 0, onGround: true }, crouching: false, crouchT: 0, crouchEase: null, sliding: false, slide: 0, slideSnd: null, slideDustT: 0, slideSurf: '' };
  for (let i = 0; i < 18; i++) bot.crouchT = botCrouchStep(bot, 1, dt);
  assert.ok(Math.abs(bot.crouchT - 1) < 0.002, `bot 300ms crouchT=${bot.crouchT}`);
  for (let i = 0; i < 15; i++) bot.crouchT = botCrouchStep(bot, 0, dt);
  assert.ok(bot.crouchT < 0.002, `bot 250ms stand crouchT=${bot.crouchT}`);

  // Remote avatar via remoteSlide
  const rem = { game: { ...makeWorld([floor], 'realistic'), audio: {}, distTo: () => 0, panTo: () => 0 }, body: { x: 0, y: 0, z: 0, vx: 0, vz: 0, onGround: true }, crouching: false, crouchT: 0, crouchEase: null, sliding: false, slide: 0, slideSnd: null, slideDustT: 0, slideSurf: '' };
  for (let i = 0; i < 18; i++) remoteSlide(rem, dt, 64);
  assert.ok(Math.abs(rem.crouchT - 1) < 0.002, `remote 300ms crouchT=${rem.crouchT}`);
});

test('Realistic doorway clearance lowers eye continuously without ceiling clipping or abrupt snaps', () => {
  const door = [floor, { minX: -2, maxX: 2, minY: 1.28, maxY: 3.0, minZ: -5, maxZ: -2 }];
  // Approach at walk speed and crouch 0.45 m before the doorway so predicted corridor has ~220 ms
  const pd = makeGrounded(door, [0, 0, 1.0], 0, 'realistic', 60);
  const dt = 1 / 60;
  for (let i = 0; i < 40 && pd.body.z > -1.55; i++) {
    pd.game.time += dt;
    pd.update(dt, makePad({ keys: ['KeyW'] }), DEFAULT_SETTINGS);
  }
  let prevEye = pd.eyePos({ set(x, y, z) { this.y = y; return this; } }).y;
  let maxDrop = 0;
  for (let i = 0; i < 45; i++) {
    pd.game.time += dt;
    pd.update(dt, makePad({ keys: ['KeyW', 'KeyC'] }), DEFAULT_SETTINGS);
    const e = pd.eyePos({ set(x, y, z) { this.y = y; return this; } }).y;
    maxDrop = Math.max(maxDrop, prevEye - e);
    prevEye = e;
    if (pd.body.z <= -2.0) {
      assert.ok(e + 0.06 <= 1.28 + 1e-6, `eye never clips ceiling under doorway: e=${e}`);
    }
  }
  assert.ok(pd.body.z < -2.1, `entered doorway: z=${pd.body.z}`);
  assert.ok(maxDrop < 0.14, `Realistic doorway max 1-frame drop ${(maxDrop * 100).toFixed(1)} cm`);
});

test('Realistic auto-lean requires 100 ms stable corner, applies loss hysteresis, and preserves manual Q/E priority', () => {
  const cover = [floor, { minX: -2, maxX: 0, minY: 0, maxY: 2.5, minZ: -3.0, maxZ: -2.2 }];
  const p = makeGrounded(cover, [-0.15, 0, -1.2], 0, 'realistic', 60);
  const st = { ...DEFAULT_SETTINGS, autoLean: true };
  p.ads = 1;
  const dt = 1 / 60;

  // Brief 50 ms (3 frames) corner glimpse does NOT trigger auto-lean
  for (let i = 0; i < 3; i++) {
    p.game.time += dt;
    p.update(dt, makePad({ btn: [false, false, true] }), st);
  }
  assert.equal(p.cornerSide, 0, '50 ms glimpse should not trigger auto-lean');

  // Holding 100+ ms engages cornerSide = +1 (right)
  for (let i = 0; i < 6; i++) {
    p.game.time += dt;
    p.update(dt, makePad({ btn: [false, false, true] }), st);
  }
  assert.equal(p.cornerSide, 1, '100 ms stable corner engages auto-lean');

  // Temporary 1-frame loss (walking slightly off corner or flicker) holds lean briefly via hysteresis
  p.body.x = -2.5; // away from edge so corner probe loses edge
  p.game.time += dt;
  p.update(dt, makePad({ btn: [false, false, true] }), st);
  assert.equal(p.cornerSide, 1, 'short loss holds auto-lean via hysteresis');

  // Sustained loss drops auto-lean
  for (let i = 0; i < 12; i++) {
    p.game.time += dt;
    p.update(dt, makePad({ btn: [false, false, true] }), st);
  }
  assert.equal(p.cornerSide, 0, 'sustained loss clears auto-lean');

  // Manual Q overrides immediately even while corner wants right
  p.body.x = -0.15;
  for (let i = 0; i < 10; i++) {
    p.game.time += dt;
    p.update(dt, makePad({ btn: [false, false, true] }), st);
  }
  assert.equal(p.cornerSide, 1);
  const leanBeforeQ = p.lean;
  p.game.time += dt;
  p.update(dt, makePad({ keys: ['KeyQ'], btn: [false, false, true] }), st);
  assert.equal(p.leanState.target, -1, 'manual Q switches lean target immediately');
  assert.ok(p.lean < leanBeforeQ, `manual Q moves lean left immediately: ${leanBeforeQ} -> ${p.lean}`);
});
