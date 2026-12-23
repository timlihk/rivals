import test from 'node:test';
import assert from 'node:assert/strict';
import { Spring, FeelState, peakFactor } from '../src/recoil_feel.js';
import { GUNS, FEEL_CLASS } from '../src/config_gunfeel.js';
import { WEAPONS } from '../src/config.js';

const run = (s, secs, f) => { for (let t = 0; t < secs; t += 1 / 240) { s.step(); if (f) f(s.x); } };

test('a kicked spring peaks near the asked amount and settles back to rest', () => {
  for (const z of [0.4, 0.5, 0.6]) {
    const s = new Spring(600, z);
    s.kick(1);
    let peak = 0;
    run(s, 1.5, (x) => { peak = Math.max(peak, x); });
    assert.ok(Math.abs(peak - 1) < 0.05, `peak ${peak} at z=${z}`);
    assert.ok(Math.abs(s.x) < 1e-3 && Math.abs(s.v) < 1e-2, 'settled');
  }
  assert.ok(peakFactor(0.5) > 0 && peakFactor(0.5) < 1);
});

test('every weapon has a gun-feel entry and every class it names exists', () => {
  for (const id of Object.keys(WEAPONS)) {
    assert.ok(GUNS[id], `GUNS.${id}`);
    if (GUNS[id].feel) assert.ok(FEEL_CLASS[GUNS[id].feel], `class ${GUNS[id].feel}`);
  }
});

test('heavy guns kick harder than light ones, and the knife does not kick', () => {
  const peakCam = (id) => {
    const f = new FeelState();
    f.kick(id, 1, 0, () => 0.99);
    let p = 0;
    for (let i = 0; i < 120; i++) { f.update(1 / 120); p = Math.max(p, f.camP.x); }
    return p;
  };
  assert.ok(peakCam('sniper') > peakCam('revolver'));
  assert.ok(peakCam('revolver') > peakCam('ar'));
  assert.ok(peakCam('ar') > peakCam('minigun'));
  assert.equal(new FeelState().kick('knife', 1, 0, Math.random), null);
});

test('sustained fire builds the gun kick and it settles once firing stops', () => {
  const f = new FeelState(), dt = 1 / 120, iv = WEAPONS.ar.interval;
  let one = 0;
  { const g = new FeelState(); g.kick('ar', 1, 0, () => 0.5); for (let i = 0; i < 40; i++) { g.update(dt); one = Math.max(one, g.back.x); } }
  let t = 0, next = 0, peak = 0;
  for (; t < 1.5; t += dt) { if (t >= next) { f.kick('ar', 1, 0, () => 0.5); next += iv; } f.update(dt); peak = Math.max(peak, f.back.x); }
  assert.ok(peak >= one * 0.999, `burst ${peak} vs single ${one}`);
  for (let i = 0; i < 120; i++) f.update(dt);
  assert.ok(Math.abs(f.back.x) < peak * 0.02 && Math.abs(f.camP.x) < 0.01);
});

test('aiming down sights damps the kick', () => {
  const peak = (ads) => { const f = new FeelState(); f.kick('shotgun', 1, ads, () => 0.5); let p = 0; for (let i = 0; i < 60; i++) { f.update(1 / 120); p = Math.max(p, f.back.x); } return p; };
  assert.ok(peak(1) < peak(0) * 0.8);
});
