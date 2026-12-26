// Tier copies of the Hillside School finishes (src/school_tier.js): the high and ultra tiers draw the richer
// props, the tiers below them keep the plain ones, and the extra triangles the high tier draws stay inside
// the look pass budget. The map is built in plain Node like the other map tests.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { loadMaps } from './helpers/map_harness.mjs';
import { scHi, scLo, scSplit, scTierCopies, scTierFrame } from '../src/school_tier.js';

// Added triangles the high tier may draw over the lower tiers. 15000 until the geometry
// pass of 2026-12-21 (src/school_geo_*.js, about 24k more, measured within its frame budget).
const BUDGET = 42000; // 36000 before the stores' service fittings and the labs' and music room's things

test('tier copies: one pair per finish, own flags, same shader hooks', () => {
  const m = new THREE.MeshStandardMaterial();
  m.userData = { giHooked: true, aoHooks: { shade: 1 } };
  m.onBeforeCompile = () => {};
  m.customProgramCacheKey = () => 'finish-1';
  const s = scSplit(m);
  assert.equal(scSplit(m), s, 'asked for twice, made once');
  assert.notEqual(s.hi, s.lo);
  assert.notEqual(s.hi, m);
  assert.notEqual(s.hi.userData, m.userData, 'a copy that shared the flags would be skipped by the baked-light hook');
  assert.equal(s.hi.userData.giHooked, true);
  assert.equal(s.hi.userData.aoHooks, m.userData.aoHooks, 'the AO hooks stay shared');
  assert.equal(s.hi.onBeforeCompile, m.onBeforeCompile);
  assert.equal(s.hi.customProgramCacheKey, m.customProgramCacheKey);
  assert.ok(scHi(m) !== m && scLo(m) !== m && scHi(m) !== scLo(m));
});

test('tier copies: the high-tier copy stays out of the passes built once at load', () => {
  // The planar mirror of the wet paving (src/pier_mirrors.js), the baked bounce light (src/gi_albedo.js) and
  // the rain-cover height map (src/weather_cover_gpu.js) are built at load and are not switched with the
  // tier: a high-tier copy in any of them would reach the tablet tier as well.
  const m = new THREE.MeshStandardMaterial(), s = scSplit(m);
  assert.equal(s.hi.userData.noMirror, true);
  assert.equal(s.hi.userData.noAO, true);
  assert.equal(s.hi.visible, false, 'not drawn until the frame hook shows it');
  assert.ok(!s.lo.userData.noMirror && !s.lo.userData.noAO && s.lo.visible, 'the plain copy is built into them as the plain prop always was');
  const flagged = new THREE.MeshStandardMaterial();
  flagged.userData = { noMirror: true };
  assert.equal(scSplit(flagged).lo.userData.noMirror, true, 'a finish that is kept out of the mirror stays out');
});

test('tier copies: the frame hook shows the meshes of the running tier only', () => {
  const m = new THREE.MeshStandardMaterial(), s = scSplit(m);
  const hi = new THREE.Mesh(new THREE.BufferGeometry(), s.hi), lo = new THREE.Mesh(new THREE.BufferGeometry(), s.lo);
  const plain = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial());
  const scene = { objects: [hi, lo, plain], traverse(fn) { for (const o of this.objects) fn(o); } };
  scTierFrame({ scene }, { sunIn: 2 });
  assert.deepEqual([hi.visible, lo.visible, plain.visible], [true, false, true], 'high and ultra');
  assert.equal(s.hi.visible, true, 'the material is drawn again on the high and ultra tiers');
  scTierFrame({ scene }, { sunIn: 1 });
  assert.deepEqual([hi.visible, lo.visible, plain.visible], [false, true, true], 'tablet and medium');
  assert.equal(s.hi.visible, false);
  scTierFrame({ scene }, {});
  assert.deepEqual([hi.visible, lo.visible, plain.visible], [false, true, true], 'low');
});

test('tier copies: reloading school at the same tier still hides inactive meshes', () => {
  const m = new THREE.MeshStandardMaterial(), s = scSplit(m);
  const mkWorld = () => {
    const hi = new THREE.Mesh(new THREE.BufferGeometry(), s.hi);
    const lo = new THREE.Mesh(new THREE.BufferGeometry(), s.lo);
    const world = new THREE.Group();
    world.add(hi, lo);
    return { world, hi, lo };
  };
  const scene = new THREE.Scene();
  const w1 = mkWorld();
  scene.add(w1.world);
  scTierFrame({ scene, world: w1.world }, { sunIn: 2 });
  assert.deepEqual([w1.hi.visible, w1.lo.visible], [true, false], 'first high load hides lo');
  scene.remove(w1.world);
  const w2 = mkWorld();
  scene.add(w2.world);
  scTierFrame({ scene, world: w2.world }, { sunIn: 2 });
  assert.deepEqual([w2.hi.visible, w2.lo.visible], [true, false], 'reloaded high load must hide fresh lo meshes');
});

test('school map: the high tier draws its extra detail inside the triangle budget', async () => {
  const { build } = await loadMaps();
  const { wb } = build('school');
  const { hi, lo } = scTierCopies();
  const tris = (g) => (g.index ? g.index.count : g.attributes.position.count) / 3;
  const sum = (set) => set.reduce((n, m) => n + (wb.batches.get(m) || []).reduce((k, g) => k + tris(g), 0), 0);
  const high = sum(hi), low = sum(lo);
  assert.ok(low > 0, 'the lower tiers still draw the props');
  assert.ok(high - low < BUDGET, `high tier draws ${high - low} triangles over the lower tiers (budget ${BUDGET})`);
});
