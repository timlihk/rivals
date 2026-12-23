import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { WorldBuilder } from '../src/geo.js';
import { queueProp, finishPropPreviews, replacePropPreviews } from '../src/asset_prop_preview.js';

test('late props replace the coloured batch in place without modifying the playable world', async () => {
  const b = new WorldBuilder(), file = 'props/barrel_blue.glb';
  b.collider(0, 0, 0, 1, 1, 1, {});
  assert.equal(queueProp(b, file, 'barrel_blue', 2, 0, 3, { fit: [.6,.9,.6] }), true);
  const world = b.build(), game = { world, renderer: { shadowMap: {} } };
  finishPropPreviews(world);
  const fallback = world.children[0];
  assert.equal(fallback.children.length, 1);
  let retired = false;
  fallback.children[0].geometry.addEventListener('dispose', () => { retired = true; });
  await replacePropPreviews(game, file, (batch, key, x, y, z) => {
    assert.deepEqual([key,x,y,z], ['barrel_blue',2,0,3]);
    batch.add(new THREE.MeshStandardMaterial(), new THREE.BoxGeometry());
    return true;
  });
  assert.equal(world.userData.pendingProps.size, 0);
  assert.equal(world.children.length, 1);
  assert.equal(retired, true);
  assert.equal(b.colliders.length, 1);
  assert.equal(game.renderer.shadowMap.needsUpdate, true);
});
