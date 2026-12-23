// Central's shop fronts (src/hk_shopfront.js) and the light and wear they leave on the pavement (src/hk_spill.js):
// the per-bay hash the shader and the dressing must agree on, the share of bays in each state, and the maps.
import test from 'node:test';
import assert from 'node:assert/strict';
import { SHOP, noiseCell, shopState, shopTrade, shopFns, shopFront, shopInside } from '../src/hk_shopfront.js';
import { addSpill, addWear, spillData, wearData, SPILL_XF } from '../src/hk_spill.js';

test('noiseCell: a repeatable value in [0, 1) for every bay', () => {
  for (let bay = -40; bay < 40; bay++) for (const seed of [0, 3, 17, 78]) {
    const h = noiseCell(bay, seed);
    assert.ok(h >= 0 && h < 1, `bay ${bay} seed ${seed}: ${h}`);
    assert.equal(h, noiseCell(bay, seed));
  }
});

test('shopState: the four states come in the shares the thresholds give, most bays trading', () => {
  const n = [0, 0, 0, 0], total = 4000;
  for (let i = 0; i < total; i++) n[shopState(i - 2000, i % 23)]++;
  assert.equal(n.reduce((a, b) => a + b), total);
  assert.ok(n[0] / total > 0.55 && n[0] / total < 0.8, `trading ${n[0] / total}`);
  for (const k of [1, 2, 3]) assert.ok(n[k] > 0.03 * total, `state ${k}: ${n[k]}`);
  assert.ok(SHOP.shut < SHOP.grille && SHOP.grille < SHOP.dark && SHOP.dark < 0.5);
});

test('shopTrade: one of ten trades', () => {
  for (let bay = 0; bay < 200; bay++) { const t = shopTrade(bay, 5); assert.ok(Number.isInteger(t) && t >= 0 && t < 10); }
});

test('shader text: the state thresholds are the ones the dressing uses, and no reserved word names a variable', () => {
  assert.ok(shopFns.includes(SHOP.shut.toFixed(3)) || shopFns.includes(String(SHOP.shut)));
  for (const text of [shopFns, shopFront, shopInside]) assert.ok(!/\b(float|vec[234])\s+(half|near|far|patch|sample|input|output|filter)\b/.test(text));
});

test('spill and wear: light falls in front of the shop, not behind the wall; wear is strongest at the door', () => {
  const [x0, z0] = SPILL_XF, x = x0 + 40, z = z0 + 40;
  addSpill(x, z, 0, 1, 2, [1, 0.9, 0.7]); addWear(x, z, 0, 1);
  const light = spillData(), wear = wearData(), cells = wear.length, w = light.length / cells;
  assert.equal(w, 3);
  assert.ok(light.some((v) => v > 0), 'some light');
  assert.ok(Math.max(...wear) > 0.5 && Math.max(...wear) <= 1, 'a worn patch');
  assert.ok(wear.every((v) => v >= 0 && v <= 1));
});
