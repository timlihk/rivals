// Distance cull of small static props (src/render_shadow.js props()): it must survive meshes whose
// geometry loses its bounding sphere, is replaced or disposed, or that leave the world, and it must only
// ever touch static world props (nothing outside the world root, no skinned or instanced meshes).
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { installShadowCull } from '../src/render_shadow.js';

const box = () => new THREE.BoxGeometry(0.5, 0.5, 0.5);
function setup() {
  const scene = new THREE.Scene(), world = new THREE.Group();
  scene.add(world);
  const cam = new THREE.PerspectiveCamera();
  const near = new THREE.Mesh(box()); near.position.set(2, 0, 0);
  const far = new THREE.Mesh(box()); far.position.set(100, 0, 0);
  world.add(near, far);
  const soldier = new THREE.Mesh(box()); soldier.position.set(100, 0, 5);
  scene.add(soldier); // not in the world: a moving thing
  scene.updateMatrixWorld(true);
  return { scene, world, cam, near, far, soldier, cull: installShadowCull(scene) };
}
const shown = (o, cam) => o.layers.test(cam.layers);

test('far static props are hidden from the camera, near ones and non-world meshes are not', () => {
  const { world, cam, near, far, soldier, cull } = setup();
  cull.props(cam, 50, world);
  assert.equal(shown(near, cam), true);
  assert.equal(shown(far, cam), false);
  assert.equal(shown(soldier, cam), true);
  assert.equal(far.visible, true, 'visibility belongs to the game, the cull uses layers');
  cull.props(cam, 0, world);
  assert.equal(shown(far, cam), true, 'maxDist 0 restores everything');
});

test('a prop whose bounding sphere is dropped does not throw', () => {
  const { world, cam, far, cull } = setup();
  cull.props(cam, 50, world);
  far.geometry.boundingSphere = null;
  assert.doesNotThrow(() => cull.props(cam, 50, world));
  far.geometry = null;
  assert.doesNotThrow(() => cull.props(cam, 50, world));
});

test('a replaced, disposed or removed prop is dropped and shown again', () => {
  const { world, cam, far, near, cull } = setup();
  cull.props(cam, 50, world);
  assert.equal(shown(far, cam), false);
  far.geometry = new THREE.SphereGeometry(30); // replaced by something that is no longer a small prop
  cull.props(cam, 50, world);
  assert.equal(shown(far, cam), true);
  const g = new THREE.Group(); g.position.set(200, 0, 0); world.add(g);
  const p = new THREE.Mesh(box()); g.add(p); world.updateMatrixWorld(true);
  cull.invalidate();
  cull.props(cam, 50, world);
  assert.equal(shown(p, cam), false);
  world.remove(g); // an ancestor leaves the world
  cull.props(cam, 50, world);
  assert.equal(shown(p, cam), true);
  near.position.set(300, 0, 0); near.updateMatrixWorld(true);
  near.geometry.dispose();
  assert.doesNotThrow(() => cull.props(cam, 50, world));
  assert.equal(shown(near, cam), true, 'a disposed prop is left alone');
});

test('skinned, instanced, points and props outside a new world root are never culled', () => {
  const { world, cam, cull } = setup();
  const inst = new THREE.InstancedMesh(box(), new THREE.MeshBasicMaterial(), 2); inst.position.set(120, 0, 0);
  const pts = new THREE.Points(box()); pts.position.set(120, 0, 0);
  world.add(inst, pts); world.updateMatrixWorld(true);
  cull.invalidate();
  cull.props(cam, 50, world);
  assert.equal(shown(inst, cam), true);
  assert.equal(shown(pts, cam), true);
  const world2 = new THREE.Group();
  cull.props(cam, 50, world2); // map changed: the old world's props are restored
  for (const o of world.children) assert.equal(shown(o, cam), true);
});
