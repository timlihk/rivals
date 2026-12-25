// Hillside School block shells (src/school_shell.js, src/school_blocks.js): every closed block reads as a
// solid mass from outside and every room as a room from inside. Checks, per block: the solids fill exactly
// the block minus its rooms; façade pieces lie on the block's sides, face outward (also in the built
// FacadeBatch triangles) and cover each side except where a room opens onto it; room surfaces face into
// their room; and no room face is left uncovered where it borders solid mass (no see-through holes).
import test from 'node:test';
import assert from 'node:assert/strict';
import { rectMinus, boxMinus, shellOf, sidesOf, roomQuad } from '../src/school_shell.js';
import { schoolBlocks } from '../src/school_blocks.js';
import { FacadeBatch } from '../src/hk_facade.js';

const vol = (b) => (b[1] - b[0]) * (b[3] - b[2]) * (b[5] - b[4]);
const area = (r) => (r[1] - r[0]) * (r[3] - r[2]);
const sum = (list, f) => list.reduce((s, x) => s + f(x), 0);
const near = (a, b, msg, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${msg}: ${a} vs ${b}`);
const inter = (a, b) => [Math.max(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.min(a[3], b[3])];
const overlapArea = (a, b) => { const r = inter(a, b); return r[1] > r[0] && r[3] > r[2] ? area(r) : 0; };
const BLOCKS = schoolBlocks();

test('rectMinus and boxMinus keep exactly the uncovered area / volume, in non-overlapping pieces', () => {
  const r = [0, 10, 0, 6], holes = [[2, 4, 1, 3], [3, 8, 2, 5], [9, 12, -1, 1]];
  const out = rectMinus(r, holes);
  for (let i = 0; i < out.length; i++) for (let j = i + 1; j < out.length; j++) assert.equal(overlapArea(out[i], out[j]), 0);
  for (const p of out) for (const h of holes) assert.equal(overlapArea(p, h), 0);
  // covered area of the holes inside r: 4 + 15 - overlap (1 x 1) + clipped third hole (1 x 1) = 19
  near(sum(out, area), 60 - 19, 'rect remainder');
  const box = [0, 4, 0, 3, 0, 5], voids = [[1, 3, 0, 2, 1, 4], [0, 4, 2, 3, 0, 5]];
  near(sum(boxMinus(box, voids), vol), 60 - 12 - 20, 'box remainder');
});

for (const blk of BLOCKS) {
  test(`${blk.key}: solids are the block minus its rooms; rooms stay inside the block`, () => {
    const sh = shellOf(blk), roomVol = sum(blk.voids, vol);
    for (let i = 0; i < blk.voids.length; i++) for (let j = i + 1; j < blk.voids.length; j++) {
      const a = blk.voids[i], b = blk.voids[j];
      const o = Math.max(0, Math.min(a[1], b[1]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[3], b[3]) - Math.max(a[2], b[2])) * Math.max(0, Math.min(a[5], b[5]) - Math.max(a[4], b[4]));
      assert.ok(o < 1e-6, `${blk.key}: voids ${i} and ${j} overlap`);
    }
    for (const v of blk.voids) {
      for (const [lo, hi] of [[0, 1], [2, 3], [4, 5]]) assert.ok(v[lo] >= blk.box[lo] - 1e-6 && v[hi] <= blk.box[hi] + 1e-6, `${blk.key}: a room leaves the block`);
    }
    near(sum(sh.solids, vol), vol(blk.box) - roomVol, `${blk.key} solid volume`, 1e-3);
  });

  test(`${blk.key}: façade pieces face outward and cover every side except the openings`, () => {
    const sh = shellOf(blk), [x0, x1, y0, y1, z0, z1] = blk.box, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    for (const f of sh.facade) {
      const [ax, az, bx, bz] = f.seg, L = Math.hypot(bx - ax, bz - az), nx = (bz - az) / L, nz = -(bx - ax) / L;
      near(nx, f.out[0], `${blk.key} side ${f.side} normal x`); near(nz, f.out[1], `${blk.key} side ${f.side} normal z`);
      assert.ok(((ax + bx) / 2 - cx) * nx + ((az + bz) / 2 - cz) * nz > 0, `${blk.key}: a façade piece faces into the block`);
    }
    for (const side of sidesOf(blk.box)) {
      const pieces = sh.facade.filter((f) => f.side === side.key);
      const open = blk.voids.filter((v) => (side.axis === 'z' ? (side.out[1] < 0 ? v[4] : v[5]) : (side.out[0] < 0 ? v[0] : v[1])) === side.at)
        .map((v) => (side.axis === 'z' ? [v[0], v[1], v[2], v[3]] : [v[4], v[5], v[2], v[3]]));
      const openArea = sum(open, area), len = side.hi - side.lo;
      const pieceArea = sum(pieces, (f) => Math.hypot(f.seg[2] - f.seg[0], f.seg[3] - f.seg[1]) * (f.y1 - f.y0));
      near(pieceArea + openArea, len * (y1 - y0), `${blk.key} side ${side.key} coverage`, 1e-3);
    }
    // the built triangles (what the GPU culls by) are wound to face outward too
    const fb = new FacadeBatch();
    for (const f of sh.facade) fb.wall(f.seg[0], f.seg[1], f.seg[2], f.seg[3], f.y0, f.y1, [1, 1, 1], [0, 0, 3, y0]);
    const g = fb.build(), p = g.attributes.position.array, idx = g.index.array;
    let n = 0;
    for (let t = 0; t < idx.length; t += 3) {
      const [a, b, c] = [idx[t], idx[t + 1], idx[t + 2]].map((k) => [p[3 * k], p[3 * k + 1], p[3 * k + 2]]);
      const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], e2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
      const gx = e1[1] * e2[2] - e1[2] * e2[1], gz = e1[0] * e2[1] - e1[1] * e2[0];
      if (Math.hypot(gx, gz) < 1e-9) continue;
      const mx = (a[0] + b[0] + c[0]) / 3, mz = (a[2] + b[2] + c[2]) / 3;
      assert.ok(gx * (mx - cx) + gz * (mz - cz) > 0, `${blk.key}: façade triangle ${t / 3} wound inward`);
      n++;
    }
    assert.ok(n >= 2 * sh.facade.length, `${blk.key}: every façade piece produced triangles`);
  });

  test(`${blk.key}: room surfaces face into their room and close every room against the solid mass`, () => {
    const sh = shellOf(blk);
    for (const f of sh.rooms) {
      const v = blk.voids[f.void], c = [(v[0] + v[1]) / 2, (v[2] + v[3]) / 2, (v[4] + v[5]) / 2];
      const q = roomQuad(f), e1 = q[1].map((x, k) => x - q[0][k]), e2 = q[2].map((x, k) => x - q[0][k]);
      const cr = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
      assert.ok(cr[0] * f.n[0] + cr[1] * f.n[1] + cr[2] * f.n[2] > 0, `${blk.key}: room quad wound against its normal`);
      const m = q.reduce((s, p) => [s[0] + p[0] / 4, s[1] + p[1] / 4, s[2] + p[2] / 4], [0, 0, 0]);
      assert.ok((c[0] - m[0]) * f.n[0] + (c[1] - m[1]) * f.n[1] + (c[2] - m[2]) * f.n[2] > 0, `${blk.key}: a room surface faces away from its room`);
    }
    // each void face: room surfaces + neighbouring voids + shell openings (or the open roof) = the whole face
    blk.voids.forEach((v, i) => {
      const faces = [
        { axis: 1, at: v[2], rect: [v[0], v[1], v[4], v[5]], lo: true }, { axis: 1, at: v[3], rect: [v[0], v[1], v[4], v[5]], lo: false },
        { axis: 0, at: v[0], rect: [v[4], v[5], v[2], v[3]], lo: true }, { axis: 0, at: v[1], rect: [v[4], v[5], v[2], v[3]], lo: false },
        { axis: 2, at: v[4], rect: [v[0], v[1], v[2], v[3]], lo: true }, { axis: 2, at: v[5], rect: [v[0], v[1], v[2], v[3]], lo: false },
      ];
      for (const f of faces) {
        const shellAt = f.axis === 0 ? [blk.box[0], blk.box[1]] : f.axis === 2 ? [blk.box[4], blk.box[5]] : [null, blk.box[3]];
        if (shellAt.some((s) => s !== null && Math.abs(s - f.at) < 1e-6) && !(f.axis === 1 && f.lo)) continue;
        const mine = sh.rooms.filter((r) => r.void === i && r.axis === f.axis && Math.abs(r.at - f.at) < 1e-6);
        const nb = blk.voids.filter((w, k) => k !== i && (f.lo ? Math.abs((f.axis === 1 ? w[3] : f.axis === 0 ? w[1] : w[5]) - f.at) < 1e-6
          : Math.abs((f.axis === 1 ? w[2] : f.axis === 0 ? w[0] : w[4]) - f.at) < 1e-6))
          .map((w) => inter(f.rect, f.axis === 1 ? [w[0], w[1], w[4], w[5]] : f.axis === 0 ? [w[4], w[5], w[2], w[3]] : [w[0], w[1], w[2], w[3]]))
          .filter((r) => r[1] > r[0] && r[3] > r[2]);
        near(sum(mine, (r) => area(r.rect)) + sum(nb, area), area(f.rect), `${blk.key} void ${i} face ${f.axis}/${f.at} closed`, 1e-3);
      }
    });
  });
}

test('the campus has the enterable interiors the map promises', () => {
  const rooms = new Set(BLOCKS.flatMap((b) => b.voids.map((v) => v[6])));
  for (const r of ['corridor', 'class', 'lab', 'atrium', 'art', 'library', 'gym', 'pool']) assert.ok(rooms.has(r), `room kind ${r}`);
});

// round 5: the window bands are cut out of the room walls (the glazing stands back in them)
import { wallPieces, schoolBlocks as blocksForWindows } from '../src/school_blocks.js';
import { scWindows as windowsOf } from '../src/school_windows.js';
import { shellOf as shellForWindows } from '../src/school_shell.js';
test('room walls are cut at their window bands and nowhere else', () => {
  const area = (rs) => rs.reduce((s, r) => s + (r[1] - r[0]) * (r[3] - r[2]), 0);
  let cut = 0;
  for (const blk of blocksForWindows()) {
    const wins = windowsOf([blk]);
    let holes = 0;
    for (const f of shellForWindows(blk).rooms) {
      const pieces = wallPieces(f, wins), lost = area([f.rect]) - area(pieces);
      if (f.kind !== 'wall') assert.equal(lost, 0);
      assert.ok(lost > -1e-6);
      holes += lost;
    }
    const glazed = wins.reduce((s, w) => s + (w.q - w.p) * (w.y1 - w.y0), 0);
    assert.ok(Math.abs(holes - glazed) < 1e-6, blk.key + ': cut ' + holes + ' m2, glazed ' + glazed + ' m2');
    cut += holes;
  }
  assert.ok(cut > 100);
});
