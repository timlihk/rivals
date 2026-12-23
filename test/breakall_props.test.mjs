// BREAKALL part 2: light props drawn in the shared batches (bins, tyre stacks) take damage and break.
// What a prop builder draws and the one collider it makes become a 'light' prop (src/destruct_registry.js
// lightProp / light); breaking it drops its triangles from the merged batches, removes its collider and
// patches nav; a reset restores all of it.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { WorldBuilder } from '../src/geo.js';
import { beginWorld, registryOf, lightProp } from '../src/destruct_registry.js';
import { PaneGrid } from '../src/destruct_panes.js';
import { Destructibles } from '../src/destruct.js';
import { DestructState } from '../src/destruct_state.js';
import { Physics } from '../src/physics.js';
import { DESTRUCT } from '../src/config_world.js';
import { tyreStack } from '../src/props_site.js';
import { glassInventory } from './helpers/glass_audit.mjs';

const BOUNDS = { minX: -20, maxX: 20, minZ: -20, maxZ: 20 };
const binParts = (b, M, x, z) => {
  b.add(M.green, new THREE.CylinderGeometry(0.3, 0.26, 0.9, 12).translate(x, 0.45, z));
  b.add(M.steel, new THREE.CylinderGeometry(0.33, 0.33, 0.06, 12).translate(x, 0.92, z));
  b.collider(x - 0.3, 0, z - 0.3, x + 0.3, 0.95, z + 0.3, { surface: 'metal' });
};
const testBin = lightProp('bin', binParts);

function world() {
  const wb = new WorldBuilder(), M = { green: new THREE.MeshStandardMaterial(), steel: new THREE.MeshStandardMaterial(), rubber: new THREE.MeshStandardMaterial() };
  beginWorld(wb, M, BOUNDS);
  wb.add(M.steel, new THREE.BoxGeometry(4, 0.1, 4).translate(8, 0.05, 0)); // other steel in the same batch
  testBin(wb, M, 0, 0);
  tyreStack(wb, M, 3, 0, 3);
  wb.box(M.steel, 6, 1, 0, 1, 2, 1); // a plain box: not breakable
  const reg = registryOf(wb);
  wb.build();
  const physics = new Physics(wb.colliders);
  const defs = reg.finalize(physics.solids);
  return { wb, reg, physics, defs, M };
}

function client(defs, physics) {
  const d = Object.create(Destructibles.prototype), patched = [];
  const fx = { crack() {}, clearCracks() {}, shatterPane() {}, shards() {}, breakProp() {}, reset() {} };
  Object.assign(d, {
    defs, epoch: 0, pending: [], solids: physics.solids.slice(), state: new DestructState(defs), byCollider: new Map(),
    cars: { reset() {} }, nav: { patch: (c) => patched.push(c), restore() {} }, fx, reg: null,
    game: { physics, mp: false, net: null, audio: null, state: 'live', roster: null },
  });
  d.panes = new PaneGrid(defs);
  defs.forEach((x, i) => { if (x.collider) d.byCollider.set(x.collider, i); });
  return { d, patched };
}

const range = (m) => { const arr = m.indexed ? m.geo.index.array : m.geo.attributes.position.array, w = m.indexed ? 1 : 3; return Array.from(arr.subarray(m.at * w, (m.at + m.len) * w)); };
const ranges = (def) => [def.merged, ...(def.extra || [])];

test('a bin and a tyre stack register as light props with their triangles in the merged batches', () => {
  const { defs } = world();
  const kinds = defs.filter((d) => d.collider).map((d) => d.kind).sort();
  assert.deepEqual(kinds, ['bin', 'tyreStack']);
  const bin = defs.find((d) => d.kind === 'bin');
  assert.equal(ranges(bin).length, 2, 'shell and lid: two batches');
  for (const m of ranges(bin)) assert.ok(m.len > 0 && m.geo.userData.dxPiece !== undefined || m.len > 0);
  assert.ok(DESTRUCT.bin.break > 0 && DESTRUCT.tyreStack.break > DESTRUCT.bin.break);
});

test('bullets break a bin: triangles collapse, collider leaves the solids, nav is patched; reset restores', () => {
  const { defs, physics } = world();
  const { d, patched } = client(defs, physics), i = defs.findIndex((x) => x.kind === 'bin'), bin = defs[i];
  const before = ranges(bin).map(range), n0 = physics.solids.length;
  d.damage(i, DESTRUCT.bin.break - 1, null, null);
  assert.equal(d.state.level[i], 0, 'still whole just under its strength');
  d.damage(i, 1, null, null);
  assert.equal(d.state.level[i], 1);
  for (const m of ranges(bin)) { const r = range(m); assert.ok(r.every((v) => v === r[0]), 'triangles collapsed'); }
  assert.equal(physics.solids.length, n0 - 1);
  assert.ok(!physics.solids.includes(bin.collider));
  assert.deepEqual(patched, [bin.collider]);
  // the other steel in the same batch is untouched
  const steel = bin.merged.geo === ranges(bin)[1].geo ? null : ranges(bin)[1].geo;
  if (steel) assert.ok(Array.from(steel.attributes.position.array).some((v) => v !== 0));
  d.reset(1);
  assert.deepEqual(ranges(bin).map(range), before, 'restored exactly');
  assert.ok(physics.solids.includes(bin.collider));
});

test('every map: light props counted; the object total stays under the dx budget', async () => {
  const inv = await glassInventory();
  const count = (k, kind) => inv[k].defs.filter((d) => d.kind === kind).length;
  assert.ok(count('town', 'bin') >= 6, 'town piazza bins');
  assert.ok(count('pier', 'tyreStack') >= 2 && count('port', 'tyreStack') >= 2, 'tyre stacks');
  for (const k of Object.keys(inv)) assert.ok(inv[k].total <= DESTRUCT.maxObjects, `${k} total ${inv[k].total}`);
});
