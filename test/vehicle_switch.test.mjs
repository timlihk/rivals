// VEHSWITCH unit tests: placement bridge, live procedural -> real swap, lite-map LOD options,
// night lamp emissive calibration, HK taxi silver roof, Nam Wai elevation/noPlate, and destruct rebind.
import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import * as THREE from 'three';
import { CAR_TYPES } from '../src/vehicle_types.js';
import { CLEAN } from '../src/vehicle_look.js';
import { ASSET_PACK_CONFIG } from '../src/asset_pack_format.js';
import { Cars } from '../src/destruct_cars.js';

registerHooks({
  load(url, ctx, next) {
    if (!url.endsWith('.glb')) return next(url, ctx);
    return {
      shortCircuit: true,
      format: 'module',
      source: 'import fs from "node:fs"; export default fs.readFileSync(new URL(import.meta.url));',
    };
  },
});

const {
  preloadRealVehicle, realVehicleParts, placeVehicle, boxTruck,
  canUseRealVehicle, isEnabledRealType, realMapOpts,
} = await import('../src/vehicle_real.js');
const {
  setRealVehicleBackend, placeVehicleSmart, boxTruckSmart, vehiclePlanOf,
} = await import('../src/vehicle_real_hook.js');
const { swapMapVehicles, mapNeedsVehicleSwap, mapVehicleTypes, mapWantsRealVehicles } = await import('../src/vehicle_real_pack.js');

const quick = { budgetMs: 20, schedule: async () => {} };
const rgb = [0.5, 0.035, 0.035];
const makeBuilder = () => {
  const cols = [];
  return {
    colliders: cols,
    collider(...a) { cols.push({ minX: a[0], minY: a[1], minZ: a[2], maxX: a[3], maxY: a[4], maxZ: a[5], ...(a[6] || {}) }); },
    build() { return new THREE.Group(); },
  };
};

test('maps placing replaceable road vehicles request their pack', () => {
  assert.ok(!ASSET_PACK_CONFIG.vehicleMaps.includes('town'), 'procedural town cars do not request the vehicle pack');
  for (const map of ['bridge', 'port', 'hkcentral', 'namwai', 'peak']) {
    assert.ok(ASSET_PACK_CONFIG.vehicleMaps.includes(map), 'missing vehicleMap: ' + map);
  }
});

test('a map wants the modelled vehicles before any is decoded (match prep decodes them behind the loading screen)', () => {
  const world = (entries) => ({ userData: { vehiclePlan: { entries } } });
  assert.equal(mapWantsRealVehicles(world([{ type: 'sedan', isReal: false }])), true, 'a procedural saloon the pack can draw');
  assert.equal(mapWantsRealVehicles(world([{ type: 'van', isReal: false }])), false, 'the van model is switched off');
  assert.equal(mapWantsRealVehicles(world([{ type: 'sedan', isReal: true }])), false, 'already the model');
  assert.equal(mapWantsRealVehicles({ userData: {} }), false, 'a map without road vehicles');
});

test('van is disabled by default due to 0.80 scale height gate; other five types are enabled', () => {
  assert.equal(isEnabledRealType('van'), false);
  for (const t of ['sedan', 'hatch', 'estate', 'pickup', 'boxtruck']) {
    assert.equal(isEnabledRealType(t), true, t);
  }
});

test('realMapOpts upgrades lite maps to tight-radius near/far LOD for real vehicles', () => {
  assert.deepEqual(realMapOpts({ lite: false }), { lite: false });
  const opt = realMapOpts({ lite: true, y: 2.7, noPlate: true });
  assert.equal(opt.lite, false);
  assert.equal(opt.y, 2.7);
  assert.equal(opt.noPlate, true);
  assert.ok(opt.lodDist > 0 && opt.lodDist < 35);
});

test('night lamp emissive calibration boosts lit lamps and zeros unlit lamps; noPlate and roofRgb work', async () => {
  await preloadRealVehicle('sedan', quick);
  const lit = realVehicleParts(CAR_TYPES.sedan, rgb, { ...CLEAN, lit: 1 }, 'near', { noPlate: true, roofRgb: [0.74, 0.75, 0.76] });
  const dark = realVehicleParts(CAR_TYPES.sedan, rgb, { ...CLEAN, lit: 0 }, 'near');
  assert.equal(lit.plate.length, 0, 'noPlate omits plates');
  assert.equal(dark.plate.length, 1, 'default includes plates');
  const ta = lit.trim[0].attributes.aux, tc = lit.trim[0].attributes.color;
  const da = dark.trim[0].attributes.aux;
  let maxEmissive = 0, darkGlow = 0;
  for (let i = 0; i < ta.count; i++) {
    const z = ta.getZ(i);
    if (z > 0) maxEmissive = Math.max(maxEmissive, Math.max(tc.getX(i), tc.getY(i), tc.getZ(i)) * z);
    if (da.getZ(i) > 0) darkGlow++;
  }
  assert.ok(maxEmissive >= 0.35, 'lit night lamp reaches visible emissive: ' + maxEmissive);
  assert.equal(darkGlow, 0, 'unlit vehicle has zero lamp glow');
  // Silver roof check: roof vertices above y > 1.37 should be bright silver (neutral RGB > 0.45 linear)
  const pp = lit.paint[0].attributes.position, pn = lit.paint[0].attributes.normal, pc = lit.paint[0].attributes.color;
  let silverVerts = 0;
  for (let i = 0; i < pp.count; i++) {
    if (pp.getY(i) > 1.39 && pn.getY(i) > 0.7 && pc.getX(i) > 0.4 && pc.getY(i) > 0.4 && pc.getZ(i) > 0.4) silverVerts++;
  }
  assert.ok(silverVerts > 10, 'HK taxi silver roof painted on real sedan: ' + silverVerts);
});

test('placeVehicleSmart falls back to procedural without backend, then live-swaps to real preserving destruct state', async () => {
  await Promise.all(['sedan', 'boxtruck'].map((t) => preloadRealVehicle(t, quick)));
  // Simulate pre-pack build (no backend yet)
  setRealVehicleBackend(null);
  const b = makeBuilder(), M = {};
  placeVehicleSmart(b, M, CAR_TYPES.sedan, -10, 5, 0, rgb, CLEAN, { y: 1.8 });
  placeVehicleSmart(b, M, CAR_TYPES.van, 10, 5, 0, rgb, CLEAN, { y: 1.8 });
  boxTruckSmart(b, M, 0, -5, { axis: 'z', dir: 1, seed: 4 });
  b.collider(-12.2, 1.8, 4.08, -7.8, 3.26, 5.92, { surface: 'metal' });
  b.collider(7.65, 1.8, 4.1, 12.35, 3.7, 5.9, { surface: 'metal' });
  const world = b.build();

  const plan = vehiclePlanOf(world);
  assert.equal(plan.entries.length, 3);
  assert.equal(plan.entries.every((e) => !e.isReal), true);
  assert.deepEqual(mapVehicleTypes(world), ['sedan', 'van', 'boxtruck']);

  // Damage sedan tyre + windscreen BEFORE the live swap
  const cars = new Cars(world.userData.vehicles, b.colliders);
  assert.equal(cars.cars.length, 2, 'sedan and van registered; boxtruck has spec=null');
  const sedanCar = cars.cars[0];
  const tyrePart = sedanCar.parts.find((p) => p.key === 'tyre0');
  const wsPart = sedanCar.parts.find((p) => p.key === 'ws');
  cars.setPart(sedanCar, tyrePart, 1);
  cars.setPart(sedanCar, wsPart, 2);
  assert.equal(sedanCar.flats.has(0), true);
  assert.ok(sedanCar.bits > 0);

  // Restore backend and run live swap
  setRealVehicleBackend({ canUse: canUseRealVehicle, placeVehicle, boxTruck, realOpts: realMapOpts });
  assert.equal(mapNeedsVehicleSwap(world), true);
  const game = { world, mapKey: 'test', destruct: { cars }, renderer: { shadowMap: { needsUpdate: false } } };
  const res = await swapMapVehicles(game, { sliceMs: 100, schedule: async () => {} });
  assert.equal(res.swapped, true);
  assert.equal(res.realCount, 2, 'sedan + boxtruck swapped; van stays procedural');
  assert.equal(res.totalCount, 3);
  assert.equal(mapNeedsVehicleSwap(world), false);
  assert.equal(world.userData.vehicles[0].realSpec.kind, 'sedan');
  assert.equal(world.userData.vehicles[0].matrix.elements[13], 1.8, 'elevation y preserved');
  assert.equal(world.userData.vehicles[1].realSpec, undefined, 'van remains procedural');
  assert.equal(world.userData.vehicles[2].realSpec.kind, 'boxtruck');

  // Verify destruct_cars.rebind preserved flat tyre and glass bits on the new real sedan!
  assert.equal(sedanCar.v, world.userData.vehicles[0]);
  assert.equal(sedanCar.flats.has(0), true);
  assert.ok(sedanCar.bits > 0);
  // Resetting clears both matrix tilt and real tyre flat
  cars.reset();
  assert.equal(sedanCar.flats.size, 0);
  assert.equal(sedanCar.bits, 0);
});

test('swapMapVehicles aborts cleanly if game.world changes mid-swap', async () => {
  await preloadRealVehicle('sedan', quick);
  setRealVehicleBackend(null);
  const b = makeBuilder(), M = {};
  placeVehicleSmart(b, M, CAR_TYPES.sedan, 0, 0, 0, rgb, CLEAN);
  const world = b.build();
  setRealVehicleBackend({ canUse: canUseRealVehicle, placeVehicle, boxTruck, realOpts: realMapOpts });
  const other = new THREE.Group();
  const game = { world, mapKey: 'town' };
  const res = await swapMapVehicles(game, {
    sliceMs: 0,
    schedule: async () => { game.world = other; },
  });
  assert.equal(res.swapped, false);
  assert.equal(other.children.length, 0, 'new world untouched');
});
