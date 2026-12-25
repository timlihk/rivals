// Round 6 small fittings: sign post fittings stay on the post, pin-board sheets stay inside their board.
import test from 'node:test';
import assert from 'node:assert/strict';
import { signFittings } from '../src/sign_fittings.js';
import { pinSheets, SC_SHEET } from '../src/school_doorfit.js';
import { SC_FRAME } from '../src/school_fit.js';

const bag = () => ({ items: [], add(mat, geo) { this.items.push([mat, geo]); return geo; } });
function span(items) {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const [, g] of items) { const p = g.attributes.position; for (let i = 0; i < p.count; i++) [p.getX(i), p.getY(i), p.getZ(i)].forEach((v, k) => { lo[k] = Math.min(lo[k], v); hi[k] = Math.max(hi[k], v); }); }
  return { lo, hi };
}

test('sign fittings: one material, between the foot and just over the head, within the plate width', () => {
  const b = bag(); signFittings(b, 'steel', 4, 1, -3, 3.6, 0.045, { y: 3.2, h: 0.5, w: 1.2, ry: 0.7 });
  assert.ok(b.items.length >= 12 && b.items.every(([m]) => m === 'steel'));
  const { lo, hi } = span(b.items);
  assert.ok(lo[1] >= 1 - 1e-6 && hi[1] <= 3.6 + 0.03);
  assert.ok(lo[0] >= 4 - 0.6 && hi[0] <= 4 + 0.6 && lo[2] >= -3 - 0.6 && hi[2] <= -3 + 0.6);
  const bare = bag(); signFittings(bare, 'steel', 0, 0, 0, 2); assert.equal(bare.items.length, 7);
});

test('pin-board sheets: inside the board, in front of its panel and behind the face of its frame', () => {
  for (const n of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
    const b = bag(); pinSheets(b, 'fit', 5, 2, -7, 2.4, 1.0, n, 3);
    assert.ok(b.items.length >= 2);
    const { lo, hi } = span(b.items), along = n[0] ? 2 : 0, out = n[0] ? 0 : 2, wall = n[0] ? 5 : -7, c = n[0] ? -7 : 5, sign = n[0] + n[1];
    assert.ok(lo[along] >= c - 1.2 && hi[along] <= c + 1.2 && lo[1] >= 2 && hi[1] <= 3, 'inside the board');
    const d = [(lo[out] - wall) * sign, (hi[out] - wall) * sign].sort((p, q) => p - q);
    assert.ok(d[0] > 0.012 && d[1] <= SC_FRAME.d + 1e-6, `off the wall by ${d}`);
    assert.ok(SC_SHEET.top + SC_SHEET.lift <= SC_FRAME.d);
  }
});
