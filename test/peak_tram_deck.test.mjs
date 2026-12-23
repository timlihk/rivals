// The Peak tram car: the walkable deck of src/peak_tram.js is drawn as a thin plate over the open under-frame
// that tramShell() fills with its bogies, while the collider stays the solid slab from the floor to the deck.
import test from 'node:test';
import assert from 'node:assert/strict';
import './helpers/map_harness.mjs';
import { fakeMaterials, pieces } from './helpers/prop_pieces.mjs';

const { WorldBuilder } = await import('../src/geo.js');
const { tramCar } = await import('../src/peak_tram.js');
const { DECK_T } = await import('../src/peak_tram_body.js');

const TRAM = { cx: 55, y0: 16, cz: -17, len: 11, w: 2.7 };
const near = (a, b) => Math.abs(a - b) < 1e-4;

test('peak tram car: the drawn deck is a thin plate and nothing else fills the under-floor', () => {
  const b = new WorldBuilder(), P = fakeMaterials();
  tramCar(b, P, P, TRAM.cx, TRAM.y0, TRAM.cz);
  const deckY = TRAM.y0 + 0.25, hw = TRAM.w / 2, hl = TRAM.len / 2;
  const slab = b.colliders[0];
  assert.deepEqual([slab.minX, slab.minY, slab.minZ, slab.maxX, slab.maxY, slab.maxZ, slab.surface],
    [TRAM.cx - hw, TRAM.y0, TRAM.cz - hl, TRAM.cx + hw, deckY, TRAM.cz + hl, 'wood']);
  const list = pieces(b);
  const plates = list.filter((p) => near(p.max[1], deckY) && near(p.size[0], TRAM.w) && near(p.size[2], TRAM.len));
  assert.equal(plates.length, 1, 'the deck should be drawn by exactly one plate over the whole footprint');
  assert.ok(near(plates[0].size[1], DECK_T) && DECK_T <= 0.05, `the drawn deck is ${plates[0].size[1]} m thick`);
  const filling = list.filter((p) => p.min[1] < deckY - DECK_T - 1e-6 && p.size[0] > TRAM.w - 0.3 && p.size[2] > TRAM.len - 0.3);
  assert.equal(filling.length, 0, 'a drawn piece still fills the space between the floor and the deck');
});
