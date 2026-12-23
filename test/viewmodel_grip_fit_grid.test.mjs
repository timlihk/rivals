// Hand fits on a grid of their own (src/viewmodel_grip_fit.js): the same result as on the shared grid, also
// when two sliced fits run interleaved (the deferred fits of viewmodel_fit_queue.js beside the high-detail
// upgrade's fits of viewmodel_hd.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { fitHandSteps, newFitGrid } from '../src/viewmodel_grip_fit.js';
import { drain } from '../src/slice_job.js';

function gun(len, thick) {
  const g = new THREE.Group(), mat = new THREE.MeshStandardMaterial();
  const grip = new THREE.Mesh(new THREE.BoxGeometry(thick, 0.11, 0.03, 8, 16, 6), mat);
  grip.position.set(0, -0.05, 0.02);
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.02, len, 160, 60), mat);
  body.rotation.x = Math.PI / 2; body.position.set(0, 0.02, -len / 2);
  g.add(body, grip); // the barrel first: over 12,000 triangles, so the occupancy pass yields inside it
  g.updateMatrixWorld(true);
  return g;
}
const pose = () => ({ pos: new THREE.Vector3(0, -0.04, 0.02), q: new THREE.Quaternion().setFromEuler(new THREE.Euler(0.2, 0, 0)) });

test('own grid and shared grid give the same fit', () => {
  const g = gun(0.5, 0.03), p = pose();
  const shared = drain(fitHandSteps(g, p.pos, p.q, 1, 'pistol', null, true, null));
  const own = drain(fitHandSteps(g, p.pos, p.q, 1, 'pistol', null, true, null, newFitGrid()));
  assert.deepEqual(own, shared);
});

test('two fits interleaved slice by slice, each on its own grid, match the fits made one at a time', () => {
  const g1 = gun(0.5, 0.03), g2 = gun(0.9, 0.045), p = pose();
  g2.position.set(0.3, -0.2, 0.1); g2.rotation.y = 0.4; g2.updateMatrixWorld(true); // another world matrix: the inverse held across yields differs
  const ref1 = drain(fitHandSteps(g1, p.pos, p.q, 1, 'pistol', null, true, null));
  const ref2 = drain(fitHandSteps(g2, p.pos, p.q, -1, 'fore', null, false, null));
  const j1 = fitHandSteps(g1, p.pos, p.q, 1, 'pistol', null, true, null, newFitGrid());
  const j2 = fitHandSteps(g2, p.pos, p.q, -1, 'fore', null, false, null); // the shared grid, as viewmodel_hd.js does
  let r1 = j1.next(), r2 = j2.next();
  while (!r1.done || !r2.done) { if (!r1.done) r1 = j1.next(); if (!r2.done) r2 = j2.next(); }
  assert.deepEqual(r1.value, ref1);
  assert.deepEqual(r2.value, ref2);
});
