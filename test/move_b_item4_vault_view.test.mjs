// Tests for Package B Item 4: continuous clearance-checked first-person vault camera presentation.
import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import { createPinGame, runPinScenario } from './helpers/move_b_pin.mjs';
import { createInputHarness } from './helpers/movement_replay.mjs';
import { useLegacyStandardProfile, useDefaultStandardProfile } from './helpers/standard_profile.mjs';

const { AimPicture } = await import('../src/aim_picture.js');
const { GROUND } = await import('../src/config_move.js');

const FLAT_FLOOR = { minX: -120, minY: -1, minZ: -120, maxX: 120, maxY: 0, maxZ: 120, surface: 'stone' };
const DEFAULT_SETTINGS = { fov: 80, sens: 1, adsSens: 1, invertY: false, autoLean: false, autoVault: false };

function runVaultProbe({ hz = 60, gap = 0.001, height = 1.0, thick = 0.30, yaw = 0, ceilingY = null, abortAt = null, blockLanding = false, seconds = 1.05, settings = DEFAULT_SETTINGS }) {
  const dt = 1 / hz;
  const wallMaxZ = -1.0;
  const wallMinZ = wallMaxZ - thick;
  const boxes = [
    FLAT_FLOOR,
    { minX: -4, maxX: 4, minY: 0, maxY: height, minZ: wallMinZ, maxZ: wallMaxZ, surface: 'stone' },
  ];
  if (ceilingY !== null) {
    boxes.push({ minX: -4, maxX: 4, minY: ceilingY, maxY: ceilingY + 1.0, minZ: -5, maxZ: 2, surface: 'stone' });
  }
  if (blockLanding) {
    boxes.push({ minX: -4, maxX: 4, minY: 0, maxY: 2.5, minZ: wallMinZ - 0.5, maxZ: wallMinZ - 0.1, surface: 'stone' });
  }

  // Rotate spawn & obstacle approach by yaw=0..2pi? Easier: keep wall along -dir from yaw!
  // For arbitrary yaw, forward dir = (-sin(yaw), -cos(yaw)); place wall box aligned or test cardinal/diagonal with wide box.
  const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
  const startDist = 0.34 + gap;
  // For non-zero yaw tests, use a wide/deep axis-aligned platform rotated? No, Physics uses AABBs; for cardinal yaws (0, PI/2, PI, -PI/2) rotate wall; for 45 deg approach, approach corner-free wide wall.
  let usedBoxes = boxes;
  let spawn = [0, 0, wallMaxZ + startDist, yaw];
  if (yaw !== 0 && Math.abs(Math.abs(yaw) - Math.PI / 2) < 1e-6) {
    const sgn = Math.sign(yaw); // +PI/2 looks -X; -PI/2 looks +X
    usedBoxes = [FLAT_FLOOR, { minX: sgn > 0 ? -1.0 - thick : 1.0, maxX: sgn > 0 ? -1.0 : 1.0 + thick, minY: 0, maxY: height, minZ: -4, maxZ: 4, surface: 'stone' }];
    spawn = [sgn > 0 ? -1.0 + startDist : 1.0 - startDist, 0, 0, yaw];
  } else if (yaw !== 0 && Math.abs(Math.abs(yaw) - Math.PI) < 1e-6) {
    usedBoxes = [FLAT_FLOOR, { minX: -4, maxX: 4, minY: 0, maxY: height, minZ: 1.0, maxZ: 1.0 + thick, surface: 'stone' }];
    spawn = [0, 0, 1.0 - startDist, yaw];
  } else if (yaw !== 0) {
    // Oblique approach into the -Z wall
    spawn = [0, 0, wallMaxZ + 0.50, yaw];
  }

  const h = createInputHarness({ touch: false });
  const pic = Object.create(AimPicture.prototype);
  pic.frame = {};
  try {
    const { g, player, ars } = createPinGame({ boxes: usedBoxes });
    g.settings = settings;
    ars.picture = pic;
    player.reset(spawn[0], spawn[1], spawn[2], spawn[3]);
    for (let i = 0; i < Math.ceil(hz * 0.2); i++) {
      g.time += dt;
      player.update(dt, h.input, settings);
      h.input.endFrame();
    }
    const frames = Math.round(seconds * hz);
    const rows = [];
    const hit = {};
    for (let i = 0; i < frames; i++) {
      h.advanceMs(dt * 1000);
      if (i === 1) { h.keyDown('KeyW'); h.keyDown('Space'); }
      if (i === 3) h.keyUp('Space');
      if (abortAt !== null && i === abortAt) h.keyDown('KeyC');
      if (abortAt !== null && i === abortAt + 2) h.keyUp('KeyC');
      g.time += dt;
      player.update(dt, h.input, settings);
      player.applyCamera(g.camera, settings, g.time);
      ars.applyFeel(g.camera);
      const gx = g.camera.position.x, gy = g.camera.position.y, gz = g.camera.position.z;
      const on = typeof pic.applyCamera === 'function' ? !!pic.applyCamera(g, dt) : false;
      const vx = g.camera.position.x, vy = g.camera.position.y, vz = g.camera.position.z;

      // Clearance & near-plane penetration check
      const clear = GROUND.eyeClear;
      const boxOk = g.physics.boxFree(vx, vy - clear, vz, clear, clear * 2);
      const dx = vx - gx, dy = vy - gy, dz = vz - gz;
      const dist = Math.hypot(dx, dy, dz);
      const losBlocked = dist > 1e-4 && g.physics.raycast(gx, gy, gz, dx / dist, dy / dist, dz / dist, dist, hit) && hit.t < dist - 1e-3;

      rows.push({
        i, t: i * dt,
        vaultActive: player.vaulter.active,
        phase: player.vaultPhase,
        viewActive: pic.camPres ? pic.camPres.vaultView.active : false,
        viewBlendT: pic.camPres ? pic.camPres.vaultView.blendT : 0,
        gx, gy, gz, vx, vy, vz,
        boxOk, losBlocked,
      });
      if (on && typeof pic.restoreCamera === 'function') pic.restoreCamera(g);
      h.input.endFrame();
    }
    return rows;
  } finally {
    h.restore();
  }
}

function maxVertStep(rows) {
  let maxDy = 0;
  for (let i = 1; i < rows.length; i++) {
    maxDy = Math.max(maxDy, Math.abs(rows[i].vy - rows[i - 1].vy));
  }
  return maxDy;
}

test('Item 4 reproduction & fix: 1m vault at 1mm, 3cm, 30cm gaps has smooth camera rise across 30/60/120 Hz', () => {
  const limits = { 30: 0.13, 60: 0.065, 120: 0.035 };
  for (const gap of [0.001, 0.03, 0.30]) {
    for (const hz of [30, 60, 120]) {
      const rows = runVaultProbe({ hz, gap, height: 1.0, thick: 0.30 });
      assert.ok(rows.some((r) => r.vaultActive), `vault should activate for gap=${gap} hz=${hz}`);
      const maxDy = maxVertStep(rows);
      assert.ok(maxDy <= limits[hz], `gap=${gap} @ ${hz}Hz max |dY| = ${(maxDy * 100).toFixed(2)} cm > ${(limits[hz] * 100).toFixed(1)} cm`);
      assert.ok(rows.every((r) => r.boxOk && !r.losBlocked), `gap=${gap} @ ${hz}Hz penetrated geometry`);
      const last = rows[rows.length - 1];
      assert.equal(last.vaultActive, false);
      assert.equal(last.viewActive, false);
      assert.equal(last.viewBlendT, 0);
    }
  }
  const fullRows = runVaultProbe({ hz: 60, gap: 0.001, height: 1.0, thick: 0.30, settings: { ...DEFAULT_SETTINGS, cameraMotion: 'full' } });
  const lastFull = fullRows[fullRows.length - 1];
  assert.ok(Math.abs(lastFull.vy - lastFull.gy) < 1e-6, `vault must return to exact gameplay eye (${lastFull.vy} vs ${lastFull.gy})`);
});

test('Item 4 sweep: initial gaps 0..54cm, heights 0.5..2.05m (vault + mantle), multiple approach angles', () => {
  for (const gap of [0, 0.005, 0.05, 0.25, 0.50]) {
    const rows = runVaultProbe({ hz: 60, gap, height: 0.9, thick: 0.30, seconds: 1.1 });
    assert.ok(rows.some((r) => r.vaultActive), `gap=${gap} should trigger vault`);
    assert.ok(maxVertStep(rows) <= 0.075, `gap=${gap} max |dY| too high`);
    assert.ok(rows.every((r) => r.boxOk && !r.losBlocked), `gap=${gap} geometry clip`);
  }
  for (const height of [0.55, 0.8, 1.15, 1.4, 1.8, 2.05]) {
    const rows = runVaultProbe({ hz: 60, gap: 0.001, height, thick: height > 1.2 ? 1.5 : 0.30, seconds: 1.3 });
    assert.ok(rows.some((r) => r.vaultActive), `height=${height} did not trigger`);
    const lim = height > 1.2 ? 0.11 : 0.075;
    assert.ok(maxVertStep(rows) <= lim, `height=${height} max |dY| = ${(maxVertStep(rows) * 100).toFixed(2)} cm`);
    assert.ok(rows.every((r) => r.boxOk && !r.losBlocked), `height=${height} geometry clip`);
  }
  for (const yaw of [0, Math.PI / 2, -Math.PI / 2, Math.PI, Math.PI / 6, -Math.PI / 6]) {
    const rows = runVaultProbe({ hz: 60, gap: 0.01, height: 1.0, thick: 0.30, yaw });
    assert.ok(rows.some((r) => r.vaultActive), `yaw=${yaw} should trigger vault`);
    assert.ok(maxVertStep(rows) <= 0.075, `yaw=${yaw} max |dY| too high`);
    assert.ok(rows.every((r) => r.boxOk && !r.losBlocked), `yaw=${yaw} geometry clip`);
  }
});

// Low ceilings, an aborted vault and a blocked landing; returns the last row of the aborted run.
function lowCeilingAbortBlocked() {
  for (const ceilingY of [2.25, 2.40, 2.65]) {
    const rows = runVaultProbe({ hz: 60, gap: 0.001, height: 0.85, thick: 0.30, ceilingY, seconds: 1.0 });
    assert.ok(rows.every((r) => r.boxOk && !r.losBlocked), `ceiling=${ceilingY} near-plane clip`);
  }
  // Abort mid-vault before commitPhase
  const aborted = runVaultProbe({ hz: 60, gap: 0.001, height: 1.0, thick: 0.30, abortAt: 5, seconds: 1.05 });
  // At the abort frame (i=5) and the next few blend frames, no snap occurs (<= 7 cm/frame at 60 Hz)
  for (let i = 4; i <= 15; i++) {
    assert.ok(Math.abs(aborted[i].vy - aborted[i - 1].vy) <= 0.075, `abort blend frame ${i} jumped ${((aborted[i].vy - aborted[i - 1].vy) * 100).toFixed(2)} cm`);
  }
  assert.ok(aborted.every((r) => r.boxOk && !r.losBlocked), 'abort geometry clip');

  // Blocked landing refuses vault cleanly (ordinary jump, zero clip)
  const blocked = runVaultProbe({ hz: 60, gap: 0.01, height: 1.0, thick: 0.30, blockLanding: true, seconds: 0.8 });
  assert.ok(blocked.every((r) => !r.vaultActive && r.boxOk && !r.losBlocked), 'blocked landing stays clear');
  return aborted[aborted.length - 1];
}

describe('Item 4 edge cases under the legacy movement profile', () => {
  useLegacyStandardProfile();
  test('legacy movement profile: Item 4 low ceilings & blocked/abort edge cases maintain clearance and smooth blend-back', () => {
    const lastAbort = lowCeilingAbortBlocked();
    assert.equal(lastAbort.viewBlendT, 0);
    assert.ok(Math.abs(lastAbort.vy - lastAbort.gy) < 0.002, 'abort settles back to gameplay eye');
  });
});

describe('Item 4 edge cases on the default (natural) Standard profile', () => {
  useDefaultStandardProfile();
  test('Item 4 low ceilings & blocked/abort edge cases maintain clearance and the vault view hands back', () => {
    const lastAbort = lowCeilingAbortBlocked();
    assert.equal(lastAbort.viewBlendT, 0);
    assert.equal(lastAbort.viewActive, false);
    // W stays held after the abort, so the drawn eye still carries the walking presentation once the vault view
    // is done (legacy: 0.07 cm at 1.05 s but 1.2 cm at 2 s). Here: within 1 cm (measured 0.6 cm, same as Realistic).
    assert.ok(Math.abs(lastAbort.vy - lastAbort.gy) < 0.01, `abort settles back near the gameplay eye: ${lastAbort.vy - lastAbort.gy}`);
  });
});

test('Item 4 Tier P isolation: vault_1mm gameplay body, vaultPhase, moveCode, muzzle and network state remain bit-identical', () => {
  const pic = Object.create(AimPicture.prototype);
  pic.frame = {};
  const hook = {
    beforeDraw(g, dt) { return typeof pic.applyCamera === 'function' ? !!pic.applyCamera(g, dt) : false; },
    afterDraw(g, active) { if (active && typeof pic.restoreCamera === 'function') pic.restoreCamera(g); },
  };
  const boxes = [FLAT_FLOOR, { minX: -2, maxX: 2, minY: 0, maxY: 1.0, minZ: -1.3, maxZ: -1.0, surface: 'stone' }];
  const cfg = {
    hz: 60, boxes, spawn: [0, 0, -1.0 + 0.34 + 0.001, 0], frames: 60,
    stepFn({ frame, h }) { if (frame === 0) { h.keyDown('KeyW'); h.keyDown('Space'); } if (frame === 2) h.keyUp('Space'); },
  };
  const off = runPinScenario(cfg);
  const on = runPinScenario({ ...cfg, drawHook: hook });
  assert.deepEqual(on.trace, off.trace);
});
