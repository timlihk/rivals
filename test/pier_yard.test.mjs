import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { WorldBuilder } from '../src/geo.js';
import { pierMaterials } from '../src/pier_materials.js';
import { harbourYard } from '../src/pier_yard.js';
import { pierEffects } from '../src/config_pier.js';
import { PIER_LAMPS, lampU, updateLamps } from '../src/pier_light.js';
import { ARENA } from '../src/world.js';

const base = () => {
  const m = () => new THREE.MeshStandardMaterial();
  return { wood: m(), rubber: m(), glass: m(), lampOff: m() };
};

test('the harbour yard is scenery: it adds geometry and no collider', () => {
  const b = new WorldBuilder(), M = pierMaterials(base());
  harbourYard(b, M);
  assert.equal(b.colliders.length, 0);
  const world = b.build();
  let triangles = 0;
  world.traverse((o) => { if (o.isMesh) triangles += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3; });
  assert.ok(triangles > 5000, 'yard was built');
  assert.ok(triangles < 40000, 'yard stays within its triangle allowance: ' + triangles);
});

test('lamp list fits the shader array and every lamp hangs over or beside the deck', () => {
  assert.ok(PIER_LAMPS.length <= 8);
  for (const [x, y, z, w] of PIER_LAMPS) {
    assert.ok(x > ARENA.minX && x < ARENA.maxX && z > ARENA.minZ && z < ARENA.maxZ);
    assert.ok(y > 5 && w > 0);
  }
});

test('lamp, bounce and detail switches follow the tier', () => {
  assert.equal(pierEffects('tablet').lamps, pierEffects('high').lamps);
  assert.ok(pierEffects('medium').lamps < pierEffects('high').lamps);
  assert.equal(pierEffects('low').lamps, 0);
  assert.equal(pierEffects('medium').detail, 0);
  const sun = new THREE.Vector3(.925, .136, .355).normalize(), daylight = { bounce: [.185, .15, .118] };
  updateLamps(pierEffects('low'), daylight, sun);
  assert.equal(lampU.pierLampCount.value, 0);
  updateLamps(pierEffects('tablet'), daylight, sun);
  assert.equal(lampU.pierLampCount.value, 8);
  assert.ok(lampU.pierBounce.value.x > 0 && lampU.pierBounce.value.x < .3, 'bounce stays a fraction of the sun');
});
