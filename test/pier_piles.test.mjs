// The pier's piles and cast bollards (src/pier_piles.js): scenery inside fixed limits.
import test from 'node:test';
import assert from 'node:assert/strict';
import { PILE, BOLLARD, pile, deckPiles, castBollard } from '../src/pier_piles.js';

const lib = () => { const mats = { wood: { n: 'wood' }, steel: { n: 'steel' }, rail: { n: 'rail' } }, zinc = { n: 'zinc' }; return { ...mats, paint: () => zinc }; };
const builder = () => { const parts = []; return { parts, add: (mat, g) => { g.computeBoundingBox(); parts.push({ mat: mat.n, box: g.boundingBox }); }, collider: () => { throw new Error('scenery must not collide'); } }; };

test('a pile is a capped log outboard of the rail, from under the water to above the deck', () => {
  const b = builder();
  deckPiles(b, lib());
  const logs = b.parts.filter((p) => p.mat === 'wood'), caps = b.parts.filter((p) => p.mat === 'zinc'), bands = b.parts.filter((p) => p.mat === 'steel');
  assert.equal(logs.length, 2 * 36, 'a shaft and a chamfered head for each of the 36 piles');
  assert.equal(caps.length, 3 * 36);
  assert.equal(bands.length, 36);
  for (const p of logs) {
    assert.ok(p.box.max.y < PILE.head + PILE.headVar + 0.02 && p.box.min.y > PILE.foot - 0.2);
    // outside the play area (the boundary of src/map_pier.js is 32 x 22)
    const cx = (p.box.min.x + p.box.max.x) / 2, cz = (p.box.min.z + p.box.max.z) / 2;
    assert.ok(Math.abs(cx) > 32.3 || Math.abs(cz) > 22.3, `pile at ${cx}, ${cz}`);
  }
});

test('no two neighbouring piles are the same height', () => {
  const tops = [0, 1, 2, 3].map((k) => { const b = builder(); pile(b, lib(), 0, 0, k); return Math.max(...b.parts.filter((p) => p.mat === 'wood').map((p) => p.box.max.y)); });
  assert.ok(new Set(tops.map((t) => t.toFixed(3))).size === 4);
});

test('the cast bollard stays inside the height of the prefab collider and close to its plan', () => {
  const b = builder();
  castBollard(b, lib(), 3, -2);
  assert.equal(b.parts.length, 2);
  for (const p of b.parts) {
    assert.ok(p.box.max.y <= 0.57 + 1e-6 && p.box.min.y >= 0);
    assert.ok(p.box.max.x - 3 <= 0.23 && 3 - p.box.min.x <= 0.23, 'the head overhangs the 0.17 m collider by a few centimetres only');
  }
  assert.equal(BOLLARD.body.at(-1)[1], BOLLARD.head[0][1], 'the head starts where the body ends');
});
