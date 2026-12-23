// Old Town's fourth look pass: gates, street-level fronts and market stock are drawn only (no colliders), stand
// on or above the ground with finite coordinates, and share their materials; the setts are flat-topped.
import test from 'node:test';
import assert from 'node:assert/strict';
import './helpers/map_harness.mjs';
import { WorldBuilder } from '../src/geo.js';
import { townMaterials } from '../src/town_surface.js';
import { tintFamilies } from '../src/town_tint.js';
import { facade } from '../src/town_shapes.js';
import { archedGate, gateLeaf, recess, GATE_PAINT } from '../src/town_gates.js';
import { glazedDoor, shopFront, faceFixtures, towerDress, SHOP } from '../src/town_fronts.js';
import { sack, panBalance } from '../src/town_stock.js';
import { PAVING } from '../src/town_paving.js';
import { LAMPS } from '../src/town_history.js';

function drawn(fn) {
  const b = tintFamilies(new WorldBuilder()), M = townMaterials({}), add = b.add, geos = [];
  b.add = function (mat, geo) { assert.ok(mat, 'every piece has a material'); geos.push(geo); return add.call(this, mat, geo); };
  fn(b, M);
  let minY = Infinity, n = 0;
  for (const g of geos) {
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { assert.ok(Number.isFinite(p.getX(i) + p.getY(i) + p.getZ(i)), 'finite vertex'); minY = Math.min(minY, p.getY(i)); n++; }
  }
  return { colliders: b.colliders.length, minY, pieces: geos.length, vertices: n };
}

test('gates are drawn on the wall face only', () => {
  const r = drawn((b, M) => { archedGate(facade(b, 10, 5, Math.PI / 2), M, 1.3, 1.12, GATE_PAINT.oxblood); gateLeaf(facade(b, 0, 0, 0), M, 1, 0.05, 2.3, 3.7, GATE_PAINT.green, 1); });
  assert.equal(r.colliders, 0);
  assert.ok(r.minY >= -1e-6 && r.pieces > 40, `minY ${r.minY} pieces ${r.pieces}`);
});

test('the dark of a reveal is one shared material per material set', () => {
  const M = townMaterials({});
  assert.equal(recess(M), recess(M));
});

test('doors, shop fronts, wall fixtures and the tower dressing add no colliders and stay above ground', () => {
  const r = drawn((b, M) => {
    glazedDoor(b, M, '+z', 4, 0, 3); glazedDoor(b, M, '-x', -4, 2, 4, true);
    shopFront(b, M, '+x', 6, 1, 5); faceFixtures(b, M, '-z', -6, -5, 6, 9.6, 7, 'fresco');
    towerDress(b, M, 0, 0, 2.2, 13, 1);
  });
  assert.equal(r.colliders, 0);
  assert.ok(r.minY >= -1e-6, `minY ${r.minY}`);
  assert.ok(SHOP.y - SHOP.h / 2 > 0.5 && SHOP.y + SHOP.h / 2 < 2.7, 'the shop pane sits between riser and fascia');
});

test('market stock is drawn only', () => {
  const r = drawn((b, M) => { sack(b, M, 0, 0, 0.2, 0.5, M.wood); panBalance(b, M, 1, 2.46, 0, 0.5); });
  assert.equal(r.colliders, 0);
  assert.ok(r.minY >= -1e-6, `minY ${r.minY}`);
});

test('setts are flat-topped: crown and tilt are small beside the joint depth', () => {
  for (const k of ['setts', 'flags']) {
    const o = PAVING[k];
    assert.ok(o.pillow + o.tilt <= 0.2 * o.relief, k + ' tops are nearly flat');
    assert.ok(o.bevel <= 0.012, k + ' arrises are crisp');
  }
  assert.ok(LAMPS.lantern.power >= 25, 'lanterns are strong enough to read in shade');
});
