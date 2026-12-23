import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { WorldBuilder } from '../src/geo.js';
import { pierMaterials } from '../src/pier_materials.js';
import { quayside, KERB } from '../src/pier_quayside.js';
import { harbourLife, lifeMaterial, LIFE } from '../src/pier_life.js';
import { reeferSet, cargoFittings } from '../src/pier_hardware.js';
import { apron, APRON } from '../src/pier_apron.js';
import { timber } from '../src/pier_surface.js';
import { ARENA } from '../src/world.js';
import { CONT } from '../src/props_container.js';

const base = () => {
  const m = () => new THREE.MeshStandardMaterial();
  return { wood: m(), rubber: m(), glass: m(), lampOff: m() };
};
const REACH = .32; // the player's radius: nothing may stand above boot height nearer the middle of the deck than this from the rail

test('the quay edge is scenery: no collider, and nothing above the kerb inside a body width of the rail line', () => {
  const b = new WorldBuilder(), M = pierMaterials(base());
  quayside(b, M);
  assert.equal(b.colliders.length, 0);
  let pieces = 0;
  for (const list of b.batches.values()) for (const g of list) {
    g.computeBoundingBox(); pieces++;
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const inside = Math.abs(p.getX(i)) < ARENA.maxX - REACH && Math.abs(p.getZ(i)) < ARENA.maxZ - REACH;
      if (inside) assert.ok(p.getY(i) <= KERB.high + 1e-6, 'a quay fitting stands in the walking area');
    }
  }
  assert.ok(pieces > 40);
  assert.ok(KERB.wide < REACH);
});

test('harbour life is one transparent batch that casts nothing, with a parameter set for every vertex', () => {
  const b = new WorldBuilder();
  harbourLife(b);
  assert.equal(b.colliders.length, 0);
  assert.equal(b.batches.size, 1);
  const mat = lifeMaterial(), [g] = b.batches.get(mat);
  assert.ok(mat.transparent && !mat.depthWrite && mat.userData.noShadow && mat.userData.noMirror && mat.userData.noAOMesh);
  const n = g.attributes.position.count;
  for (const [name, size] of [['shape', 3], ['color', 4], ['life', 4]]) {
    assert.equal(g.attributes[name].count, n, name);
    assert.equal(g.attributes[name].itemSize, size, name);
  }
  const kinds = new Set();
  for (let i = 0; i < n; i++) kinds.add(g.attributes.life.getX(i));
  assert.deepEqual([...kinds].sort(), Object.values(LIFE).sort());
  assert.ok(g.index.count / 3 < 400, 'life stays a few hundred triangles');
  for (let i = 0; i < n; i++) assert.ok(Number.isFinite(g.attributes.shape.getX(i) + g.attributes.color.getW(i)));
});

test('door gear and the refrigeration set add no collider and stay within 6 cm of the box', () => {
  const b = new WorldBuilder(), M = pierMaterials(base());
  cargoFittings(b, M, -13, -7, 'x');
  reeferSet(b, M, -19, 6, 'x');
  assert.equal(b.colliders.length, 0);
  for (const list of b.batches.values()) for (const g of list) {
    g.computeBoundingBox();
    const box = g.boundingBox, mine = box.max.z < 0 ? [-13, -7] : [-19, 6];
    assert.ok(box.max.x <= mine[0] + CONT.L20 / 2 + .06 && box.min.x >= mine[0] - CONT.L20 / 2 - .06);
    assert.ok(box.max.z <= mine[1] + CONT.W / 2 + .06 && box.min.z >= mine[1] - CONT.W / 2 - .06);
  }
});

test('the apron shader carries its bay constants and the timber shader no longer has a deck branch', () => {
  assert.ok(apron.includes(APRON.bayX.toFixed(3)) && apron.includes(APRON.level.toFixed(3)));
  for (const out of ['pierRough=', 'pierWet=', 'pierHeight=', 'diffuseColor.rgb=']) assert.ok(apron.includes(out), out);
  assert.ok(!timber.includes('PIER_DECK'));
  assert.ok(APRON.bayX > 3 && APRON.bayZ > 3 && APRON.joint < .03);
});
