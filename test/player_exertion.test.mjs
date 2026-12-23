// Tests for Review Item 9: breathing, exertion, landing weight, and head bob connected.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import './helpers/bot_sim.mjs';

const { Player } = await import('../src/player.js');
const { Physics } = await import('../src/physics.js');
const { matchRules } = await import('../src/rules.js');

const DT = 1 / 60;
const FLOOR = { minX: -30, minY: -1, minZ: -30, maxX: 30, maxY: 0, maxZ: 30, surface: 'stone' };

function makePlayer({ realistic = false } = {}) {
  const game = {
    physics: new Physics([FLOOR]),
    map: null,
    matchRules: matchRules(realistic ? 'realistic' : 'standard', false),
    audio: { jump() {}, land() {}, step() {} },
    noise() {},
    onPlayerHurt() {},
    onPlayerDeath() {},
    myId: 1,
    state: 'live',
    time: 0,
  };
  const p = new Player(game);
  p.reset(0, 0, 0, 0);
  p.body.onGround = true;
  return p;
}

function makeInput(keys = new Set(), btn = [false, false, false]) {
  return {
    keys,
    down: (k) => keys.has(k),
    hit: () => false,
    mdx: 0,
    mdy: 0,
    btn,
    btnPressed: [false, false, false],
    touch: false,
  };
}

test('Item 9: Player exposes exertion (0..1) and presentation state with 0.35s rise and 2.5s recovery', () => {
  const p = makePlayer({ realistic: true });
  const settings = { fov: 80, sens: 1, invertY: false, autoLean: false };
  assert.equal(p.exertion, 0);
  assert.ok(p.presentation && typeof p.presentation === 'object');
  assert.equal(p.presentation.exertion, 0);
  assert.ok(Math.abs(p.presentation.breathHz - 0.20) < 1e-6);

  // Sprint for 0.35 s -> exertion rises with ~0.35s tau; sprint for 4 s -> strong exertion & faster breathing
  const sprintIn = makeInput(new Set(['ShiftLeft', 'KeyW']));
  for (let i = 0; i < 21; i++) p.update(DT, sprintIn, settings); // 0.35 s
  const at350ms = p.exertion;
  assert.ok(at350ms > 0.15 && at350ms < 0.75, `expected exertion rising at 0.35 s, got ${at350ms}`);
  for (let i = 0; i < 220; i++) p.update(DT, sprintIn, settings);
  const peakExertion = p.exertion;
  assert.ok(peakExertion > 0.65 && peakExertion <= 1, `expected high exertion after sprint, got ${peakExertion}`);
  assert.ok(p.presentation.breathHz > 0.36 && p.presentation.breathHz <= 0.48 + 1e-6);

  // Stop sprinting -> stamina regenerates after 0.9s delay while exertion recovers on a 2.5s time constant
  const restIn = makeInput();
  for (let i = 0; i < 150; i++) p.update(DT, restIn, settings); // 2.5 s
  assert.ok(p.exertion < peakExertion * 0.75 && p.exertion > 0.1, `expected partial recovery at 2.5s, peak=${peakExertion}, after2.5s=${p.exertion}`);
  for (let i = 0; i < 750; i++) p.update(DT, restIn, settings);
  assert.ok(p.exertion < 0.05, `expected near-rest exertion after full recovery, got ${p.exertion}`);
});

test('Item 9: stepPresentation matches 0.35s rise and 2.5s recovery time constants', async () => {
  const { createPresentation, stepPresentation } = await import('../src/player_exertion.js');
  const pres = createPresentation();
  const inp = { alive: true, staminaFrac: 0, sprinting: true, passStress: 0, landDip: 0, landDipGoal: 0, holding: false, exhale: 0 };
  for (let i = 0; i < 21; i++) stepPresentation(pres, inp, DT); // 0.35 s -> 1 - e^-1 = 0.632
  assert.ok(Math.abs(pres.exertion - (1 - Math.exp(-1))) < 0.03, `0.35s rise got ${pres.exertion}`);
  pres.exertion = 1;
  inp.staminaFrac = 1; inp.sprinting = false;
  for (let i = 0; i < 150; i++) stepPresentation(pres, inp, DT); // 2.5 s -> e^-1 = 0.368
  assert.ok(Math.abs(pres.exertion - Math.exp(-1)) < 0.02, `2.5s decay got ${pres.exertion}`);
});

test('Item 9: nearMiss passStress raises exertion and breath hold pauses & steadies breathing', () => {
  const p = makePlayer({ realistic: true });
  const settings = { fov: 80, sens: 1, invertY: false, autoLean: false };
  p.nearMiss(1.0);
  p.nearMiss(1.0);
  for (let i = 0; i < 15; i++) p.update(DT, makeInput(), settings);
  assert.ok(p.exertion > 0.15, `passStress should raise exertion, got ${p.exertion}`);

  // Breath hold while scoped/aimed pauses phase and damps breath displacement to 0
  p.scoped = true;
  p.ads = 1;
  p.stamina.sway.breath = 'holding';
  const holdIn = makeInput(new Set(['ShiftLeft']), [false, false, true]);
  p.update(DT, holdIn, settings);
  const heldPhase = p.presentation.breathPhase;
  for (let i = 0; i < 30; i++) {
    p.stamina.sway.breath = 'holding';
    p.update(DT, holdIn, settings);
  }
  assert.equal(p.presentation.holding, true);
  assert.equal(p.presentation.breathPhase, heldPhase);
  assert.ok(Math.abs(p.presentation.breath) < 0.02, `breath should damp to 0 while holding, got ${p.presentation.breath}`);
});

test('Item 9: asymmetric breath waveform is 40% inhale / 60% exhale and C1 smooth', async () => {
  const { breathWave } = await import('../src/player_exertion.js');
  // Min at 0 and 1 (-0.5), peak at 0.40 (+0.5)
  assert.ok(Math.abs(breathWave(0) - (-0.5)) < 1e-6);
  assert.ok(Math.abs(breathWave(0.40) - 0.5) < 1e-6);
  assert.ok(Math.abs(breathWave(0.999999) - (-0.5)) < 1e-5);
  // Check C1 continuity across the peak at 0.40 and wrap at 0
  const eps = 1e-4;
  const slopeBefore = (breathWave(0.40) - breathWave(0.40 - eps)) / eps;
  const slopeAfter = (breathWave(0.40 + eps) - breathWave(0.40)) / eps;
  assert.ok(Math.abs(slopeBefore) < 0.05 && Math.abs(slopeAfter) < 0.05);
});

test('Item 9: death clears breathing/exertion immediately and reset restores rest', () => {
  const p = makePlayer({ realistic: true });
  const settings = { fov: 80, sens: 1, invertY: false, autoLean: false };
  const sprintIn = makeInput(new Set(['ShiftLeft', 'KeyW']));
  for (let i = 0; i < 90; i++) p.update(DT, sprintIn, settings);
  assert.ok(p.exertion > 0.4);

  p.alive = false;
  p.update(DT, makeInput(), settings);
  assert.equal(p.exertion, 0);
  assert.equal(p.presentation.breath, 0);

  p.reset(0, 0, 0, 0);
  assert.equal(p.exertion, 0);
  assert.equal(p.presentation.breath, 0);
});

test('Item 9: arm landing weight trails landDip by ~50 ms and camera breathing respects rule set, ADS, and reducedMotion', () => {
  const pReal = makePlayer({ realistic: true });
  const pStd = makePlayer({ realistic: false });
  const settings = { fov: 80, sens: 1, invertY: false, autoLean: false, reducedMotion: false };
  const camReal = new THREE.PerspectiveCamera();
  const camStd = new THREE.PerspectiveCamera();

  // Trigger landing impulse on both
  pReal.landDipGoal = 0.12;
  pStd.landDipGoal = 0.12;
  let dipPeakIdx = -1, dipPeak = -1, trailPeakIdx = -1, trailPeak = -1;
  for (let i = 0; i < 30; i++) {
    pReal.update(DT, makeInput(), settings);
    if (pReal.landDip > dipPeak) { dipPeak = pReal.landDip; dipPeakIdx = i; }
    if (pReal.presentation.landTrail > trailPeak) { trailPeak = pReal.presentation.landTrail; trailPeakIdx = i; }
  }
  assert.ok(trailPeakIdx > dipPeakIdx, `landTrail peak (frame ${trailPeakIdx}) must trail landDip peak (frame ${dipPeakIdx})`);
  const lagMs = (trailPeakIdx - dipPeakIdx) * DT * 1000;
  assert.ok(lagMs >= 15 && lagMs <= 100, `expected ~50 ms lag, got ${lagMs.toFixed(1)} ms`);

  // Camera breathing in Realistic: <= 2 mm at hip, 0 at ADS, 0 with reducedMotion, aimDir/eyePos untouched
  for (let i = 0; i < 60; i++) pReal.update(DT, makeInput(), settings);
  const eyeBefore = pReal.eyePos(new THREE.Vector3()).clone();
  const aimBefore = pReal.aimDir(new THREE.Vector3()).clone();
  pReal.ads = 0;
  pReal.applyCamera(camReal, settings, 1.0);
  const hipDiff = camReal.position.y - eyeBefore.y + pReal.landDip;
  assert.ok(Math.abs(hipDiff) <= 0.002 + 1e-6, `realistic camera breath ${hipDiff} m exceeded 2 mm`);
  assert.deepEqual(pReal.eyePos(new THREE.Vector3()).toArray(), eyeBefore.toArray());
  assert.deepEqual(pReal.aimDir(new THREE.Vector3()).toArray(), aimBefore.toArray());

  // At full ADS -> 0 camera breathing
  pReal.ads = 1;
  pReal.applyCamera(camReal, settings, 1.0);
  assert.ok(Math.abs(camReal.position.y - eyeBefore.y) < 1e-9);

  // With reducedMotion -> 0 camera breathing even at hip
  pReal.ads = 0;
  pReal.applyCamera(camReal, { ...settings, reducedMotion: true }, 1.0);
  assert.ok(Math.abs(camReal.position.y - (eyeBefore.y - pReal.landDip)) < 1e-9);

  // Standard rule set: applyCamera vertical offset is unchanged (no breathing offset added to camera)
  for (let i = 0; i < 60; i++) pStd.update(DT, makeInput(), settings);
  const stdEye = pStd.eyePos(new THREE.Vector3());
  pStd.ads = 0;
  pStd.applyCamera(camStd, settings, 1.0);
  assert.ok(Math.abs(camStd.position.y - (stdEye.y - pStd.landDip)) < 1e-9);
});

test('Item 9: shoulder breathing amplitude stays in 1-4 mm peak-to-peak with opposing elbow counter-motion', async () => {
  const { animateParts } = await import('../src/viewmodel.js');
  const { WeaponState } = await import('../src/weapon_state.js');
  const p = makePlayer({ realistic: true });
  const settings = { fov: 80, sens: 1, invertY: false, autoLean: false };
  const holder = new THREE.Group();
  const group = new THREE.Group();
  holder.add(group);
  const st = new WeaponState('ar');
  const ars = {
    current: 'ar',
    ads: 0, swayX: 0, swayY: 0, kick: 0, kickRot: 0, kickRoll: 0,
    switchT: 0, throwT: 0, scopeOn: false, drumAngle: 0, drumTarget: 0,
    flameT: 0, arcT: 0, spin: { angle: 0 }, tl: { name: null, t: 0, dur: 1 },
    feel: null, lastShot: Object.create(null),
    game: { time: 1, mapKey: 'pier', qualityLevel: 'low', player: p, settings, audio: {} },
    models: { ar: { holder, group, parts: {}, arms: {}, hd: true } },
    states: { ar: st },
  };
  // At rest over 6 s (more than 1 full 0.2 Hz cycle): peak-to-peak shoulder breath ~ 1 mm
  let minY = Infinity, maxY = -Infinity;
  for (let i = 0; i < 360; i++) {
    p.update(DT, makeInput(), settings);
    animateParts(ars, DT, st);
    minY = Math.min(minY, ars._bodyFx.y);
    maxY = Math.max(maxY, ars._bodyFx.y);
    // Opposing elbow counter-motion
    if (Math.abs(ars._bodyFx.y) > 1e-5) {
      assert.equal(Math.sign(ars._bodyFx.elbowY), -Math.sign(ars._bodyFx.y));
    }
  }
  const restSpan = maxY - minY;
  assert.ok(restSpan >= 0.0007 && restSpan <= 0.0013, `rest shoulder span=${restSpan} m`);

  // Under high exertion over 3 s: peak-to-peak shoulder breath <= 4 mm
  const sprintIn = makeInput(new Set(['ShiftLeft', 'KeyW']));
  for (let i = 0; i < 180; i++) p.update(DT, sprintIn, settings);
  minY = Infinity; maxY = -Infinity;
  for (let i = 0; i < 180; i++) {
    p.update(DT, sprintIn, settings);
    animateParts(ars, DT, st);
    minY = Math.min(minY, ars._bodyFx.y);
    maxY = Math.max(maxY, ars._bodyFx.y);
  }
  const sprintSpan = maxY - minY;
  assert.ok(sprintSpan > restSpan && sprintSpan <= 0.0042, `sprint shoulder span=${sprintSpan} m`);
});
