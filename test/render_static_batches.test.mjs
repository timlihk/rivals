import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { bindCells } from '../src/render_cells.js';
import { batchStaticPasses } from '../src/render_static_batches.js';

function house(world, material, x, width = 8) {
  const geo = new THREE.BoxGeometry(width, width, width).translate(x, 0, 0);
  geo.computeBoundingSphere();
  const mesh = new THREE.Mesh(geo, material);
  mesh.castShadow = true;
  mesh.matrixAutoUpdate = false;
  world.add(mesh);
  return mesh;
}

test('static pass geometry retains the surface tint, sidedness and triangle count', () => {
  const world = new THREE.Group();
  const blue = new THREE.MeshStandardMaterial({name:'town/paint', color:0x2299ff});
  const red = new THREE.MeshStandardMaterial({name:'town/wall', color:0xdd3333, side:THREE.DoubleSide});
  const fixed = [house(world, blue, -70), house(world, blue, 70), house(world, red, 0)];
  const door = house(world, blue, 10), small = house(world, blue, 30, .5);
  door.matrixAutoUpdate = true;
  batchStaticPasses(world, true);
  assert.ok(fixed.every(o => !o.castShadow && o.userData.passSource));
  assert.ok(door.castShadow && small.castShadow);
  const proxies = world.userData.passProxies;
  assert.ok(proxies.length >= 3);
  assert.equal(proxies.reduce((n, p) => n + p.geometry.index.count, 0), 3 * 36);
  for (const o of proxies) {
    const color = o.material.side === THREE.DoubleSide ? red.color : blue.color;
    assert.ok(o.castShadow && !o.visible && o.userData.noPropCull);
    for (const v of o.geometry.attributes.color.array.filter((_, i) => i % 3 === 0)) {
      assert.ok(Math.abs(v - color.r) < 1e-6);
    }
  }
});

test('with a fixed sun the casters keep only the faces three draws into the shadow map', () => {
  const world = new THREE.Group();
  const one = new THREE.MeshStandardMaterial({name:'town/paint'}), two = new THREE.MeshStandardMaterial({name:'town/wall', side:THREE.DoubleSide});
  const glass = new THREE.MeshStandardMaterial({name:'town/lamp'}); glass.userData.noSunCast = true;
  house(world, one, -70); house(world, two, 0); house(world, glass, 70);
  batchStaticPasses(world, true, [-1, 0, 0]);
  const proxies = world.userData.passProxies, mirror = proxies.filter(o => !o.userData.sunCaster), casters = proxies.filter(o => o.userData.sunCaster);
  assert.equal(mirror.reduce((n, p) => n + p.geometry.index.count, 0), 3 * 36);
  assert.ok(mirror.every(o => !o.castShadow) && casters.every(o => o.castShadow && !o.visible && o.userData.noMirror));
  // one-sided box: the face towards the sun (-x) is culled by the back-face shadow pass, five remain; two-sided: all six; flagged: none
  const count = (side) => casters.filter(o => o.material.side === side).reduce((n, p) => n + p.geometry.index.count, 0);
  assert.equal(count(THREE.FrontSide), 5 * 6);
  assert.equal(count(THREE.DoubleSide), 36);
  // coarse caster cells (RENDER.shadow.casterCell): every caster vertex is one of the mirror cells' vertices
  const verts = new Set(mirror.flatMap((m) => [...m.geometry.attributes.position.array].join(",").match(/[^,]+,[^,]+,[^,]+/g)));
  for (const c of casters) for (const v of [...c.geometry.attributes.position.array].join(",").match(/[^,]+,[^,]+,[^,]+/g)) assert.ok(verts.has(v));
});

test('different pass cameras select independent spatial cell ranges and respect source visibility', () => {
  const world = new THREE.Group(), mat = new THREE.MeshStandardMaterial();
  const meshes = [-65, 0, 65].map(x => house(world, mat, x));
  let cutoff = 100;
  const mesh = new THREE.Mesh();
  bindCells(mesh, meshes, meshes.map(o => o.geometry), o => o.geometry.boundingSphere.center.x < cutoff);
  const g = mesh.geometry;
  const camera = new THREE.OrthographicCamera(-12, 12, 12, -12, 1, 120);
  const setView = x => {
    camera.position.set(x, 0, 60);
    camera.updateMatrixWorld();
  };
  setView(-65);
  mesh.onBeforeRender(null, null, camera);
  assert.equal(g.drawRange.count, 36);
  assert.ok(g.attributes.position.getX(g.index.getX(0)) < -60);
  const version = g.index.version;
  mesh.onBeforeRender(null, null, camera);
  assert.equal(g.index.version, version);
  setView(65);
  mesh.onBeforeRender(null, null, camera);
  assert.equal(g.drawRange.count, 36);
  assert.ok(g.attributes.position.getX(g.index.getX(0)) > 60);
  cutoff = 50;
  mesh.onBeforeRender(null, null, camera);
  assert.equal(g.drawRange.count, 0);
});

test('the normals pass preserves a moving mesh between batches and follows the visible source cells', async () => {
  const { normalCells } = await import('../src/render_normal_cells.js');
  const scene = new THREE.Scene(), world = new THREE.Group();
  scene.add(world);
  const a = new THREE.MeshStandardMaterial(), b = new THREE.MeshStandardMaterial();
  const actor = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial());
  scene.add(actor);
  const c = new THREE.MeshStandardMaterial(), d = new THREE.MeshStandardMaterial();
  const sources = [a, b, c, d].map(m => house(world, m, 0));
  const show = normalCells(world);
  const proxies = world.children.filter(o => o.userData.cellBatch);
  assert.deepEqual(proxies.map(o => o.material), [a, c]);
  assert.ok(proxies.every(o => !o.visible && !o.castShadow));
  sources[0].visible = false;
  sources[3].layers.set(3);
  show();
  assert.ok(actor.visible && sources.every(o => !o.visible));
  const camera = new THREE.OrthographicCamera(-10, 10, 10, -10, 1, 80);
  camera.position.z = 30;
  camera.updateMatrixWorld();
  for (const proxy of proxies) {
    proxy.onBeforeRender(null, null, camera);
    assert.ok(proxy.visible);
    assert.equal(proxy.geometry.drawRange.count, 36);
  }
});
