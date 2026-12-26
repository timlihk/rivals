// src/three_fixes.js: the property three r170 reads when it checks a batched mesh's program exists.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import '../src/materials.js';
import { fixBatchedColorCheck } from '../src/three_fixes.js';

test('a batched mesh answers three\'s colour-texture check with its real colour texture', () => {
  const m = new THREE.BatchedMesh(2, 64, 64, new THREE.MeshBasicMaterial());
  assert.equal(m.colorTexture, null, 'no colours: null, so the program is not looked up again');
  const id = m.addGeometry(new THREE.BoxGeometry());
  const inst = m.addInstance(id);
  m.setColorAt(inst, new THREE.Color(1, 0, 0));
  assert.ok(m._colorsTexture && m.colorTexture === m._colorsTexture, 'with colours: that texture');
  assert.equal(fixBatchedColorCheck(), false, 'applied once');
});

test('the check this corrects is still the one three makes (remove the fix when three reads the right name)', () => {
  const src = fs.readFileSync(new URL('../node_modules/three/src/renderers/WebGLRenderer.js', import.meta.url), 'utf8');
  assert.match(src, /materialProperties\.batchingColor === false && object\.colorTexture !== null/);
  assert.match(src, /object\._colorsTexture !== null/, 'and the mesh keeps the texture under the other name');
});
