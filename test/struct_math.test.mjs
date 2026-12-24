// Geometry of structural destruction (src/struct_math.js): cutting triangles by convex regions keeps area and
// interpolates attributes; a wall minus its holes is tiled by rectangles; a hole's outline contains its opening.
import test from 'node:test';
import assert from 'node:assert/strict';
import { splitPoly, carve, boxPlanes, prismPlanes, hull, holeOutline, holeShape, inRing, subtractRects, fanCount, mixSeed } from '../src/struct_math.js';

const rec = (x, y, z, ...a) => Float32Array.from([x, y, z, ...a]);
const area = (polys) => polys.reduce((s, p) => {
  let t = 0;
  for (let k = 1; k + 1 < p.length; k++) {
    const a = p[0], b = p[k], c = p[k + 1];
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    t += Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) / 2;
  }
  return s + t;
}, 0);
const near = (a, b, e = 1e-4) => Math.abs(a - b) <= e;

test('splitPoly cuts a triangle on a plane and interpolates every attribute', () => {
  const tri = [rec(0, 0, 0, 0), rec(2, 0, 0, 10), rec(0, 2, 0, 20)];
  const [ins, out] = splitPoly(tri, 1, 0, 0, 1); // x <= 1 inside
  assert.ok(ins && out);
  assert.ok(near(area([ins]) + area([out]), 2));
  for (const p of ins) assert.ok(p[0] <= 1 + 1e-5);
  for (const p of out) assert.ok(p[0] >= 1 - 1e-5);
  // the attribute is linear in position: a = 5x + 10y
  for (const p of ins.concat(out)) assert.ok(near(p[3], 5 * p[0] + 10 * p[1], 1e-3));
  assert.deepEqual(splitPoly(tri, 1, 0, 0, 5), [tri, null]);
  assert.deepEqual(splitPoly(tri, 1, 0, 0, -1), [null, tri]);
});

test('carve splits a wall face into the part in a box and the rest, with nothing lost', () => {
  const quad = [[rec(0, 0, 0), rec(4, 0, 0), rec(4, 3, 0)], [rec(0, 0, 0), rec(4, 3, 0), rec(0, 3, 0)]];
  const { inside, outside } = carve(quad, boxPlanes({ minX: 1, maxX: 2.5, minY: 0.5, maxY: 2, minZ: -1, maxZ: 1 }));
  assert.ok(near(area(inside), 1.5 * 1.5, 1e-3));
  assert.ok(near(area(inside) + area(outside), 12, 1e-3));
  assert.ok(fanCount(inside) >= 2 && fanCount(outside) >= 4);
  // a region that misses the face leaves it whole
  const miss = carve(quad, boxPlanes({ minX: 10, maxX: 11, minY: 0, maxY: 1, minZ: -1, maxZ: 1 }));
  assert.equal(miss.inside.length, 0);
  assert.ok(near(area(miss.outside), 12, 1e-3));
});

test('prismPlanes: a prism through a wall on either axis takes exactly its outline', () => {
  const outline = [[1, 0.5], [2.5, 0.5], [2.5, 2], [1, 2]];
  for (const ax of [0, 2]) {
    const P = (u, v, w) => (ax === 0 ? rec(w, v, 10 + u) : rec(10 + u, v, w));
    const quad = [[P(0, 0, 5), P(4, 0, 5), P(4, 3, 5)], [P(0, 0, 5), P(4, 3, 5), P(0, 3, 5)]];
    const { inside, outside } = carve(quad, prismPlanes(outline, ax, [10, 0], 4.7, 5.3));
    assert.ok(near(area(inside), 2.25, 1e-3), `ax ${ax}: ${area(inside)}`);
    assert.ok(near(area(outside), 12 - 2.25, 1e-3));
    // a face outside the depth range is untouched
    const far = [[P(0, 0, 6), P(4, 0, 6), P(4, 3, 6)]];
    assert.equal(carve(far, prismPlanes(outline, ax, [10, 0], 4.7, 5.3)).inside.length, 0);
  }
});

test('holeOutline is convex, contains the opening and keeps a floor threshold straight', () => {
  const inHull = (o, u, v) => o.every((a, i) => { const b = o[(i + 1) % o.length]; return (b[0] - a[0]) * (v - a[1]) - (b[1] - a[1]) * (u - a[0]) >= -1e-9; });
  for (let seed = 1; seed < 40; seed++) {
    const rect = [2, 3.5, 0.4, 2.45], o = holeOutline(rect, 8, 3, seed, [0.03, 0.15], true);
    assert.deepEqual(hull(o).length, o.length, 'convex');
    for (const u of [rect[0], rect[1]]) for (const v of [rect[2], rect[3]]) assert.ok(inHull(o, u, v), `corner in outline (seed ${seed})`);
    assert.ok(Math.min(...o.map((p) => p[1])) >= 0.4 - 1e-9, 'threshold stays at the floor');
    assert.ok(Math.max(...o.map((p) => p[0])) <= 3.5 + 0.16 && Math.min(...o.map((p) => p[0])) >= 2 - 0.16);
  }
  // an opening on the wall's edges is pushed well past them, so nothing is left hanging there
  const o = holeOutline([0, 1.5, 0, 3], 8, 3, 7, [0.03, 0.15]);
  assert.ok(Math.min(...o.map((p) => p[0])) < -0.3 && Math.min(...o.map((p) => p[1])) < -0.3 && Math.max(...o.map((p) => p[1])) > 3.3);
  assert.equal(JSON.stringify(holeOutline([2, 3, 1, 2], 8, 3, 5, [0.03, 0.15])), JSON.stringify(holeOutline([2, 3, 1, 2], 8, 3, 5, [0.03, 0.15])), 'same seed, same outline');
});

test('holeShape: a ragged ring made of convex parts that contains the opening, stays within the jag and keeps a threshold', () => {
  const jag = [0.04, 0.32], ringArea = (o) => Math.abs(o.reduce((s, a, i) => { const b = o[(i + 1) % o.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0)) / 2;
  const signed = (o) => o.reduce((s, a, i) => { const b = o[(i + 1) % o.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0) / 2;
  let ragged = 0;
  for (let seed = 1; seed < 40; seed++) {
    const rect = [2, 3.5, 0.4, 2.45], sh = holeShape(rect, 8, 3, seed, jag, true);
    for (const part of sh.parts) {
      assert.ok(part.length >= 3 && signed(part) > 0, 'a part runs counter-clockwise');
      assert.equal(hull(part).length, part.length, `a part is convex (seed ${seed})`);
    }
    // the ring's area is the sum of its parts': the teeth stand on the core without overlapping
    assert.ok(near(ringArea(sh.ring), sh.parts.reduce((s, q) => s + ringArea(q), 0), 1e-6), `ring = parts (seed ${seed})`);
    for (const u of [rect[0], rect[1], 2.75]) for (const v of [rect[2] + 1e-6, rect[3], 1.4]) assert.ok(inRing(sh.ring, u, v), 'the opening is inside');
    assert.ok(!inRing(sh.ring, rect[0] - 0.4, 1.4) && !inRing(sh.ring, 2.75, rect[3] + 0.4), 'the wall beyond the jag is outside');
    for (const p of sh.ring) assert.ok(p[1] >= 0.4 - 1e-9 && p[0] >= rect[0] - jag[1] - 1e-6 && p[0] <= rect[1] + jag[1] + 1e-6 && p[1] <= rect[3] + jag[1] + 1e-6, 'within the jag, above the threshold');
    if (hull(sh.ring).length < sh.ring.length) ragged++;
    assert.ok(sh.parts.length > 12 && sh.parts.length < 110, `a bounded number of parts (${sh.parts.length})`);
  }
  assert.equal(ragged, 39, 'every outline is ragged, not a convex polygon');
  const a = holeShape([2, 3, 1, 2], 8, 3, 5, jag), b = holeShape([2, 3, 1, 2], 8, 3, 5, jag);
  assert.equal(JSON.stringify(a), JSON.stringify(b), 'same seed, same shape on every client');
  // boards split along the grain: longer teeth on the level edges
  const tall = (o) => Math.max(...holeShape([2, 3, 1, 2], 8, 3, 9, jag, false, o).ring.map((p) => p[1]));
  assert.ok(tall({ spike: 2.4 }) > tall({ spike: 1 }));
});

test('carve with the region\'s box leaves what does not reach it whole and removes the same area', () => {
  const quad = (x0, x1) => [rec(x0, 0, 0), rec(x1, 0, 0), rec(x1, 2, 0), rec(x0, 2, 0)];
  const box = { minX: 1, maxX: 2, minY: 0.5, maxY: 1.5, minZ: -1, maxZ: 1 }, far = quad(5, 8), hit = quad(0, 3);
  const a = carve([far, hit], boxPlanes(box)), b = carve([far, hit], boxPlanes(box), box);
  assert.ok(near(area(a.inside), 1) && near(area(b.inside), 1));
  assert.ok(near(area(b.outside), 6 + 6 - 1));
  assert.ok(b.outside.includes(far), 'the far polygon is not cut up');
});

test('subtractRects tiles a face minus its holes: right area, no overlap, same list every time', () => {
  const L = 8, H = 3, holes = [[2, 3.5, 0, 2.05], [3, 4.2, 1, 2.6], [7, 8, 2, 3]];
  const rects = subtractRects(L, H, holes);
  const cells = 197; // no sample lands on a hole edge
  let solid = 0, covered = 0;
  for (let i = 0; i < cells; i++) for (let j = 0; j < cells; j++) {
    const u = (i + 0.5) / cells * L, v = (j + 0.5) / cells * H;
    const gone = holes.some((h) => u > h[0] && u < h[1] && v > h[2] && v < h[3]);
    const n = rects.filter((r) => u > r[0] && u < r[1] && v > r[2] && v < r[3]).length;
    assert.ok(n <= 1, 'no two rectangles overlap');
    assert.equal(n, gone ? 0 : 1, `(${u.toFixed(2)}, ${v.toFixed(2)})`);
    if (!gone) solid++; covered += n;
  }
  assert.equal(solid, covered);
  assert.equal(JSON.stringify(subtractRects(L, H, holes)), JSON.stringify(rects));
  assert.deepEqual(subtractRects(4, 3, []), [[0, 4, 0, 3]]);
  assert.deepEqual(subtractRects(4, 3, [[0, 4, 0, 3]]), []);
  // a doorway: two jambs and a lintel
  assert.equal(subtractRects(6, 3, [[2, 3.5, 0, 2.05]]).length, 3);
});

test('mixSeed is a 16-bit value that depends on every input', () => {
  assert.ok(mixSeed(1, 2, 3) >= 0 && mixSeed(1, 2, 3) <= 0xffff);
  assert.notEqual(mixSeed(1, 2, 3), mixSeed(1, 2, 4));
  assert.equal(mixSeed(5, 6), mixSeed(5, 6));
});
