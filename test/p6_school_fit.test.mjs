// The built relief of the Hillside School doors and lockers (src/school_doorfit.js): it lies in front of the
// panel the finish program draws, inside the panel's outline, in the fittings' one material.
import test from 'node:test';
import assert from 'node:assert/strict';
import { FIT } from '../src/school_fit.js';
import { SC_DOOR, SC_LOCKER, wallAxes, doorRelief, lockerRelief } from '../src/school_doorfit.js';

const bag = () => ({ items: [], add(mat, geo) { this.items.push([mat, geo]); return geo; } });
const kindOf = (geo) => Math.round(geo.attributes.uv.getY(0) / 16) % 16;
function span(items) {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const [, g] of items) { const p = g.attributes.position; for (let i = 0; i < p.count; i++) [p.getX(i), p.getY(i), p.getZ(i)].forEach((v, k) => { lo[k] = Math.min(lo[k], v); hi[k] = Math.max(hi[k], v); }); }
  return { lo, hi };
}

test('wallAxes gives the panel frame wallFit uses: across is to the right seen from the front', () => {
  assert.deepEqual(wallAxes(5, 1, -16, 2, [0, -1]), { o: [6, 1, -16], R: [-1, 0, -0], N: [0, 0, -1] });
  assert.deepEqual(wallAxes(5, 1, -16, 2, [0, 1]).o, [4, 1, -16]);
});

test('a door: the frame in the frame paint, the rest aluminium, all inside the panel and off the wall on its face side', () => {
  for (const side of [-1, 1]) {
    const b = bag(); doorRelief(b, 'fit', 10, 8, -16, 1.16, [0, side]);
    assert.ok(b.items.every(([m]) => m === 'fit'));
    const kinds = b.items.map(([, g]) => kindOf(g));
    assert.equal(kinds.filter((k) => k === FIT.frame).length, 15, 'three frame members of five faces');
    assert.ok(kinds.every((k) => k === FIT.frame || k === FIT.alu));
    const { lo, hi } = span(b.items);
    assert.ok(lo[0] >= 10 - 0.58 - 1e-6 && hi[0] <= 10 + 0.58 + 1e-6, 'within the panel width');
    assert.ok(lo[1] >= 8 - 1e-6 && hi[1] <= 8 + SC_DOOR.h + 1e-6);
    const out = side > 0 ? [lo[2] + 16, hi[2] + 16] : [-(hi[2] + 16), -(lo[2] + 16)];
    assert.ok(out[0] >= -1e-6 && out[1] <= 0.08, `stands 0 to 8 cm off the wall (${out})`);
  }
});

test('lockers: one hasp and one plate a door, padlocks on some, nothing past the bank', () => {
  const b = bag(); lockerRelief(b, 'fit', -39.4, 8, -16.45, 4.4, 1.9, [0, -1]);
  const doors = Math.floor(4.4 / SC_LOCKER.w) * 2, boxes = b.items.length / 5;
  assert.ok(boxes >= doors * 2 + 1 && boxes <= doors * 4 + 1, `${boxes} boxes for ${doors} doors`);
  assert.ok((boxes - 1 - doors * 2) / 2 > 2, 'some padlocks');
  const { lo, hi } = span(b.items);
  assert.ok(lo[0] >= -41.6 - 0.02 && hi[0] <= -37.2 + 0.02 && hi[1] <= 8 + 1.9 + 0.01 && lo[2] >= -16.45 - 0.04);
});
