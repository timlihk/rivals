// The planting on the flats north of Nam Wai Road (src/namwai_marsh.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { MARSH, drift, marshPool, marshSpot, plantMarsh } from '../src/namwai_marsh.js';

const flat = (y) => () => y;
const layout = (H, more = {}) => ({ surfaceY: H, backdrop: [], data: { roads: [] }, ...more });

test('marsh: the drift and pool fields stay in 0..1 and are smooth', () => {
  for (let i = 0; i < 400; i++) {
    const x = -190 + i * 0.7, z = -120 + (i % 37) * 2.9;
    for (const v of [drift(x, z, 13), marshPool(x, z)]) assert.ok(v >= 0 && v <= 1, `${v}`);
    assert.ok(Math.abs(drift(x + 0.05, z, 13) - drift(x, z, 13)) < 0.03);
    assert.ok(Math.abs(marshPool(x + 0.05, z) - marshPool(x, z)) < 0.03);
  }
});

test('marsh: some of the low flats is open water and most of it is not', () => {
  let wet = 0, n = 0;
  for (let x = -180; x < 40; x += 1.5) for (let z = -120; z < -16; z += 1.5) { n++; if (marshPool(x, z) > MARSH.pool) wet++; }
  assert.ok(wet / n > 0.02 && wet / n < 0.4, `${(wet / n).toFixed(3)} of the flats is water`);
});

test('marsh: nothing stands below the tide line, on a bank, by a far house or on a road', () => {
  const L = layout(flat(1));
  assert.deepEqual(marshSpot(L, flat(1), 0, -40), { y: 1, wet: true, low: true });
  assert.deepEqual(marshSpot(L, flat(5), 0, -40), { y: 5, wet: false, low: false });
  assert.equal(marshSpot(L, flat(0.1), 0, -40), null);
  const bank = (x) => 1 + x;
  assert.equal(marshSpot(L, bank, 0, -40), null);
  assert.ok(marshSpot(L, bank, 0, -40, MARSH.rise.slope));
  assert.equal(marshSpot(layout(flat(1), { backdrop: [{ cx: 3, cz: -42 }] }), flat(1), 0, -40), null);
  const road = { pts: [[-50, -40], [50, -40]], width: 6 };
  assert.equal(marshSpot(layout(flat(1), { data: { roads: [road] } }), flat(1), 0, -44), null);
  assert.ok(marshSpot(layout(flat(1), { data: { roads: [road] } }), flat(1), 0, -60));
});

test('marsh: plants the wet flats with reeds and the rise with scrub, fewer on the tablet, the same every time', () => {
  const ground = (x) => (x > 10 ? 6 : 1);
  const full = plantMarsh(layout(ground)), again = plantMarsh(layout(ground)), part = plantMarsh(layout(ground), MARSH.tablet);
  assert.deepEqual(full, again);
  assert.ok(full.reeds > 300 && full.beds > 50 && full.bushes > 50 && full.trees > 20, JSON.stringify(full));
  const sum = (o) => o.reeds + o.beds + o.bushes + o.trees;
  assert.ok(sum(part) < sum(full) * 0.55 && sum(part) > sum(full) * 0.25, `${sum(part)} of ${sum(full)}`);
  assert.deepEqual(plantMarsh({ backdrop: [], data: { roads: [] } }), { reeds: 0, beds: 0, bushes: 0, trees: 0 });
});
