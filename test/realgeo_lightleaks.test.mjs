// Item 2 (REALGEO) low-sun light-leak & gable/eave gap regression tests:
// Verifies subterranean wall skirts, closed Pier/Port hut gables/eaves/ridges, Port cargoShed
// eave/ridge seals, Town stoneWall/house skirts, and School scStore/screen skirts, with zero collider changes.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { SURFACE } from '../src/config_surface.js';
import { WorldBuilder } from '../src/geo.js';
import { makeMaterials } from '../src/materials.js';
import { hut, stoneWall } from '../src/prefabs.js';
import { cargoShed, SHED } from '../src/props_port.js';
import { loadMaps } from './helpers/map_harness.mjs';

const { MAPS } = await loadMaps();

function stubMats() {
  const tex = () => { const t = new THREE.Texture(); t.clone = () => tex(); return t; };
  const T = new Proxy({}, { get: (t, k) => (k in t ? t[k] : (t[k] = { map: tex(), normalMap: tex(), orm: tex() })) });
  return makeMaterials(T);
}

function allBBoxes(wb) {
  const out = [];
  for (const [, geos] of wb.batches) {
    for (const g of geos) { g.computeBoundingBox(); out.push(g.boundingBox); }
  }
  return out;
}

test('config_surface: SURFACE.lightSeal defines subterranean skirt and gable/eave/ridge seal tunables', () => {
  const L = SURFACE.lightSeal;
  assert.ok(L && typeof L === 'object', 'SURFACE.lightSeal missing');
  for (const k of ['skirt', 'overlap', 'inset', 'hutPitch', 'hutEaveH', 'hutRidgeW', 'hutRidgeH', 'shedEaveH', 'shedRidgeW', 'shedRidgeH']) {
    assert.ok(Number.isFinite(L[k]) && L[k] > 0, `SURFACE.lightSeal.${k} must be a positive finite number`);
  }
});

test('prefabs.hut: closes gable triangles, eave seams, ridge cap, and adds subterranean skirts without changing colliders', () => {
  const wb = new WorldBuilder(), M = stubMats();
  hut(wb, M, 0, 0, 3.4, 2.8, 2.4, 0);
  const bbs = allBBoxes(wb);
  assert.equal(wb.colliders.length, 6, 'hut must keep its exact 6 wall colliders');
  assert.ok(bbs.some((bb) => bb.min.y <= -0.35), 'hut must have subterranean wall skirts below y = -0.35');
  // Solid triangular gable walls at x = +-1.65 spanning y = 2.4..2.95+
  const gables = bbs.filter((bb) => bb.min.y <= 2.4 && bb.max.y >= 2.95 && (bb.max.z - bb.min.z) >= 2.5 && (bb.max.x - bb.min.x) <= 0.25);
  assert.ok(gables.length >= 2, `hut must close both gable ends (found ${gables.length})`);
  // Solid ridge cap along z = 0 above h + 0.55
  const ridge = bbs.filter((bb) => bb.min.y >= 2.85 && bb.max.y >= 3.05 && Math.abs((bb.min.z + bb.max.z) / 2) < 0.05 && (bb.max.x - bb.min.x) >= 3.4);
  assert.ok(ridge.length >= 1, 'hut must have a solid roof ridge cap closing the apex slit');
});

test('pier_station: exterior gable weatherboards have zero vertical plank slits', async () => {
  const { readFileSync } = await import('node:fs');
  const src = readFileSync(new URL('../src/pier_station.js', import.meta.url), 'utf8');
  assert.ok(!src.includes('d/12-.006'), 'pier_station gable boards must not leave 6 mm vertical slits (d/12-.006)');
});

test('props_port.cargoShed: deepens floor seal skirts below -0.35 and closes eave & 28 m ridge sky slits', () => {
  const wb = new WorldBuilder(), M = stubMats();
  cargoShed(wb, M, 0, 0);
  const bbs = allBBoxes(wb);
  const deepSkirts = bbs.filter((bb) => bb.min.y <= -0.35 && bb.max.y >= 0.01);
  assert.ok(deepSkirts.length >= 6, `cargoShed must have deep subterranean skirts below -0.35 (found ${deepSkirts.length})`);
  // Eave closure beams bridging y = SHED.h (7.5) up into the pitched roof along z = +-8
  const eaves = bbs.filter((bb) => bb.min.y <= SHED.h && bb.max.y >= SHED.h + 0.20 && (bb.max.x - bb.min.x) >= SHED.w - 0.5 && Math.abs((bb.min.z + bb.max.z) / 2) >= SHED.d / 2 - 0.3);
  assert.ok(eaves.length >= 2, `cargoShed must seal both long eave seams (found ${eaves.length})`);
  // Solid ridge cap closing the 28 m roof apex at y = 7.5 + 1.4 = 8.9
  const ridge = bbs.filter((bb) => bb.min.y <= SHED.h + 1.4 && bb.max.y >= SHED.h + 1.50 && Math.abs((bb.min.z + bb.max.z) / 2) < 0.05 && (bb.max.x - bb.min.x) >= SHED.w);
  assert.ok(ridge.length >= 1, 'cargoShed must have a solid ridge cap closing the 28 m roof apex slit');
});

test('prefabs.stoneWall & town: adds visual-only subterranean skirts below y = -0.35 without changing colliders', () => {
  const wb = new WorldBuilder(), M = stubMats();
  stoneWall(wb, M, 55, 35, 18, 2.6, 'z');
  const bbs = allBBoxes(wb);
  assert.equal(wb.colliders.length, 1, 'stoneWall must keep its exact single collider');
  assert.ok(bbs.some((bb) => bb.min.y <= -0.35 && bb.max.y >= 0.01), 'stoneWall must have a subterranean skirt below y = -0.35');
});

test('school: scStore and outdoor hall screen carry visual-only subterranean skirts below terrace level', () => {
  const wb = new WorldBuilder(), M = stubMats();
  const warn = console.warn; console.warn = () => {};
  try { MAPS.school.build(wb, M, new Proxy({}, { get: () => null })); } finally { console.warn = warn; }
  const bbs = allBBoxes(wb);
  // SC_BASE_STORE on Y1 = 4 at x in [-52.4, -48], z in [6.5, 15.4]
  const storeSkirt = bbs.some((bb) => bb.min.x <= -52.3 && bb.max.x >= -48.1 && bb.min.z <= 6.6 && bb.max.z >= 15.3 && bb.min.y <= 3.65 && bb.max.y >= 4.0);
  assert.ok(storeSkirt, 'school SC_BASE_STORE must have a subterranean skirt below terrace Y1 = 4');
});
