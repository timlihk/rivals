// The polygon and polyline helpers both OpenStreetMap maps share (src/map_geo.js), with the winding proof the
// façades depend on: src/hk_facade.js and src/hk_city.js read the SIGN of the area to decide which way a wall
// faces, while the Nam Wai layout only ever used its magnitude, so one function serves both maps — this file
// checks that each caller still gets the sign (or the magnitude) it needs, on the real footprints.
import test from 'node:test';
import assert from 'node:assert/strict';
import { extent, pointInPoly, polyArea, centroid, overlaps, isConvex, rectCover, polyLength, samplePolyline, offsetPolyline, clipPolyline, clipPolylineInside } from '../src/map_geo.js';
import { hkData } from '../src/hk_data.js';
import { namwaiData } from '../src/namwai_geo.js';
import { FacadeBatch, STYLE } from '../src/hk_facade.js';

const sq = (x0, z0, x1, z1) => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
const L_SHAPE = [[0, 0], [10, 0], [10, 4], [4, 4], [4, 10], [0, 10]];

// The shoelace src/hk_facade.js carried as `signedArea` before the merge: the same sum, undivided.
const legacyFacadeArea = (pts) => {
  let a = 0;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) a += (pts[j][0] + pts[i][0]) * (pts[i][1] - pts[j][1]);
  return a;
};
// The shoelace src/namwai_geo.js carried before the merge: the OPPOSITE sign, same magnitude.
const legacyNamwaiArea = (pts) => {
  let a = 0;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) a += (pts[j][0] + pts[i][0]) * (pts[j][1] - pts[i][1]);
  return a / 2;
};

test('polyArea: positive clockwise on the page (x right, z down), and the magnitude is the area', () => {
  assert.equal(polyArea(sq(0, 0, 10, 6)), 60);
  assert.equal(polyArea(sq(0, 0, 10, 6).reverse()), -60);
  assert.equal(Math.abs(polyArea(L_SHAPE)), 64);
  assert.ok(polyArea(L_SHAPE) > 0);
  assert.ok(polyArea([...L_SHAPE].reverse()) < 0);
  assert.equal(polyArea([[0, 0], [4, 0], [0, 3]]), 6);
});

test('the merged polyArea keeps the sign the façades and the city read, on every real footprint', () => {
  const hk = hkData().buildings;
  assert.ok(hk.length > 400, 'Central has its buildings');
  let cw = 0, ccw = 0;
  for (const b of hk) {
    // src/hk_facade.js: `polyArea(pts) > 0` turns a wall outward; src/hk_city.js reads the same sign for
    // podium walls and fittings. Both used the undivided shoelace: same sign, so outward stays outward.
    assert.equal(Math.sign(polyArea(b.pts)), Math.sign(legacyFacadeArea(b.pts)), 'Central building ' + b.id);
    if (polyArea(b.pts) > 0) cw++; else ccw++;
  }
  assert.ok(cw > 0 && ccw > 0, 'both windings occur in the data (' + cw + ' cw, ' + ccw + ' ccw)');
  // src/namwai_layout.js takes Math.abs(polyArea()) for every area it uses, and the village's shoelace ran
  // the other way: the magnitude has to match too, or house classes and plot areas would move.
  const nw = namwaiData().buildings;
  assert.ok(nw.length > 100, 'Nam Wai has its houses');
  for (const b of nw) {
    assert.equal(Math.abs(polyArea(b.pts)), Math.abs(legacyNamwaiArea(b.pts)), 'Nam Wai building ' + b.id);
  }
  for (const a of namwaiData().areas) assert.equal(Math.abs(polyArea(a.pts)), Math.abs(legacyNamwaiArea(a.pts)));
});

test('FacadeBatch.prism: the merged area turns walls outward for both windings', () => {
  for (const pts of [sq(0, 0, 10, 6), sq(0, 0, 10, 6).reverse()]) {
    const fb = new FacadeBatch();
    fb.prism(pts, 0, 12, [0.8, 0.8, 0.8], [STYLE.ribbon, 1, 3.6, 0], [0.5, 0.5, 0.5]);
    const g = fb.build();
    const P = g.attributes.position.array, N = g.attributes.normal.array;
    const [cx, cz] = centroid(pts);
    let walls = 0;
    for (let v = 0; v < P.length / 3; v++) {
      if (Math.abs(N[v * 3 + 1]) > 0.5) continue; // caps: skip
      assert.ok((P[v * 3] - cx) * N[v * 3] + (P[v * 3 + 2] - cz) * N[v * 3 + 2] > 0, 'wall vertex ' + v + ' faces away from the centre');
      walls++;
    }
    assert.ok(walls >= 8, 'both faces of every wall were emitted');
  }
});

test('extent / pointInPoly / overlaps / centroid', () => {
  assert.deepEqual(extent([[-2, -3], [4, 5], [1, -4]]), { x0: -2, x1: 4, z0: -4, z1: 5 });
  assert.equal(pointInPoly(sq(0, 0, 10, 4), 9.9, 3.9), true);
  assert.equal(pointInPoly(sq(0, 0, 10, 4), -0.1, 2), false);
  assert.equal(pointInPoly(L_SHAPE, 8, 8), false, 'the notch of an L is outside');
  assert.equal(pointInPoly(L_SHAPE, 2, 8), true);
  assert.deepEqual(centroid(sq(0, 0, 10, 4)), [5, 2]);
  assert.equal(overlaps({ x0: 0, x1: 2, z0: 0, z1: 2 }, { minX: 1.5, maxX: 3, minZ: -1, maxZ: 1 }), true);
  assert.equal(overlaps({ x0: 0, x1: 2, z0: 0, z1: 2 }, { minX: 3, maxX: 4, minZ: 0, maxZ: 1 }), false);
});

test('isConvex: convex outlines get a fan, concave ones and degenerate ones do not', () => {
  assert.equal(isConvex([[0, 0], [4, 0], [0, 3]]), true);
  assert.equal(isConvex(sq(0, 0, 4, 4)), true);
  assert.equal(isConvex(sq(0, 0, 4, 4).reverse()), true);
  assert.equal(isConvex([[0, 0], [4, 0], [4, 4], [2, 2], [0, 4]]), false);
  assert.equal(isConvex(L_SHAPE), false);
  assert.equal(isConvex([[0, 0], [1, 0]]), false);
  assert.equal(isConvex([[0, 0], [1, 0], [2, 0]]), true, 'three points are a fan whatever they are (a degenerate one draws nothing)');
});

// Every cell whose centre the return value claims must be inside the polygon, and no inside cell may be
// missed: exact coverage, not just "roughly the right shape" (this is what builds the colliders).
function checkCover(pts, cell, clip) {
  const rects = rectCover(pts, cell, clip);
  const e = extent(pts);
  const gx = Math.max(clip.minX, Math.floor(e.x0 / cell) * cell), gz = Math.max(clip.minZ, Math.floor(e.z0 / cell) * cell);
  const claimed = new Map();
  for (const [x0, z0, x1, z1] of rects) {
    assert.ok(x0 >= clip.minX - 1e-9 && x1 <= clip.maxX + 1e-9 && z0 >= clip.minZ - 1e-9 && z1 <= clip.maxZ + 1e-9, 'inside the clip');
    assert.ok(x1 > x0 && z1 > z0, 'not degenerate');
    assert.ok(Math.abs((x0 - gx) / cell - Math.round((x0 - gx) / cell)) < 1e-6, 'cell aligned');
    for (let x = x0; x < x1 - 1e-9; x += cell) for (let z = z0; z < z1 - 1e-9; z += cell) {
      const k = Math.round((x - gx) / cell) + ',' + Math.round((z - gz) / cell);
      assert.ok(!claimed.has(k), 'cell ' + k + ' covered twice');
      claimed.set(k, true);
      assert.ok(pointInPoly(pts, x + cell / 2, z + cell / 2), 'cell ' + k + ' is inside the polygon');
    }
  }
  // and every inside cell is covered
  const x1c = Math.min(clip.maxX, Math.ceil(e.x1 / cell) * cell), z1c = Math.min(clip.maxZ, Math.ceil(e.z1 / cell) * cell);
  let inside = 0;
  for (let x = gx; x < x1c - 1e-9; x += cell) for (let z = gz; z < z1c - 1e-9; z += cell) {
    if (!pointInPoly(pts, x + cell / 2, z + cell / 2)) continue;
    inside++;
    assert.ok(claimed.has(Math.round((x - gx) / cell) + ',' + Math.round((z - gz) / cell)), 'inside cell ' + x + ',' + z + ' covered');
  }
  assert.equal(claimed.size, inside, 'no cell off the polygon');
  return rects;
}

test('rectCover: exact cell coverage, cell-aligned, no overlap, on synthetic shapes and both maps', () => {
  const wide = { minX: -20, maxX: 20, minZ: -20, maxZ: 20 };
  assert.deepEqual(rectCover(sq(0, 0, 10, 10), 0.5, wide), [[0, 0, 10, 10]], 'a cell-aligned square is one rectangle');
  checkCover(sq(0, 0, 10, 10), 0.5, wide);
  checkCover(L_SHAPE, 0.75, wide);
  checkCover([[0, 0], [10, 0], [0, 10]], 0.5, wide);
  checkCover(sq(0, 0, 10, 10), 2, { minX: -4, maxX: 16, minZ: -4, maxZ: 16 }); // clipped
  assert.deepEqual(rectCover(sq(0, 0, 10, 10), 2, { minX: 0, maxX: 6, minZ: 0, maxZ: 6 }), [[0, 0, 6, 6]], 'the clip cuts the cover');
  assert.deepEqual(rectCover(sq(40, 40, 50, 50), 0.5, wide), [], 'outside the clip');
  // the real footprints the colliders come from
  const hk = hkData().buildings, nw = namwaiData().buildings;
  for (let i = 0; i < hk.length; i += 37) checkCover(hk[i].pts, 1, { minX: -200, maxX: 200, minZ: -200, maxZ: 200 });
  for (let i = 0; i < nw.length; i += 13) checkCover(nw[i].pts, 0.9, { minX: -400, maxX: 400, minZ: -400, maxZ: 400 });
});

test('polylines: length, sampling, offset, and the two clips (exact at the edge vs vertices inside)', () => {
  const line = [[0, 0], [10, 0], [10, 10]];
  assert.equal(polyLength(line), 20);
  const s = samplePolyline(line, 2.5);
  assert.equal(s.length, 10); // both segments start over: 5 points each, the corner point appears twice
  assert.deepEqual([s[0].x, s[0].z, s[0].dx, s[0].dz], [0, 0, 1, 0]);
  assert.deepEqual([s[5].x, s[5].z, s[5].dx, s[5].dz], [10, 0, 0, 1], 'the second segment heads +z');
  assert.deepEqual([samplePolyline(line, 2.5, 1)[0].x, samplePolyline(line, 2.5, 1)[0].z], [1, 0], 'the offset starts the run');
  // positive offset is to the right of travel (left of the polyline is (-dz, dx))
  assert.deepEqual(offsetPolyline([[0, 0], [10, 0]], 1), [[0, 1], [10, 1]]);
  const box = { minX: 4, maxX: 16, minZ: -1, maxZ: 1 };
  const crossing = [[0, 0], [5, 0], [15, 0], [20, 0]];
  assert.deepEqual(clipPolylineInside(crossing, box), [[[5, 0], [15, 0]]], 'the vertices inside, uncut');
  assert.deepEqual(clipPolyline(crossing, box), [[[4, 0], [5, 0], [15, 0], [16, 0]]], 'cut exactly at the box edge, inner vertices kept');
  assert.deepEqual(clipPolyline([[0, 0], [20, 0]], box), [[[4, 0], [16, 0]]], 'a way that only crosses the box is kept');
  assert.deepEqual(clipPolylineInside([[0, 0], [20, 0]], box), [], 'the vertex version drops it entirely');
});
