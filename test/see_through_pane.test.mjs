// See-through glass panes (src/destruct.js, src/destruct_registry.js, src/peak_arch_mats.js): a pane whose
// material is transparent glass with open space or a visible room behind it must open a real hole when it
// shatters (its triangles leave the merged glass batch, restored on round reset), with no opaque shattered
// card; facade glass with a closed wall behind it keeps the old opaque card. Classification is per material.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { WorldBuilder } from '../src/geo.js';
import { beginWorld, registryOf, paneSeeThrough } from '../src/destruct_registry.js';
import { glassSeeThrough } from '../src/destruct_glass.js';
import { Destructibles } from '../src/destruct.js';
import { DestructState } from '../src/destruct_state.js';
import { glazing } from '../src/peak_arch_mats.js';
import { DESTRUCT } from '../src/config_world.js';
import { loadMaps } from './helpers/map_harness.mjs';

test('paneSeeThrough: decides from the material flag, not transparency or the map', () => {
  const flag = (u) => ({ userData: u });
  assert.equal(paneSeeThrough(flag({ seeThroughPane: true })), true);
  assert.equal(paneSeeThrough(flag({ seeThroughPane: false })), false);
  assert.equal(paneSeeThrough(flag({ breakablePane: true })), false);
  assert.equal(paneSeeThrough(flag({})), false);
  assert.equal(paneSeeThrough({ transparent: true, opacity: 0.45, userData: {} }), false, 'no flag: not see-through');
  assert.equal(paneSeeThrough({ transparent: true, opacity: 0.45, userData: { seeThroughPane: true } }), true);
  assert.equal(paneSeeThrough(null), false);
  assert.equal(paneSeeThrough(undefined), false);
  // the real material factories: both of Peak's glazings are see-through and breakable since BREAKALL
  assert.equal(paneSeeThrough(glazing(true)), true);
  assert.equal(paneSeeThrough(glazing(false)), true);
});

// build a tiny world through the real registry and merged batch: two see-through panes or two facade panes
function built(mat) {
  const wb = new WorldBuilder();
  const M = { glass: null, windowGlass: null };
  beginWorld(wb, M);
  wb.box(mat, 0, 1.5, 0, 2, 1, 0.03, { collide: false });
  wb.box(mat, 5, 1.5, 0, 2, 1, 0.03, { collide: false });
  const reg = registryOf(wb);
  const group = wb.build();
  const defs = reg.finalize([]);
  return { defs, group };
}
function makeMat(seeThrough) {
  const mat = new THREE.MeshStandardMaterial({ transparent: seeThrough, opacity: 0.45 });
  mat.userData.breakablePane = true;
  if (seeThrough) mat.userData.seeThroughPane = true;
  mat.userData.noShadow = true;
  return mat;
}
function harness(defs, opts = {}) {
  const shatters = [], shards = [], crackClears = [], restored = [];
  const d = Object.create(Destructibles.prototype);
  Object.assign(d, {
    defs, epoch: 0, pending: [], solids: [], state: new DestructState(defs),
    cars: { reset() {} }, nav: null,
    fx: {
      clearCracks: (i) => crackClears.push(i),
      shatterPane: (def, faces) => shatters.push([def, faces]),
      shards: (...a) => shards.push(a),
      crack: () => {},
      reset() {},
    },
    game: { physics: { solids: [], boxFree: () => true }, net: { hostId: 1 }, audio: null },
    _showProp: (prop, on) => restored.push([prop, on]),
  });
  return { d, shatters, shards, crackClears, restored };
}

test('see-through pane shatters into an open hole: no opaque card, triangles collapsed, shards fly', () => {
  const { defs } = built(makeMat(true));
  assert.equal(defs.length, 2);
  assert.ok(defs.every((d) => d.seeThrough), 'classified see-through at registration');
  assert.ok(defs.every((d) => d.merged && d.merged.geo && d.merged.indexed && d.merged.len > 0), 'merged range recorded');
  assert.equal(defs[0].merged.geo, defs[1].merged.geo, 'both panes share one merged batch');
  const geo = defs[0].merged.geo, idx = geo.index.array, before = Array.from(idx);
  const p0 = Array.from(geo.attributes.position.array);

  const { d, shatters, shards, crackClears } = harness(defs);
  d._pane(0, defs[0], 2, null, null, false, 2);
  assert.equal(shatters.length, 0, 'no opaque shattered quad drawn over a see-through pane');
  assert.equal(crackClears.length, 1, 'level-1 crack decal cleared');
  assert.equal(shards.length, 1, 'shards still fly');
  const m0 = defs[0].merged, r0 = [m0.at, m0.at + m0.len];
  assert.ok(idx.subarray(r0[0], r0[1]).every((v) => v === idx[r0[0]]), 'pane 0 triangles collapsed');
  const m1 = defs[1].merged, r1 = [m1.at, m1.at + m1.len];
  assert.deepEqual(Array.from(idx.subarray(r1[0], r1[1])), before.slice(r1[0], r1[1]), 'pane 1 untouched');
  assert.deepEqual(Array.from(geo.attributes.position.array), p0, 'vertices untouched (index collapse)');

  // cracked state (level 1) is unchanged: the pane keeps its triangles, no shatter card, no shards
  const crackDefs = built(makeMat(true)).defs;
  const crackGeo = crackDefs[0].merged.geo, crackBefore = Array.from(crackGeo.index.array);
  const h2 = harness(crackDefs);
  h2.d._pane(0, crackDefs[0], 1, new THREE.Vector3(0, 1.5, 0), new THREE.Vector3(0, 0, 1));
  assert.deepEqual(Array.from(crackGeo.index.array), crackBefore, 'cracked pane intact');
  assert.equal(h2.shatters.length, 0);
  assert.equal(h2.shards.length, 0);

  // round reset restores the exact triangles and clears the saved copy
  d.state.raise(0, 2);
  d.reset(0);
  assert.deepEqual(Array.from(idx), before, 'reset restores exact index buffer');
  assert.deepEqual(Array.from(geo.attributes.position.array), p0);
});

test('silent apply (mid-match join / replay) also opens the hole and stays shard-free', () => {
  const { defs } = built(makeMat(true));
  const geo = defs[0].merged.geo, before = Array.from(geo.index.array);
  const { d, shatters, shards } = harness(defs);
  d._pane(0, defs[0], 2, null, null, true, 2);
  assert.equal(shatters.length, 0);
  assert.equal(shards.length, 0, 'silent apply spawns no flying shards');
  const m = defs[0].merged;
  assert.ok(geo.index.array.subarray(m.at, m.at + m.len).every((v) => v === geo.index.array[m.at]));
  // a later reset restores it
  d.state.raise(0, 2);
  d.reset(0);
  assert.deepEqual(Array.from(geo.index.array), before);
});

test('facade pane keeps the opaque shattered card and keeps its triangles', () => {
  const { defs } = built(makeMat(false));
  assert.equal(defs.length, 2);
  assert.ok(defs.every((d) => !d.seeThrough), 'classified opaque facade pane');
  const geo = defs[0].merged.geo, before = Array.from(geo.index.array);
  const { d, shatters, shards } = harness(defs);
  d._pane(0, defs[0], 2, null, null, false, 2);
  assert.equal(shatters.length, 1, 'opaque shattered card drawn for a facade pane');
  assert.equal(shatters[0][0], defs[0]);
  assert.equal(shards.length, 1);
  assert.deepEqual(Array.from(geo.index.array), before, 'facade triangles left in place');
});

test('map materials classify as expected: transparent glass (Peak glazing, storm glass, school railings) opens a hole; M.glass / M.windowGlass / town sash keep the card', async () => {
  const { build } = await loadMaps();
  for (const key of ['peak', 'hkcentral', 'oceanpark', 'town', 'school']) {
    const { physics, wb } = build(key);
    const reg = registryOf(wb);
    const mats = new Map();
    for (const [mat, geos] of wb.batches) for (const g of geos) mats.set(g, mat);
    reg.scanGlass();
    const matOf = new Map(reg.glass.map((it) => [it, mats.get(it.source)]));
    wb.build(); // merge batches so each pane gets its vertex / index range
    const defs = reg.finalize(physics.solids).filter((d) => d.kind === 'glass');
    assert.ok(defs.length > 0, `${key} has glass panes`);
    for (const d of defs) {
      const m = matOf.get(d);
      // see-through glass, and odd-shaped vehicle glass (a car's cabin is behind it), open a hole; other
      // odd-shaped panes (a porthole) keep a card shrunk to fit inside them
      if (!d.rect && !DESTRUCT.vehicleGlass.test(m.name)) assert.ok(d.card < 1, `${key}: ${m.name} card fits inside`);
      if (glassSeeThrough(m) || (!d.rect && DESTRUCT.vehicleGlass.test(m.name))) assert.ok(!d.merged || d.seeThrough, `${key}: glass ${m.name} opens a hole`);
      else assert.equal(d.seeThrough, false, `${key}: opaque glass ${m && m.name} keeps the card`);
      if (d.seeThrough) assert.ok(d.merged && d.merged.geo, `${key} see-through pane has a merged range`);
    }
    const sees = defs.filter((d) => d.seeThrough).length;
    if (key === 'peak') assert.ok(sees > 100, `peak: its clear glazing opens (${sees})`);
    if (key === 'school') assert.ok(sees >= 30, `school: its glass balustrades open (${sees})`);
    if (key === 'hkcentral' || key === 'oceanpark') assert.equal(sees, 0, `${key}: facade glass keeps the card`);
    if (key === 'town') {
      assert.ok(defs.filter((d) => !d.seeThrough).length > 900, 'town M.sash facade glass stays opaque');
      const sash = defs.find((d) => Math.abs(d.c[0] + 42.25) < 0.05 && Math.abs(d.c[2] + 41.11) < 0.05);
      assert.ok(sash && !sash.seeThrough, 'M.sash pane opaque');
    }
  }
});
