import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { drawVariants, prepareDrawResources } from '../src/match_draw.js';
import { createSpecialsDraw } from '../src/specials_draw.js';

test('real special pools are reusable and staging restores visibility, counts, and culling', () => {
  const scene = new THREE.Scene();
  const draw = createSpecialsDraw(scene);
  const game = { scene, specials: { draw, _view: { ropes: [{}], beams: [{}], drones: [{}, {}] } } };
  const random = Math.random;
  let consumed = 0, roots;
  try {
    Math.random = () => { consumed++; return random(); };
    roots = prepareDrawResources(game);
    assert.deepEqual(prepareDrawResources(game), roots);
  } finally { Math.random = random; }
  assert.equal(consumed, 0);
  assert.equal(roots.length, 4);
  const body = roots[2].children[0], cull = body.frustumCulled;
  const mesh = new THREE.Mesh(new THREE.InstancedBufferGeometry());
  mesh.visible = false;
  mesh.geometry.instanceCount = 0;
  game.weather = { drips: { mesh } };
  game.fx = { streaks: { mesh: { count: 0 } } };
  game.world = new THREE.Group();
  const caster = new THREE.Mesh();
  caster.castShadow = true;
  caster.visible = false;
  game.world.userData.passProxies = [caster];
  const surface = new THREE.Mesh();
  game.world.add(surface);
  assert.throws(() => drawVariants(game, roots, [], () => {
    assert.ok(roots.every(o => o.visible));
    assert.equal(game.fx.streaks.mesh.count, 1);
    assert.equal(surface.frustumCulled, false);
    assert.ok(!caster.visible && !caster.frustumCulled);
    assert.ok(mesh.visible && !body.frustumCulled);
    assert.equal(mesh.geometry.instanceCount, 1);
    throw Error('draw failed');
  }), /draw failed/);
  assert.ok(roots.every(o => !o.visible));
  assert.equal(game.fx.streaks.mesh.count, 0);
  assert.equal(surface.frustumCulled, true);
  assert.ok(!caster.visible && caster.frustumCulled);
  assert.equal(body.frustumCulled, cull);
  assert.equal(mesh.geometry.instanceCount, 0);
  assert.equal(mesh.visible, false);
  assert.equal(draw.cost.drones, 0);
});

test('warm the soldier cutout without triggering new depth clones for hidden scenery', async () => {
  const { drawWorldShadow } = await import('../src/match_draw.js');
  const root = new THREE.Group(), mesh = new THREE.Mesh();
  root.add(mesh);
  mesh.material.alphaTest = 0.5;
  mesh.castShadow = true;
  const sign = mesh.clone(), world = new THREE.Group();
  world.add(sign);
  sign.visible = false;
  sign.layers.set(30);
  const shadowMap = { enabled: true, needsUpdate: false };
  const renderer = { shadowMap, render() {
    assert.ok(shadowMap.needsUpdate && !mesh.frustumCulled);
    // Three creates depth materials lazily, consuming UUID random draws.
    assert.ok(!sign.visible && sign.frustumCulled && !sign.layers.isEnabled(0));
    throw new Error('interrupted shadow');
  } };
  assert.throws(() => drawWorldShadow({ renderer, world }, { root }), /interrupted shadow/);
  assert.ok(!sign.visible && sign.frustumCulled && sign.layers.mask === 1 << 30);
  assert.ok(!shadowMap.needsUpdate && mesh.frustumCulled);
});

test('the catalogue soldier\'s world guns are drawn wherever it stands and at either gun LOD', () => {
  const group = new THREE.Group(), near = new THREE.Mesh(), far = new THREE.Mesh();
  const HIDDEN = 5;
  near.layers.set(HIDDEN); // the far model was showing when the match was prepared
  group.add(near, far);
  group.visible = false;
  const body = new THREE.Mesh();
  let drawn = 0;
  drawVariants({}, [], [{ body, guns: [[group, false, far, 1]] }, { body: new THREE.Mesh(), guns: [] }], () => {
    drawn++;
    assert.ok(group.visible && !near.frustumCulled && !far.frustumCulled);
    assert.ok(near.layers.isEnabled(0) && near.layers.isEnabled(HIDDEN));
  });
  assert.equal(drawn, 1);
  assert.ok(!group.visible && near.frustumCulled && far.frustumCulled);
  assert.equal(near.layers.mask, 1 << HIDDEN);
  assert.equal(far.layers.mask, 1);
});
