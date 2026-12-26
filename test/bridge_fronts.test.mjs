// Iron Bridge modelled office fronts (src/bridge_fronts.js): every piece is a closed box facing outward, stays on
// its block, carries the block's seed and a known mode in its UV, and lines up with the front the shader draws.
import test from 'node:test';
import assert from 'node:assert/strict';
import './helpers/map_harness.mjs'; // stubs assets and document so a plain-Node import works

const { FACADE, MODE, SEEDS, officeFrame, seedTraits } = await import('../src/bridge_facade.js');
const { FRONTS, Pieces, modelledBlock } = await import('../src/bridge_fronts.js');
const { massing, isModelled } = await import('../src/bridge_skyline.js');
const { bridgeLite, bridgeFull, applyBridgeTier } = await import('../src/bridge_tier.js');
const THREE = await import('three');

const BLOCKS = [[-72, -34, 18, 22, 16, 1], [-98, 22, 24, 30, 20, 2], [-62, 44, 14, 16, 14, 3], [76, -28, 20, 26, 18, 4], [102, 32, 26, 34, 22, 5], [64, 48, 16, 18, 14, 6]];

test('a box of the piece collector has six faces wound outward with the stated normals', () => {
  const out = new Pieces();
  out.box([1, 2, 3], [2, 4, 7], 0, 0, 512, MODE.wall);
  const g = out.geo(), p = g.attributes.position.array, n = g.attributes.normal.array, idx = g.index.array;
  assert.equal(p.length / 3, 24);
  for (let t = 0; t < idx.length; t += 3) {
    const [a, b, c] = [idx[t], idx[t + 1], idx[t + 2]].map((i) => [p[i * 3], p[i * 3 + 1], p[i * 3 + 2]]);
    const e1 = b.map((v, k) => v - a[k]), e2 = c.map((v, k) => v - a[k]);
    const face = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    const want = [n[idx[t] * 3], n[idx[t] * 3 + 1], n[idx[t] * 3 + 2]];
    assert.ok(face[0] * want[0] + face[1] * want[1] + face[2] * want[2] > 0, 'triangle ' + t / 3 + ' faces inward');
    const centre = a.map((v, k) => (v + b[k] + c[k]) / 3 - [1.5, 3, 5][k]);
    assert.ok(centre[0] * want[0] + centre[1] * want[1] + centre[2] * want[2] > 0, 'normal points into the box');
  }
});

test('every modelled block stays on its footprint, carries its seed and only known modes', () => {
  const modes = new Set(Object.values(MODE));
  for (const [x, z, w, h, d, seed] of BLOCKS) {
    assert.ok(isModelled(x));
    const f = officeFrame(x, z, w, h, d, seed), mass = massing(f), m = modelledBlock(f, x, z, mass, 3);
    assert.ok(m.boxes > 60 && m.boxes < 2500, 'boxes ' + m.boxes);
    const p = m.pieces.attributes.position.array, uv = m.pieces.attributes.uv.array;
    const reach = FRONTS.canopy.reach + 0.01, hw = (mass.podium ? mass.podium[0] : f.bw) / 2 + reach, hd = (mass.podium ? mass.podium[1] : f.bd) / 2 + reach;
    for (let i = 0; i < p.length / 3; i++) {
      assert.ok(Math.abs(p[i * 3] - x) <= hw && Math.abs(p[i * 3 + 2] - z) <= hd, 'piece off the block');
      assert.ok(p[i * 3 + 1] >= -1e-6 && p[i * 3 + 1] <= m.roof[0] + 3, 'piece under the ground or over the roof');
      assert.equal(Math.floor(Math.abs(uv[i * 2]) / FACADE.seedSpan + 0.5), seed);
      assert.ok(modes.has(Math.floor(uv[i * 2 + 1] / FACADE.modeSpan + 0.5)), 'mode');
    }
    assert.ok(m.glass.length >= 2, 'a shopfront box and a body box');
    for (const g of m.glass) {
      g.computeBoundingBox();
      assert.ok(g.boundingBox.max.x - g.boundingBox.min.x < (mass.podium ? mass.podium[0] : f.bw), 'the glass sits back from the face');
    }
  }
});

test('a punched front has a pier on every bay line and a band on every floor, as deep as the drawn reveal', () => {
  const f = officeFrame(102, 32, 26, 34, 22, 5), T = f.traits;
  assert.equal(T.kind, 0);
  assert.equal(T.head, FACADE.kinds[0][1]);
  assert.equal(seedTraits(9).head, FACADE.kinds[0][1] - FACADE.lowHead, 'a low-head block');
  const m = modelledBlock(f, 102, 32, massing(f), 0), p = m.pieces.attributes.position.array, uv = m.pieces.attributes.uv.array;
  // on the +x face: vertices set back by the reveal depth exist, and wall pieces reach the face plane
  const face = 102 + f.bw / 2;
  let back = 0, front = 0;
  for (let i = 0; i < p.length / 3; i++) {
    if (Math.floor(uv[i * 2 + 1] / FACADE.modeSpan + 0.5) !== MODE.wall) continue;
    if (Math.abs(p[i * 3] - (face - T.deep)) < 1e-4) back++;
    if (Math.abs(p[i * 3] - face) < 1e-4) front++;
  }
  assert.ok(back > 4 * (f.bw / f.bay) && front > 4 * (f.bw / f.bay), `piers ${back} / ${front}`);
});

test('seed traits: every seed names a kind and a wall colour the shader has', () => {
  for (let s = 1; s < SEEDS.length; s++) {
    const t = seedTraits(s);
    assert.ok(t.kind >= 0 && t.kind < FACADE.kinds.length && t.shell >= 0 && t.shell < FACADE.shells.length);
    assert.ok(t.deep > 0 && t.head > t.sill);
  }
  assert.throws(() => seedTraits(0));
});

test('bridge tier: the plain blocks show only where the modelled fronts do not', () => {
  const src = new THREE.MeshStandardMaterial(), world = new THREE.Group();
  const lite = new THREE.Mesh(new THREE.BufferGeometry(), bridgeLite(src)), full = new THREE.Mesh(new THREE.BufferGeometry(), bridgeFull(src));
  world.add(lite, full);
  assert.equal(bridgeLite(src), lite.material, 'cached');
  for (const [level, f] of [['high', true], ['tablet', false], ['ultra', true], ['low', false], ['medium', false]]) {
    applyBridgeTier(world, level);
    assert.equal(full.visible, f);
    assert.equal(lite.visible, !f);
  }
});
