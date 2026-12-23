import test from 'node:test';
import assert from 'node:assert/strict';
import { Player } from '../src/player.js';
import { Physics } from '../src/physics.js';
import { PLAYER } from '../src/config.js';
import { makeWorld, makePad, DEFAULT_SETTINGS } from './helpers/move_trace.mjs';
import { useLegacyStandardProfile } from './helpers/standard_profile.mjs';

// Pins the legacy movement profile (Standard played it until 2026-12-13); Realistic is unaffected.
useLegacyStandardProfile();

const floor = { minX: -80, maxX: 80, minY: -2, maxY: 0, minZ: -80, maxZ: 80 };

function makeGrounded(solids, start, rules, hz = 60) {
  const g = makeWorld(solids, rules);
  const p = new Player(g);
  g.player = p;
  p.reset(start[0], start[1], start[2], -Math.PI / 2);
  const dt = 1 / hz;
  p.game.time += dt;
  p.update(dt, makePad(), DEFAULT_SETTINGS);
  return p;
}

function measureJumpArc(rules, hz, sprint = false) {
  const p = makeGrounded([floor], [0, 0, 0], rules, hz);
  const dt = 1 / hz;
  const runKeys = sprint ? ['KeyD', 'ShiftLeft'] : ['KeyD'];
  // Wait: yaw = -PI/2 means KeyW moves along +x!
  const fwdKeys = sprint ? ['KeyW', 'ShiftLeft'] : ['KeyW'];
  for (let i = 0; i < hz; i++) {
    p.game.time += dt;
    p.update(dt, makePad({ keys: fwdKeys }), DEFAULT_SETTINGS);
  }
  const x0 = p.body.x;
  let apex = 0;
  let frames = 0;
  p.game.time += dt;
  p.update(dt, makePad({ keys: fwdKeys, hits: ['Space'] }), DEFAULT_SETTINGS);
  frames++;
  apex = Math.max(apex, p.body.y);
  while (!p.body.onGround && frames < hz * 3) {
    p.game.time += dt;
    p.update(dt, makePad({ keys: fwdKeys }), DEFAULT_SETTINGS);
    frames++;
    apex = Math.max(apex, p.body.y);
  }
  return { apex, airtimeMs: frames * dt * 1000, range: p.body.x - x0, landSpeed: p.body.landSpeed };
}

function measureDrop25(rules, hz) {
  const solids = [floor, { minX: -10, maxX: 1.5, minY: 0, maxY: 0.25, minZ: -5, maxZ: 5 }];
  const p = makeGrounded(solids, [-2, 0.25, 0], rules, hz);
  const dt = 1 / hz;
  for (let i = 0; i < hz; i++) {
    p.game.time += dt;
    p.update(dt, makePad({ keys: ['KeyW'] }), DEFAULT_SETTINGS);
    if (p.body.x > 0.5) break;
  }
  p.game.time += dt;
  p.update(dt, makePad({ keys: ['KeyW'], hits: ['Space'] }), DEFAULT_SETTINGS);
  let impact = 0;
  let speedAfter = 0;
  let landSlow = 0;
  for (let i = 0; i < hz * 2; i++) {
    p.game.time += dt;
    p.update(dt, makePad({ keys: ['KeyW'] }), DEFAULT_SETTINGS);
    if (p.body.landSpeed > 0) {
      impact = p.body.landSpeed;
      speedAfter = p.body.vx;
      landSlow = p.landSlow;
      break;
    }
  }
  return { impact, speedAfter, landSlow };
}

test('legacy movement profile (Standard preset) reproduces 8.16 cm jump apex spread and 25 cm drop landing discontinuity', () => {
  const a30 = measureJumpArc('standard', 30);
  const a60 = measureJumpArc('standard', 60);
  const a120 = measureJumpArc('standard', 120);
  assert.ok(Math.abs(a30.apex - 1.042) < 0.01, `30Hz apex ${a30.apex}`);
  assert.ok(Math.abs(a60.apex - 1.096) < 0.01, `60Hz apex ${a60.apex}`);
  assert.ok(Math.abs(a120.apex - 1.123) < 0.01, `120Hz apex ${a120.apex}`);
  assert.ok((a120.apex - a30.apex) > 0.075);

  const d30 = measureDrop25('standard', 30);
  const d60 = measureDrop25('standard', 60);
  assert.ok(d30.impact < 7.0 && d30.speedAfter > 4.9 && d30.landSlow === 0, `30Hz no penalty: ${JSON.stringify(d30)}`);
  assert.ok(d60.impact > 7.2 && Math.abs(d60.speedAfter - 2.5) < 0.05 && d60.landSlow > 0.2, `60Hz halved: ${JSON.stringify(d60)}`);
});

test('Realistic jump integration is consistent across 30/60/120 Hz and mixed dt (~0.998 m apex)', () => {
  const a30 = measureJumpArc('realistic', 30, false);
  const a60 = measureJumpArc('realistic', 60, false);
  const a120 = measureJumpArc('realistic', 120, false);
  for (const [hz, r] of [[30, a30], [60, a60], [120, a120]]) {
    assert.ok(Math.abs(r.apex - 0.998) < 0.015, `Realistic @${hz} apex ${r.apex}`);
    assert.ok(Math.abs(r.airtimeMs - 640) < 35, `Realistic @${hz} airtime ${r.airtimeMs}`);
  }
  assert.ok(Math.max(a30.apex, a60.apex, a120.apex) - Math.min(a30.apex, a60.apex, a120.apex) < 0.008,
    `apex spread ${a30.apex} / ${a60.apex} / ${a120.apex}`);

  // Mixed dt sequence (1/30, 1/60, 1/120, 1/45, ...)
  const dts = [1 / 30, 1 / 60, 1 / 120, 1 / 45, 1 / 60, 1 / 30, 1 / 120, 1 / 60];
  const pm = makeGrounded([floor], [0, 0, 0], 'realistic', 60);
  pm.game.time += 1 / 60;
  pm.update(1 / 60, makePad({ hits: ['Space'] }), DEFAULT_SETTINGS);
  let mixApex = pm.body.y;
  for (let i = 0; i < 60 && !pm.body.onGround; i++) {
    const dt = dts[i % dts.length];
    pm.game.time += dt;
    pm.update(dt, makePad(), DEFAULT_SETTINGS);
    mixApex = Math.max(mixApex, pm.body.y);
  }
  assert.ok(Math.abs(mixApex - 0.998) < 0.01, `mixed dt apex ${mixApex}`);
  assert.ok(Math.abs(a60.range - 3.20) < 0.15, `walk range ${a60.range}`);
  const s60 = measureJumpArc('realistic', 60, true);
  assert.ok(Math.abs(s60.range - 4.86) < 0.2, `sprint range ${s60.range}`);
});

test('Realistic 25 cm drop is consistent across 30/60/120 Hz and landing penalties are graded', () => {
  const d30 = measureDrop25('realistic', 30);
  const d60 = measureDrop25('realistic', 60);
  const d120 = measureDrop25('realistic', 120);
  assert.ok(Math.abs(d30.impact - d60.impact) < 0.08 && Math.abs(d60.impact - d120.impact) < 0.08,
    `impact spread 30=${d30.impact} 60=${d60.impact} 120=${d120.impact}`);
  assert.ok(d30.impact < 7.0 && d60.impact < 7.0 && d120.impact < 7.0,
    `normal 25 cm drop from 0.998 m apex impacts below 7 m/s: ${d60.impact}`);

  // Graded penalty from 7 to 10 m/s using real Player on a drop
  const testImpact = (dropH) => {
    const p = makeGrounded([floor], [0, dropH, 0], 'realistic', 60);
    p.body.onGround = false;
    p.body.vx = 5.0;
    const dt = 1 / 60;
    let info = null;
    for (let i = 0; i < 120; i++) {
      p.game.time += dt;
      p.update(dt, makePad({ keys: ['KeyW'] }), DEFAULT_SETTINGS);
      if (p.body.landSpeed > 0) {
        info = { landSpeed: p.body.landSpeed, vxAfter: p.body.vx, landSlow: p.landSlow, landSlowMul: p.landSlowMul };
        break;
      }
    }
    return info;
  };
  const mild = testImpact(1.45); // sqrt(2*19.5*1.45) = 7.52 m/s
  const med = testImpact(1.85);  // sqrt(2*19.5*1.85) = 8.49 m/s
  const hard = testImpact(2.70); // sqrt(2*19.5*2.70) = 10.26 m/s
  assert.ok(mild && med && hard);
  assert.ok(mild.vxAfter > med.vxAfter && med.vxAfter > hard.vxAfter,
    `graded velocity cut: mild=${mild.vxAfter} med=${med.vxAfter} hard=${hard.vxAfter}`);
  assert.ok(mild.vxAfter > 4.2 && Math.abs(hard.vxAfter - 2.5) < 0.15,
    `mild=${mild.vxAfter} hard=${hard.vxAfter}`);
  assert.ok(mild.landSlow < med.landSlow && med.landSlow < hard.landSlow);
});

test('Realistic 1.05 m navigation ledge clears all 110 start offsets at 30/60/120 Hz and accounts lip impacts', () => {
  const ledge = { minX: 1, maxX: 4, minY: 0, maxY: 1.05, minZ: -3, maxZ: 3 };
  const phys = new Physics([floor, ledge]);
  for (const hz of [30, 60, 120]) {
    const dt = 1 / hz;
    for (const speed of [PLAYER.walk, PLAYER.sprint]) {
      let ok = 0, n = 0, rising = 0;
      for (let s = -1.6; s <= 0.6; s += 0.02) {
        n++;
        const b = { x: s, y: 0, z: 0, vx: speed, vy: 0, vz: 0, r: PLAYER.radius, h: PLAYER.height, onGround: true };
        let jumped = false, landed = false;
        for (let i = 0; i < hz * 2; i++) {
          if (!jumped && b.onGround) { b.vy = 6.24; b.onGround = false; jumped = true; }
          b.vx = speed;
          phys.moveNatural(b, dt, PLAYER.stepHeight, 19.5, 0.22);
          if (b.onGround && b.vy > 1e-9) rising++;
          if (b.onGround) { b.vy = Math.max(b.vy, 0); if (b.y > 1.05 - 0.01 && b.x > 1 - PLAYER.radius) landed = true; }
        }
        if (landed) ok++;
      }
      assert.equal(ok, n, `1.05m ledge @${hz}Hz speed=${speed}: ${ok}/${n}`);
      assert.equal(rising, 0);
    }
  }

  // Fast fall onto a low lip records landSpeed instead of silently clearing vy
  const lip = { minX: 0.5, maxX: 2.5, minY: 0, maxY: 0.2, minZ: -2, maxZ: 2 };
  const pLip = new Physics([floor, lip]);
  const b = { x: 0.14, y: 0.1, z: 0, vx: 4.0, vy: -9.0, vz: 0, r: PLAYER.radius, h: PLAYER.height, onGround: false };
  pLip.moveNatural(b, 1 / 60, PLAYER.stepHeight, 19.5, 0.22);
  assert.equal(b.onGround, true);
  assert.ok(b.landSpeed > 8.5, `lip landing impact recorded: ${b.landSpeed}`);
});
