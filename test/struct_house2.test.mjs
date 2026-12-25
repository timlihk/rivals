// Houses, second pass (src/struct_house.js, src/struct_house_view.js): the broken line of a standing wall, the
// fittings that go with a house, the room behind a hole.
import test from 'node:test';
import assert from 'node:assert/strict';
import { STRUCT as S } from '../src/config_struct.js';
import { houseLayout, housePrisms, looseOf, extentOf, breachOf, skyAt } from '../src/struct_house.js';
import { breachSoup, roomDepth } from '../src/struct_house_view.js';

// a house 6 x 5 m, 3 m high, at the origin: frames run counter-clockwise seen from above, normals outward
function house(id = 7) {
  const pts = [[0, 0], [0, 5], [6, 5], [6, 0]];
  const frames = pts.map(([x, z], i) => { const [bx, bz] = pts[(i + 1) % 4], len = Math.hypot(bx - x, bz - z), ux = (bx - x) / len, uz = (bz - z) / len; return { ox: x, oz: z, ux, uz, nx: -uz, nz: ux, len }; });
  // (the normal must point out of the outline)
  const mid = [3, 2.5];
  for (const F of frames) if ((F.ox + F.ux * F.len / 2 + F.nx - mid[0]) ** 2 + (F.oz + F.uz * F.len / 2 + F.nz - mid[1]) ** 2 < (F.ox + F.ux * F.len / 2 - mid[0]) ** 2 + (F.oz + F.uz * F.len / 2 - mid[1]) ** 2) { F.nx = -F.nx; F.nz = -F.nz; }
  const c = { minX: 0, maxX: 6, minZ: 0, maxZ: 5, minY: 0, maxY: 3, surface: 'concrete' };
  return { id, c, H: 3, cls: 'render', frames, ext: extentOf(frames), outs: frames.map(() => 0.5), members: [{ ...c }], opens: { 1: 3 }, over: 4.5, house: true, others: { frames: [], boxes: [] } };
}
// a set of joined triangles as the cutter hands it over: a box of points
const set = (lo, hi) => ({ lo, hi, tris: 12, each(fn) { for (const x of [lo[0], hi[0]]) for (const y of [lo[1], hi[1]]) for (const z of [lo[2], hi[2]]) fn(x, y, z); } });
const run = (gen) => { let r = gen.next(); while (!r.done) r = gen.next(); return r.value; };

test('the broken line of a wall runs on along it, in level stretches and steps, not as a sawtooth', () => {
  for (const id of [7, 19, 233]) {
    const b = house(id), lay = houseLayout(b, 1);
    let level = 0, total = 0;
    for (const w of lay.walls) {
      for (let i = 1; i < w.sky.length; i++) {
        const du = w.sky[i][0] - w.sky[i - 1][0], dv = Math.abs(w.sky[i][1] - w.sky[i - 1][1]);
        assert.ok(du >= -1e-9, 'the line never turns back: ' + du);
        total += du; if (dv < 0.09 * Math.max(du, 0.05) / 0.05 && dv < 0.09) level += du;
      }
      // within reach of what collides
      for (const col of w.cols) if (col.h > 0) { const v = skyAt(w, (col.u0 + col.u1) / 2); assert.ok(v > col.h - 0.45 && v < col.h + 0.2, 'the drawn wall stands about as high as its stub: ' + v + ' / ' + col.h); }
    }
    assert.ok(level / total > 0.55, 'most of the line is nearly level: ' + (level / total).toFixed(2));
    assert.ok(housePrisms(b, lay).every((p) => p.planes.every((q) => q.every(Number.isFinite))), 'every prism is sound');
  }
});

test('what hangs on a house goes with it; what stands, what is the neighbour\'s and what is far stays', () => {
  const b = house(), lay = houseLayout(b, 2), physics = { groundY: () => 0 };
  const L = looseOf(b, lay, physics);
  assert.ok(L.box.minX < -2 && L.box.maxX > 8, 'looked for well beyond the outline');
  const pole = set([6.0, 2.2, 2.0], [8.4, 2.25, 2.05]);       // out of the east wall, 2.4 m long
  const cloth = set([7.0, 1.6, 2.0], [7.6, 2.21, 2.03]);      // hangs on the pole
  const pot = set([6.05, 0.0, 1.0], [6.4, 0.5, 1.4]);         // stands on the ground by the wall
  const far = set([7.5, 2.0, 4.0], [8.0, 2.4, 4.4]);          // in the air, touching nothing of this house
  const roof = set([-0.4, 3.0, -0.4], [6.4, 3.3, 5.4]);       // its own roof, wider than any fitting
  const frame = set([2.0, 0.0, -0.12], [3.0, 2.1, 0.0]);         // a door frame on the south wall, down to the ground
  const gone = run(L.pick([pole, cloth, pot, far, roof, frame]));
  assert.ok(gone.includes(frame), 'a door frame goes when its wall is down');
  assert.ok(gone.includes(pole) && gone.includes(cloth) && gone.includes(roof), 'the pole, the cloth on it and the roof go');
  assert.ok(!gone.includes(pot) && !gone.includes(far), 'the pot on the ground and the neighbour\'s piece stay');
  // while the wall stands where a fitting is fixed, it stays (stage 1, far from where the house was hit)
  const b1 = house(), lay1 = houseLayout(b1, 1), tall = lay1.cols.reduce((m, q) => (q.h > m.h ? q : m), lay1.cols[0]);
  const at = tall.face, low = set([at.minX - 0.05, 0.4, at.minZ - 0.05], [at.minX + 0.05, 0.6, at.minZ + 0.05]);
  assert.ok(tall.h > 0.9, 'a wall still stands at stage 1: ' + tall.h);
  assert.ok(!run(looseOf(b1, lay1, physics).pick([low])).includes(low), 'a fitting low on a standing wall stays');
  // a neighbour's fitting 0.15 m from this wall, fixed to the neighbour
  const b2 = house(); b2.others = { frames: [], boxes: [{ minX: 6.55, maxX: 9, minZ: 0, maxZ: 5, minY: 0, maxY: 3 }] };
  const theirs = set([6.15, 2.0, 2.0], [6.55, 2.4, 2.6]);
  assert.ok(!run(looseOf(b2, houseLayout(b2, 2), physics).pick([theirs])).includes(theirs), 'the neighbour\'s air-conditioner stays');
});

test('the room behind a hole lies inside the house and is darker the further in', () => {
  const b = house(), HB = S.block.house.hole;
  const br = breachOf(b, { src: 1, level: HB.level, face: 2, u: 3, v: 1.2, seed: 1234 });
  assert.ok(br, 'a blast wound is a hole');
  const F = b.frames[br.k];
  assert.ok(roomDepth(b.frames, F, 1, 5, HB.room) > 1.2 && roomDepth(b.frames, F, 1, 5, 9) <= 5, 'the room is as deep as the house allows');
  const { G, out } = breachSoup(b, [br], (rnd, dark) => [0.3 * dark, 0.3 * dark, 0.3 * dark]);
  assert.ok(G.idx.length > 300 && G.pos.every(Number.isFinite) && G.col.every(Number.isFinite), 'a room is drawn');
  let near = 0, nn = 0, deep = 0, nd = 0;
  for (let i = 0; i < G.kind.length; i++) {
    const x = G.pos[i * 3], z = G.pos[i * 3 + 2], d = (x - F.ox) * F.nx + (z - F.oz) * F.nz, l = G.col[i * 3] + G.col[i * 3 + 1] + G.col[i * 3 + 2];
    assert.ok(x > -0.3 && x < 6.3 && z > -0.3 && z < 5.3, 'nothing of it outside the house: ' + x + ', ' + z);
    if (d < -2) { deep += l; nd++; } else if (d < -0.3 && d > -1) { near += l; nn++; }
    assert.ok(out(x, G.pos[i * 3 + 1], z).every(Number.isFinite));
  }
  assert.ok(nd > 10 && nn > 10 && near / nn > 1.5 * deep / nd, 'brighter by the hole than at the back: ' + (near / nn).toFixed(3) + ' / ' + (deep / nd).toFixed(3));
});
