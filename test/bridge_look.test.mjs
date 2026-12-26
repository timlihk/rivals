// Iron Bridge look pass (src/props_bridge.js): the footbridge steelwork, the stair pans, the approach road
// furniture and the procedural skyline facade are visual only, stay in their own space, and the facade's
// per-block seed reaches every side face of a block with a whole number of bays.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { loadMaps } from './helpers/map_harness.mjs'; // stubs assets and document so a plain-Node build works

const { WorldBuilder } = await import('../src/geo.js');
const { FACADE, approachDetail, facadeMaterial, footbridgeDressing, officeBlock, stairDressing } = await import('../src/props_bridge.js');

// Any key is a material; M.paint(r, g, b) returns one too.
function materials() {
  const cache = new Map();
  const mat = (key) => {
    if (!cache.has(key)) { const m = new THREE.MeshStandardMaterial(); m.name = key; cache.set(key, m); }
    return cache.get(key);
  };
  const M = new Proxy({}, { get: (t, k) => (k in t ? t[k] : mat(String(k))) });
  M.paint = (r, g, b) => new THREE.MeshStandardMaterial({ color: new THREE.Color(r, g, b) });
  return M;
}
// A builder that snapshots every piece it is given before the batcher merges it.
function recorder() {
  const b = new WorldBuilder(), added = [];
  const add = b.add.bind(b);
  b.add = (mat, geo) => {
    geo.computeBoundingBox();
    added.push({
      mat, box: geo.boundingBox.clone(),
      pos: geo.attributes.position.array.slice(), nor: geo.attributes.normal.array.slice(),
      uv: geo.attributes.uv ? geo.attributes.uv.array.slice() : null,
    });
    return add(mat, geo);
  };
  return { b, added };
}
const decals = () => ({ line: new THREE.Texture() });

test('the approach dressing stays outside the boundary collider and adds no colliders', () => {
  const { b, added } = recorder();
  approachDetail(b, materials(), decals(), 13, 10.8);
  assert.ok(added.length > 40, 'the approach is more than a bare slab');
  assert.equal(b.colliders.length, 0);
  for (const { box } of added) {
    assert.ok(box.min.x >= 32 - 1e-6 || box.max.x <= -32 + 1e-6, `piece crosses the play area: x ${box.min.x}..${box.max.x}`);
  }
});

test('the footbridge steelwork hangs under the deck, clear of a standing player, and adds no colliders', () => {
  const { b, added } = recorder();
  footbridgeDressing(b, materials(), 0, -6, 6, 3.0, 2.0);
  assert.equal(b.colliders.length, 0);
  const casings = added.filter(({ box }) => box.min.y < 1), steel = added.filter(({ box }) => box.min.y >= 1);
  assert.equal(casings.length, 6, 'one casing per post of the shared catwalk');
  for (const { box } of casings) {
    assert.ok(box.max.y <= 3.0 && box.max.x - box.min.x <= 0.2 && box.max.z - box.min.z <= 0.2, 'casings hug the posts');
  }
  for (const { box } of steel) {
    assert.ok(box.max.y <= 3.0 + 1e-6, `steelwork above the walking surface: y ${box.min.y}..${box.max.y}`);
    assert.ok(box.min.y >= 2.1, `steelwork in the headroom under the deck: y ${box.min.y}..${box.max.y}`);
  }
});

test('the stair pans and mid stringer stay inside the flight and add no colliders', () => {
  const { b, added } = recorder();
  stairDressing(b, materials(), 0, -10.2, 0, 3.0, '+z', 1.4);
  assert.equal(b.colliders.length, 0);
  assert.equal(added.length, Math.round(3.0 / 0.2) + 1, 'one pan per tread and one mid stringer');
  for (const { box } of added) {
    assert.ok(box.max.y <= 3.0 + 1e-6 && box.min.y >= 0, `piece outside the flight: y ${box.min.y}..${box.max.y}`);
    assert.ok(box.min.x >= -0.7 - 1e-6 && box.max.x <= 0.7 + 1e-6, `piece wider than the stair: x ${box.min.x}..${box.max.x}`);
  }
});

test('every side face of a skyline block carries the block seed and a whole number of bays', () => {
  const { b, added } = recorder(), M = materials(), mats = new Set();
  let start = 0;
  for (const [x, z, w, h, d, t] of [[76, -28, 20, 26, 18, 4], [-98, 22, 24, 30, 20, 2], [130, -70, 26, 46, 26, 8], [64, 48, 16, 18, 14, 6]]) {
    officeBlock(b, M, x, z, w, h, d, t);
    const piece = added[start]; start = added.length; // the facade box is the first piece of a block
    mats.add(piece.mat);
    const seed = Math.floor(Math.abs(piece.uv[0]) / FACADE.seedSpan + 0.5);
    assert.equal(seed, t, 'the seed rides in the u offset');
    const bay = FACADE.bays[(seed - 1) % FACADE.bays.length];
    let reach = 0;
    for (let i = 0; i < piece.uv.length / 2; i++) {
      const local = Math.abs(piece.uv[i * 2]) - seed * FACADE.seedSpan;
      const want = Math.abs(piece.nor[i * 3]) > 0.5 ? piece.pos[i * 3 + 2] - z : piece.pos[i * 3] - x;
      assert.ok(Math.abs(local - want) < 1e-3, `u does not carry the block seed on every face (${local} vs ${want})`);
      reach = Math.max(reach, Math.abs(want)); // positions, not the offset UVs: float32 metres near 3000 are coarse
    }
    const bays = reach / bay;
    assert.ok(Math.abs(bays - Math.round(bays)) < 1e-3, `the block is not snapped to its own bay grid (${bays} bays)`);
  }
  assert.equal(mats.size, 1, 'one facade material for the whole skyline');
  assert.equal([...mats][0].userData.bridgeTier, 'lite', 'the plain boxes are what the tiers without the modelled fronts draw');
});

test('the facade shader reads the seed from |u| and the bay index the builder snaps to', () => {
  const shader = {
    uniforms: {},
    vertexShader: '#include <common>\n#include <begin_vertex>',
    fragmentShader: '#include <common>\n#include <map_fragment>\n#include <roughnessmap_fragment>\n#include <metalnessmap_fragment>\n#include <emissivemap_fragment>',
  };
  facadeMaterial().onBeforeCompile(shader);
  assert.match(shader.fragmentShader, /floor\(abs\(vFacUv\.x\) \/ 512\.0 \+ 0\.5\)/, 'mirrored faces must keep the seed');
  assert.match(shader.fragmentShader, /mod\(fSeed - 1\.0, 4\.0\)/, 'the shader bay index must match (seed - 1) % bays');
  assert.match(shader.fragmentShader, /floor\(vFacUv\.y \/ 1024\.0 \+ 0\.5\)/, 'the piece mode rides in v');
});
