// Unit tests for src/damage_skin_three.js: finishOf material classification/caching and buildSkin triangle indexing.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { finishOf, buildSkin } from '../src/damage_skin_three.js';
import { FINISH_CODE, OPAQUE, GLASS, COAT, CLAD_RENDER, CLAD_STONE, fitMark } from '../src/damage_skin.js';
import { faceOf } from '../src/damage_marks.js';
import { DAMAGE } from '../src/config_damage.js';

test('finishOf classifies transparent, alphaTest, explicit impactFinish, coat, named and metallic materials with caching', () => {
  assert.equal(finishOf(null), GLASS);
  assert.equal(finishOf({ userData: { seeThroughPane: true } }), GLASS);
  assert.equal(finishOf({ transmission: 0.8, userData: {} }), GLASS);
  assert.equal(finishOf({ transparent: true, opacity: 0.5, userData: {} }), GLASS);

  // Cutout alphaTest returns internal SKIP (-3)
  assert.equal(finishOf({ alphaTest: 0.5, userData: {} }), -3);

  // Explicit userData overrides name
  assert.equal(finishOf({ name: 'brick_wall', userData: { impactFinish: 'wood' } }), FINISH_CODE.wood);
  assert.equal(finishOf({ name: 'brick_wall', userData: { impactFinish: 'glass' } }), GLASS);
  assert.equal(finishOf({ name: 'panel', userData: { damageFinish: 'coat' } }), COAT);

  // Name regex matching across all categories
  assert.equal(finishOf({ name: 'terrazzo_floor', userData: {} }), FINISH_CODE.tile);
  assert.equal(finishOf({ name: 'red_brick', userData: {} }), FINISH_CODE.brick);
  assert.equal(finishOf({ name: 'lime_plaster', userData: {} }), FINISH_CODE.plaster);
  assert.equal(finishOf({ name: 'steel_beam', userData: {} }), FINISH_CODE.metal);
  assert.equal(finishOf({ name: 'oak_plank', userData: {} }), FINISH_CODE.wood);
  assert.equal(finishOf({ name: 'lawn_patch', userData: {} }), FINISH_CODE.grass);
  assert.equal(finishOf({ name: 'gravel_path', userData: {} }), FINISH_CODE.dirt);
  assert.equal(finishOf({ name: 'concrete_slab', userData: {} }), FINISH_CODE.concrete);
  assert.equal(finishOf({ name: 'window_frame', userData: {} }), GLASS);
  assert.equal(finishOf({ name: 'foliage_leaf', userData: {} }), -3);

  // Unnamed metallic material upgrades OPAQUE -> metal; non-metallic stays OPAQUE
  assert.equal(finishOf({ name: 'unnamed', metalness: DAMAGE.skin.metalAt, userData: {} }), FINISH_CODE.metal);
  const plainMat = { name: 'mystery', metalness: 0, userData: {} };
  assert.equal(finishOf(plainMat), OPAQUE);

  // Result is cached non-enumerably on userData.dmgFinish
  assert.equal(plainMat.userData.dmgFinish, OPAQUE);
  assert.equal(Object.keys(plainMat.userData).includes('dmgFinish'), false);
  plainMat.name = 'brick';
  assert.equal(finishOf(plainMat), OPAQUE, 'cached value wins over later name mutation');
});

test('buildSkin returns null for missing or empty roots and indexes plain meshes, cladding and glass boxes', () => {
  assert.equal(buildSkin(null), null);
  assert.equal(buildSkin({}), null);
  assert.equal(buildSkin(new THREE.Group()), null);

  const root = new THREE.Group();
  // Plain wall mesh (2x2 concrete box)
  const wallMat = new THREE.MeshStandardMaterial({ name: 'concrete_wall' });
  const wall = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 0.4), wallMat);
  wall.position.set(0, 1, 0);
  root.add(wall);

  // Twin batch and instanced mesh must be skipped
  const twinMat = new THREE.MeshStandardMaterial({ name: 'wood_crate' });
  twinMat.userData.dxTwin = true;
  const twin = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), twinMat);
  twin.position.set(5, 0.5, 0);
  root.add(twin);

  const inst = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), wallMat, 1);
  root.add(inst);

  // Cladding mesh with `hk` attribute (school vs stone)
  const cladGeo = new THREE.PlaneGeometry(2, 2);
  const count = cladGeo.attributes.position.count;
  cladGeo.setAttribute('hk', new THREE.BufferAttribute(new Float32Array(count * 4).fill(1), 4));
  const cladSchool = new THREE.Mesh(cladGeo, new THREE.MeshStandardMaterial({ name: 'school_facade' }));
  cladSchool.position.set(10, 1, 0);
  root.add(cladSchool);

  const cladStone = new THREE.Mesh(cladGeo.clone(), new THREE.MeshStandardMaterial({ name: 'central_facade' }));
  cladStone.position.set(15, 1, 0);
  root.add(cladStone);

  // Glass box passed via glass[] parameter
  const glassBoxes = [{ minX: -6, maxX: -4, minY: 0, maxY: 2, minZ: -0.1, maxZ: 0.1 }];

  const skin = buildSkin(root, glassBoxes);
  assert.ok(skin, 'skin built from plain meshes and glass boxes');

  // Indexed codes contain concrete (wall), GLASS (glassBox), CLAD_RENDER (school) and CLAD_STONE (central)
  assert.ok(skin.code.includes(FINISH_CODE.concrete));
  assert.ok(skin.code.includes(GLASS));
  assert.ok(skin.code.includes(CLAD_RENDER));
  assert.ok(skin.code.includes(CLAD_STONE));
  // Twin wood crate was excluded
  assert.equal(skin.code.includes(FINISH_CODE.wood), false);

  // Wall face (+z at z=0.2) accepts a mark; glass box face rejects a mark
  const fz = faceOf(0, 0, 1);
  const wallMark = fitMark(skin, { x: 0, y: 1, z: 0.2, f: fz, r: 0.3, c: 0 });
  assert.ok(wallMark, 'concrete wall face accepts damage mark');
  const glassMark = fitMark(skin, { x: -5, y: 1, z: 0.1, f: fz, r: 0.3, c: 0 });
  assert.equal(glassMark, null, 'glass box face rejects damage mark');
});
