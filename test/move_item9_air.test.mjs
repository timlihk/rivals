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

function makeGroundedPlayer(rules, hz = 60) {
  const g = makeWorld([floor], rules);
  const p = new Player(g);
  g.player = p;
  p.reset(0, 0, 0, 0);
  const dt = 1 / hz;
  p.game.time += dt;
  p.update(dt, makePad(), DEFAULT_SETTINGS);
  return p;
}

function sprintJumpHoldRight(rules, hz = 60) {
  const p = makeGroundedPlayer(rules, hz);
  const dt = 1 / hz;
  for (let i = 0; i < hz; i++) {
    p.game.time += dt;
    p.update(dt, makePad({ keys: ['KeyW', 'ShiftLeft'] }), DEFAULT_SETTINGS);
  }
  const x0 = p.body.x, z0 = p.body.z;
  p.game.time += dt;
  p.update(dt, makePad({ keys: ['KeyW', 'ShiftLeft'], hits: ['Space'] }), DEFAULT_SETTINGS);
  let lastAirVx = 0, lastAirVz = 0;
  while (!p.body.onGround) {
    lastAirVx = p.body.vx;
    lastAirVz = p.body.vz;
    p.game.time += dt;
    p.update(dt, makePad({ keys: ['KeyD'] }), DEFAULT_SETTINGS);
  }
  return {
    forward: z0 - p.body.z,
    sideways: p.body.x - x0,
    finalLatSpeed: lastAirVx,
    finalSpeed: Math.hypot(lastAirVx, lastAirVz),
  };
}

test('legacy movement profile (Standard preset) preserves review baseline mid-air steering (9.10 m/s, ~1.99 m sideways)', () => {
  const r60 = sprintJumpHoldRight('standard', 60);
  assert.ok(Math.abs(r60.forward - 5.193) < 0.02, `Standard forward ${r60.forward}`);
  assert.ok(Math.abs(r60.sideways - 1.986) < 0.02, `Standard sideways ${r60.sideways}`);
  assert.ok(Math.abs(r60.finalSpeed - 9.097) < 0.02, `Standard finalSpeed ${r60.finalSpeed}`);
});

import { airAccelNatural } from '../src/move_natural.js';

test('Realistic limits mid-air steering to 1.25 m/s lateral speed and ~0.53 m (0.583 m on 683 ms arc)', () => {
  const r60 = sprintJumpHoldRight('realistic', 60);
  // With Item 10 (6.24 m/s jumpVel -> 640 ms flight), sideways displacement is ~0.53 m
  assert.ok(r60.sideways > 0.48 && r60.sideways < 0.58, `Realistic sideways ${r60.sideways}`);
  assert.ok(Math.abs(r60.finalLatSpeed - 1.25) < 0.02, `Realistic latSpeed ${r60.finalLatSpeed}`);
  assert.ok(Math.abs(r60.finalSpeed - 7.702) < 0.03, `Realistic finalSpeed ${r60.finalSpeed}`);

  // Direct 683 ms arc check (40 airborne steering frames after takeoff) matching the review's Item 9 standalone probe
  const body = { vx: 0, vz: -7.6 }, steer = { x: 0, z: 0 };
  let sx = 0;
  for (let i = 0; i < 40; i++) {
    airAccelNatural(body, steer, 1, 0, 1 / 60);
    sx += body.vx / 60;
  }
  assert.ok(Math.abs(sx - 0.583) < 0.01, `683 ms standalone sideways ${sx}`);

  // Holding backward after sprint jump has bounded correction (budget 1.6 m/s)
  const p = makeGroundedPlayer('realistic', 60);
  const dt = 1 / 60;
  for (let i = 0; i < 60; i++) {
    p.game.time += dt;
    p.update(dt, makePad({ keys: ['KeyW', 'ShiftLeft'] }), DEFAULT_SETTINGS);
  }
  p.game.time += dt;
  p.update(dt, makePad({ keys: ['KeyW', 'ShiftLeft'], hits: ['Space'] }), DEFAULT_SETTINGS);
  const takeoffVz = p.body.vz;
  let minVz = takeoffVz;
  while (!p.body.onGround) {
    p.game.time += dt;
    p.update(dt, makePad({ keys: ['KeyS'] }), DEFAULT_SETTINGS);
    if (!p.body.onGround && p.body.vz > minVz) minVz = p.body.vz;
  }
  const deltaV = minVz - takeoffVz;
  assert.ok(deltaV <= 1.601 && deltaV >= 1.5, `bounded backward correction ${deltaV}`);
});

test('Realistic preserves grapple rope impulse and limits bot airborne steering', () => {
  const p = makeGroundedPlayer('realistic', 60);
  const dt = 1 / 60;
  p.game.specials = {
    prePlayer() {},
    pull() {},
    afterVault() {},
    applyRope(pl) {
      if (pl._injectRope) { pl.body.vx += 8; pl.body.vy = 4; pl.body.onGround = false; pl._injectRope = false; }
    },
  };
  p._injectRope = true;
  p.game.time += dt;
  p.update(dt, makePad(), DEFAULT_SETTINGS);
  assert.ok(p.body.vx >= 7.9, `grapple impulse preserved: vx=${p.body.vx}`);

  // Realistic bot airborne steering is constrained too
  const gBot = makeWorld([floor], 'realistic');
  const bot = {
    id: 100, game: gBot,
    body: { x: 0, y: 2, z: 0, vx: 0, vy: 0, vz: -7.6, r: PLAYER.radius, h: PLAYER.height, onGround: false, stair: null, support: null, gradeX: 0, gradeZ: 0 },
    yaw: 0, pitch: 0, alive: true, diff: { ...{ label: 'ELITE', strafe: 0, bracePace: 1, openingBrace: 0 }, simple: true },
    crouching: false, crouchT: 0, crouchEase: null, sliding: false, slide: 0, lean: 0,
    hurtSlow: 0, shrinkBody: 1, escapeUntil: 0, switchCd: 1, current: 'ar',
    weapons: { ar: { def: { moveMul: 1 }, reloading: false, ammo: 30, cooldown: 0 } },
    senses: { visible: false, hurtT: 0, passT: 0, suppression: 0, mem: { valid: false } },
    brain: { goal: 'patrol', crouch: false, speed: PLAYER.walk, coverNode: null, dest: null, relocating: false, ctx: { underFire: false } },
    gun: { react: 0, settleT: 0, burstLeft: 0, burstShot: 0 },
    path: [{ x: 10, z: 0, h: 0 }], pi: 0, vaultState: null, vaultReadyAt: 0,
  };
  initBotSlide(bot); resetBotSlide(bot);
  for (let i = 0; i < 20; i++) {
    gBot.time += dt;
    moveBot(bot, dt);
  }
  assert.ok(bot.body.vx <= 1.26, `bot airborne lateral speed limited: ${bot.body.vx}`);
});
