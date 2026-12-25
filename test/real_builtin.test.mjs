// The built-in carbine, pump shotgun, bolt-action rifle and revolver are drawn with real models when the weapons
// pack is there (src/config_service.js REAL_BUILTIN). Looks only: ids, names and gameplay stay as they are.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import { WEAPONS } from '../src/config.js';
import {
  REAL_BUILTIN, REAL_ASSET_IDS, REAL_HOLD, REAL_HANDS, REAL_PIVOT, REAL_MAG, SERVICE_IDS, SERVICE_BASE, SERVICE_FRAMING, realAsset, realBase,
} from '../src/config_service.js';
import { installServiceModel, builtinModel, serviceRecord } from '../src/weapon_service_model.js';
import { worldExtras } from '../src/weapon_real_world.js';
import { boxMagazine } from '../src/weapon_real_extras.js';
import { FP_SEAT } from '../src/viewmodel_config.js';

const manifest = (id) => JSON.parse(fs.readFileSync(new URL(`../assets/weapons_real/${id}.json`, import.meta.url), 'utf8'));

test('a replaced built-in keeps its id and base; a service weapon keeps its own asset', () => {
  for (const [id, asset] of Object.entries(REAL_BUILTIN)) {
    assert.ok(WEAPONS[id], id);
    assert.equal(realAsset(id), asset);
    assert.equal(realBase(id), id);
    assert.equal(SERVICE_IDS.includes(asset), false, 'an asset id is not a weapon id');
    assert.equal(WEAPONS[asset], undefined);
  }
  for (const id of SERVICE_IDS) { assert.equal(realAsset(id), id); assert.equal(realBase(id), SERVICE_BASE[id]); }
  assert.equal(realAsset('knife'), undefined);
  assert.equal(realBase('toString'), undefined);
  assert.deepEqual(REAL_ASSET_IDS, [...SERVICE_IDS, ...Object.values(REAL_BUILTIN)]);
});

test('every pack model has its files, a muzzle on the bore axis and hand fits for the current seating', () => {
  for (const id of Object.values(REAL_BUILTIN)) {
    const m = manifest(id);
    for (const f of [`${id}.glb`, `${id}_lod.glb`]) {
      assert.ok(fs.existsSync(new URL(`../assets/weapons_real/${f}`, import.meta.url)), f);
    }
    assert.equal(m.anchors.muzzle[0], 0); assert.equal(m.anchors.muzzle[1], 0);
    assert.ok(m.anchors.muzzle[2] < -0.15, `${id} muzzle forward`);
    assert.equal(m.handFits && m.handFits.rev, FP_SEAT.rev, `${id}: hand fits baked for seating rev ${FP_SEAT.rev}`);
    assert.ok(m.handFits.full, `${id}: fits for the full model`);
  }
});

test('the replaced model remembers the procedural one, which later real models still stand on', () => {
  const procedural = { group: {}, hands: {} }, real = { serviceId: 'scarl' }, models = { ar: procedural };
  assert.equal(builtinModel(models, 'ar'), procedural);
  installServiceModel(models, 'ar', real);
  assert.equal(models.ar, real);
  assert.equal(builtinModel(models, 'ar'), procedural, 'the service rifles based on it keep their starting hand poses');
  assert.equal(builtinModel(models, 'nothing'), undefined);
});

const sibling = () => ({
  hands: { r: [0, -0.05, 0.06, 0.2, -0.5, 0.3, 0, -0.9, 0.4, 1, 0, 0.2], l: [0, -0.06, 0.05, -0.2, -0.5, 0.3, 0, -0.9, 0.4, -1, 0, 0.1] },
  grip: { r: 'handgun', l: 'support' }, hip: [0.13, -0.03, -0.5], hipRot: [0, 0.25, 0.3], adsZ: -0.56,
  reloadPose: 'x', pumpTravel: 0.07, kick: 0.06,
});

test('a replacement keeps the feel fields of the weapon it replaces; a handgun keeps its whole hold', () => {
  const s = sibling();
  const pump = serviceRecord({ manifest: manifest('w1300') }, s);
  assert.equal(pump.serviceId, 'w1300');
  assert.equal(pump.pumpTravel, 0.07); assert.equal(pump.kick, 0.06); assert.equal(pump.reloadPose, 'x');
  assert.notDeepEqual(pump.hip, s.hip, 'a long gun is held by its own anchors');
  const service = serviceRecord({ manifest: manifest('benelli') }, s);
  assert.equal(service.pumpTravel, undefined, 'a service weapon takes nothing it did not take before');
  assert.ok(REAL_HOLD.includes('python'));
  const python = serviceRecord({ manifest: manifest('python') }, s);
  for (const side of ['r', 'l']) { // the procedural hold, moved down the longer grip; the directions are kept
    assert.ok(Math.abs(python.hands[side][1] - s.hands[side][1] - REAL_HANDS.python[side].shift[1]) < 1e-9);
    assert.deepEqual(python.hands[side].slice(3), s.hands[side].slice(3));
  }
  assert.deepEqual(python.grip, s.grip);
  assert.deepEqual(python.hip, s.hip); assert.equal(python.adsZ, s.adsZ);
  assert.equal(python.sightY, manifest('python').anchors.sightRear[1]);
});

test('the revolver cylinder turns about its own axis: the pivot lies at the middle of the part', () => {
  const box = manifest('python').parts.cyl, p = REAL_PIVOT.python.cyl;
  for (const i of [0, 1, 2]) assert.ok(Math.abs(p[i] - (box.min[i] + box.max[i]) / 2) < 0.001, `axis ${i}`);
  const h = manifest('python').parts.hammer, hp = REAL_PIVOT.python.hammer;
  assert.ok(hp[1] < (h.min[1] + h.max[1]) / 2 && hp[1] > h.min[1], 'the hammer turns about its foot');
});

test('the bolt-action rifle gets a scope and a magazine on its small copy; both sit where the full model has them', () => {
  const extras = worldExtras('r700');
  assert.ok(extras.length >= 2);
  const box = new THREE.Box3();
  for (const g of extras) {
    assert.ok(g.index && g.attributes.position && g.attributes.color && g.attributes.normal, 'indexed, vertex-coloured');
    g.computeBoundingBox(); box.union(g.boundingBox);
  }
  const sc = SERVICE_FRAMING.scope.r700, mag = REAL_MAG.r700;
  assert.ok(box.max.y > sc.axis && box.max.y < sc.axis + 0.05, 'scope above the rail');
  assert.ok(box.min.y < mag.at[1] - mag.h / 2 + 0.01 && box.min.y > -0.1, 'magazine below the stock');
  assert.ok(box.min.z > sc.front - 0.02 && box.max.z < sc.rear + 0.02);
  assert.deepEqual(worldExtras('ak12'), []);
});

test('the built magazine is a part of its own at the well', () => {
  const mat = new THREE.MeshStandardMaterial(), M = new Proxy({}, { get: () => mat });
  const mag = boxMagazine(M, REAL_MAG.r700);
  assert.deepEqual(mag.position.toArray(), REAL_MAG.r700.at);
  const box = new THREE.Box3().setFromObject(mag), size = box.getSize(new THREE.Vector3());
  assert.ok(size.y > REAL_MAG.r700.h * 0.9 && size.y < REAL_MAG.r700.h * 1.6);
  assert.ok(size.x <= REAL_MAG.r700.w + 0.004);
});
