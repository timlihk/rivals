// Textures of the previous world are freed after a map switch; shared, photo and GPU-only ones are not.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { texturesOf, releasable, releaseUnused, photoSlots, releaseWorldTextures } from '../src/texture_release.js';

const img = () => ({ width: 4, height: 4, data: new Uint8Array(64) });
function tex(image = img()) {
  const t = new THREE.Texture(image);
  t.disposed = 0;
  t.addEventListener('dispose', () => t.disposed++);
  return t;
}
function meshWith(mat) { return new THREE.Mesh(new THREE.BufferGeometry(), mat); }

test('texturesOf collects material slots and shader uniforms', () => {
  const a = tex(), b = tex(), u = tex();
  const root = new THREE.Group();
  root.add(meshWith(new THREE.MeshStandardMaterial({ map: a, normalMap: b })));
  root.add(meshWith(new THREE.ShaderMaterial({ uniforms: { m: { value: u }, k: { value: 1 } } })));
  const d = tex(), lam = new THREE.MeshLambertMaterial();
  lam.userData.displayMap = d;
  root.add(meshWith(lam));
  const set = texturesOf([root]);
  assert.deepEqual([...set].sort((x, y) => x.id - y.id), [a, b, u, d].sort((x, y) => x.id - y.id));
});

test('releasable refuses photo slots, bitmaps, image-less and render-target textures', () => {
  const photo = tex(); photo.userData.uploadedSize = [512, 512];
  const bitmap = tex({ width: 4, height: 4, close() {} });
  const none = tex(null);
  const rt = new THREE.WebGLRenderTarget(4, 4).texture;
  assert.equal(releasable(tex()), true);
  for (const t of [photo, bitmap, none, rt, null]) assert.equal(releasable(t), false);
});

test('releaseUnused disposes only unused, unkept, releasable textures', () => {
  const used = tex(), kept = tex(), old = tex(), photo = tex();
  photo.userData.uploadedSize = [2, 2];
  const n = releaseUnused([used, kept, old, photo], new Set([used]), new Set([kept]));
  assert.equal(n, 1);
  assert.deepEqual([used.disposed, kept.disposed, old.disposed, photo.disposed], [0, 0, 1, 0]);
});

test('releaseWorldTextures keeps what the new scene and view model draw and the photo slots', () => {
  const shared = tex(), gone = tex(), vm = tex(), slot = tex(), extra = tex();
  const scene = new THREE.Scene(), vmScene = new THREE.Scene();
  scene.add(meshWith(new THREE.MeshStandardMaterial({ map: shared })));
  vmScene.add(meshWith(new THREE.MeshStandardMaterial({ map: vm })));
  const game = { scene, vmScene, envAssets: { tex: { wall: { map: slot } } } };
  const n = releaseWorldTextures(game, new Set([shared, gone, vm, slot]), [extra]);
  assert.equal(n, 2);
  assert.deepEqual([shared.disposed, gone.disposed, vm.disposed, slot.disposed, extra.disposed], [0, 1, 0, 0, 1]);
  assert.equal(photoSlots(game.envAssets).has(slot), true);
});
