import test from 'node:test';
import assert from 'node:assert/strict';
import { WeaponState } from '../src/weapon_state.js';
import { WEAPONS } from '../src/config.js';

const finish = (st) => { for (let i = 0; i < 600 && st.reloading; i++) st.update(1 / 60); return st; };

test('tactical reload keeps one chambered (mag + 1), empty reload refills to mag and takes longer', () => {
  const st = new WeaponState('ar');
  st.ammo = 12;
  assert.equal(st.startReload(), true);
  assert.equal(st.reloadDur, WEAPONS.ar.reload);
  finish(st);
  assert.equal(st.ammo, 31);
  assert.equal(st.reserve, WEAPONS.ar.reserve - 19);
  st.ammo = 0;
  assert.equal(st.startReload(), true);
  assert.equal(st.reloadDur, WEAPONS.ar.reloadEmpty);
  assert.ok(WEAPONS.ar.reloadEmpty > WEAPONS.ar.reload);
  finish(st);
  assert.equal(st.ammo, 30);
  assert.equal(st.startReload(), true, 'a full mag can still be topped off to +1');
  st.cancelReload();
  st.ammo = 31;
  assert.equal(st.startReload(), false);
});

test('revolver has no chamber bonus; shotgun still loads shell by shell', () => {
  const rv = new WeaponState('revolver');
  rv.ammo = 2; rv.startReload(); finish(rv);
  assert.equal(rv.ammo, 6);
  const sg = new WeaponState('shotgun');
  sg.ammo = 3; sg.startReload();
  for (let i = 0; i < Math.ceil(WEAPONS.shotgun.reload * 60) + 1; i++) sg.update(1 / 60);
  assert.equal(sg.ammo, 4);
  finish(sg);
  assert.equal(sg.ammo, 6);
});

test('magazine checkpoints survive interruption and preserve rounds across a last chambered shot', () => {
  const st = new WeaponState('m4a1'), cues = [];
  const advance = f => st.update(f * st.reloadDur, e => cues.push(e));
  st.ammo = 7;
  const total = st.reserve + st.ammo;
  st.startReload(); advance(0.09); st.cancelReload();
  assert.equal(st.ammo, 7); assert.deepEqual(cues, []);
  st.startReload(); advance(0.15); st.cancelReload();
  assert.equal(st.ammo, 1); assert.ok(st.readyRound);
  assert.equal(st.reserve + st.ammo, total);
  st.ammo--;
  st.startReload(); assert.equal(st.reloadDur, st.def.reloadEmpty);
  advance(0.46); st.cancelReload();
  assert.equal(st.ammo, 30); assert.equal(st.readyRound, false);
  assert.equal(st.reserve + st.ammo, total - 1);
  st.startReload(); advance(0.30); st.cancelReload();
  assert.ok(st.readyRound);
  assert.deepEqual(cues, ['magOut', 'magIn', 'bolt']);
  assert.equal(st.spares.reduce((sum, n) => sum + n, 0), st.reserve);
  st.reset();
  assert.equal(st.ammo, st.def.mag);
  assert.equal(st.reserve, st.def.reserve);
  assert.ok(st.readyRound);
});

test('partially used magazines remain separate through repeated swaps and the last empty reload', () => {
  const st = new WeaponState('mp7');
  // Three full spares, exchanging the ones in the gun with five, two and seven rounds left.
  for (const loaded of [6, 3, 8]) {
    st.ammo = loaded; assert.ok(st.startReload()); st.update(st.reloadDur);
    assert.equal(st.ammo, 41);
  }
  assert.equal(st.reserve, 14);
  st.ammo = 0;
  for (const [next, remaining] of [[7, 7], [5, 2], [2, 0]]) {
    assert.ok(st.startReload()); st.update(st.reloadDur * 0.56); st.cancelReload();
    assert.equal(st.ammo, next); assert.equal(st.reserve, remaining);
    assert.equal(st.readyRound, false);
    assert.ok(st.startReload()); st.update(st.reloadDur);
    assert.ok(st.readyRound); assert.equal(st.reserve, remaining);
    assert.equal(st.startReload(), false, 'a smaller spare would waste the reload');
    st.ammo = 0;
  }
  assert.equal(st.startReload(), false);
});
