import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { WorldBuilder } from '../src/geo.js';
import { installShadowCull } from '../src/render_shadow.js';

function pairedDetail(twin) {
  const b = new WorldBuilder();
  b.batchCell = 32;
  const material = new THREE.MeshBasicMaterial();
  material.userData.dxTwin = twin;
  for (let i = 0; i < 34; i++) {
    b.add(material, new THREE.PlaneGeometry(1, 1, 14, 14).translate(i < 17 ? 10 : 84, 0, 5));
  }
  return b.build().children;
}

test('town spatial batching preserves triangles and produces tight local bounds', () => {
  const meshes = pairedDetail(false);
  assert.equal(meshes.length, 2);
  assert.equal(meshes.reduce((n, m) => n + m.geometry.index.count, 0), 34 * 14 * 14 * 6);
  for (const mesh of meshes) {
    mesh.geometry.computeBoundingSphere();
    assert.ok(mesh.geometry.boundingSphere.radius < 1);
  }
});

test('destructible town batches retain the single mesh used for their intact twin', () => {
  assert.equal(pairedDetail(true).length, 1);
});

test('a small shadow chunk preserves high vertex indices from a large source mesh', () => {
  const scene = new THREE.Scene();
  const g = new THREE.PlaneGeometry(180, 180, 260, 260).rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial());
  mesh.castShadow = true;
  scene.add(mesh);
  const cull = installShadowCull(scene);
  cull.prepare();
  const chunks = scene.children.filter(o => o.userData.shadowChunk);
  const high = g.attributes.position.count - 1;
  assert.ok(chunks.some(o => o.geometry.index.count < 65536 && o.geometry.index.array.includes(high)));
  cull.finish();
});

test('Old Town loads only shared paint channels from world packs', async () => {
  const { environmentGroups, propGroups } = await import('../src/asset_pack_groups.js');
  const channels = ['tex/paint_col.webp', 'tex/paint_nor.webp', 'tex/paint_arm.webp'];
  for (const tier of ['full', 'tablet']) {
    assert.deepEqual(environmentGroups('town', tier).flatMap(group => group.paths), channels);
  }
  // the scanned dressing (src/town_models.js) is a pack-only prop group: a page without packs does not ask for it
  assert.deepEqual(propGroups('town').map(group => group.name), ['props-town', 'props-f4town']);
  assert.deepEqual(propGroups('town', false), []);
});

test('breakable timber keeps the packed-normal shader and shares its source textures', async () => {
  const { townMaterials } = await import('../src/town_surface.js');
  const { twinMaterial } = await import('../src/destruct_registry.js');
  const wood = townMaterials({}).wood, twin = twinMaterial(wood);
  assert.notEqual(twin, wood);
  assert.equal(wood.normalMap.format, THREE.RGFormat);
  assert.equal(twin.normalMap, wood.normalMap);
  assert.equal(twin.onBeforeCompile, wood.onBeforeCompile);
  assert.equal(twin.customProgramCacheKey(), wood.customProgramCacheKey());
});
