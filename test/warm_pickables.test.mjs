// First-use warm-up of the weapons outside the loadout (src/warm_pickables.js, src/viewmodel_warm.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createPickableWarm, chainPrep, countdownOver, warmRealViews } from '../src/warm_pickables.js';
import { drawGroups, showOnly, warmSlice } from '../src/viewmodel_warm.js';

const mesh = (mat, name) => { const m = new THREE.Mesh(new THREE.BufferGeometry(), mat); m.name = name; return m; };

test('drawGroups: one group per material, the muzzle flash left out', () => {
  const a = new THREE.MeshBasicMaterial(), b = new THREE.MeshBasicMaterial();
  const holder = new THREE.Group(), part = new THREE.Group(), flash = new THREE.Group();
  flash.userData.vmKeep = true;
  flash.add(mesh(a, 'flash'));
  part.add(mesh(a, 'a2'), mesh(b, 'b1'));
  holder.add(mesh(a, 'a1'), part, flash);
  const groups = drawGroups(holder).map((g) => g.map((o) => o.name));
  assert.deepEqual(groups, [['a1', 'a2'], ['b1']]);
});

test('showOnly: the chosen meshes and the groups above them show, the others leave the layers, all put back', () => {
  const mat = new THREE.MeshBasicMaterial();
  const holder = new THREE.Group(), hidden = new THREE.Group(), flash = new THREE.Group(), light = new THREE.PointLight();
  const lens = mesh(mat, 'lens'), body = mesh(mat, 'body'), spark = mesh(mat, 'spark');
  hidden.visible = false; lens.visible = false; light.visible = false;
  flash.userData.vmKeep = true; flash.add(spark);
  hidden.add(lens);
  holder.add(body, hidden, flash, light);
  const mask = body.layers.mask;
  const restore = showOnly(holder, [lens]);
  assert.equal(lens.visible, true);
  assert.equal(hidden.visible, true);
  assert.equal(body.layers.mask, 0);
  assert.equal(spark.layers.mask, mask, 'the muzzle flash is not touched');
  assert.equal(light.visible, false, 'a light is not switched on: the programs would be others');
  restore();
  assert.equal(lens.visible, false);
  assert.equal(hidden.visible, false);
  assert.equal(body.layers.mask, mask);
});

test('countdownOver: false through the countdown, true when it ends, when play is live, or when it never came', () => {
  let t = 0;
  const g = { state: 'menu' };
  const over = countdownOver(g, () => t);
  assert.equal(over(), false, 'still loading');
  g.state = 'countdown';
  assert.equal(over(), false);
  g.state = 'menu';
  assert.equal(over(), true, 'the countdown was seen and is gone');
  const live = countdownOver({ state: 'live' }, () => t);
  assert.equal(live(), true);
  const never = countdownOver({ state: 'menu' }, () => t);
  t = 31000;
  assert.equal(never(), true);
  const team = { state: 'live', tdm: { counting: true } };
  const teamOver = countdownOver(team, () => 0);
  assert.equal(teamOver(), false, 'a team countdown runs in the live state');
  team.tdm.counting = false;
  assert.equal(teamOver(), true);
});

test('createPickableWarm: a slice a step until nothing is left; never after the countdown; a flush owes nothing', async () => {
  let left = 3, isOver = false, calls = 0;
  const prep = createPickableWarm({}, () => { calls++; return --left > 0; }, () => isOver);
  assert.equal(prep.done, false);
  assert.equal(prep.step(), false);
  assert.equal(prep.step(), false);
  assert.equal(prep.step(), true);
  assert.equal(prep.done, true);
  assert.equal(prep.stats.slices, 3);
  assert.equal(prep.stats.completedBeforeLive, true);
  prep.step();
  assert.equal(calls, 3, 'done: no more slices');

  left = 9; calls = 0;
  const late = createPickableWarm({}, () => { calls++; return true; }, () => isOver);
  late.step();
  isOver = true;
  assert.equal(late.done, true, 'over without a step: the menu timers must not wait for it');
  late.step();
  assert.equal(calls, 1);
  assert.equal(late.stats.completedBeforeLive, false);

  const cut = createPickableWarm({}, () => true, () => false);
  assert.equal(await cut.flushAsync(), true);
  assert.equal(cut.done, true);
});

test('chainPrep: the first runner to the end, then the second', async () => {
  const log = [];
  const mk = (name, n) => { let k = n; return { get done() { return k <= 0; }, stats: { name }, step() { log.push(name); return --k <= 0; }, async flushAsync() { k = 0; return true; } }; };
  const both = chainPrep(mk('a', 2), mk('b', 1));
  assert.equal(both.done, false);
  both.step(); both.step();
  assert.equal(both.done, false);
  both.step();
  assert.equal(both.done, true);
  assert.deepEqual(log, ['a', 'a', 'b']);
  const again = chainPrep(mk('a', 5), mk('b', 5));
  await again.flushAsync(100);
  assert.equal(again.done, true);
});

test('without a renderer or a pack source nothing is warmed and nothing throws', async () => {
  assert.equal(warmSlice({ game: {} }, 2), false);
  assert.equal(await warmRealViews({ arsenal: { models: {}, root: new THREE.Group() }, renderer: {}, MM: {} }, 10), 0);
  assert.equal(await warmRealViews(null), 0);
});
