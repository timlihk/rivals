// The Peak tram car: the running gear the shell draws between the floor and the deck, under the thin floor
// plate of src/peak_tram.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import './helpers/map_harness.mjs';
import { fakeMaterials, pieces, total } from './helpers/prop_pieces.mjs';

const { WorldBuilder } = await import('../src/geo.js');
const { tramShell, GAUGE, RAIL_TOP, WHEEL_R } = await import('../src/peak_tram_body.js');

const TRAM = { cx: 55, y0: 16, cz: -17, len: 11, w: 2.7, h: 3.35 };
const HEAD_TRIS = 2240; // what the shell drew before it got wheels; a car may add 750 (1500 for the two cars)
const near = (a, b) => Math.abs(a - b) < 1e-4;
const tram = () => {
  const b = new WorldBuilder();
  tramShell(b, fakeMaterials(), TRAM.cx, TRAM.y0, TRAM.cz, TRAM.len, TRAM.w, TRAM.h);
  return { b, list: pieces(b), hw: TRAM.w / 2, deckY: TRAM.y0 + 0.25 };
};

test('peak tram shell: inside-frame bogies leave the wheels clear, underfloor boxes stand proud of the body', () => {
  const { list, hw, deckY } = tram();
  const band = list.filter((p) => p.min[1] >= TRAM.y0 - 1e-6 && p.max[1] <= deckY + 1e-6);
  for (const sx of [-1, 1]) {
    const inboard = (p) => Math.abs(p.mid[0] - TRAM.cx) < GAUGE / 2 - 0.055; // between the inner wheel faces
    for (const bz of [-3.4, 3.4]) {
      const zc = TRAM.cz + bz;
      const frames = band.filter((p) => Math.abs(p.mid[2] - zc) < 0.3 && p.size[2] >= 1.8);
      assert.ok(frames.length >= 1 && frames.every(inboard), `bogie frame at ${bz} on side ${sx} is not between the wheels`);
      for (const az of [-0.65, 0.65]) {
        const boxes = band.filter((p) => Math.abs(p.mid[2] - (zc + az)) < 0.06 && p.size[2] >= 0.2 && inboard(p));
        assert.ok(boxes.length >= 1, `no axle box at bogie ${bz} axle ${az} on side ${sx}`);
      }
    }
    const proud = (p) => (sx > 0 ? p.max[0] > TRAM.cx + hw + 0.005 : p.min[0] < TRAM.cx - hw - 0.005);
    const boxes = band.filter((p) => proud(p) && Math.abs(p.mid[2] - TRAM.cz) < 1.9 && p.size[2] >= 0.5);
    assert.ok(new Set(boxes.map((p) => p.mid[2].toFixed(1))).size >= 2, `fewer than two underfloor boxes between the bogies on side ${sx}`);
  }
});

test('peak tram shell: every wheel stands on the rail head at the gauge, flanged inwards, with its axle', () => {
  const { list, deckY } = tram();
  const wy = TRAM.y0 + RAIL_TOP + WHEEL_R;
  let wheels = 0;
  for (const sx of [-1, 1]) for (const bz of [-3.4, 3.4]) for (const az of [-0.65, 0.65]) {
    const x = TRAM.cx + (sx * GAUGE) / 2, z = TRAM.cz + bz + az, where = `bogie ${bz} axle ${az} on side ${sx}`;
    const at = list.filter((p) => near(p.mid[2], z) && near(p.mid[1], wy) && Math.abs(p.mid[0] - x) < 0.06);
    const web = at.find((p) => near(p.size[1], 2 * WHEEL_R)), tread = at.find((p) => near(p.size[1], 2 * (WHEEL_R + 0.013)));
    assert.ok(web && tread, `no wheel at ${where}`);
    assert.ok(near(web.min[1], TRAM.y0 + RAIL_TOP), `the wheel at ${where} does not stand on the rail head`);
    assert.ok(near(tread.min[1], TRAM.y0 + RAIL_TOP - 0.013) && tread.max[1] < deckY, `the flange at ${where} is not under the rail head and the deck`);
    const face = sx > 0 ? web.min[0] : web.max[0], flange = sx > 0 ? tread.min[0] : tread.max[0];
    assert.ok(sx > 0 ? face > x && flange < x - 0.06 : face < x && flange > x + 0.06, `the wheel at ${where} is not dished outwards with its flange on the gauge side`);
    const axle = list.find((p) => near(p.mid[2], z) && near(p.mid[1], wy) && near(p.mid[0], TRAM.cx) && near(p.size[0], GAUGE + 0.15));
    assert.ok(axle, `no axle at ${where}`);
    const proud = Math.abs((sx > 0 ? axle.max[0] : axle.min[0]) - TRAM.cx) - GAUGE / 2; // the hub face is 4.5 cm off the wheel plane
    assert.ok(near(proud, 0.075), `the axle end at ${where} is not 3 cm proud of the hub face`);
    wheels++;
  }
  assert.equal(wheels, 8);
});

test('peak tram shell: adds no collider and stays inside its triangle budget', () => {
  const { b, list } = tram();
  assert.equal(b.colliders.length, 0);
  assert.ok(total(list) <= HEAD_TRIS + 750, `tram shell grew by ${total(list) - HEAD_TRIS} triangles`);
});
