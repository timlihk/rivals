// Tests for Review Item 3: refresh-rate independent first-person look sway and shoulder follow-through.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import './helpers/bot_sim.mjs';

const { poseHolder } = await import('../src/viewmodel.js');
const { WeaponState } = await import('../src/weapon_state.js');

function makeStub(id = 'ar') {
  const holder = new THREE.Group();
  const group = new THREE.Group();
  holder.add(group);
  const st = new WeaponState(id);
  const ars = {
    current: id,
    ads: 0,
    swayX: 0,
    swayY: 0,
    kick: 0,
    kickRot: 0,
    kickRoll: 0,
    switchT: 0,
    throwT: 0,
    tl: { name: null, t: 0, dur: 1 },
    feel: null,
    models: {
      [id]: {
        holder,
        group,
        hip: [0.11, -0.118, -0.25],
        hipRot: [0, 0.03, 0],
        sightY: 0.08,
        adsZ: -0.19,
        parts: {},
        arms: {},
      },
    },
    states: { [id]: st },
  };
  const player = {
    alive: true,
    frozen: false,
    pilotLocked: false,
    sprintT: 0,
    slide: 0,
    hipY: 0,
    hipP: 0,
    bobAmt: 0,
    bobPhase: 0,
    body: { vy: 0, onGround: true, stair: null },
    groundView: { y: 0 },
    landDip: 0,
    lean: 0,
  };
  return { ars, player, holder };
}

function runLookProbe(hz, vxPerSec = 600, vyPerSec = 0, seconds = 1.0) {
  const { ars, player, holder } = makeStub('ar');
  const dt = 1 / hz;
  const steps = Math.round(seconds * hz);
  const input = { mdx: vxPerSec * dt, mdy: vyPerSec * dt };
  for (let i = 0; i < steps; i++) poseHolder(ars, dt, input, player);
  return { swayX: ars.swayX, swayY: ars.swayY, posX: holder.position.x, posY: holder.position.y };
}

test('Item 3 probe: steady-state horizontal look sway agrees within 3% across 30, 60, and 120 Hz', () => {
  const r30 = runLookProbe(30, 600, 0, 1.0);
  const r60 = runLookProbe(60, 600, 0, 1.0);
  const r120 = runLookProbe(120, 600, 0, 1.0);

  // At 60 Hz, 600 units/s = 10 units/frame => -0.0045 steady state
  assert.ok(Math.abs(r60.swayX - (-0.0045)) < 1e-4, `60 Hz swayX=${r60.swayX}`);
  const spread = Math.max(
    Math.abs(r30.swayX - r60.swayX),
    Math.abs(r120.swayX - r60.swayX),
    Math.abs(r30.swayX - r120.swayX),
  ) / Math.abs(r60.swayX);
  assert.ok(spread < 0.03, `swayX diverged by ${(spread * 100).toFixed(1)}% across 30/60/120 Hz: 30=${r30.swayX}, 60=${r60.swayX}, 120=${r120.swayX}`);
});

test('Item 3: vertical look sway agrees within 3% across 30, 60, and 120 Hz and settles on release', () => {
  const r30 = runLookProbe(30, 0, 480, 1.0);
  const r60 = runLookProbe(60, 0, 480, 1.0);
  const r120 = runLookProbe(120, 0, 480, 1.0);
  const spread = Math.max(Math.abs(r30.swayY - r60.swayY), Math.abs(r120.swayY - r60.swayY)) / Math.abs(r60.swayY);
  assert.ok(spread < 0.03, `swayY diverged by ${(spread * 100).toFixed(1)}%`);

  // Stopping input settles cleanly to 0; reversing flips sign cleanly
  const { ars, player } = makeStub('ar');
  for (let i = 0; i < 30; i++) poseHolder(ars, 1 / 60, { mdx: 10, mdy: -8 }, player);
  assert.ok(ars.swayX < -0.003 && ars.swayY < -0.002);
  for (let i = 0; i < 30; i++) poseHolder(ars, 1 / 60, { mdx: -10, mdy: 8 }, player);
  assert.ok(ars.swayX > 0.003 && ars.swayY > 0.002);
  for (let i = 0; i < 120; i++) poseHolder(ars, 1 / 60, { mdx: 0, mdy: 0 }, player);
  assert.equal(ars.swayX, 0);
  assert.equal(ars.swayY, 0);
});

test('Item 3: extreme/invalid dt and non-finite inputs remain bounded and finite', () => {
  const { ars, player } = makeStub('ar');
  // dt = 1/600 (clamped to 1/240), dt = 1/5 (clamped to 1/20)
  poseHolder(ars, 1 / 600, { mdx: 100, mdy: 100 }, player);
  assert.ok(Number.isFinite(ars.swayX) && Math.abs(ars.swayX) <= 0.035);
  poseHolder(ars, 0.2, { mdx: 100, mdy: 100 }, player);
  assert.ok(Number.isFinite(ars.swayX) && Math.abs(ars.swayX) <= 0.035);
  poseHolder(ars, 0, { mdx: NaN, mdy: Infinity }, player);
  poseHolder(ars, -1, { mdx: 10, mdy: 10 }, player);
  assert.ok(Number.isFinite(ars.swayX) && Number.isFinite(ars.swayY));
});

test('Item 3: critically damped shoulder follow-through caps at 5 mm and settles cleanly', async () => {
  const { createShoulderFollow, stepShoulderFollow } = await import('../src/viewmodel_feel.js');
  const state = createShoulderFollow();
  const out = { x: 0, y: 0, z: 0 };
  let peak = 0;
  // Strong recoil + hard landing
  for (let i = 0; i < 30; i++) {
    stepShoulderFollow(state, 0.08, 0.14, 1 / 60, out);
    const mag = Math.hypot(out.x, out.y, out.z);
    assert.ok(mag <= 0.005 + 1e-9, `shoulder offset ${mag} m exceeded 5 mm`);
    peak = Math.max(peak, mag);
  }
  assert.ok(peak > 0.001, `expected noticeable shoulder follow-through, got ${peak}`);
  // Settles back to 0 when impulse ends
  for (let i = 0; i < 60; i++) stepShoulderFollow(state, 0, 0, 1 / 60, out);
  assert.ok(Math.hypot(out.x, out.y, out.z) < 1e-4);
});

test('Item 3: FpBody._placeRoot applies bodyFx before _reach without altering weapon holder', async () => {
  const { FpBody } = await import('../src/viewmodel_body.js');
  const body = Object.create(FpBody.prototype);
  body.root = new THREE.Group();
  body.neck0 = new THREE.Vector3(0, 0.3, 0);
  const m = {
    holder: new THREE.Group(),
    hip: [0.11, -0.118, -0.25],
    sightY: 0.08,
    adsZ: -0.19,
  };
  m.holder.position.set(0.11, -0.118, -0.25);
  const cfg = { neck: [0, -0.15, 0.1], ads: [0.05, -0.12, 0.06], twist: -0.35, pitch: 0.12, follow: 0.5, scale: 1 };
  body._placeRoot(m, cfg, 0, null);
  const basePos = body.root.position.clone();
  body._placeRoot(m, cfg, 0, { x: 0, y: -0.002, z: 0.004 });
  assert.ok(Math.abs((body.root.position.y - basePos.y) - (-0.002)) < 1e-6);
  assert.ok(Math.abs((body.root.position.z - basePos.z) - 0.004) < 1e-6);
  assert.deepEqual(m.holder.position.toArray(), [0.11, -0.118, -0.25]);
});
