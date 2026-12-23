import test from 'node:test';
import assert from 'node:assert/strict';
import { Player } from '../src/player.js';
import { PLAYER } from '../src/config.js';
import { moveBot } from '../src/bot_move.js';
import { initBotSlide, resetBotSlide } from '../src/bot_slide.js';
import { makeWorld, makePad, DEFAULT_SETTINGS } from './helpers/move_trace.mjs';
import { useLegacyStandardProfile } from './helpers/standard_profile.mjs';

// Pins the legacy movement profile (Standard played it until 2026-12-13); Realistic is unaffected.
useLegacyStandardProfile();

const floor = { minX: -80, maxX: 80, minY: -2, maxY: 0, minZ: -80, maxZ: 80 };

function makeGrounded(rules, hz = 60) {
  const g = makeWorld([floor], rules);
  const p = new Player(g);
  g.player = p;
  p.reset(0, 0, 0, 0);
  const dt = 1 / hz;
  p.game.time += dt;
  p.update(dt, makePad(), DEFAULT_SETTINGS);
  return p;
}

function steadySpeed(rules, padSpec) {
  const p = makeGrounded(rules, 60);
  const dt = 1 / 60;
  for (let i = 0; i < 90; i++) {
    if (padSpec.ads !== undefined) p.ads = padSpec.ads;
    p.game.time += dt;
    p.update(dt, makePad(padSpec), DEFAULT_SETTINGS);
  }
  return { speed: Math.hypot(p.body.vx, p.body.vz), p };
}

test('legacy movement profile (Standard preset) keeps identical 5.0 m/s speed in every direction and abrupt 58/59 px touch sprint', () => {
  assert.ok(Math.abs(steadySpeed('standard', { keys: ['KeyW'] }).speed - 5.0) < 1e-6);
  assert.ok(Math.abs(steadySpeed('standard', { keys: ['KeyD'] }).speed - 5.0) < 1e-6);
  assert.ok(Math.abs(steadySpeed('standard', { keys: ['KeyS'] }).speed - 5.0) < 1e-6);
  assert.ok(Math.abs(steadySpeed('standard', { keys: ['KeyC', 'KeyW'] }).speed - 2.5) < 1e-6);
  assert.ok(Math.abs(steadySpeed('standard', { keys: ['KeyW'], ads: 1, btn: [false, false, true] }).speed - 2.9) < 1e-6);

  const m58 = (58 / 62 - 0.08) / 0.92;
  const m59 = (59 / 62 - 0.08) / 0.92;
  assert.ok(Math.abs(steadySpeed('standard', { touch: true, moveX: 0, moveY: m58, moveMag: m58 }).speed - 4.65) < 0.02);
  assert.ok(Math.abs(steadySpeed('standard', { touch: true, moveX: 0, moveY: m59, moveMag: m59 }).speed - 7.20) < 0.02);
});

test('Realistic applies directional speeds (5.0 / 4.5 / 4.1 / 2.1 crouch / 2.7 ADS / 7.6 sprint)', () => {
  assert.ok(Math.abs(steadySpeed('realistic', { keys: ['KeyW'] }).speed - 5.0) < 1e-6);
  assert.ok(Math.abs(steadySpeed('realistic', { keys: ['KeyD'] }).speed - 4.5) < 1e-6);
  assert.ok(Math.abs(steadySpeed('realistic', { keys: ['KeyS'] }).speed - 4.1) < 1e-6);
  assert.ok(Math.abs(steadySpeed('realistic', { keys: ['KeyW', 'KeyD'] }).speed - 4.75) < 1e-6);
  assert.ok(Math.abs(steadySpeed('realistic', { keys: ['KeyS', 'KeyD'] }).speed - 4.30) < 1e-6);
  assert.ok(Math.abs(steadySpeed('realistic', { keys: ['KeyW', 'ShiftLeft'] }).speed - 7.6) < 1e-6);
  assert.ok(Math.abs(steadySpeed('realistic', { keys: ['KeyW', 'KeyD', 'ShiftLeft'] }).speed - 7.6) < 1e-6);
  assert.ok(Math.abs(steadySpeed('realistic', { keys: ['KeyC', 'KeyW'] }).speed - 2.1) < 1e-6);
  assert.ok(Math.abs(steadySpeed('realistic', { keys: ['KeyW'], ads: 1, btn: [false, false, true] }).speed - 2.7) < 1e-6);
});

test('Realistic progressive touch sprint blends 58/59/62 px, prevents jitter flaps, drains proportional stamina, and falls back when moveMag is missing', () => {
  const m58 = (58 / 62 - 0.08) / 0.92; // 0.9301
  const m59 = (59 / 62 - 0.08) / 0.92; // 0.9471
  const m62 = 1.0;

  const r58 = steadySpeed('realistic', { touch: true, moveX: 0, moveY: m58, moveMag: m58 });
  const r59 = steadySpeed('realistic', { touch: true, moveX: 0, moveY: m59, moveMag: m59 });
  const r62 = steadySpeed('realistic', { touch: true, moveX: 0, moveY: m62, moveMag: m62 });
  assert.ok(Math.abs(r58.speed - 5.86) < 0.03, `58 px speed ${r58.speed}`);
  assert.ok(Math.abs(r59.speed - 6.42) < 0.03, `59 px speed ${r59.speed}`);
  assert.ok(Math.abs(r62.speed - 7.60) < 0.02, `62 px speed ${r62.speed}`);

  // Proportional stamina: 58 px drains less stamina than full 62 px sprint
  assert.ok(r58.p.stamina.value > r62.p.stamina.value && r58.p.stamina.value < 100,
    `stamina 58=${r58.p.stamina.value} 62=${r62.p.stamina.value}`);

  // 45 deg diagonal at full stick qualifies for sprint in Realistic
  const diag = Math.SQRT1_2;
  const rDiag = steadySpeed('realistic', { touch: true, moveX: diag, moveY: diag, moveMag: 1.0 });
  assert.ok(Math.abs(rDiag.speed - 7.60) < 0.02, `45 deg touch sprint ${rDiag.speed}`);
  assert.equal(rDiag.p.sprinting, true);

  // Hysteresis across 0.90/0.93 boundary prevents sprinting state flapping
  const pHyst = makeGrounded('realistic', 60);
  const dt = 1 / 60;
  for (let i = 0; i < 10; i++) {
    pHyst.game.time += dt;
    pHyst.update(dt, makePad({ touch: true, moveX: 0, moveY: 0.93, moveMag: 0.93 }), DEFAULT_SETTINGS);
  }
  assert.equal(pHyst.sprinting, true);
  let flips = 0, prev = pHyst.sprinting;
  for (let i = 0; i < 60; i++) {
    const m = i % 2 === 0 ? 0.89 : 0.93;
    pHyst.game.time += dt;
    pHyst.update(dt, makePad({ touch: true, moveX: 0, moveY: m, moveMag: m }), DEFAULT_SETTINGS);
    if (pHyst.sprinting !== prev) { flips++; prev = pHyst.sprinting; }
  }
  assert.equal(flips, 0, 'hysteresis prevents sprint flapping');

  // Missing moveMag falls back to ShiftLeft behavior
  const rMissing = steadySpeed('realistic', { touch: true, moveX: 0, moveY: m58 });
  assert.ok(Math.abs(rMissing.speed - 4.65) < 0.02, `missing moveMag fallback ${rMissing.speed}`);
});

test('Realistic bots follow facing-relative directional speeds', () => {
  const g = makeWorld([floor], 'realistic');
  const makeBot = (yaw, targetX, targetZ) => {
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
    for (let i = 0; i < 60; i++) {
      bot.body.x = 0; bot.body.z = 0;
      moveBot(bot, 1 / 60);
    }
    return Math.hypot(bot.body.vx, bot.body.vz);
  };
  const fwd = makeBot(0, 0, -10);
  const side = makeBot(0, 10, 0);
  const back = makeBot(0, 0, 10);
  assert.ok(Math.abs(fwd - 5.0) < 0.05, `bot fwd ${fwd}`);
  assert.ok(Math.abs(side - 4.5) < 0.05, `bot side ${side}`);
  assert.ok(Math.abs(back - 4.1) < 0.05, `bot back ${back}`);
});
