// Gun-shaded materials keep their hook's uniforms in userData.gun. Material.clone deep-copies userData through
// JSON, which serialised the detail and smudge textures (Texture.toJSON draws each image into a canvas and
// encodes it) on every clone: about 4 ms a material, 0.8 s when a soldier's 300 gun materials were cloned for
// the freeze-ray tint (gadgets.js _tint). The uniforms are kept out of the copy; readers still find them.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { gunHook, setGunUniforms } from '../src/weapon_shader.js';

const tex = () => new THREE.DataTexture(new Uint8Array(64 * 64 * 4), 64, 64);

function countSerialised(fn) {
  const orig = THREE.Texture.prototype.toJSON;
  let n = 0;
  THREE.Texture.prototype.toJSON = function (...a) { n++; return orig.apply(this, a); };
  try { fn(); } finally { THREE.Texture.prototype.toJSON = orig; }
  return n;
}

test('cloning a gun-shaded material serialises no texture', () => {
  const mat = gunHook(new THREE.MeshPhysicalMaterial(), { detail: tex(), smudge: tex() }, {});
  assert.ok(mat.userData.gun.uDetail.value.isTexture, 'the uniforms are readable on the material');
  assert.equal(countSerialised(() => mat.clone()), 0);
});

test('the uniforms stay on the original; JSON of userData leaves them out; other userData is still copied', () => {
  const mat = gunHook(new THREE.MeshPhysicalMaterial(), { detail: tex(), smudge: tex() }, {});
  mat.userData.note = 'kept';
  const u = mat.userData.gun;
  const c = mat.clone();
  assert.equal(mat.userData.gun, u);
  assert.equal(c.userData.note, 'kept');
  assert.equal(JSON.stringify(mat.userData), '{"note":"kept"}');
});

test('setGunUniforms shares one set between materials and can replace it', () => {
  const a = gunHook(new THREE.MeshPhysicalMaterial(), { detail: tex(), smudge: tex() }, {});
  const b = new THREE.MeshPhysicalMaterial();
  setGunUniforms(b, a.userData.gun);
  assert.equal(b.userData.gun, a.userData.gun);
  setGunUniforms(b, null);
  assert.equal(b.userData.gun, null);
  assert.equal(countSerialised(() => b.clone()), 0);
});
