// BREAKPROPS: remaining light props across every map in src/maps.js MAP_ORDER.
// Tests-first specification: every wired kind registers on every map that has it, breaks at its
// DESTRUCT strength and not below, removes/restores colliders and triangles cleanly on reset,
// produces deterministic object ids across two builds (including HK Central's staticCache), and
// respects both the 4000-object cap and the <= +2 draw-call budget per map.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { loadMaps } from './helpers/map_harness.mjs';
import { DESTRUCT } from '../src/config_world.js';
import { THRESHOLDS, DestructState } from '../src/destruct_state.js';
import { Destructibles } from '../src/destruct.js';
import { PaneGrid } from '../src/destruct_panes.js';
import { breakSound } from '../src/audio_synth_break.js';
import { batchStaticPasses } from '../src/render_static_batches.js';
import { PropShade } from '../src/destruct_shadow.js';

const { MAPS, MAP_ORDER, build } = await loadMaps();
const { makeMaterials } = await import('../src/materials.js');
const { WorldBuilder } = await import('../src/geo.js');

const NEW_KINDS = ['pot', 'crockery', 'can', 'sign', 'cone', 'chair', 'smallTable', 'fruitCrate', 'marketGoods', 'screen', 'lampFit'];

// Expected minimum / exact counts per map from a survey of the built maps
// (+4 Pier gantry lamps, +16 Port crane floodlights, +4 Town alley lamps wired by REALLIGHT).
const EXPECTED = {
  pier:      { lampFit: 8 },
  bridge:    { lampFit: 6 },
  port:      { lampFit: 24, cone: 4 },
  town:      { bin: 8, pot: 47, crockery: 146, sign: 10, fruitCrate: 12, marketGoods: 18, lampFit: 76 },
  hkcentral: { bin: 7, sign: 12, lampFit: 50 }, // REALGEO: +1 signPost replacing bus shelter that clipped footbridge stair
  namwai:    { bin: 4, sign: 2, lampFit: 10 },
  oceanpark: { bin: 11, sign: 8, lampFit: 52 },
  school:    { smallTable: 18, chair: 52, screen: 24, lampFit: 318 },
  peak:      { bin: 6, sign: 8, screen: 12, lampFit: 92 },
};
// Exact-match checks (maps where the survey gives an exact deterministic instance count).
const EXACT = {
  pier:      { lampFit: 8 },
  bridge:    { lampFit: 6 },
  port:      { lampFit: 24, cone: 4 },
  town:      { bin: 8, pot: 47, crockery: 146, sign: 10, fruitCrate: 12, marketGoods: 18, lampFit: 76 },
  hkcentral: { bin: 7, sign: 12, lampFit: 102 }, // REALGEO: +1 signPost replacing bus shelter that clipped footbridge stair
  namwai:    { bin: 4, sign: 2, lampFit: 10 },
  oceanpark: { bin: 11, sign: 8, lampFit: 52 },
  school:    { smallTable: 18, chair: 52, screen: 24, lampFit: 318 },
  peak:      { bin: 6, sign: 8, screen: 12, lampFit: 92 },
};

// Baseline visible mesh counts measured on commit 8e47e57 with real makeMaterials + batchStaticPasses.
// school: 70 + 8 for the geometry pass of 2026-12-21 (src/school_geo_*.js): eight high/ultra-only batches that
// the tablet and lower tiers hide.
// oceanpark: 45 since the headland wood (one instanced batch of crowns, src/oceanpark_planting.js `canopy`)
// peak: 86 + 1 for the boarded kiosk walls of the photo pass of 2026-12-23 (kioskBoarding in src/peak_materials.js).
// peak: + 1 for the see-through mesh of the catch fence on the lower road's toe wall (round 7, src/peak_catch_fence.js).
const BASELINE_VIS = {
  // hkcentral 171 (was 170): the standing queue beyond the railings (HK_FURNITURE.queue) is one body and one glazing batch, one cell batch went
  // bridge 34 (was 33): the woods on the far banks (src/bridge_banks.js) are one batch
  // bridge 35 (was 34): the signs on the two portals (src/bridge_signs.js) are one batch
  // bridge 48 (was 35): this count is taken with no tier applied, so it holds the High-only and the tablet-only copies
  // together (src/bridge_tier.js): modelled office fronts (glass, pieces, the plain boxes of the other tiers), the
  // stepped banks' rock armour, boats and leaf-card vegetation, and the far woods' tablet-only share: 13 batches.
  // Measured in the game: +16 draw calls on High, +3 on tablet.
  // port 32 (was 30): the ships' sides and boot-topping are two batches of their own (src/port_wear.js)
  // town 68 (was 63, and the count stood at 66 with the +4 allowance): the houses' curtain linen (src/town_room_kit.js) and
  // the dust roads out of town (src/town_horizon.js) are a batch each
  pier: 35, bridge: 48, port: 32, town: 68, hkcentral: 171, namwai: 80, oceanpark: 45, school: 78, peak: 88,
};

function makeRealMaterials() {
  const dummyTex = () => { const t = new THREE.Texture(); t.clone = () => dummyTex(); return t; };
  const T = new Proxy({}, { get: (t, k) => (k in t ? t[k] : (t[k] = { map: dummyTex(), normalMap: dummyTex(), orm: dummyTex() })) });
  return makeMaterials(T);
}

function buildReal(key, M, opts = {}) {
  const wb = new WorldBuilder();
  if (opts.cones) wb.cones = [];
  const warn = console.warn;
  console.warn = () => {};
  try { MAPS[key].build(wb, M, new Proxy({}, { get: () => null })); } finally { console.warn = warn; }
  const group = wb.build();
  if (key === 'town' || key === 'namwai' || key === 'hkcentral') {
    batchStaticPasses(group, key === 'town', key === 'town' ? [0.5, 0.7, 0.5] : null);
  }
  const reg = group.userData.destruct;
  const defs = reg ? reg.finalize(wb.colliders) : [];
  let vis = 0;
  group.traverse((o) => { if (o.isMesh && o.visible && !o.userData.passProxy) vis++; });
  if (key === 'hkcentral') { const n = {}; group.traverse((o) => { if (o.isMesh && o.visible && !o.userData.passProxy) { const m = Array.isArray(o.material) ? o.material[0] : o.material; const k = m.name + (m.userData.hkNear ? ':near' : m.userData.hkFar ? ':far' : '') + (m.vertexColors ? ':vc' : ''); n[k] = (n[k] || 0) + 1; } }); process.stderr.write('VIS ' + JSON.stringify(n) + '\n'); }
  return { wb, group, reg, defs, vis };
}

function makeClient(defs, physics, looseCones = null) {
  const d = Object.create(Destructibles.prototype), patched = [], brokenFx = [], shardFx = [];
  const fx = {
    crack() {}, clearCracks() {}, shatterPane() {},
    shards(...a) { shardFx.push(a); },
    breakProp(...a) { brokenFx.push(a); },
    reset() {},
  };
  Object.assign(d, {
    defs, epoch: 0, pending: [], solids: physics.solids.slice(), state: new DestructState(defs), byCollider: new Map(),
    cars: { reset() {} }, nav: { patch: (c) => patched.push(c), restore() {} }, fx, reg: null,
    game: { physics, mp: false, net: null, audio: null, state: 'live', roster: null, looseCones },
  });
  d.panes = new PaneGrid(defs);
  defs.forEach((x, i) => { if (x.collider) d.byCollider.set(x.collider, i); });
  return { d, patched, brokenFx, shardFx };
}

const rangeOf = (m) => {
  const arr = m.indexed ? m.geo.index.array : m.geo.attributes.position.array, w = m.indexed ? 1 : 3;
  return Array.from(arr.subarray(m.at * w, (m.at + m.len) * w));
};
const rangesOf = (def) => [def.merged, ...(def.extra || [])].filter(Boolean);

test('DESTRUCT, THRESHOLDS and breakSound define every new light-prop kind', () => {
  let s = 1;
  const rnd = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
  for (const kind of NEW_KINDS) {
    assert.ok(DESTRUCT[kind] && DESTRUCT[kind].break > 0, `DESTRUCT.${kind}.break missing`);
    assert.deepEqual(THRESHOLDS[kind], [DESTRUCT[kind].break], `THRESHOLDS.${kind} must match DESTRUCT.${kind}.break`);
    const buf = breakSound(48000, rnd, kind, 1);
    assert.ok(buf instanceof Float32Array && buf.length > 0, `breakSound(${kind}) invalid`);
  }
});

const M = makeRealMaterials();
const BUILT = new Map();
for (const key of MAP_ORDER) BUILT.set(key, buildReal(key, M));

test('every map: registered counts match survey, totals <= 4000, and batches up by at most 4 (2 light, 2 heavy)', () => {
  for (const key of MAP_ORDER) {
    const { defs, vis } = BUILT.get(key);
    assert.ok(defs.length <= DESTRUCT.maxObjects, `${key}: total ${defs.length} exceeds ${DESTRUCT.maxObjects}`);
    // light props may add 2 batches and heavy props (src/destruct_heavy.js, counted in test/destruct_heavy_maps.test.mjs) 2 more
    assert.ok(vis <= BASELINE_VIS[key] + 4, `${key}: visible meshes ${vis} exceeds baseline ${BASELINE_VIS[key]} + 4`);
    const counts = {};
    for (const d of defs) counts[d.kind] = (counts[d.kind] || 0) + 1;
    for (const [kind, minN] of Object.entries(EXPECTED[key] || {})) {
      assert.ok((counts[kind] || 0) >= minN, `${key}: expected >= ${minN} ${kind}, got ${counts[kind] || 0}`);
    }
    for (const [kind, exactN] of Object.entries(EXACT[key] || {})) {
      assert.equal(counts[kind] || 0, exactN, `${key}: expected exactly ${exactN} ${kind}, got ${counts[kind] || 0}`);
    }
  }
});

test('every wired kind breaks at its strength and not below, removes/restores colliders & triangles on reset', () => {
  const { Physics } = globalThis;
  // Test one representative map per kind (including bin on hkcentral & namwai to verify gap fixes)
  const samples = [
    ['hkcentral', 'bin'],
    ['namwai', 'bin'],
    ['oceanpark', 'bin'],
    ['peak', 'bin'],
    ['town', 'pot'],
    ['town', 'crockery'],
    ['town', 'sign'],
    ['hkcentral', 'sign'],
    ['namwai', 'sign'],
    ['oceanpark', 'sign'],
    ['peak', 'sign'],
    ['port', 'cone'],
    ['school', 'chair'],
    ['school', 'smallTable'],
    ['town', 'fruitCrate'],
    ['town', 'marketGoods'],
    ['school', 'screen'],
    ['peak', 'screen'],
    ['pier', 'lampFit'],
    ['town', 'lampFit'],
    ['peak', 'lampFit'],
  ];
  for (const [key, kind] of samples) {
    const { wb, defs } = BUILT.get(key);
    const idx = defs.findIndex((d) => d.kind === kind);
    assert.ok(idx >= 0, `${key}: no ${kind} found`);
    const def = defs[idx];
    const rs = rangesOf(def);
    assert.ok(rs.length > 0, `${key} ${kind}: expected triangle ranges`);
    const before = rs.map(rangeOf);
    const solids = wb.colliders.slice();
    const physics = { solids, groundY: () => 0, boxFree: () => true, los: () => true };
    const { d, patched } = makeClient(defs, physics);
    const hp = DESTRUCT[kind].break;
    const n0 = physics.solids.length;

    // Just below threshold: stays intact
    if (hp > 1) {
      d.damage(idx, hp - 1, null, null);
      assert.equal(d.state.level[idx], 0, `${key} ${kind} broke below strength ${hp}`);
    }
    // Reaches threshold: breaks
    d.damage(idx, 1, null, null);
    assert.equal(d.state.level[idx], 1, `${key} ${kind} did not break at strength ${hp}`);
    for (const m of rs) {
      const r = rangeOf(m);
      assert.ok(r.every((v) => v === r[0]), `${key} ${kind} triangles not collapsed`);
    }
    if (def.collider) {
      assert.equal(physics.solids.length, n0 - 1, `${key} ${kind} collider not removed`);
      assert.ok(!physics.solids.includes(def.collider));
      assert.deepEqual(patched, [def.collider]);
    } else {
      assert.equal(physics.solids.length, n0, `${key} ${kind} decor should not alter solids`);
    }
    // Reset restores triangles & collider
    d.reset(1);
    assert.deepEqual(rs.map(rangeOf), before, `${key} ${kind} triangles not restored on reset`);
    if (def.collider) assert.ok(physics.solids.includes(def.collider), `${key} ${kind} collider not restored`);
  }
});

test('object ids and boxes are identical across two builds of every map (including HK Central cache)', () => {
  for (const key of MAP_ORDER) {
    const a = BUILT.get(key).defs;
    const b = buildReal(key, M).defs;
    assert.equal(b.length, a.length, `${key}: def count changed on second build`);
    for (let i = 0; i < a.length; i++) {
      assert.equal(b[i].kind, a[i].kind, `${key} id ${i}: kind mismatch`);
      for (const k of ['minX', 'minY', 'minZ', 'maxX', 'maxY', 'maxZ']) {
        assert.ok(Math.abs(b[i].box[k] - a[i].box[k]) < 1e-4, `${key} id ${i} ${k} mismatch`);
      }
    }
  }
});

test('port instanced traffic cones register identically with wb.cones=[] and hide/restore via LooseCones', async () => {
  const { buildCones } = await import('../src/loose_cones.js');
  const { wb, defs } = buildReal('port', M, { cones: true });
  const cones = defs.filter((d) => d.kind === 'cone');
  assert.equal(cones.length, 4, 'port should register 4 instanced cones');
  const lc = buildCones(wb, M);
  assert.ok(lc && lc.meshes.length === 2, 'LooseCones should use 2 instanced meshes');
  const physics = { solids: wb.colliders.slice(), groundY: () => 0, boxFree: () => true, los: () => true };
  const { d } = makeClient(defs, physics, lc);
  const idx = defs.findIndex((x) => x.kind === 'cone');
  d.damage(idx, DESTRUCT.cone.break - 1, null, null);
  assert.equal(d.state.level[idx], 0);
  d.damage(idx, 1, null, null);
  assert.equal(d.state.level[idx], 1);
  const mat = new THREE.Matrix4();
  lc.meshes[0].getMatrixAt(defs[idx].coneIdx, mat);
  assert.equal(mat.elements[0], 0, 'broken cone instance should be zero-scaled');
  d.reset(1);
  lc.meshes[0].getMatrixAt(defs[idx].coneIdx, mat);
  assert.notEqual(mat.elements[0], 0, 'reset should restore cone instance');
});

test('cloned geometries (e.g. GLB jerrycans) get distinct triangle ranges instead of clobbering shared userData', async () => {
  const { beginWorld, registryOf } = await import('../src/destruct_registry.js');
  const wb = new WorldBuilder();
  const reg = beginWorld(wb, M);
  const template = new THREE.BoxGeometry(0.3, 0.4, 0.2);
  const mat = new THREE.MeshStandardMaterial({ color: 0x334422 });
  const a = template.clone().translate(-18, 2.4, 3);
  const b = template.clone().translate(18, 2.4, -3);
  assert.equal(a.userData, b.userData, 'Three r170 clone() shares userData by reference');
  wb.add(mat, a); reg.decor('can', [a]);
  wb.add(mat, b); reg.decor('can', [b]);
  wb.build();
  const defs = reg.finalize(wb.colliders);
  assert.equal(defs.length, 2);
  assert.notEqual(defs[0].merged.at, defs[1].merged.at, 'each cloned prop must have its own merged triangle offset');
  const physics = { solids: [], groundY: () => 0, boxFree: () => true, los: () => true };
  const { d } = makeClient(defs, physics);
  const before1 = rangeOf(defs[1].merged);
  d.damage(0, DESTRUCT.can.break, null, null);
  const after0 = rangeOf(defs[0].merged);
  assert.ok(after0.every((v) => v === after0[0]), 'first can triangles collapsed');
  assert.deepEqual(rangeOf(defs[1].merged), before1, 'second can triangles must stay intact');
});

// MERGEFIX: a collider-less light prop collapses its vertices as well as its triangles (src/destruct_shadow.js,
// so its sun shadow goes too); the reset must put both back (src/destruct.js reset: `!d.collider && d.shade`).
test('a broken collider-less light prop (lamp fitting, crockery, screen) gets its triangles AND vertices back on reset', () => {
  for (const [key, kind] of [['school', 'lampFit'], ['town', 'crockery'], ['peak', 'lampFit'], ['school', 'screen'], ['town', 'fruitCrate']]) {
    const { wb, defs } = BUILT.get(key);
    const idx = defs.findIndex((d) => d.kind === kind), def = defs[idx];
    const physics = { solids: wb.colliders.slice(), groundY: () => 0, boxFree: () => true, los: () => true };
    const { d } = makeClient(defs, physics);
    d.shade = new PropShade();
    const rs = rangesOf(def), before = rs.map(rangeOf), pos0 = rs.map((m) => Array.from(m.geo.attributes.position.array));
    const verts = rs.map((m) => [...new Set(rangeOf(m))]);
    d.damage(idx, 1e6, null, null);
    assert.equal(d.state.level[idx], 1, `${key} ${kind} broke`);
    rs.forEach((m, k) => {
      const p = m.geo.attributes.position.array;
      const v0 = verts[k][0] * 3; // collapsed onto one point (src/destruct_shadow.js collapseVerts)
      assert.ok(verts[k].length > 1 && verts[k].every((v) => p[v * 3] === p[v0] && p[v * 3 + 1] === p[v0 + 1] && p[v * 3 + 2] === p[v0 + 2]), `${key} ${kind}: vertices collapsed`);
    });
    d.reset(1);
    assert.deepEqual(rs.map(rangeOf), before, `${key} ${kind}: triangles back`);
    rs.forEach((m, k) => assert.deepEqual(Array.from(m.geo.attributes.position.array), pos0[k], `${key} ${kind}: vertices back`));
  }
});

test('no two breakable objects of any map own the same triangles (one would restore the other collapsed)', () => {
  for (const key of MAP_ORDER) {
    const { defs } = BUILT.get(key), byGeo = new Map();
    defs.forEach((x, i) => { for (const r of rangesOf(x)) (byGeo.get(r.geo) || byGeo.set(r.geo, []).get(r.geo)).push([r.at, r.at + r.len, i]); });
    for (const list of byGeo.values()) {
      list.sort((a, b) => a[0] - b[0]);
      for (let k = 1; k < list.length; k++) assert.ok(list[k][0] >= list[k - 1][1], `${key}: ${defs[list[k - 1][2]].kind} #${list[k - 1][2]} and ${defs[list[k][2]].kind} #${list[k][2]} share triangles`);
    }
  }
});
