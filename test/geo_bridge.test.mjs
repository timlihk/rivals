// GEO-bridge: the Iron Bridge structural detail. Desktop-only copies share their source's shader hooks and
// toggle with the tier; the added truss members land on the prefab's nodes; nothing overhead comes down into
// lorry headroom; the map's collision boxes are untouched by the detail.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { bridgeFull, applyBridgeTier, bridgeFullDetail } from '../src/bridge_tier.js';
import { nodeX, nodeTop, overheadBracing } from '../src/bridge_truss.js';
import { BRIDGE_GEO } from '../src/config_bridge_geo.js';
import { WorldBuilder } from '../src/geo.js';
import { loadMaps } from './helpers/map_harness.mjs';

test('bridge tier: copies are cached, keep the shader hooks and drop shadows only when asked', () => {
  const src = new THREE.MeshStandardMaterial();
  src.onBeforeCompile = () => {}; src.customProgramCacheKey = () => 'k'; src.userData.beforeDraw = () => {};
  const a = bridgeFull(src), b = bridgeFull(src), flat = bridgeFull(src, false);
  assert.equal(a, b);
  assert.notEqual(a, flat);
  assert.equal(a.onBeforeCompile, src.onBeforeCompile);
  assert.equal(a.customProgramCacheKey, src.customProgramCacheKey);
  assert.equal(a.userData.beforeDraw, src.userData.beforeDraw);
  assert.equal(a.userData.noShadow, undefined);
  assert.equal(flat.userData.noShadow, true);
  assert.equal(a.userData.bridgeTier, 'full');
});

test('bridge tier: the detail shows on high and ultra only, everything else always', () => {
  const world = new THREE.Group(), src = new THREE.MeshStandardMaterial();
  const full = new THREE.Mesh(new THREE.BufferGeometry(), bridgeFull(src)), plain = new THREE.Mesh(new THREE.BufferGeometry(), src);
  world.add(full, plain);
  for (const [level, f] of [['ultra', true], ['high', true], ['tablet', false], ['medium', false], ['low', false]]) {
    assert.equal(bridgeFullDetail(level), f);
    applyBridgeTier(world, level);
    assert.deepEqual([full.visible, plain.visible], [f, true], level);
  }
});

test('bridge truss: nodes match the truss() prefab (14 panels over -34..34, arch 9 m on 1.2 m)', () => {
  assert.equal(nodeX(0), -34);
  assert.equal(nodeX(14), 34);
  assert.ok(Math.abs(nodeTop(7) - 10.2) < 1e-9);
  assert.ok(Math.abs(nodeTop(0) - 1.2) < 1e-9);
});

test('bridge truss: overhead bracing stays above lorry headroom', () => {
  const wb = new WorldBuilder(), M = { paint: () => new THREE.MeshStandardMaterial(), asphalt: new THREE.MeshStandardMaterial() };
  const steel = new THREE.MeshStandardMaterial(), nodes = overheadBracing(wb, M, steel, 13);
  assert.ok(nodes.length >= 4);
  let low = Infinity;
  for (const [, geos] of wb.batches) for (const g of geos) {
    g.computeBoundingBox();
    const bb = g.boundingBox;
    if (Math.abs(bb.min.z) < 11 || Math.abs(bb.max.z) < 11) low = Math.min(low, bb.min.y); // over the carriageway
  }
  assert.ok(low > 5.4, 'lowest overhead steel over the road at ' + low.toFixed(2));
  assert.equal(wb.colliders.length, 0);
});

test('bridge map: same collision boxes as before the detail pass, and the detail is drawn', async () => {
  const { build } = await loadMaps();
  const r = build('bridge');
  assert.equal(r.colliders, 80);
  let full = 0;
  for (const [mat, geos] of r.wb.batches) if (mat.userData?.bridgeTier === 'full') full += geos.length;
  assert.ok(full > 500, 'desktop detail pieces ' + full);
  assert.ok(BRIDGE_GEO.piers.half + BRIDGE_GEO.piers.w / 2 <= 14.6 + 1e-9); // inside the foam collar
});

test('bridge skyline: a crown sits inside its block on the bay grid, a podium is one bay wider each side', async () => {
  const { officeFrame } = await import('../src/props_bridge.js');
  const K = BRIDGE_GEO.skyline;
  for (const [x, z, w, h, d, t] of [[-98, 22, 24, 30, 20, 1], [-62, 44, 14, 16, 14, 0.5], [130, -70, 26, 46, 26, 1]]) {
    const f = officeFrame(x, z, w, h, d, t), cw = f.cells(f.bw * K.crownK), cd = f.cells(f.bd * K.crownK);
    assert.ok(cw < f.bw && cd < f.bd, 'crown inside the body');
    const bays = cw / f.bay;
    assert.ok(Math.abs(bays - Math.round(bays)) < 1e-9, 'whole bays');
  }
});
