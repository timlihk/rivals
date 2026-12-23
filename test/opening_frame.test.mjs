import test from 'node:test';
import assert from 'node:assert/strict';
import { wallRun } from '../src/prefabs_large.js';

// A builder that only records boxes: { mat, x, y, z, w, h, d, o }.
function recorder() {
  const boxes = [];
  return { boxes, box: (mat, x, y, z, w, h, d, o = {}) => boxes.push({ mat, x, y, z, w, h, d, o }), add() {}, collider() {} };
}

const WALL = 'wall', TRIM = 'trim', EPS = 1e-6;
const span = (c, len) => [c - len / 2, c + len / 2];

for (const axis of ['x', 'z']) {
  test(`opening frame (${axis}): no frame face lies in the plane of a reveal, soffit or sill`, () => {
    const b = recorder();
    const ops = [{ c: 2, w: 1.1, y: 0, h: 2.3 }, { c: 5, w: 1, y: 0.9, h: 1.3 }];
    wallRun(b, WALL, axis, 0, 0, 7, 0, 3.2, 0.3, ops, { surface: 'concrete', frame: TRIM });
    const along = (bx) => (axis === 'x' ? span(bx.x, bx.w) : span(bx.z, bx.d));
    const vert = (bx) => span(bx.y, bx.h);
    const walls = b.boxes.filter((bx) => bx.mat === WALL), frames = b.boxes.filter((bx) => bx.mat === TRIM);
    assert.ok(frames.length >= 7, 'the frame pieces are drawn');
    // every face of a frame piece against every face of a wall slab, along the wall and vertically
    for (const fr of frames) for (const wl of walls) {
      for (const fa of along(fr)) for (const wa of along(wl)) {
        const [f0, f1] = vert(fr), [w0, w1] = vert(wl);
        const overlap = Math.min(f1, w1) - Math.max(f0, w0) > EPS;
        assert.ok(!(overlap && Math.abs(fa - wa) < EPS), `frame face at ${fa} shares the reveal plane of a wall slab`);
      }
      for (const fv of vert(fr)) for (const wv of vert(wl)) {
        if (fv < EPS) continue; // the wall's foot stands on the floor: nobody sees that plane
        const [f0, f1] = along(fr), [w0, w1] = along(wl);
        const overlap = Math.min(f1, w1) - Math.max(f0, w0) > EPS;
        assert.ok(!(overlap && Math.abs(fv - wv) < EPS), `frame face at y ${fv} shares a soffit or sill plane`);
      }
    }
  });
}

test('opening frame: the frame never adds a collider and the wall slabs are unchanged by it', () => {
  const ops = [{ c: 2, w: 1.1, y: 0, h: 2.3 }, { c: 5, w: 1, y: 0.9, h: 1.3 }];
  const a = recorder(), b = recorder();
  wallRun(a, WALL, 'x', 0, 0, 7, 0, 3.2, 0.3, ops, { surface: 'concrete' });
  wallRun(b, WALL, 'x', 0, 0, 7, 0, 3.2, 0.3, ops, { surface: 'concrete', frame: TRIM });
  const shape = ({ mat, x, y, z, w, h, d }) => ({ mat, x, y, z, w, h, d });
  assert.deepEqual(b.boxes.filter((bx) => bx.mat === WALL).map(shape), a.boxes.map(shape));
  for (const fr of b.boxes.filter((bx) => bx.mat === TRIM)) assert.equal(fr.o.collide, false);
});
