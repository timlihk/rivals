// Central's photo pass: scanned leaves on its own leaf cards, crowns built from outward sprays, trees and traffic
// beyond the play area that nobody can reach, and the electric light of the lobby and gallery.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { HK_BOUNDS as B, HK_TREE, HK_TRAFFIC, HK_FURNITURE, HK_HALL, HK_LOOK } from '../src/hk_config.js';
import { hkData, pointInPoly } from '../src/hk_data.js';
import { sprayCards } from '../src/hk_foliage.js';
import { HK_LEAF, leafScanUniforms, setCentralLeaves, centralLeavesShown } from '../src/hk_leaf_scan.js';
import { REAL_MAPS, realExpect } from '../src/real_maps.js';
import { REAL_HOOKS } from '../src/real_hooks.js';
import { centralTraffic } from '../src/hk_traffic.js';
import { hallLight } from '../src/hk_materials.js';

const inPlay = (x, z, pad = 0) => x > B.minX - pad && x < B.maxX + pad && z > B.minZ - pad && z < B.maxZ + pad;

test('central leaves: the pack is registered, hooked, and comes off again', () => {
  assert.deepEqual([...REAL_MAPS.hkcentral.leaves], [...HK_LEAF.keys]);
  assert.equal(realExpect('hkcentral').leaves, true);
  assert.equal(REAL_HOOKS.hkcentral.leaves, setCentralLeaves);
  const u = leafScanUniforms(), neutral = u.hkLeafC.value;
  assert.equal(centralLeavesShown(), false);
  const maps = { broad: Object.assign(new THREE.Texture(), { image: { width: 512, height: 512 } }), broadn: new THREE.Texture() };
  setCentralLeaves(maps);
  assert.equal(u.hkLeafC.value, maps.broad); assert.equal(u.hkLeafN.value, maps.broadn);
  assert.equal(u.hkLeafK.value.y, 512); assert.equal(centralLeavesShown(), true);
  setCentralLeaves(null);
  assert.equal(u.hkLeafC.value, neutral); assert.equal(centralLeavesShown(), false);
});

test('central leaves: sprays start inside the lobe, run outward for their length and carry the twig at v = 1', () => {
  const n = 300, size = 1.2, g = sprayCards(0, 10, 0, 2, 1.5, 2, n, 7.3, size);
  const p = g.getAttribute('position'), uv = g.getAttribute('uv');
  assert.equal(p.count, n * 4); assert.equal(g.index.count, n * 6);
  let outward = 0;
  for (let i = 0; i < n; i++) {
    const at = (c) => new THREE.Vector3().fromBufferAttribute(p, i * 4 + c);
    const foot = at(0).add(at(1)).multiplyScalar(0.5), tip = at(2).add(at(3)).multiplyScalar(0.5);
    const len = tip.distanceTo(foot);
    assert.ok(len > size * 0.7 && len < size * 1.3, `length ${len}`);
    assert.equal(uv.getY(i * 4), 1); assert.equal(uv.getY(i * 4 + 2), 0);
    assert.ok(foot.x * foot.x / 4 + (foot.y - 10) ** 2 / 2.25 + foot.z * foot.z / 4 <= 1.0001, 'foot inside the lobe');
    if (tip.clone().setY(tip.y - 10).length() > foot.clone().setY(foot.y - 10).length()) outward++;
  }
  assert.ok(outward / n > 0.8, `${outward} of ${n} point out of the crown`);
  const again = sprayCards(0, 10, 0, 2, 1.5, 2, n, 7.3, size).getAttribute('position');
  assert.deepEqual([...again.array.slice(0, 60)], [...p.array.slice(0, 60)], 'the same seed gives the same crown on every client');
});

test('central: trees and vehicles added beyond the play area stand outside it and outside every building', () => {
  const D = hkData(), taken = (x, z) => D.buildings.some((s) => s.min < 3 && pointInPoly(s.pts, x, z));
  assert.ok(HK_TREE.beyond.length >= 20);
  let standing = 0;
  for (const [x, z] of HK_TREE.beyond) { assert.ok(!inPlay(x, z, 6), `tree ${x},${z} is clear of the play area`); if (!taken(x, z)) standing++; }
  assert.ok(standing >= 20, `${standing} of them are planted`);
  for (const [x, z] of [...HK_FURNITURE.cars, ...HK_FURNITURE.queue]) { assert.ok(!inPlay(x, z, 1.5), `car ${x},${z}`); assert.ok(!taken(x, z), `car ${x},${z} in a building`); }
  for (const lane of HK_TRAFFIC.lanes) assert.ok(lane.z < B.minZ - 4 || lane.z > B.maxZ + 4, 'the lane is beyond the railing');
  const queue = [...HK_FURNITURE.cars, ...HK_FURNITURE.queue].filter((c) => Math.abs(c[1] - HK_TRAFFIC.lanes[0].z) < 2.5);
  assert.equal(queue.length, 0, 'nothing stands in the lane the traffic drives');
});

test('central traffic: vehicles keep to their lane, wrap inside its stretch and allocate nothing per frame', () => {
  const scene = new THREE.Scene(), coat = new THREE.MeshStandardMaterial(), pane = new THREE.MeshStandardMaterial();
  const t = centralTraffic(scene, coat, pane), n = HK_TRAFFIC.lanes.reduce((s, l) => s + l.cars.length, 0);
  assert.equal(t.group.children.length, n);
  const xs = [];
  for (const time of [0, 13.7, 500, 86400]) {
    t.update(time);
    for (const g of t.group.children) { assert.ok(g.position.x >= HK_TRAFFIC.x0 && g.position.x <= HK_TRAFFIC.x1); assert.ok(HK_TRAFFIC.lanes.some((l) => l.z === g.position.z)); }
    xs.push(t.group.children[0].position.x);
  }
  assert.notEqual(xs[0], xs[1]);
  t.group.traverse((o) => { if (o.isMesh) assert.equal(o.castShadow, false); });
  t.dispose();
  assert.equal(scene.children.length, 0);
});

test('central: the lobby light is a bounded addition, and the towers draw on more coatings than before', () => {
  const lit = hallLight(true), paint = hallLight(false);
  for (const s of [lit, paint]) assert.match(s, /outgoingLight\s*\+=/);
  assert.ok(HK_HALL.floor + HK_HALL.pool < 1 && HK_HALL.wall < 1 && HK_HALL.ceiling < 1, 'never brighter than the surface in full light');
  assert.ok(HK_LOOK.glassTints.length >= 10 && HK_LOOK.wallTints.length >= 8);
  const spread = (list) => Math.max(...list.map((c) => c[2] - c[0])) - Math.min(...list.map((c) => c[2] - c[0]));
  assert.ok(spread(HK_LOOK.glassTints) > 0.5, 'warm bronze to cold blue');
});
