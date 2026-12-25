// Headland Park kiosk dressing (src/oceanpark_kiosk.js): drawn only, close to the hut it dresses.
import test from 'node:test';
import assert from 'node:assert/strict';
import { OP_KIOSK, hutWalls, roofAndEaves, cornerBoards, battens, serviceDoor, louvre, conduit, awning } from '../src/oceanpark_kiosk.js';

function builder() {
  const boxes = [], geos = [];
  return {
    boxes, geos,
    box: () => { throw new Error('dressing is added as geometry, never as a box that may collide'); },
    add: (mat, g) => { g.computeBoundingBox(); const m = g.boundingBox; boxes.push([m.min.x, m.min.y, m.min.z, m.max.x, m.max.y, m.max.z]); },
    collider: () => { throw new Error('no colliders'); },
  };
}
const P = { galv: 'galv', dark: 'dark', kerb: 'kerb' };

for (const fz of [1, -1]) {
  test(`a dressed hut facing ${fz > 0 ? '+z' : '-z'}: nothing collides, nothing strays, the awning hangs over the front`, () => {
    const b = builder(), x = 10, y = 15, z = -4, w = 4.2, d = 2.6, h = 3.15, W = hutWalls(x, z, w, d, fz);
    roofAndEaves(b, P, 'trim', x, y, z, w, d, h, fz);
    cornerBoards(b, 'trim', x, y, z, w, d, h);
    battens(b, 'body', W.left, z - d / 2, z + d / 2, y, y + h, [z - 0.6, z + 0.6]);
    battens(b, 'body', W.back, x - w / 2, x + w / 2, y, y + h);
    serviceDoor(b, P, 'trim', W.left, z, y);
    louvre(b, P, W.right, z, y + 2.5);
    conduit(b, P, W.right, z + 0.8, y, h - 0.2);
    const walls = b.boxes.length;
    awning(b, P, 'sheet', 'trim', x, y + h - 0.24, z + fz * d / 2, fz, w + 0.5);
    assert.ok(walls > 20);
    for (const [x0, y0, z0, x1, y1, z1] of b.boxes.slice(0, walls)) {
      assert.ok(x0 > x - w / 2 - 0.5 && x1 < x + w / 2 + 0.5 && z0 > z - d / 2 - 0.5 && z1 < z + d / 2 + 0.5, 'within half a metre of the walls');
      assert.ok(y0 >= y - 1e-6 && y1 <= y + h + 0.1);
    }
    const all = b.boxes.slice(walls);
    const lip = Math.min(...all.map((m) => m[1])), reach = Math.max(...all.map((m) => fz > 0 ? m[5] - (z + d / 2) : (z - d / 2) - m[2]));
    assert.ok(lip - y > 1.6, 'awning and stays clear a standing soldier walking to the counter: ' + (lip - y).toFixed(2));
    assert.ok(reach > 1.1 && reach < OP_KIOSK.awning[0] + 0.1);
    for (const m of all) assert.ok(fz > 0 ? m[2] >= z + d / 2 - 0.05 : m[5] <= z - d / 2 + 0.05, 'the awning is on the front');
  });
}

test('battens leave the doorway clear', () => {
  const b = builder(), W = { axis: 'x', at: 0, side: -1 };
  battens(b, 'body', W, 0, 6, 0, 2.5, [2.2, 3.4]);
  assert.ok(b.boxes.length >= 8);
  for (const m of b.boxes) { const c = (m[2] + m[5]) / 2; assert.ok(c <= 2.2 || c >= 3.4); assert.ok(m[0] < 0 && m[3] <= 1e-6, 'on the outside of the wall'); }
});
