import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { WorldBuilder } from '../src/geo.js';
import { pierMaterials, PIER_TAGS } from '../src/pier_materials.js';
import { boxSheet } from '../src/pier_stacks.js';
import { cargoMass, BARGES, SHIP, SLUNG } from '../src/pier_cargo.js';
import { applyPierTier, pierFullDetail } from '../src/pier_tiers.js';
import { fenceRun } from '../src/pier_fence.js';
import { fixture } from '../src/pier_fabrication.js';
import { cargoFittings } from '../src/pier_hardware.js';
import { harbourLaunch } from '../src/pier_launch.js';
import { ARENA } from '../src/world.js';
import { CONT } from '../src/props_container.js';

const base = () => {
  const m = () => new THREE.MeshStandardMaterial();
  return { wood: m(), rubber: m(), glass: m(), lampOff: m() };
};
const tris = (g) => (g.index ? g.index.count : g.attributes.position.count) / 3;

test('a far box is ten triangles with face coordinates in metres and one tone', () => {
  const s = boxSheet();
  s.box(0, 0, 0, CONT.L20, 0, { colour: 'blue', grounded: true });
  const g = s.geometry();
  assert.equal(tris(g), 10);
  for (const name of ['position', 'normal', 'uv', 'color', 'crate']) assert.equal(g.attributes[name].count, 20, name);
  g.computeBoundingBox();
  assert.ok(Math.abs(g.boundingBox.max.x - CONT.L20 / 2) < 1e-6 && Math.abs(g.boundingBox.max.y - CONT.H) < 1e-6 && Math.abs(g.boundingBox.max.z - CONT.W / 2) < 1e-6);
  const uv = g.attributes.uv; let maxU = 0;
  for (let i = 0; i < 4; i++) maxU = Math.max(maxU, uv.getX(i));
  assert.ok(Math.abs(maxU - CONT.L20) < 1e-6);
  // every face looks outwards
  const p = g.attributes.position, n = g.attributes.normal, a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (let i = 0; i < g.index.count; i += 3) {
    a.fromBufferAttribute(p, g.index.getX(i)); b.fromBufferAttribute(p, g.index.getX(i + 1)); c.fromBufferAttribute(p, g.index.getX(i + 2));
    const face = b.clone().sub(a).cross(c.clone().sub(a)).normalize(), want = new THREE.Vector3().fromBufferAttribute(n, g.index.getX(i));
    assert.ok(face.dot(want) > .99);
  }
  const under = boxSheet(); under.box(0, 5, 0, CONT.L20, .4, { under: true });
  assert.equal(tris(under.geometry()), 12);
});

test('the cargo mass is one batch of boxes, has no collider and keeps off the playing deck below 5 m', () => {
  const b = new WorldBuilder(), M = pierMaterials(base());
  cargoMass(b, M);
  assert.equal(b.colliders.length, 0);
  const stacks = b.batches.get(M.stack);
  assert.equal(stacks.length, 1);
  const g = stacks[0], p = g.attributes.position;
  assert.ok(tris(g) > 1500 && tris(g) < 3000, 'boxes: ' + tris(g) / 10);
  for (let i = 0; i < p.count; i++) {
    const inside = p.getX(i) > ARENA.minX && p.getX(i) < ARENA.maxX && p.getZ(i) > ARENA.minZ && p.getZ(i) < ARENA.maxZ;
    assert.ok(!inside || p.getY(i) >= SLUNG.y - 1e-6, 'a box corner inside the arena at ' + [p.getX(i), p.getY(i), p.getZ(i)]);
  }
  assert.ok(SLUNG.y >= 5);
  for (const g2 of BARGES) assert.ok(Math.abs(g2.x) > ARENA.maxX + 2 || Math.abs(g2.z) > ARENA.maxZ + 2);
  assert.ok(SHIP.z < ARENA.minZ - 8);
  let total = 0;
  for (const list of b.batches.values()) for (const geo of list) total += tris(geo);
  assert.ok(total < 6000, 'cargo, barges and gantry stay cheap: ' + total);
});

test('tagged materials carry the pass switches and share one instance per tag and colour', () => {
  const M = pierMaterials(base());
  const fine = M.as('fine'), far = M.as('far');
  assert.equal(fine.steel, M.as('fine').steel);
  assert.notEqual(fine.steel, M.steel);
  assert.equal(fine.steel.userData.pierTier, 'full');
  assert.ok(fine.steel.userData.noMirror && fine.steel.userData.noShadow);
  assert.ok(far.paint(.5, .5, .5).userData.noShadow && far.paint(.5, .5, .5).userData.noMirror);
  assert.equal(far.paint(.5, .5, .5), far.paint(.5, .5, .5));
  assert.equal(M.paint(.5, .5, .5).userData.noShadow, undefined);
  assert.equal(far.rubber, M.rubber);
  assert.ok(M.stack.userData.mirrorTones);
  for (const tag of Object.values(PIER_TAGS)) assert.ok(tag.noMirror);
});

test('the tier switch shows full-tier detail on the desktop tiers only', () => {
  assert.ok(pierFullDetail('high') && pierFullDetail('ultra'));
  assert.ok(!pierFullDetail('tablet') && !pierFullDetail('medium') && !pierFullDetail('low'));
  const b = new WorldBuilder(), M = pierMaterials(base());
  harbourLaunch(b, M, -34.6, -10.9, 1.6);
  assert.equal(b.colliders.length, 0);
  const world = b.build(), detail = world.children.filter((o) => o.material.userData.pierTier === 'full');
  assert.ok(detail.length > 0 && detail.length < world.children.length);
  applyPierTier(world, 'tablet');
  assert.ok(detail.every((o) => !o.visible));
  assert.ok(world.children.filter((o) => !o.material.userData.pierTier).every((o) => o.visible));
  applyPierTier(world, 'high');
  assert.ok(detail.every((o) => o.visible));
  assert.ok(detail.every((o) => !o.castShadow));
});

test('fencing and container fittings add no collider; the mesh casts no shadow and stays out of the mirrors', () => {
  const b = new WorldBuilder(), M = pierMaterials(base());
  fenceRun(b, M, [32.58, -21], [32.58, -3], 0, { fixture: fixture(b, 0, 0, 0), bracket: .58 });
  cargoFittings(b, M, -13, -7, 'x');
  assert.equal(b.colliders.length, 0);
  const link = [...b.batches.keys()].find((m) => m.name === 'Pier chain-link');
  assert.ok(link.transparent && link.userData.noShadow && link.userData.noMirror);
  for (const [mat, list] of b.batches) for (const g of list) {
    g.computeBoundingBox();
    if (mat === link) assert.ok(g.boundingBox.min.x > ARENA.maxX, 'the fence hangs outboard of the rail');
  }
  // fittings lie within a centimetre of the container's own faces
  for (const g of b.batches.get(M.rubber)) {
    assert.ok(g.boundingBox.max.z <= -7 + CONT.W / 2 + .01 && g.boundingBox.min.z >= -7 - CONT.W / 2 - .01 && g.boundingBox.max.x <= -13 + CONT.L20 / 2 + .01);
  }
});
