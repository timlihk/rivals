import test from 'node:test';
import assert from 'node:assert/strict';
import { Player } from '../src/player.js';
import { Physics } from '../src/physics.js';
import { PLAYER } from '../src/config.js';
import { SLIDE } from '../src/config_move.js';
import { stairFlight } from '../src/stair_motion.js';
import { wantSlide } from '../src/bot_slide.js';
import { simulate } from '../src/slide_math.js';
import { makeWorld, makePad, DEFAULT_SETTINGS } from './helpers/move_trace.mjs';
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

function cornerApproach(rules, hz, startX = -0.364, startZ = -0.360, keys = ['KeyS', 'KeyD']) {
  const obs = { minX: 0, maxX: 4, minY: 0, maxY: 3, minZ: 0, maxZ: 4 };
  const p = makeGrounded([floor, obs], [startX, 0, startZ], 0, rules, hz);
  const dt = 1 / hz;
  const frames = Math.round(0.5 * hz);
  for (let i = 0; i < frames; i++) {
    p.game.time += dt;
    p.update(dt, makePad({ keys }), DEFAULT_SETTINGS);
  }
  return { x: p.body.x, z: p.body.z };
}

function measureFlatSlide(rules, hz = 60) {
  const p = makeGrounded([floor], [0, 0, 0], 0, rules, hz);
  const dt = 1 / hz;
  for (let i = 0; i < hz; i++) {
    p.game.time += dt;
    p.update(dt, makePad({ keys: ['KeyW', 'ShiftLeft'] }), DEFAULT_SETTINGS);
  }
  const z0 = p.body.z;
  p.game.time += dt;
  p.update(dt, makePad({ keys: ['KeyW', 'ShiftLeft', 'KeyC'], hits: ['KeyC'] }), DEFAULT_SETTINGS);
  const startSpeed = p.slider.s.speed + SLIDE.friction * dt;
  const jumpCarry = startSpeed * SLIDE.jumpKeep;
  let frames = 1;
  while (p.sliding && frames < hz * 3) {
    p.game.time += dt;
    p.update(dt, makePad({ keys: ['KeyW'] }), DEFAULT_SETTINGS);
    frames++;
  }
  return { startSpeed, jumpCarry, time: frames * dt, dist: z0 - p.body.z };
}

test('legacy movement profile (Standard preset) reproduces rate-dependent corner flip and 10.3 m/s / 7.00 m flat slide', () => {
  const c30 = cornerApproach('standard', 30);
  const c60 = cornerApproach('standard', 60);
  const c120 = cornerApproach('standard', 120);
  assert.ok(c30.x > 0.5 && c30.z < -0.33, `30Hz chose X: ${JSON.stringify(c30)}`);
  assert.ok(c60.z > 0.5 && c60.x < -0.33, `60Hz chose Z: ${JSON.stringify(c60)}`);
  assert.ok(c120.x > 0.5 && c120.z < -0.33, `120Hz chose X: ${JSON.stringify(c120)}`);

  const sl = measureFlatSlide('standard', 60);
  assert.ok(Math.abs(sl.startSpeed - 10.3) < 0.05, `Standard slide start ${sl.startSpeed}`);
  assert.ok(Math.abs(sl.dist - 7.00) < 0.25, `Standard slide dist ${sl.dist}`);
});

test('Realistic swept wall contacts resolve corners deterministically across 30/60/120 Hz and rotated quadrants', () => {
  // (-0.364, -0.360): X is 0.024 away, Z is 0.020 away -> hits X-face first and slides +Z at all rates
  for (const hz of [30, 60, 120]) {
    const c = cornerApproach('realistic', hz, -0.364, -0.360, ['KeyS', 'KeyD']);
    assert.ok(c.z > 0.4 && Math.abs(c.x - (-0.341)) < 0.01, `Realistic (-0.364,-0.360) @${hz}: ${JSON.stringify(c)}`);

    // Mirrored (-0.360, -0.364): hits Z-face first and slides +X at all rates
    const m = cornerApproach('realistic', hz, -0.360, -0.364, ['KeyS', 'KeyD']);
    assert.ok(m.x > 0.4 && Math.abs(m.z - (-0.341)) < 0.01, `Realistic mirrored @${hz}: ${JSON.stringify(m)}`);
  }

  // Rotated quadrant: approach (4.364, 4.360) moving (-X, -Z) -> hits X=4 face and slides -Z
  for (const hz of [30, 60, 120]) {
    const r = cornerApproach('realistic', hz, 4.364, 4.360, ['KeyW', 'KeyA']);
    assert.ok(r.z < 3.6 && Math.abs(r.x - 4.341) < 0.01, `Rotated @${hz}: ${JSON.stringify(r)}`);
  }

  // 45 deg wall glance approaches ~3.54 m/s tangential speed (at yaw=0, W+D gives vx=+3.535, vz=-3.535)
  const wall = { minX: -10, maxX: 10, minY: 0, maxY: 3, minZ: -2, maxZ: -1 };
  const pg = makeGrounded([floor, wall], [0, 0, 0], 0, 'realistic', 60);
  for (let i = 0; i < 60; i++) {
    pg.game.time += 1 / 60;
    pg.update(1 / 60, makePad({ keys: ['KeyW', 'KeyD'] }), DEFAULT_SETTINGS);
  }
  assert.ok(Math.abs(pg.body.vx - 3.535) < 0.25 && Math.abs(pg.body.vz) < 1e-6, `45 deg glance vx=${pg.body.vx} vz=${pg.body.vz}`);

  // Narrow doorway (0.80 m wide for 0.68 m player): angled approach into opening glides smoothly through
  const jambL = { minX: -5, maxX: -0.40, minY: 0, maxY: 3, minZ: -2.0, maxZ: -1.5 };
  const jambR = { minX: 0.40, maxX: 5, minY: 0, maxY: 3, minZ: -2.0, maxZ: -1.5 };
  const pd = makeGrounded([floor, jambL, jambR], [0.0, 0, -0.9], -0.2, 'realistic', 60);
  for (let i = 0; i < 60; i++) {
    pd.game.time += 1 / 60;
    pd.update(1 / 60, makePad({ keys: ['KeyW'] }), DEFAULT_SETTINGS);
  }
  assert.ok(pd.body.z < -2.2, `passed through 0.80 m doorway: z=${pd.body.z}`);
});

test('Realistic swept collision preserves 1.05 m ledge clearance (110/110) and stairs', () => {
  const ledge = { minX: 1, maxX: 4, minY: 0, maxY: 1.05, minZ: -3, maxZ: 3 };
  const phys = new Physics([floor, ledge]);
  for (const hz of [30, 60, 120]) {
    const dt = 1 / hz;
    for (const speed of [PLAYER.walk, PLAYER.sprint]) {
      let ok = 0, n = 0;
      for (let s = -1.6; s <= 0.6; s += 0.02) {
        n++;
        const b = { x: s, y: 0, z: 0, vx: speed, vy: 0, vz: 0, r: PLAYER.radius, h: PLAYER.height, onGround: true };
        let jumped = false, landed = false;
        for (let i = 0; i < hz * 2; i++) {
          if (!jumped && b.onGround) { b.vy = 6.24; b.onGround = false; jumped = true; }
          b.vx = speed;
          phys.moveNatural(b, dt, PLAYER.stepHeight, 19.5, 0.22);
          if (b.onGround) { b.vy = Math.max(b.vy, 0); if (b.y > 1.05 - 0.01 && b.x > 1 - PLAYER.radius) landed = true; }
        }
        if (landed) ok++;
      }
      assert.equal(ok, n, `1.05m ledge @${hz}Hz speed=${speed}: ${ok}/${n}`);
    }
  }

  // Stair climb and descent keeps ground contact
  const f = stairFlight(0, 0, 0, 1, 0, 3, 24, 6.4 / 24, 4 / 24);
  const solids = [floor];
  for (let i = 0; i < 24; i++) solids.push({ minX: i * f.going, maxX: (i + 1) * f.going, minY: 0, maxY: (i + 1) * f.rise, minZ: -1.5, maxZ: 1.5, stair: f });
  const ps = makeGrounded(solids, [-0.5, 0, 0], -Math.PI / 2, 'realistic', 60);
  let climbed = 0, lost = 0;
  for (let i = 0; i < 120; i++) {
    ps.game.time += 1 / 60;
    ps.update(1 / 60, makePad({ keys: ['KeyW'] }), DEFAULT_SETTINGS);
    if (ps.body.stair) climbed++;
    if (ps.body.stair && !ps.body.onGround) lost++;
  }
  assert.ok(climbed > 40 && lost === 0, `climbed=${climbed} lost=${lost}`);
});

test('Realistic slide reduces boost to 0.8 m/s (8.4 m/s start, ~4.42 m, ~0.783 s) and updates bot cover distance', () => {
  const sl = measureFlatSlide('realistic', 60);
  assert.ok(Math.abs(sl.startSpeed - 8.4) < 0.05, `Realistic slide start ${sl.startSpeed}`);
  assert.ok(Math.abs(sl.time - 0.783) < 0.03, `Realistic slide time ${sl.time}`);
  assert.ok(Math.abs(sl.dist - 4.42) < 0.25, `Realistic slide dist ${sl.dist}`);
  assert.ok(Math.abs(sl.jumpCarry - 7.56) < 0.06, `Realistic slide jump carry ${sl.jumpCarry}`);

  // Bot slide cover window matches shorter realistic slide (2.8 - 5.5 m)
  const gReal = makeWorld([floor], 'realistic');
  const mkBot = (dist) => ({
    diff: { label: 'ELITE', simple: false }, crouching: false, forceSlide: false, slideCheckT: 0,
    body: { x: 0, y: 0, z: 0, vx: 6.5, vz: 0, onGround: true },
    brain: { goal: 'cover', coverNode: { x: dist, z: 0 } },
    senses: { hurtT: 9.5, suppression: 0 }, game: { ...gReal, time: 10 },
  });
  const orig = Math.random; Math.random = () => 0;
  try {
    assert.equal(wantSlide(mkBot(3.5), 0.016), true, '3.5 m cover eligible in realistic');
    assert.equal(wantSlide(mkBot(7.5), 0.016), false, '7.5 m too far for realistic 4.4 m slide');
  } finally { Math.random = orig; }
});
