import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { installShadowCull } from '../src/render_shadow.js';

function bigMesh() {
  // a 200 m ground of 100 x 50 quads (10,000 triangles), offset and turned so the world matrix is not identity
  const geo = new THREE.PlaneGeometry(200, 120, 100, 50);
  geo.rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial());
  mesh.castShadow = true;
  mesh.position.set(5, 0, -3);
  mesh.rotation.y = 0.3;
  return mesh;
}

test('static discovery skips animated subtrees and still finds later scenery', () => {
  const scene = new THREE.Scene(), actor = new THREE.Group(), moving = bigMesh();
  actor.userData.dynamicActor = true;
  actor.add(moving);
  scene.add(actor);
  const cull = installShadowCull(scene);
  cull.prepare();
  assert.equal(cull.chunks, 0);
  cull.finish();
  const fixed = bigMesh();
  scene.add(fixed);
  cull.prepare();
  assert.ok(moving.castShadow && moving.visible && actor.visible);
  assert.ok(!fixed.castShadow && cull.chunks > 0);
  cull.finish();
  scene.remove(fixed);
  assert.equal(cull.chunks, 0);
});

test('local shadow bounds contain every submitted vertex and cull independently', () => {
  const scene = new THREE.Scene(), mesh = bigMesh();
  scene.add(mesh);
  scene.updateMatrixWorld(true);
  const cull = installShadowCull(scene);
  cull.prepare();
  const chunks = scene.children.filter((o) => o.userData.shadowChunk);
  assert.ok(chunks.length > 4, 'the ground is split into several chunks');
  const vertex = new THREE.Vector3();
  for (const c of chunks) {
    const g = c.geometry, sphere = g.boundingSphere;
    assert.ok(sphere.radius < mesh.geometry.boundingSphere.radius);
    assert.equal(g.attributes.position, mesh.geometry.attributes.position);
    for (const i of g.index.array) {
      vertex.fromBufferAttribute(g.attributes.position, i);
      assert.ok(sphere.center.distanceTo(vertex) <= sphere.radius + 1e-6);
    }
  }
  assert.equal(mesh.castShadow, false);
  const tris = chunks.reduce((n, c) => n + c.geometry.index.count / 3, 0);
  assert.equal(tris, mesh.geometry.index.count / 3);
});

test('prepare skips steady-state full-scene traversal and rescans on additions or invalidate', () => {
  const scene = new THREE.Scene(), world = new THREE.Group();
  world.add(bigMesh());
  scene.add(world);
  let traversals = 0;
  const origTraverse = world.traverse.bind(world);
  world.traverse = (cb) => { traversals++; return origTraverse(cb); };
  const cull = installShadowCull(scene);
  cull.prepare();
  cull.finish();
  assert.equal(traversals, 1, 'first prepare scans world');
  cull.prepare();
  cull.finish();
  cull.prepare();
  cull.finish();
  assert.equal(traversals, 1, 'steady-state shadow passes skip full-scene traversal');
  const added = bigMesh();
  world.add(added);
  cull.prepare();
  cull.finish();
  assert.equal(traversals, 2, 'adding a new player to world triggers rescan');
  assert.equal(added.castShadow, false, 'newly added large caster was sliced');
  cull.invalidate();
  cull.prepare();
  cull.finish();
  assert.equal(traversals, 3, 'invalidate triggers rescan');
});
