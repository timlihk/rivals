// Tests for Package B Item 5: directional locomotion weight transfer in FpBody shoulders and elbows.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import './helpers/bot_sim.mjs';

const { FpBody } = await import('../src/viewmodel_body.js');
const { FP_BODY, FP_WEIGHT } = await import('../src/viewmodel_config.js');
const { AimPicture } = await import('../src/aim_picture.js');
const { createPinGame } = await import('./helpers/move_b_pin.mjs');
const { createInputHarness } = await import('./helpers/movement_replay.mjs');

const DEG = Math.PI / 180;

async function loadWeightMod() {
  return import('../src/viewmodel_weight.js');
}

function runWeightSeq(hz, frames, stepFn) {
  return loadWeightMod().then(({ createWeightTransfer, stepWeightTransfer }) => {
    const dt = 1 / hz;
    const state = createWeightTransfer();
    const out = { x: 0, y: 0, z: 0, twist: 0, pitch: 0, elbowIn: 0 };
    const mp = {
      grounded: true, blocked: false, sliding: false, vaulting: false,
      forward: 0, lateral: 0, speed: 0, accelForward: 0, accelLateral: 0,
    };
    const opts = { ads: 0, crouch: 0, scale: 1, stepPulseId: 0, stepPulseFoot: 0, stepPulseStrength: 0 };
    const rows = [];
    for (let i = 0; i < frames; i++) {
      if (stepFn) stepFn(i, dt, mp, opts);
      const ret = stepWeightTransfer(state, mp, opts, dt, out);
      assert.equal(ret, out, 'returns preallocated output object');
      rows.push({ ...out });
    }
    return { state, out, rows };
  });
}

test('Item 5 forward acceleration trails shoulder <= 4 mm and braking shifts forward <= 5 mm', async () => {
  const accel = await runWeightSeq(60, 25, (i, dt, mp) => {
    mp.forward = Math.min(5, (i + 1) * 0.4);
    mp.speed = Math.abs(mp.forward);
    mp.accelForward = 24;
  });
  const peakTrail = Math.max(...accel.rows.map((r) => r.z));
  assert.ok(peakTrail > 0.001 && peakTrail <= 0.004 + 1e-6, `forward accel trail ${peakTrail}`);

  const brake = await runWeightSeq(60, 25, (i, dt, mp) => {
    mp.forward = Math.max(0, 5 - i * 0.35);
    mp.speed = mp.forward;
    mp.accelForward = mp.forward > 0 ? -22 : 0;
  });
  const minZ = Math.min(...brake.rows.map((r) => r.z));
  assert.ok(minZ < -0.001 && minZ >= -0.005 - 1e-6, `braking forward shift ${minZ}`);
});

test('Item 5 lateral acceleration shifts opposite shoulder <= 4 mm and hard reversal twists torso 0.4-0.7 deg', async () => {
  const lat = await runWeightSeq(60, 25, (i, dt, mp) => {
    mp.lateral = 3;
    mp.speed = 3;
    mp.accelLateral = 24;
  });
  const minX = Math.min(...lat.rows.map((r) => r.x));
  assert.ok(minX < -0.001 && minX >= -0.004 - 1e-6, `opposite lateral shift ${minX}`);

  const rev = await runWeightSeq(60, 35, (i, dt, mp) => {
    if (i < 10) {
      mp.lateral = 4.5; mp.speed = 4.5; mp.accelLateral = 0;
    } else {
      mp.lateral = Math.max(-4.5, 4.5 - (i - 9) * 0.6);
      mp.speed = Math.abs(mp.lateral);
      mp.accelLateral = -36;
    }
  });
  const peakTwistDeg = Math.max(...rev.rows.map((r) => Math.abs(r.twist) / DEG));
  assert.ok(peakTwistDeg >= 0.4 && peakTwistDeg <= 0.7 + 1e-3, `hard reversal torso twist ${peakTwistDeg.toFixed(3)} deg`);
});

test('Item 5 backwards movement raises guarded posture and crouch transition settles elbows inward <= 3 mm', async () => {
  const back = await runWeightSeq(60, 30, (i, dt, mp) => {
    mp.forward = -5; mp.speed = 5;
  });
  const lastBack = back.rows[back.rows.length - 1];
  assert.ok(lastBack.y > 0.001 && lastBack.y <= 0.004, `back rise ${lastBack.y}`);
  assert.ok(lastBack.z > 0.0005, `back guard pull ${lastBack.z}`);
  assert.ok(lastBack.pitch < 0, `back upright pitch ${lastBack.pitch}`);

  const crouch = await runWeightSeq(60, 30, (i, dt, mp, opts) => {
    opts.crouch = Math.min(1, (i + 1) / 12);
  });
  const peakElbow = Math.max(...crouch.rows.map((r) => r.elbowIn));
  assert.ok(peakElbow > 0.001 && peakElbow <= 0.003 + 1e-6, `crouch elbow inward ${peakElbow}`);
});

test('Item 5 refresh-rate consistency across 30/60/120 Hz and full ADS fade-to-zero', async () => {
  const sampleAt = async (hz) => {
    const r = await runWeightSeq(hz, Math.round(0.20 * hz), (i, dt, mp) => {
      mp.forward = 3; mp.speed = 3; mp.accelForward = 24; mp.accelLateral = 16;
    });
    return r.rows[r.rows.length - 1];
  };
  const r30 = await sampleAt(30);
  const r60 = await sampleAt(60);
  const r120 = await sampleAt(120);
  assert.ok(Math.abs(r30.z - r60.z) < 1e-9, `30/60 z mismatch ${r30.z} vs ${r60.z}`);
  assert.ok(Math.abs(r120.z - r60.z) < 1e-9, `120/60 z mismatch ${r120.z} vs ${r60.z}`);

  const ads = await runWeightSeq(60, 20, (i, dt, mp, opts) => {
    opts.ads = 1;
    mp.forward = -5; mp.speed = 5; mp.accelForward = 24; mp.accelLateral = -36;
  });
  const lastAds = ads.rows[ads.rows.length - 1];
  assert.deepEqual(lastAds, { x: 0, y: 0, z: 0, twist: 0, pitch: 0, elbowIn: 0 });
});

test('Item 5 FpBody._placeRoot applies moveWeight without altering weapon holder, muzzleWorld, or camera pitch', () => {
  assert.ok(FP_WEIGHT && FP_WEIGHT.tau >= 0.06 && FP_WEIGHT.tau <= 0.09);
  const body = Object.create(FpBody.prototype);
  body.root = new THREE.Group();
  body.neck0 = new THREE.Vector3(0, 0.3, 0);

  for (const id of ['ar', 'revolver', 'shotgun', 'minigun', 'knife']) {
    const cfg = { ...FP_BODY.base, ...(FP_BODY.weapons[id] || {}) };
    const m = {
      holder: new THREE.Group(),
      hip: [0.11, -0.118, -0.25],
      sightY: 0.08,
      adsZ: -0.19,
    };
    m.holder.position.set(0.11, -0.118, -0.25);
    body.setMoveWeight?.(null);
    body._placeRoot(m, cfg, 0, null);
    const baseNeck = body.neck0.clone().applyQuaternion(body.root.quaternion).add(body.root.position);
    const baseQuat = body.root.quaternion.clone();

    const mw = { x: -0.003, y: 0.002, z: 0.004, twist: 0.01, pitch: -0.02, elbowIn: 0.002 };
    body.setMoveWeight?.(mw);
    body._placeRoot(m, cfg, 0, null);
    const nextNeck = body.neck0.clone().applyQuaternion(body.root.quaternion).add(body.root.position);
    assert.ok(Math.abs((nextNeck.x - baseNeck.x) - (-0.003)) < 1e-6, `${id}: x shift`);
    assert.ok(Math.abs((nextNeck.y - baseNeck.y) - 0.002) < 1e-6, `${id}: y shift`);
    assert.ok(Math.abs((nextNeck.z - baseNeck.z) - 0.004) < 1e-6, `${id}: z shift`);
    assert.ok(body.root.quaternion.angleTo(baseQuat) > 0.01, `${id}: torso twist/pitch applied`);
    assert.deepEqual(m.holder.position.toArray(), [0.11, -0.118, -0.25], `${id}: holder unchanged`);
  }

  // Camera pitch remains untouched by Item 5 during active acceleration/braking
  const h = createInputHarness({ touch: false });
  const pic = Object.create(AimPicture.prototype);
  pic.frame = {};
  try {
    const { g, player } = createPinGame({});
    g.settings = { fov: 80, sens: 1, adsSens: 1, invertY: false, autoLean: false, autoVault: false };
    player.reset(0, 0, 0, 0);
    for (let i = 0; i < 20; i++) {
      if (i < 10) h.keyDown('KeyW'); else { h.keyUp('KeyW'); h.keyDown('KeyS'); }
      g.time += 1 / 60;
      player.update(1 / 60, h.input, g.settings);
      player.applyCamera(g.camera, g.settings, g.time);
      const rawPitch = g.camera.rotation.x;
      pic.applyCamera(g, 1 / 60);
      assert.equal(g.camera.rotation.x, rawPitch, 'no additional camera pitch');
      pic.restoreCamera(g);
      h.input.endFrame();
    }
  } finally {
    h.restore();
  }
});
