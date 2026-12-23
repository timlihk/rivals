// The 2026-12-07 balance pass: the changes that were
// applied, each one pinned here so a later edit cannot silently undo it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { WEAPONS, PRIMARIES, PLAYER } from '../src/config.js';
import { OPTICS, adsTimeMul, adsMoveMul } from '../src/aim_optics.js';
import { WEAPON_OPTICS } from '../src/aim_controls.js';
import { falloff } from '../src/ballistics_math.js';
import { isArmed, impactDamage } from '../src/ballistics_arm.js';
import { SpinState } from '../src/spin_math.js';
import { updateSpecial } from '../src/weapons_special.js';
import { adsTimeOf, moveSpeedOf } from '../tools/balance-audit.mjs';

const AUTOMATIC = Object.values(WEAPONS).filter((w) => w.auto && (w.dmg || 0) > 0);
// The drone gun is exempt from the no-one-shot-head rule: since 2026-12-21 its body hit is 68 and its head hit 102,
// so one head round kills up to about 35 m by design.
const HEAD_ONE_SHOT_EXEMPT = ['dronegun'];
// The classes whose headshot must not be a one-shot kill (decision A): rifles, SMGs, pistols.
const NOT_ONE_SHOT_HEAD = ['ar', 'm4a1', 'ak12', 'qbz191', 'mp7'];
// Weapons that keep the one-shot head: a bolt / semi sniper, the crossbow, and the slow .44 hand cannon.
const ONE_SHOT_HEAD = ['sniper', 'm82', 'railgun', 'crossbow', 'revolver'];

const bodyShots = (w, d) => Math.ceil(PLAYER.hp / (w.dmg * w.pellets * falloff(w, d)));

test('no automatic weapon kills with one head hit at any range', () => {
  for (const w of AUTOMATIC.filter((x) => !HEAD_ONE_SHOT_EXEMPT.includes(x.id))) {
    const one = w.dmg * w.head;
    assert.ok(one <= 99, `${w.id}: one head hit does ${one} hp`);
    assert.ok(one < PLAYER.hp, `${w.id}: head hit must not be lethal`);
  }
  for (const id of NOT_ONE_SHOT_HEAD) {
    const w = WEAPONS[id];
    assert.ok(w.dmg * w.head < PLAYER.hp, `${id}: a head hit alone must not kill`);
    assert.ok(w.dmg * (w.head + 1) >= PLAYER.hp, `${id}: head + body must kill in two hits`);
  }
});

test('the sniper, the crossbow and the slow .44 keep a lethal headshot', () => {
  for (const id of ONE_SHOT_HEAD) {
    const w = WEAPONS[id];
    assert.ok(w.dmg * w.head >= PLAYER.hp, `${id}: head hit is lethal`);
  }
  assert.ok(WEAPONS.revolver.interval >= 0.3, 'the hand cannon stays slow');
});

// ---------------------------------------------------------------- the applied numbers (audit section 7)
test('section 7 changes are in the catalogue', () => {
  assert.equal(WEAPONS.gl.dmg, 105, '#1 THUMPER direct hit kills');
  assert.equal(WEAPONS.tesla.dmg, 6, '#2 ARC CASTER');
  assert.equal(WEAPONS.freeze.dmg, 15, '#3 FROSTBITE');
  assert.equal(WEAPONS.shotgun.interval, 0.78, '#4 BREACHER follow-up');
  assert.equal(WEAPONS.homing.interval, 0.72, '#5 HORNET cadence');
  assert.equal(WEAPONS.minigun.spinUp, 0.45, '#6 TEMPEST spin-up');
  assert.equal(WEAPONS.minigun.spreadAds, 0.9, '#6 TEMPEST aimed cone');
  assert.equal(WEAPONS.crossbow.dmg, 95, '#7 CHANGED: body damage stays 95');
  assert.equal(WEAPONS.crossbow.reload, 1.6, '#7 CHANGED: faster reload pays for the second bolt');
  assert.equal(WEAPONS.sniper.dmg, 102, '#8 LONGBOW body hit kills');
  assert.equal(WEAPONS.qbz191.dmg, 32, '#11 QBZ-191 pays for the 3x prism');
});

test('#8 a bolt-action body hit kills, the .50 and the railgun stay two body hits', () => {
  assert.equal(bodyShots(WEAPONS.sniper, 15), 1);
  assert.equal(bodyShots(WEAPONS.sniper, 60), 1);
  assert.equal(bodyShots(WEAPONS.m82, 15), 2);
  assert.equal(bodyShots(WEAPONS.railgun, 15), 2);
});

// #10 CHANGED: the AK-12 is not a two-hit rifle; it is the long-reach rifle. Three body hits must kill out
// to 50 m, further than any other assault rifle.
test('#10 AK-12 keeps three body hits out to 50 m and reaches further than the KR-7', () => {
  const ak = WEAPONS.ak12, ar = WEAPONS.ar;
  for (const d of [5, 15, 30, 50]) assert.equal(bodyShots(ak, d), 3, `AK-12 at ${d} m`);
  assert.equal(bodyShots(ak, 60), 3, 'still three hits at 60 m');
  const lastThree = (w) => {
    let far = 0;
    for (let d = 5; d <= 150; d += 1) if (bodyShots(w, d) === 3) far = d;
    return far;
  };
  assert.ok(lastThree(ak) > lastThree(ar), 'AK-12 keeps its three-hit kill beyond the KR-7');
  assert.ok(ak.interval > ar.interval, 'and pays for it with a slower cadence');
  assert.ok(ak.recoil.up > ar.recoil.up, 'and with more climb');
});

// ---------------------------------------------------------------- A: head multipliers are per weapon
test('head multipliers are data, one per weapon, and stay in range', () => {
  for (const id of PRIMARIES) {
    const w = WEAPONS[id];
    assert.ok(Number.isFinite(w.head) && w.head > 0, id);
  }
  assert.equal(WEAPONS.ar.head, 2.0, 'a 36-damage rifle round: 2.0 keeps 108 hp out of reach in one hit');
});

// ---------------------------------------------------------------- B: every weapon costs movement
test('every primary carries a movement multiplier, by class', () => {
  const expect = {
    knife: 1.08, revolver: 1.04, mp7: 1.04,
    ar: 1.0, m4a1: 1.0, ak12: 1.0, qbz191: 1.0,
    shotgun: 0.97, benelli: 0.97,
    minigun: 0.90, sniper: 0.90, railgun: 0.90, crossbow: 0.90,
    m82: 0.85,
    bazooka: 0.88, gl: 0.88, homing: 0.88,
    tesla: 0.95, freeze: 0.95, flamer: 0.95, plasma: 0.95, disc: 0.95,
  };
  for (const [id, mul] of Object.entries(expect)) assert.equal(WEAPONS[id].moveMul, mul, id);
  for (const id of PRIMARIES) {
    const w = WEAPONS[id];
    assert.ok(Number.isFinite(w.moveMul) && w.moveMul > 0.8 && w.moveMul <= 1.1, `${id}: ${w.moveMul}`);
  }
});

test('the loadout Speed stat is derived from the movement multiplier', () => {
  for (const id of PRIMARIES) {
    const w = WEAPONS[id];
    assert.ok(w.stats.mobility >= 0 && w.stats.mobility <= 1, id);
  }
  assert.ok(WEAPONS.knife.stats.mobility > WEAPONS.ar.stats.mobility, 'the knife is the quick one');
  assert.ok(WEAPONS.ar.stats.mobility > WEAPONS.sniper.stats.mobility);
  assert.ok(WEAPONS.sniper.stats.mobility > WEAPONS.m82.stats.mobility);
  const same = PRIMARIES.filter((id) => WEAPONS[id].moveMul === 1.0);
  assert.ok(same.length > 1);
  for (const id of same) assert.equal(WEAPONS[id].stats.mobility, WEAPONS.ar.stats.mobility, id);
});

test('the arsenal applies the weapon movement multiplier and still stacks the spin', () => {
  const stub = (def) => {
    const calls = [];
    const ars = {
      game: {
        gadgets: { playerMoveMul: () => 1 }, noise() {},
        audio: { loop: (k) => ({ set: (...a) => calls.push([k, ...a]) }) },
      },
      states: { w: { def } }, current: 'w', switchDir: 0, spin: new SpinState(def),
      flameT: 0, arcT: 0, chargeOut: 0, detonateT: 0,
    };
    const player = { sprinting: false, alive: true, body: { x: 0, y: 0, z: 0 }, moveMul: 1, sprintBlock: 0 };
    const input = { btn: [true, false, false], btnPressed: [false, false, false], setAdsMode() {} };
    return { ars, player, input, calls };
  };
  const rifle = stub(WEAPONS.ar);
  updateSpecial(rifle.ars, 1 / 60, rifle.input, rifle.player, true, false);
  assert.equal(rifle.player.moveMul, 1);

  const sniper = stub(WEAPONS.sniper);
  updateSpecial(sniper.ars, 1 / 60, sniper.input, sniper.player, true, false);
  assert.equal(sniper.player.moveMul, 0.90);

  const mg = stub(WEAPONS.minigun);
  for (let i = 0; i < 120; i++) updateSpecial(mg.ars, 1 / 60, mg.input, mg.player, true, false);
  assert.equal(mg.ars.spin.ready, true, 'spun up');
  assert.ok(Math.abs(mg.player.moveMul - WEAPONS.minigun.moveMul * WEAPONS.minigun.spinMoveMul) < 1e-9,
    'the spin multiplier stacks on the weapon multiplier, got ' + mg.player.moveMul);
});

// ---------------------------------------------------------------- C: zoom costs handling
test('a magnified sight is slower to bring up and slower to carry', () => {
  assert.equal(adsTimeMul(1), 1);
  assert.equal(adsTimeMul(1.25), 1);
  assert.equal(adsTimeMul(3), 1.35);
  assert.equal(adsTimeMul(4), 1.5);
  assert.equal(adsTimeMul(6), 1.8);
  assert.equal(adsTimeMul(12), 1.8);

  assert.ok(Math.abs(adsTimeOf(WEAPONS.qbz191) - OPTICS.sights.prism3.adsTime * 1.35) < 1e-9);
  assert.ok(Math.abs(adsTimeOf(WEAPONS.sniper) - OPTICS.sights.sniper.adsTime * 1.5) < 1e-9);
  assert.equal(adsTimeOf(WEAPONS.ar), OPTICS.sights[WEAPON_OPTICS.ar].adsTime);

  assert.equal(adsMoveMul(1, 1), 1);
  assert.equal(adsMoveMul(3, 0.4), 1, 'not aimed yet: no cost');
  assert.equal(adsMoveMul(3, 1), 0.8);
  assert.equal(adsMoveMul(12, 0.9), 0.8);
  assert.equal(PLAYER.adsSightMul, 0.8);
  const qbz = moveSpeedOf(WEAPONS.qbz191), ar = moveSpeedOf(WEAPONS.ar);
  assert.ok(Math.abs(qbz.ads - PLAYER.ads * 0.8) < 1e-9, 'a 3x rifle walks slower while aimed');
  assert.ok(Math.abs(ar.ads - PLAYER.ads) < 1e-9);
});

// ---------------------------------------------------------------- D: the rocket arms
test('the rocket arms at 6 m: inside it there is no blast, only an impact hit', () => {
  const B = WEAPONS.bazooka;
  assert.equal(B.arm, 6);
  assert.equal(B.armDmg, 40);
  assert.equal(B.radius, 4.5);
  assert.equal(B.selfMul, 0.5, 'self-damage is unchanged');
  assert.equal(isArmed(0, B), false);
  assert.equal(isArmed(5.99, B), false);
  assert.equal(isArmed(6, B), true);
  assert.equal(isArmed(20, B), true);
  assert.equal(isArmed(0, WEAPONS.gl), true, 'a grenade launcher round has no arming distance');
  assert.equal(impactDamage(B), 40);
});

// ---------------------------------------------------------------- E: the owner's own loops are audible
test('the spin, flame and arc loops pass a full attenuation for the owner', () => {
  const calls = [];
  const ars = {
    game: {
      gadgets: { playerMoveMul: () => 1 }, noise() {},
      audio: { loop: (k) => ({ set: (...a) => calls.push([k, ...a]) }) },
    },
    states: { w: { def: WEAPONS.tesla } }, current: 'w', switchDir: 0,
    spin: new SpinState(WEAPONS.minigun), flameT: 0.2, arcT: 0.2, chargeOut: 0, detonateT: 0,
  };
  const player = { sprinting: false, alive: true, body: { x: 0, y: 0, z: 0 }, moveMul: 1, sprintBlock: 0 };
  const input = { btn: [false, false, false], btnPressed: [false, false, false], setAdsMode() {} };
  updateSpecial(ars, 1 / 60, input, player, true, false);
  const byKey = Object.fromEntries(calls.map((c) => [c[0], c]));
  for (const key of ['spin', 'flame', 'arc']) {
    assert.ok(byKey[key], key + ' loop was driven');
    assert.equal(byKey[key][3], 1, key + ': attenuation must be 1 for the owner, got ' + byKey[key][3]);
  }
  assert.equal(byKey.flame[1], 1, 'the flame loop is on while the stream burns');
});
