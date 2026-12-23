import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { installPrepasses, PREPASS } from '../src/render_prepass.js';

const mesh = (opts = {}, flag = true) => {
  const m = new THREE.MeshLambertMaterial(opts);
  if (flag) m.userData.depthPrepass = true;
  return new THREE.Mesh(new THREE.BoxGeometry(), m);
};

test('a flagged opaque mesh gets one depth-only twin drawn before everything', () => {
  const world = new THREE.Group(), wall = mesh(), other = mesh({}, false);
  wall.position.set(3, 0, 1); wall.updateMatrix(); wall.matrixAutoUpdate = false;
  world.add(wall, other);
  assert.equal(installPrepasses(world), 1);
  const twin = wall.userData.prepass;
  assert.ok(twin && twin.parent === world);
  assert.equal(twin.geometry, wall.geometry);
  assert.equal(twin.material.colorWrite, false);
  assert.equal(twin.material.depthWrite, true);
  assert.equal(twin.material.polygonOffset, true);
  assert.ok(twin.material.polygonOffsetFactor > 0 && twin.material.polygonOffsetUnits > 0, 'pushed behind the real surface');
  assert.equal(twin.renderOrder, PREPASS.order);
  assert.ok(twin.matrix.equals(wall.matrix));
  assert.equal(twin.castShadow, false);
  assert.ok(twin.userData.noAOMesh && twin.userData.prepassOf === wall.uuid);
  assert.equal(other.userData.prepass, undefined);
});

test('installing twice adds nothing, and transparent or double-sided meshes are skipped', () => {
  const world = new THREE.Group();
  world.add(mesh(), mesh({ transparent: true }), mesh({ side: THREE.DoubleSide }));
  assert.equal(installPrepasses(world), 1);
  const n = world.children.length;
  assert.equal(installPrepasses(world), 0);
  assert.equal(world.children.length, n);
  assert.equal(installPrepasses(null), 0);
});

test('a hidden mesh gets a hidden twin', () => {
  const world = new THREE.Group(), wall = mesh();
  wall.visible = false;
  world.add(wall);
  installPrepasses(world);
  assert.equal(wall.userData.prepass.visible, false);
});

test('the twins are bracketed by two empty draws that share a texture, the second re-uploading it', () => {
  const world = new THREE.Group(), wall = mesh();
  world.add(wall);
  installPrepasses(world);
  const breaks = world.children.filter((o) => o.name === 'prepass break').sort((a, b) => a.renderOrder - b.renderOrder);
  assert.equal(breaks.length, 2);
  assert.ok(breaks[0].renderOrder < PREPASS.order && breaks[1].renderOrder > PREPASS.order);
  assert.ok(breaks[1].renderOrder < 0, 'before every ordinary draw');
  assert.equal(breaks[0].material, breaks[1].material);
  assert.equal(breaks[0].material.colorWrite, false);
  assert.equal(breaks[0].material.depthWrite, false);
  assert.equal(breaks[0].castShadow, false);
  const tex = breaks[0].material.map, v = tex.version;
  breaks[1].onBeforeRender();
  assert.ok(tex.version > v);
  const pos = breaks[0].geometry.attributes.position.array;
  assert.ok(pos.every((x) => x === 0), 'no area');
});

test('a world without flagged meshes gets no empty draws', () => {
  const world = new THREE.Group();
  world.add(mesh({}, false));
  installPrepasses(world);
  assert.equal(world.children.filter((o) => o.name === 'prepass break').length, 0);
});
