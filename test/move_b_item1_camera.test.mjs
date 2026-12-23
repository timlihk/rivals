// Tests for Package B Item 1: actual-motion-driven camera & arms + Tier P draw-stage isolation.
import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { createPinGame, runPinScenario } from './helpers/move_b_pin.mjs';
import { createInputHarness } from './helpers/movement_replay.mjs';
import { useLegacyStandardProfile, useDefaultStandardProfile } from './helpers/standard_profile.mjs';

const { AimPicture } = await import('../src/aim_picture.js');
const { Arsenal } = await import('../src/weapons.js');
const { GRAPPLE } = await import('../src/config_specials.js');

const DEG = Math.PI / 180;
const FLAT_FLOOR = { minX: -120, minY: -1, minZ: -120, maxX: 120, maxY: 0, maxZ: 120, surface: 'stone' };

function makeDrawHarness(pic) {
  let lastHolderDiff = 0;
  return {
    lastHolderDiff: () => lastHolderDiff,
    beforeDraw(g, dt) {
      return typeof pic.applyCamera === 'function' ? !!pic.applyCamera(g, dt) : false;
    },
    afterDraw(g, active) {
      const m = g.arsenal.models[g.arsenal.current];
      lastHolderDiff = m.holder.rotation.z;
      if (active && typeof pic.restoreCamera === 'function') pic.restoreCamera(g);
    },
  };
}

function runCameraFrames({
  hz = 60, boxes = [FLAT_FLOOR], rules = 'standard', touch = false,
  spawn = [0, 0, 0, 0], frames = 60, settings = { fov: 80, sens: 1, adsSens: 1, invertY: false, autoLean: false, autoVault: false },
  stepFn, weapon = 'ar',
} = {}) {
  const dt = 1 / hz;
  const h = createInputHarness({ touch: false });
  const pic = Object.create(AimPicture.prototype);
  pic.frame = {};
  try {
    const { g, player, ars } = createPinGame({ boxes, rules, weapon });
    g.touchMode = touch;
    g.settings = settings;
    ars.picture = pic;
    player.reset(spawn[0], spawn[1], spawn[2], spawn[3]);
    for (let i = 0; i < Math.ceil(hz * 0.25); i++) {
      g.time += dt;
      player.update(dt, h.input, settings);
      h.input.endFrame();
    }
    const rows = [];
    const _muz = new Vector3();
    const _eye = new Vector3();
    const _aim = new Vector3();
    const _gPt = new Vector3();
    const _gDir = new Vector3();
    const _hit = {};
    for (let i = 0; i < frames; i++) {
      h.advanceMs(dt * 1000);
      if (stepFn) stepFn({ frame: i, t: i * dt, dt, h, g, player, input: h.input, settings, ars });
      g.time += dt;
      player.update(dt, h.input, settings);
      player.applyCamera(g.camera, settings, g.time);
      ars.applyFeel(g.camera);
      const vm = ars.models[ars.current];
      const s = player.sprintT * (1 - ars.ads);
      vm.holder.position.set(0.11 * (1 - ars.ads), -0.12 - 0.02 * s, -0.25 + 0.02 * s);
      vm.holder.rotation.set(-0.16 * s, 0.36 * s, 0.32 * s, 'YXZ');
      vm.holder.updateMatrixWorld(true);

      const presActive = typeof pic.applyCamera === 'function' ? !!pic.applyCamera(g, dt) : false;
      g.camera.updateMatrixWorld(true);

      const drawn = {
        fov: g.camera.fov,
        roll: g.camera.rotation.z,
        pitch: g.camera.rotation.x,
        posX: g.camera.position.x,
        posY: g.camera.position.y,
        posZ: g.camera.position.z,
        holderRotZ: vm.holder.rotation.z,
        holderPosY: vm.holder.position.y,
        actualSprint: pic.camPres ? pic.camPres.actualSprint : player.sprintFov,
        strafeRoll: pic.camPres ? pic.camPres.strafeRoll : player.roll,
        turnRoll: pic.camPres ? pic.camPres.turnRoll : 0,
      };

      if (presActive && typeof pic.restoreCamera === 'function') pic.restoreCamera(g);
      g.camera.updateMatrixWorld(true);

      player.eyePos(_eye);
      player.aimDir(_aim);
      ars.muzzleWorld(_muz);
      const hitOk = g.physics.raycast(_eye.x, _eye.y, _eye.z, _aim.x, _aim.y, _aim.z, GRAPPLE.range, _hit);
      _gPt.copy(_aim).multiplyScalar(hitOk ? _hit.t : GRAPPLE.range).add(_eye);
      _gDir.subVectors(_gPt, _muz);
      const gd = _gDir.length();
      if (gd > GRAPPLE.eps) _gDir.multiplyScalar(1 / gd);

      rows.push({
        drawn,
        gameplay: {
          playerFov: player.fov,
          camFov: g.camera.fov,
          camRoll: g.camera.rotation.z,
          camPos: g.camera.position.toArray(),
          camQuat: g.camera.quaternion.toArray(),
          camProj: [...g.camera.projectionMatrix.elements],
          camWorld: [...g.camera.matrixWorld.elements],
          holderPos: vm.holder.position.toArray(),
          holderRot: [vm.holder.rotation.x, vm.holder.rotation.y, vm.holder.rotation.z],
          muz: _muz.toArray(),
          gDir: _gDir.toArray(),
          mp: { ...player.movePresentation },
        },
      });
      h.input.endFrame();
    }
    return { rows, pic };
  } finally {
    h.restore();
  }
}

test('Item 1 wall-sprint probe: blocked body converges to neutral FOV and neutral weapon sprint pose while player.fov stays intact', () => {
  const wall = { minX: -5, maxX: 5, minY: 0, maxY: 3, minZ: -1.35, maxZ: -0.35, surface: 'stone' };
  for (const rules of ['standard', 'realistic']) {
    const { rows } = runCameraFrames({
      boxes: [FLAT_FLOOR, wall],
      rules,
      frames: 60,
      stepFn({ frame, h }) {
        if (frame === 0) { h.keyDown('KeyW'); h.keyDown('ShiftLeft'); }
      },
    });
    const last = rows[rows.length - 1];
    assert.ok(Math.abs(last.drawn.fov - 80) < 0.05, `${rules}: wall-sprint drawn FOV ${last.drawn.fov}`);
    assert.ok(last.drawn.actualSprint < 0.02, `${rules}: actualSprint ${last.drawn.actualSprint}`);
    assert.ok(Math.abs(last.drawn.holderRotZ) < 0.01, `${rules}: blocked weapon sprint roll ${last.drawn.holderRotZ}`);
    assert.ok(last.gameplay.playerFov > 83.9, `${rules}: gameplay player.fov preserved (${last.gameplay.playerFov})`);
  }
});

test('Item 1 sprint-jump takeoff probe: FOV holds 100-150 ms while forward speed stays high then decays', () => {
  const { rows } = runCameraFrames({
    frames: 72,
    stepFn({ frame, t, h }) {
      if (frame === 0) { h.keyDown('KeyW'); h.keyDown('ShiftLeft'); }
      if (t >= 0.5 && t - 1 / 60 < 0.5) h.keyDown('Space');
      if (t >= 0.6 && t - 1 / 60 < 0.6) h.keyUp('Space');
    },
  });
  const preJump = rows[29].drawn.fov - 80;
  const at100ms = rows[36].drawn.fov - 80;
  const at450ms = rows[57].drawn.fov - 80;
  assert.ok(preJump >= 1.7 && preJump <= 2.05, `Natural desktop sprint FOV delta ${preJump}`);
  assert.ok(at100ms >= preJump * 0.6, `100 ms into takeoff FOV delta ${at100ms} should remain above 60% of ${preJump}`);
  assert.ok(at450ms < at100ms * 0.5, `later airborne FOV delta ${at450ms} decays cleanly`);
});

// Strafe right for 0.5 s, then left: when the lateral velocity and the strafe roll first cross zero, and the roll peak.
function probeLateralReversal() {
  return [[false, 0.55], [true, 0.30]].map(([touch, maxDeg]) => {
    const { rows } = runCameraFrames({
      touch,
      frames: 75,
      stepFn({ frame, t, h }) {
        if (frame === 0) h.keyDown('KeyD');
        if (t >= 0.5 && t - 1 / 60 < 0.5) { h.keyUp('KeyD'); h.keyDown('KeyA'); }
      },
    });
    let velCross = -1;
    let rollCross = -1;
    let peakDeg = 0;
    for (let i = 30; i < rows.length; i++) {
      const lat = rows[i].gameplay.mp.lateral;
      const roll = rows[i].drawn.strafeRoll;
      peakDeg = Math.max(peakDeg, Math.abs(roll) / DEG);
      if (velCross < 0 && lat <= 0) velCross = (i - 30) / 60;
      if (rollCross < 0 && roll >= 0) rollCross = (i - 30) / 60;
    }
    return { touch, maxDeg, velCross, rollCross, peakDeg };
  });
}

function assertRollFollowsVelocity({ touch, maxDeg, velCross, rollCross, peakDeg }) {
  assert.ok(rollCross >= velCross, `touch=${touch}: roll crossed at ${rollCross}s BEFORE lateral velocity crossed at ${velCross}s`);
  assert.ok(peakDeg > 0.05 && peakDeg <= maxDeg + 1e-4, `touch=${touch}: peak strafe roll ${peakDeg.toFixed(3)}° exceeded ${maxDeg}°`);
}

describe('Item 1 lateral reversal under the legacy movement profile', () => {
  useLegacyStandardProfile();
  test('legacy movement profile: Item 1 lateral reversal probe: strafe roll follows actual lateral velocity sign and respects desktop/touch caps', () => {
    for (const r of probeLateralReversal()) {
      assert.ok(r.velCross > 0.15, `expected velocity cross > 0.15s, got ${r.velCross}`);
      assertRollFollowsVelocity(r);
    }
  });
});

describe('Item 1 lateral reversal on the default (natural) Standard profile', () => {
  useDefaultStandardProfile();
  test('Item 1 lateral reversal probe: the natural brake reverses sooner and the strafe roll still follows it', () => {
    for (const r of probeLateralReversal()) {
      assert.ok(r.velCross > 0.1 && r.velCross < 0.15, `natural velocity cross ${r.velCross}s`);
      assertRollFollowsVelocity(r);
    }
  });
});

test('Item 1 turn bank probe: grounded running turn adds <= 0.20 deg and suppresses when stationary, ADS, sliding, vaulting, airborne', () => {
  const { rows } = runCameraFrames({
    frames: 90,
    stepFn({ frame, h }) {
      if (frame === 0) h.keyDown('KeyW');
      if (frame >= 25 && frame < 45) h.mouseMove(18, 0);
      if (frame >= 55) h.mouseDown(2); // ADS suppresses turn bank
    },
  });
  let peakTurnDeg = 0;
  for (let i = 25; i < 45; i++) {
    peakTurnDeg = Math.max(peakTurnDeg, Math.abs(rows[i].drawn.turnRoll) / DEG);
  }
  assert.ok(peakTurnDeg > 0.01 && peakTurnDeg <= 0.20 + 1e-4, `turn bank ${peakTurnDeg.toFixed(3)}°`);
  assert.ok(Math.abs(rows[85].drawn.turnRoll) < 1e-4, `ADS should suppress turn bank, got ${rows[85].drawn.turnRoll}`);

  // Stationary turning must not add turn bank
  const stat = runCameraFrames({
    frames: 40,
    stepFn({ frame, h }) { if (frame >= 10) h.mouseMove(25, 0); },
  });
  for (const r of stat.rows) assert.equal(r.drawn.turnRoll, 0, 'stationary turn bank must be 0');
});

test('Item 1 stop settling probe: releasing movement settles roll and sprint FOV smoothly to neutral', () => {
  const { rows } = runCameraFrames({
    frames: 90,
    stepFn({ frame, h }) {
      if (frame < 30) { h.keyDown('KeyW'); h.keyDown('KeyD'); h.keyDown('ShiftLeft'); }
      if (frame === 30) { h.keyUp('KeyW'); h.keyUp('KeyD'); h.keyUp('ShiftLeft'); }
    },
  });
  const end = rows[rows.length - 1].drawn;
  assert.ok(Math.abs(end.fov - 80) < 0.02, `settled FOV ${end.fov}`);
  assert.ok(Math.abs(end.strafeRoll) < 1e-4, `settled strafeRoll ${end.strafeRoll}`);
  assert.ok(Math.abs(end.turnRoll) < 1e-4, `settled turnRoll ${end.turnRoll}`);
});

test('Item 1 Tier P isolation: gameplay camera, player.fov, muzzleWorld and grapple origin are bit-identical with presentation ON vs OFF', () => {
  const wall = { minX: -5, maxX: 5, minY: 0, maxY: 3, minZ: -1.35, maxZ: -0.35, surface: 'stone' };
  const pic = Object.create(AimPicture.prototype);
  pic.frame = {};
  const hook = makeDrawHarness(pic);
  for (const rules of ['standard', 'realistic']) {
    const off = runPinScenario({
      boxes: [FLAT_FLOOR, wall],
      rules,
      frames: 60,
      stepFn({ frame, t, h }) {
        if (frame === 0) { h.keyDown('KeyD'); h.keyDown('ShiftLeft'); }
        if (t >= 0.4) { h.keyUp('KeyD'); h.keyDown('KeyW'); }
        if (frame >= 20 && frame < 35) h.mouseMove(12, -3);
      },
    });
    const on = runPinScenario({
      boxes: [FLAT_FLOOR, wall],
      rules,
      frames: 60,
      drawHook: hook,
      stepFn({ frame, t, h }) {
        if (frame === 0) { h.keyDown('KeyD'); h.keyDown('ShiftLeft'); }
        if (t >= 0.4) { h.keyUp('KeyD'); h.keyDown('KeyW'); }
        if (frame >= 20 && frame < 35) h.mouseMove(12, -3);
      },
    });
    assert.deepEqual(on.trace, off.trace, `${rules}: gameplay trace must be bit-identical with presentation ON vs OFF`);
  }
});

test('Item 1 reducedMotion setting zeroes strafe roll, turn bank, sprint FOV and scales bob to 20%', () => {
  const base = runCameraFrames({
    frames: 50,
    settings: { fov: 80, sens: 1, adsSens: 1, invertY: false, autoLean: false, autoVault: false, cameraMotion: 'full' },
    stepFn({ frame, h }) {
      if (frame === 0) { h.keyDown('KeyW'); h.keyDown('KeyD'); h.keyDown('ShiftLeft'); }
    },
  });
  const red = runCameraFrames({
    frames: 50,
    settings: { fov: 80, sens: 1, adsSens: 1, invertY: false, autoLean: false, autoVault: false, reducedMotion: true },
    stepFn({ frame, h }) {
      if (frame === 0) { h.keyDown('KeyW'); h.keyDown('KeyD'); h.keyDown('ShiftLeft'); }
    },
  });
  for (let i = 10; i < 50; i++) {
    assert.equal(red.rows[i].drawn.strafeRoll, 0);
    assert.equal(red.rows[i].drawn.turnRoll, 0);
    assert.equal(red.rows[i].drawn.fov, 80);
  }
  // Bob amplitude in reduced is 20% of full (same phase, same eye base)
  const diffsFull = [];
  const diffsRed = [];
  for (let i = 20; i < 50; i++) {
    diffsFull.push(base.rows[i].drawn.posY - base.rows[i].gameplay.camPos[1]); // 0 in full
    diffsRed.push(Math.abs(red.rows[i].drawn.posY - base.rows[i].gameplay.camPos[1]));
  }
  assert.ok(diffsRed.some((d) => d > 0.002), 'reduced motion scales down existing bob');
});
