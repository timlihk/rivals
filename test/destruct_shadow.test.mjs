// A broken prop takes its sun shadow and its contact patch with it (src/destruct_shadow.js). The sun shadow
// of a whole-map batch is drawn by chunks that share its vertex buffer but have index buffers of their own
// (src/render_shadow.js), so collapsing the prop's index range alone left its shadow on the ground.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { WorldBuilder } from '../src/geo.js';
import { beginWorld, registryOf, lightProp } from '../src/destruct_registry.js';
import { crate } from '../src/world.js';
import { Destructibles } from '../src/destruct.js';
import { DestructState } from '../src/destruct_state.js';
import { PropShade } from '../src/destruct_shadow.js';
import { contactBlobs } from '../src/contact_blobs.js';
import { Physics } from '../src/physics.js';

const bin = lightProp('bin', (b, M, x, z) => {
  b.add(M.steel, new THREE.CylinderGeometry(0.3, 0.26, 0.9, 12).translate(x, 0.45, z));
  b.collider(x - 0.3, 0, z - 0.3, x + 0.3, 0.95, z + 0.3, { surface: 'metal' });
});

function setup() {
  const wb = new WorldBuilder(), M = { wood: new THREE.MeshStandardMaterial(), crateBoard: null, steel: new THREE.MeshStandardMaterial() };
  beginWorld(wb, M, { minX: -10, maxX: 10, minZ: -10, maxZ: 10 });
  wb.add(M.steel, new THREE.BoxGeometry(2, 0.1, 2).translate(5, 0.05, 5)); // other steel: must stay
  crate(wb, M, 0, 0, 0.9);
  bin(wb, M, 3, 0);
  const reg = registryOf(wb), group = wb.build();
  const blobs = contactBlobs(wb.colliders);
  group.add(blobs);
  const physics = new Physics(wb.colliders), defs = reg.finalize(physics.solids);
  const d = Object.create(Destructibles.prototype);
  Object.assign(d, {
    defs, reg, epoch: 0, pending: [], solids: physics.solids.slice(), state: new DestructState(defs), byCollider: new Map(),
    cars: { reset() {} }, nav: null, fx: { breakProp() {}, reset() {} }, shade: new PropShade(),
    game: { physics, mp: false, net: null, audio: null, state: 'live', roster: null, fx: null },
  });
  d.shade.onMap(group);
  return { d, defs, group, blobs };
}
// a shadow chunk as render_shadow.js makes it: the batch's attributes, an index of its own
function chunkOf(geo) {
  const g = new THREE.BufferGeometry();
  for (const k in geo.attributes) g.setAttribute(k, geo.attributes[k]);
  g.setIndex(new THREE.BufferAttribute(geo.index.array.slice(), 1));
  return g;
}
// summed area of the chunk's triangles that use any vertex in `verts`
function area(g, verts) {
  const p = g.attributes.position, idx = g.index.array, a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  let s = 0;
  for (let i = 0; i < idx.length; i += 3) {
    if (!verts.has(idx[i])) continue;
    a.fromBufferAttribute(p, idx[i]); b.fromBufferAttribute(p, idx[i + 1]); c.fromBufferAttribute(p, idx[i + 2]);
    s += b.sub(a).cross(c.sub(a)).length() / 2;
  }
  return s;
}

for (const kind of ['crate', 'bin']) {
  test(`a broken ${kind} leaves no triangles in the shadow chunks and no contact patch; a reset restores both`, () => {
    const { d, defs, blobs } = setup();
    const i = defs.findIndex((x) => x.kind === kind), def = defs[i];
    const geo = kind === 'crate' ? d.reg.meshes.get(def.mat).geometry : def.merged.geo;
    const [start, len] = kind === 'crate' ? [def.range[0], def.range[1]] : [def.merged.at, def.merged.len];
    const verts = new Set(geo.index.array.slice(start, start + len)), chunk = chunkOf(geo);
    // its patch: the instance centred on its collider
    const c = def.collider, bx = blobs.geometry.attributes.cbBox.array;
    let k;
    for (let j = 0; j < bx.length / 4; j++) if (Math.abs(bx[j * 4] - (c.minX + c.maxX) / 2) < 1e-4 && Math.abs(bx[j * 4 + 1] - (c.minZ + c.maxZ) / 2) < 1e-4) k = j;
    const half = () => Array.from(blobs.geometry.attributes.cbBox.array.slice(k * 4 + 2, k * 4 + 4));
    assert.ok(k !== undefined, 'it has a contact patch');
    const a0 = area(chunk, verts), h0 = half(), pos0 = geo.attributes.position.array.slice();
    assert.ok(a0 > 0.1 && h0[0] > 0);
    d.damage(i, 1e6, null, null);
    assert.equal(d.state.level[i], 1);
    assert.ok(area(chunk, verts) < 1e-9, 'the shadow chunk lost its triangles');
    assert.deepEqual(half(), [0, 0], 'patch shrunk to nothing');
    d.reset(1);
    assert.ok(Math.abs(area(chunk, verts) - a0) < 1e-6, 'shadow back');
    assert.deepEqual(half(), h0, 'patch back');
    assert.deepEqual(Array.from(geo.attributes.position.array), Array.from(pos0), 'vertices exactly as built');
  });
}
