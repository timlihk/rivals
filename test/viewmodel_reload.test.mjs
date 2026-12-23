// Tests for Review Item 5: visible reload consistent with magazine stage on cancel and resume.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import './helpers/bot_sim.mjs';

const { animateParts } = await import('../src/viewmodel.js');
const { Arsenal } = await import('../src/weapons.js');
const { WeaponState } = await import('../src/weapon_state.js');
const { HANDLING: H } = await import('../src/config_handling.js');

function makeMagStub(id = 'ar') {
  const holder = new THREE.Group();
  const group = new THREE.Group();
  const mag = new THREE.Group();
  holder.add(group);
  group.add(mag);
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
    scopeOn: false,
    drumAngle: 0,
    drumTarget: 0,
    flameT: 0,
    arcT: 0,
    spin: { angle: 0 },
    tl: { name: null, t: 0, dur: 1 },
    feel: null,
    lastShot: Object.create(null),
    game: {
      time: 10,
      mapKey: 'pier',
      qualityLevel: 'low',
      player: { bobPhase: 0, sprintT: 0, landDip: 0 },
      audio: { magOut() {}, magIn() {}, bolt() {}, shellIn() {}, special() {}, click() {} },
    },
    models: {
      [id]: {
        holder,
        group,
        parts: { mag },
        baseMag: new THREE.Vector3(0, 0, 0),
        baseMagRot: 0,
        magDrop: [0, -0.3, 0.05],
        arms: {},
        hd: true,
      },
    },
    states: { [id]: st },
  };
  return { ars, st, mag };
}

function stepReload(ars, st, targetFrac, dt = 1 / 60) {
  const targetT = targetFrac * st.reloadDur;
  while (st.reloading && st.reloadT < targetT) {
    const step = Math.min(dt, targetT - st.reloadT);
    st.update(step);
    animateParts(ars, step, st);
  }
}

test('Item 5 probe: cancelling at 32% (magStage=out) hides withdrawn mag instead of snapping it back in', () => {
  const { ars, st, mag } = makeMagStub('ar');
  st.ammo = 15; // tactical reload (chambered)
  assert.equal(st.startReload(), true);
  stepReload(ars, st, 0.32);
  assert.equal(st.magStage, 'out');

  st.cancelReload();
  assert.equal(st.reloading, false);
  // Ease out / settle over 6 frames (100 ms)
  for (let i = 0; i < 6; i++) animateParts(ars, 1 / 60, st);
  assert.equal(mag.visible, false, 'withdrawn mag must not snap back visible after cancel at 32%');
});

test('Item 5: magazine visually seats right at H.magIn (0.55) instead of lingering until 0.68', () => {
  const { ars, st, mag } = makeMagStub('ar');
  st.ammo = 15;
  assert.equal(st.startReload(), true);
  stepReload(ars, st, H.magIn);
  assert.equal(st.magStage, 'ready');
  assert.equal(mag.visible, true);
  assert.ok(Math.abs(mag.position.y) < 1e-5, `mag should be seated at H.magIn=0.55, got y=${mag.position.y}`);
});

test('Item 5: resuming from out (20%, 32%, 54%) does not replay pull-out from seated position', () => {
  for (const frac of [0.20, 0.32, 0.54]) {
    const { ars, st, mag } = makeMagStub('ar');
    st.ammo = 15;
    st.startReload();
    stepReload(ars, st, frac);
    assert.equal(st.magStage, 'out', `expected out at ${frac}`);
    st.cancelReload();
    for (let i = 0; i < 6; i++) animateParts(ars, 1 / 60, st);
    assert.equal(mag.visible, false);

    // Resume reload: WeaponState jumps reloadT to H.magOut * reloadDur (0.10)
    assert.equal(st.startReload(), true);
    animateParts(ars, 1 / 60, st);
    // Must NOT jump back to y=0 (seated) to replay mag withdrawal!
    assert.ok(mag.visible === false || mag.position.y < -0.05,
      `resumed from ${frac}: mag popped back toward seated (vis=${mag.visible}, y=${mag.position.y})`);

    // Should finish seating cleanly at H.magIn
    stepReload(ars, st, H.magIn + 0.01);
    assert.equal(mag.visible, true);
    assert.ok(Math.abs(mag.position.y) < 1e-4, `mag did not seat at H.magIn after resume from ${frac}`);
  }
});

test('Item 5: empty reload cancel at 60% (unchambered) and cancel at 5% / 90% keep mag seated and ease hand back', async () => {
  const { stepReloadVisual, createReloadVis } = await import('../src/viewmodel_reload.js');
  // 5% cancel: mag still seated
  {
    const st = new WeaponState('ar');
    st.ammo = 15;
    st.startReload();
    const vis = createReloadVis();
    st.update(0.05 * st.reloadDur);
    stepReloadVisual(vis, st, 0.05 * st.reloadDur);
    assert.equal(st.magStage, 'seated');
    assert.ok(vis.handK > 0.1);
    st.cancelReload();
    stepReloadVisual(vis, st, 0.02); // 20 ms later: still easing back (60-90 ms window)
    assert.ok(vis.handK > 0 && vis.visible === true && vis.off === 0);
    for (let i = 0; i < 6; i++) stepReloadVisual(vis, st, 0.02);
    assert.equal(vis.handK, 0);
  }
  // 60% empty cancel (unchambered) + resume: mag stays seated, hand stays off magwell
  {
    const st = new WeaponState('ar');
    st.ammo = 0;
    st.startReload();
    const vis = createReloadVis();
    const step = 1 / 60;
    while (st.reloadT < 0.60 * st.reloadDur) {
      st.update(step);
      stepReloadVisual(vis, st, step);
    }
    assert.equal(st.magStage, 'unchambered');
    assert.equal(vis.off, 0);
    assert.equal(vis.visible, true);
    st.cancelReload();
    for (let i = 0; i < 6; i++) stepReloadVisual(vis, st, step);
    assert.equal(vis.handK, 0);
    assert.equal(vis.visible, true);
    st.startReload(); // resumes at H.magIn (0.55)
    stepReloadVisual(vis, st, step);
    assert.equal(vis.off, 0);
    assert.equal(vis.visible, true);
    assert.equal(vis.handK, 0, 'resuming unchambered reload should not replay mag grab');
  }
  // 90% cancel (ready -> seated): mag seated, hand eases back
  {
    const st = new WeaponState('ar');
    st.ammo = 15;
    st.startReload();
    const vis = createReloadVis();
    const step = 1 / 60;
    while (st.reloadT < 0.90 * st.reloadDur) {
      st.update(step);
      stepReloadVisual(vis, st, step);
    }
    assert.equal(st.magStage, 'ready');
    st.cancelReload();
    assert.equal(st.magStage, 'seated');
    stepReloadVisual(vis, st, step);
    assert.equal(vis.off, 0);
    assert.equal(vis.visible, true);
  }
});

test('Item 5: switching weapon updates _parts with the new current WeaponState and preserves out-mag state', () => {
  const ars = Object.create(Arsenal.prototype);
  const states = { ar: new WeaponState('ar'), sniper: new WeaponState('sniper') };
  states.ar.ammo = 15;
  states.ar.startReload();
  states.ar.update(0.32 * states.ar.reloadDur);
  assert.equal(states.ar.magStage, 'out');
  states.ar.cancelReload();

  const seenStates = [];
  Object.assign(ars, {
    game: {
      input: { hit: () => false, btn: [false, false, false], btnPressed: [false, false, false], wheel: 0, keys: new Set(), setAimContext() {} },
      player: { sprinting: false, ads: 0, zoom: 1, sprintT: 0, body: { x: 0, y: 0, z: 0, vy: 0, onGround: true }, groundView: { y: 0 }, landDip: 0, lean: 0, bobAmt: 0, bobPhase: 0, vaulter: { active: false } },
      audio: { swap() {}, reload() {}, magOut() {}, magIn() {}, bolt() {}, shellIn() {}, dryFire() {}, loop: () => ({ set() {} }) },
      fx: { shots: null },
      specials: null,
      gadgets: { playerMoveMul: () => 1 },
      matchRules: { id: 'standard', aim: null },
      time: 10,
      myId: 1,
      noise() {},
    },
    states,
    _stateIds: ['ar', 'sniper'],
    models: {
      ar: { holder: { visible: true }, parts: {}, arms: {} },
      sniper: { holder: { visible: false }, parts: {}, arms: {} },
    },
    slots: ['ar', 'sniper'],
    current: 'ar',
    last: 'sniper',
    pending: 'sniper',
    switchT: 0.95,
    switchDir: 1,
    ads: 0,
    kick: 0, kickRot: 0, kickRoll: 0,
    swayX: 0, swayY: 0,
    readyIn: 0, fireQueued: 0, throwLock: 0, throwT: 0,
    spin: { update() {}, spin: 0 },
    tl: { name: null, t: 0, dur: 1 },
    reloadIdx: 0, reloadEv: [],
    optic: { equip() {}, update: () => 1, sight: { overlay: false, mags: [1], adsTime: 0.15 }, target: 1 },
    picture: { equip() {} },
    recoil: { update() {}, handoff() {} },
    feel: { update() {}, back: { x: 0 }, rise: { x: 0 }, roll: { x: 0 }, side: { x: 0 } },
    muzzleFlash: { attach() {}, update() {} },
    _adsMag: 1, _adsMul: 1,
    scopeOn: false, sightWindow: false,
    _pose() {},
    _parts(dt, st) { seenStates.push(st.id); },
  });
  ars.update(0.05, ars.game.input, ars.game.player, true);
  assert.equal(ars.current, 'sniper');
  assert.equal(seenStates[0], 'sniper', 'Arsenal.update must pass the newly switched weapon state to _parts');
});

test('Item 5: shotgun shell-by-shell and revolver cylinder animations remain intact', () => {
  // Revolver cylinder has no parts.mag and rotates smoothly toward cylTarget
  const { ars } = makeMagStub('revolver');
  const cyl = new THREE.Group();
  const hammer = new THREE.Group();
  ars.models.revolver.parts = { cyl, hammer };
  ars.cylTarget = Math.PI * 2;
  ars.cylAngle = 0;
  animateParts(ars, 1 / 60, ars.states.revolver);
  assert.ok(cyl.rotation.z > 0);
  // Shotgun pump has no parts.mag and moves along z during pump timeline
  const { ars: arsSg } = makeMagStub('shotgun');
  const pump = new THREE.Group();
  arsSg.models.shotgun.parts = { pump };
  arsSg.models.shotgun.basePump = new THREE.Vector3();
  arsSg.models.shotgun.pumpTravel = 0.08;
  arsSg.tl = { name: 'pump', t: 0.2, dur: 0.5 };
  animateParts(arsSg, 1 / 60, arsSg.states.shotgun);
  assert.ok(pump.position.z > 0);
});

test('Item 5: inventory ammo/cooldown/readyRound are identical with visual reload updates', () => {
  const { ars, st } = makeMagStub('ar');
  const ref = new WeaponState('ar');
  st.ammo = 15; ref.ammo = 15;
  st.startReload(); ref.startReload();
  for (let i = 0; i < 45; i++) {
    st.update(1 / 60);
    ref.update(1 / 60);
    animateParts(ars, 1 / 60, st);
  }
  st.cancelReload(); ref.cancelReload();
  for (let i = 0; i < 10; i++) {
    st.update(1 / 60);
    ref.update(1 / 60);
    animateParts(ars, 1 / 60, st);
  }
  assert.equal(st.ammo, ref.ammo);
  assert.equal(st.reserve, ref.reserve);
  assert.equal(st.magStage, ref.magStage);
  assert.equal(st.readyRound, ref.readyRound);
  assert.equal(st.cooldown, ref.cooldown);
});
