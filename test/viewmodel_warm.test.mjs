// View-model prewarm bookkeeping (src/viewmodel_warm.js): what makes a model need warming again, the order
// models are checked in, and which textures a material samples.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { warmKey, warmOrder, texturesOf } from '../src/viewmodel_warm.js';

const gun = () => {
  const holder = new THREE.Group(), group = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial();
  group.add(new THREE.Mesh(new THREE.BoxGeometry(), mat), new THREE.Mesh(new THREE.BoxGeometry(), mat));
  holder.add(group);
  return { holder, group, mat };
};

test('warmKey: stable while nothing changes', () => {
  const g = gun(), env = new THREE.Texture();
  assert.equal(warmKey(g.holder, env), warmKey(g.holder, env));
});

test('warmKey: a material update, a new mesh, a swapped geometry or a new environment change it', () => {
  const g = gun(), env = new THREE.Texture(), k0 = warmKey(g.holder, env);
  g.mat.needsUpdate = true; // e.g. the world GI hook rewriting a shared gun material
  const k1 = warmKey(g.holder, env);
  assert.notEqual(k1, k0);
  g.group.children[0].geometry = new THREE.BoxGeometry(); // the high-detail swap
  const k2 = warmKey(g.holder, env);
  assert.notEqual(k2, k1);
  g.group.add(new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial()));
  const k3 = warmKey(g.holder, env);
  assert.notEqual(k3, k2);
  assert.notEqual(warmKey(g.holder, new THREE.Texture()), k3);
  assert.notEqual(warmKey(g.holder, null), k3);
});

test('warmKey: the muzzle flash (vmKeep) is ignored', () => {
  const g = gun(), k0 = warmKey(g.holder, null);
  const flash = new THREE.Group();
  flash.userData.vmKeep = true;
  const fm = new THREE.MeshBasicMaterial();
  flash.add(new THREE.Mesh(new THREE.PlaneGeometry(), fm));
  g.group.add(flash);
  assert.equal(warmKey(g.holder, null), k0);
  fm.needsUpdate = true;
  assert.equal(warmKey(g.holder, null), k0);
});

test('warmOrder: weapon in the hands, then the loadout, then the rest, each once', () => {
  const all = ['ar', 'shotgun', 'revolver', 'knife', 'sniper'];
  assert.deepEqual(warmOrder(all, ['ar', 'revolver', 'knife'], 'knife'), ['knife', 'ar', 'revolver', 'shotgun', 'sniper']);
  assert.deepEqual(warmOrder(all, null, undefined), all);
  assert.deepEqual(warmOrder(all, ['nope', 'sniper'], 'gone'), ['sniper', 'ar', 'shotgun', 'revolver', 'knife']);
});

test('texturesOf: standard maps and textures in the gun hook uniforms, once each', () => {
  const map = new THREE.Texture(), normal = new THREE.Texture(), detail = new THREE.Texture();
  const mat = new THREE.MeshPhysicalMaterial({ map, normalMap: normal, roughnessMap: map });
  mat.userData.gun = { uDetail: { value: detail }, uTri: { value: 9 }, uCol: { value: new THREE.Color() } };
  const t = texturesOf(mat);
  assert.equal(t.size, 3);
  for (const x of [map, normal, detail]) assert.ok(t.has(x));
  assert.equal(texturesOf(new THREE.MeshBasicMaterial()).size, 0);
});
