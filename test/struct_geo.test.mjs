// The shapes of broken masonry (src/struct_geo.js): every triangle is well formed, a lining stays round its hole
// and between the wall's faces, a class breaks into its own pieces, and the same seed gives the same shape.
import test from 'node:test';
import assert from 'node:assert/strict';
import { soup, rock, slab, plate, chipped, SHAPES, lumpOf, chunkOf, lining, KIND, madeOf } from '../src/struct_geo.js';
import { holeShape, makeRnd } from '../src/struct_math.js';
import { STRUCT as S } from '../src/config_struct.js';

const sound = (G) => {
  const n = G.kind.length;
  assert.equal(G.pos.length, n * 3); assert.equal(G.col.length, n * 3); assert.equal(G.idx.length % 3, 0);
  for (const v of G.pos) assert.ok(Number.isFinite(v));
  for (const v of G.col) assert.ok(v >= 0 && v <= 1.5);
  for (const i of G.idx) assert.ok(Number.isInteger(i) && i >= 0 && i < n);
  return n;
};
const bounds = (G) => { const b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]; for (let i = 0; i < G.pos.length; i += 3) for (let k = 0; k < 3; k++) { b[k] = Math.min(b[k], G.pos[i + k]); b[k + 3] = Math.max(b[k + 3], G.pos[i + k]); } return b; };
const colour = (dark) => [0.3 * dark, 0.3 * dark, 0.3 * dark];

test('chipped shapes: closed convex solids with broken faces, the same every time', () => {
  for (const [name, list] of Object.entries(SHAPES)) for (const shape of list) {
    // closed: every edge is shared by exactly two faces
    const edges = new Map(), key = (p) => p.map((v) => Math.round(v * 500)).join(',');
    for (const f of shape) {
      assert.ok(f.pts.length >= 3);
      for (let i = 0; i < f.pts.length; i++) { const a = key(f.pts[i]), b = key(f.pts[(i + 1) % f.pts.length]), e = a < b ? a + '|' + b : b + '|' + a; edges.set(e, (edges.get(e) || 0) + 1); }
      for (const q of f.pts) for (const v of q) assert.ok(Math.abs(v) <= 1 + 1e-6, `${name}: inside its box`);
    }
    for (const [e, n] of edges) assert.equal(n, 2, `${name}: edge ${e} belongs to two faces`);
    if (name !== 'brick') assert.ok(shape.some((f) => f.face < 0), `${name}: has broken faces`);
    if (name === 'plate') assert.ok(shape.some((f) => f.face === 3) && shape.some((f) => f.face === 2), 'a plate keeps both its faces');
  }
  assert.deepEqual(chipped(makeRnd(9), 6), chipped(makeRnd(9), 6));
  assert.ok(SHAPES.shard.every((s) => s.length >= 9), 'an angular piece is no cube');
});

test('rock, slab and plate: hard-faceted solids inside their size; a plate carries the wall\'s face', () => {
  const R = soup(), B = soup(), P = soup();
  rock(R, [5, 1, -3], [0.2, 0.1, 0.15], makeRnd(3), [0.4, 0.4, 0.4]);
  slab(B, [5, 1, -3], [0.2, 0.05, 0.1], makeRnd(3), [0.4, 0.2, 0.1], KIND.lump, 0, 0);
  plate(P, [5, 1, -3], [0.4, 0.05, 0.3], makeRnd(4), [0.3, 0.3, 0.3], KIND.concrete, 0, 0, [0.5, 0.1, 0.1], KIND.coat);
  assert.ok(R.idx.length / 3 >= 20 && R.idx.length / 3 <= 48 && B.idx.length / 3 >= 12 && B.idx.length / 3 <= 24);
  sound(R); sound(B); sound(P);
  const b = bounds(B);
  assert.ok(b[0] >= 4.8 - 1e-9 && b[3] <= 5.2 + 1e-9 && b[1] >= 0.95 - 1e-9 && b[4] <= 1.05 + 1e-9 && b[5] <= -2.9 + 1e-9, 'an unturned slab stays in its box');
  assert.ok(b[3] - b[0] > 0.3 && b[5] - b[2] > 0.15, 'and is still most of it');
  const r = bounds(R);
  assert.ok(r[3] - r[0] < 0.2 * 2 * 1.45 && r[4] - r[1] > 0.05, 'a rock stays about its size');
  assert.ok(P.kind.includes(KIND.coat) && P.kind.includes(KIND.concrete), 'coat on its face, core on its breaks');
  for (let i = 0; i < P.kind.length; i++) if (P.kind[i] === KIND.coat) assert.ok(Math.abs(P.pos[i * 3 + 1] - 1.05) < 1e-6, 'the coat is its upper face');
});

test('a class breaks into its own pieces: bricks from brick and render, boards from wood, stones from concrete', () => {
  const kinds = (cls) => { const rnd = makeRnd(11), out = { slab: 0, rock: 0, brick: 0 }; for (let i = 0; i < 200; i++) { const [k, h, of] = chunkOf(cls, 0.15, rnd); out[k ? 'slab' : 'rock']++; if (of === 'brick') { out.brick++; assert.ok(Math.abs(h[1] - 0.0325) < 1e-9, 'a brick is a brick high'); } assert.ok(h.every((v) => v > 0 && v < 0.6)); } return out; };
  assert.ok(kinds('brick').brick > 120 && kinds('render').brick > 70);
  assert.equal(kinds('wood').rock, 0);
  assert.ok(kinds('concrete').rock > 130 && kinds('concrete').brick === 0);
  for (const cls of ['render', 'brick', 'concrete', 'tile', 'wood']) {
    const G = soup(), rnd = makeRnd(5);
    for (let i = 0; i < 30; i++) lumpOf(G, cls, [i, 2, 0], 0.2, rnd, colour);
    sound(G);
    const b = bounds(G);
    assert.ok(b[1] > 2 - 0.2 && b[4] < 2 + 0.6, `${cls}: lumps lie on the ground, a little sunk`);
  }
});

test('lining: round the hole, between the wall\'s faces, the same for the same seed; bars in concrete, splinters in wood', () => {
  const L = 8, H = 3, w0 = 10, w1 = 10.3, rect = [2, 3.5, 0, 2.05];
  const make = (cls, seed, flat = true) => {
    const sh = holeShape(rect, L, H, seed, S.jag, flat), G = soup(), rnd = makeRnd(seed);
    lining(G, sh.ring, { at: (u, v, d) => [u, v, d], L, H, v0: 0, flat, w0, w1, cls, rnd, colour });
    return G;
  };
  for (const cls of ['render', 'brick', 'concrete', 'tile', 'wood']) {
    const G = make(cls, 7), n = sound(G), b = bounds(G), pad = S.jag[1] + S.lining.spall[1] + 0.35;
    assert.ok(n > 60 && G.idx.length / 3 < 2500, `${cls}: a bounded lining (${G.idx.length / 3} triangles)`);
    assert.ok(b[0] >= rect[0] - pad && b[3] <= rect[1] + pad && b[1] >= -1e-9 && b[4] <= rect[3] + pad, `${cls}: stays round its hole`);
    assert.ok(b[2] >= w0 - 0.4 && b[5] <= w1 + 0.4, `${cls}: between the faces`);
    assert.deepEqual(make(cls, 7).pos, G.pos, 'same seed, same lining');
    const [core, coat] = madeOf(cls);
    assert.ok(G.kind.includes(core));
    if (coat >= 0) assert.ok(G.kind.includes(coat), `${cls}: its coat shows in section`);
    assert.equal(G.kind.includes(KIND.steel), cls === 'concrete' || cls === 'tile', `${cls}: reinforcing bars only in concrete`);
  }
  // a thin wall has no separate coat rows; a hole to the wall's top and floor has no section along those edges
  const thin = soup();
  lining(thin, holeShape([2, 3.5, 0, 3], L, H, 3, S.jag, true).ring, { at: (u, v, d) => [u, v, d], L, H, v0: 0, flat: true, w0: 10, w1: 10.1, cls: 'brick', rnd: makeRnd(3), colour });
  sound(thin);
  for (let i = 0; i < thin.idx.length; i += 3) {
    const ys = [0, 1, 2].map((k) => thin.pos[thin.idx[i + k] * 3 + 1]);
    assert.ok(!(ys.every((y) => y > H - 1e-6) || ys.every((y) => y < 1e-6)), 'no triangle lies along the top or the floor');
  }
});
