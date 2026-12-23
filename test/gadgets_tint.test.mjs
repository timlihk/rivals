import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Gadgets } from '../src/gadgets.js';

test('chill reuses the original shader key and a private material per actor and source', () => {
  const source = new THREE.MeshPhysicalMaterial();
  source.onBeforeCompile = s => { s.patched = true; };
  source.customProgramCacheKey = () => 'figure-patch';
  const a = new THREE.Mesh(undefined, source), b = new THREE.Mesh(undefined, source);
  const actor = { root: new THREE.Group().add(a, b) };
  const g = Object.create(Gadgets.prototype);
  g.tinted = new Map();
  g._tint(actor, 1);
  assert.equal(a.material, b.material);
  assert.notEqual(a.material, source);
  assert.equal(a.material.customProgramCacheKey(), source.customProgramCacheKey());
  const shader = {};
  a.material.onBeforeCompile(shader);
  assert.ok(shader.patched);
  assert.ok(!a.material.color.equals(source.color));
  g._tint(actor, 0);
  assert.ok(a.material.color.equals(source.color));
});
