// Vehicle modelling kit maths (src/vehicle_loft.js, src/vehicle_body.js, src/vehicle_mesh.js): curves,
// rounded sections and the lofted body shell must be closed, face outward, match the requested
// dimensions and leave the wheels clear; the sculpted section must really have a shoulder and
// tumblehome; patch panels must wall their recesses.
import test from 'node:test';
import assert from 'node:assert/strict';
import { curve, roundedPath, signedVolume, gridSoup, planHalfWidth } from '../src/vehicle_loft.js';
import { bodyShape, bodyGrid, archWarp, cellRole, RES } from '../src/vehicle_body.js';
import { patchMeshes } from '../src/vehicle_mesh.js';
import { SEDAN, HATCH, ESTATE, PICKUP, VAN } from '../src/vehicle_types.js';

test('curve: passes through its points without overshoot', () => {
  const pts = [[0, 0], [1, 1], [2, 1], [3, 0.2]], f = curve(pts);
  for (const [x, y] of pts) assert.ok(Math.abs(f(x) - y) < 1e-9);
  for (let x = 1; x <= 2; x += 0.05) assert.ok(f(x) <= 1 + 1e-9, 'flat run must not bulge');
  assert.equal(f(-5), 0); assert.equal(f(9), 0.2);
});

test('roundedPath: same sample count for sharp, rounded and degenerate corners', () => {
  const counts = [[0, 1, 0, 1, 2], [0, 3, 3, 3, 3]];
  const a = roundedPath([[0, 0], [1, 0], [1, 0.5], [0.9, 1], [0.6, 1.4], [0, 1.45]], [0, 0.07, 0.2, 0.03, 0.07, 0], counts[1], counts[0]);
  const b = roundedPath([[0, 0], [1, 0], [1, 0.5], [1, 0.5], [0.6, 0.5], [0, 0.5]], [0, 0.07, 0.2, 0.03, 0.07, 0], counts[1], counts[0]);
  assert.equal(a.pts.length, b.pts.length);
  assert.equal(a.tags.length, a.pts.length - 1);
  for (const p of [...a.pts, ...b.pts]) assert.ok(Number.isFinite(p[0]) && Number.isFinite(p[1]));
});

// Edges of the welded triangle soup: a closed surface uses every edge exactly twice.
function openEdges(tris) {
  const key = (p) => p.map((v) => Math.round(v * 1e5)).join(',');
  const edges = new Map();
  for (const t of tris) {
    const k = t.map(key);
    if (k[0] === k[1] || k[1] === k[2] || k[0] === k[2]) continue;
    for (let e = 0; e < 3; e++) { const a = k[e], b = k[(e + 1) % 3], id = a < b ? a + '|' + b : b + '|' + a; edges.set(id, (edges.get(id) || 0) + 1); }
  }
  return [...edges.values()].filter((n) => n !== 2).length;
}

for (const spec of [SEDAN, HATCH, ESTATE, PICKUP, VAN]) {
  for (const res of ['near', 'mid', 'far', 'hull']) {
    test(`${spec.kind} ${res} shell: closed, outward, sized as specified, wheels clear`, () => {
      const sh = bodyShape(spec), g = bodyGrid(sh, res, null, false), tris = gridSoup(g);
      assert.equal(openEdges(tris), 0, 'open or non-manifold edges');
      assert.ok(signedVolume(tris) > 0, 'faces wound inward');
      let out = 0, n = 0;
      const box = [Infinity, -Infinity, Infinity, -Infinity, Infinity, -Infinity];
      for (let i = 0; i < g.S; i++) for (let j = 0; j < g.R; j++) {
        const o = (i * g.R + j) * 3, x = g.pos[o], y = g.pos[o + 1], z = g.pos[o + 2];
        box[0] = Math.min(box[0], x); box[1] = Math.max(box[1], x); box[2] = Math.min(box[2], y); box[3] = Math.max(box[3], y); box[4] = Math.min(box[4], z); box[5] = Math.max(box[5], z);
        const d = g.nor[o + 1] * (y - g.mid[i]) + g.nor[o + 2] * z;
        n++; if (d > -1e-6) out++;
        for (const a of res === 'hull' ? [] : sh.arches) {
          const dx = x - a.x;
          if (Math.abs(dx) < a.r - 1e-3) assert.ok(y >= a.cy + Math.sqrt(a.r * a.r - dx * dx) - 2e-3, `body inside the wheel arch at x=${x.toFixed(3)} y=${y.toFixed(3)}`);
        }
      }
      assert.ok(out / n > 0.99, `normals outward ${out}/${n}`);
      const topMax = Math.max(...spec.top.map((p) => p[1]));
      assert.ok(Math.abs(box[0] + spec.L / 2) < 1e-4 && Math.abs(box[1] - spec.L / 2) < 1e-4, 'length');
      assert.ok(Math.abs(box[5] - spec.W / 2) < 1e-3 && Math.abs(box[4] + spec.W / 2) < 1e-3, 'width');
      assert.ok(box[3] <= topMax + 1e-6 && box[3] > topMax - (res === 'near' ? 0.01 : 0.05), 'height');
      assert.ok(Math.abs(box[2] - spec.bot.base) < 1e-3, 'ride height');
      // the arch crown sits right over each axle
      for (const a of res === 'hull' ? [] : sh.arches) {
        const i = g.xs.findIndex((x) => Math.abs(x - a.x) < 1e-6);
        assert.ok(i >= 0, 'station on the axle');
        assert.ok(Math.abs(g.pos[(i * g.R) * 3 + 1] - (a.cy + a.r)) < 1e-4, 'arch crown height');
      }
    });
  }
}

test('arch flare widens only round the arches and stays within a few cm', () => {
  const sh = bodyShape(SEDAN), w = archWarp(sh, SEDAN.flare);
  const [ax, cy, r] = [sh.arches[0].x, sh.arches[0].cy, sh.arches[0].r];
  assert.ok(Math.abs(w(ax, cy + r + 0.01, 0.85)[2] - 0.85) > 0.005, 'lip flares');
  assert.equal(w(0, 0.5, 0.85)[2], 0.85, 'door untouched');
  assert.ok(w(ax, cy + r, 0.85)[2] - 0.85 <= SEDAN.flare + 1e-9);
});

test('planHalfWidth: circular by default, fuller with a higher exponent, full width off the corners', () => {
  assert.ok(Math.abs(planHalfWidth(2.15, 4.3, 0.85, 0.3, 0.26) - 0.55) < 1e-9);
  assert.equal(planHalfWidth(0, 4.3, 0.85, 0.3, 0.26, 2.5), 0.85);
  const x = 2.15 - 0.1;
  assert.ok(planHalfWidth(x, 4.3, 0.85, 0.3, 0.26, 2.5) > planHalfWidth(x, 4.3, 0.85, 0.3, 0.26));
});

test('sculpted section: rocker tucks under, shoulder crease below a set-in belt, glass leans in', () => {
  for (const spec of [SEDAN, HATCH, ESTATE]) {
    const sh = bodyShape(spec), ring = sh.ring(RES.near)(0), z = (tag) => ring.pts[ring.tags.indexOf(tag)];
    const hw = spec.W / 2, rocker = z('c1'), crease = z('c3'), belt = z('c4'), cant = z('c5');
    assert.ok(rocker[0] < hw - 0.02, 'rocker inside the widest point');
    assert.ok(Math.max(...ring.pts.map((p) => p[0])) > hw - 1e-3, 'reaches full width');
    assert.ok(crease[1] > 0.7 && crease[1] < belt[1] - 0.03, 'crease below the belt');
    assert.ok(belt[0] < crease[0] - 0.02, 'belt set in from the crease');
    const lean = Math.atan2(belt[0] - cant[0], cant[1] - belt[1]);
    assert.ok(lean > 0.3 && lean < 0.5, `tumblehome ${lean}`);
  }
});

test('stance: tyre fills the arch and suits the body', () => {
  for (const spec of [SEDAN, HATCH, ESTATE, PICKUP, VAN]) {
    const d = spec.tyre.r * 2;
    assert.ok(d >= 0.63 && d <= 0.7, `${spec.kind} wheel diameter ${d}`);
    assert.ok(spec.archGap >= 0.03 && spec.archGap <= 0.05, 'arch gap');
  }
});

test('fascia skin is pulled inside below the closing edge only', () => {
  const sh = bodyShape(HATCH), a = bodyGrid(sh, 'near', null, false), b = bodyGrid(sh, 'near');
  const jE = a.tags.indexOf('c4');
  let moved = 0;
  for (let i = 0; i < a.S; i++) for (let j = 0; j < a.R; j++) {
    const o = (i * a.R + j) * 3, d = Math.hypot(a.pos[o] - b.pos[o], a.pos[o + 2] - b.pos[o + 2]), hj = j < a.h ? j : a.R - j;
    const under = (a.xs[i] > sh.wrapX[0] + 1e-4 || a.xs[i] < sh.wrapX[1] - 1e-4) && hj < jE;
    if (under) { assert.ok(d > 0.01, 'skin under a panel moves in'); moved++; } else assert.ok(d < 1e-9, 'skin elsewhere stays');
    assert.ok(Math.abs(a.pos[o + 1] - b.pos[o + 1]) < 1e-9, 'heights unchanged');
  }
  assert.ok(moved > 50);
});

test('cellRole names every tag of the section', () => {
  const tags = bodyShape(HATCH).ring(RES.near)(0).tags, roles = new Set(tags.map((t, k) => cellRole(t, k === tags.indexOf('c1'))));
  assert.deepEqual([...roles].sort(), ['belt', 'cant', 'low', 'side', 'top', 'under']);
});

test('patchMeshes: a sunk class gets walls on every side, a lens over it and a border lip', () => {
  const P = [], N = [];
  for (let i = 0; i < 4; i++) { P.push([0, 1, 2, 3].map((j) => [j, i, 0])); N.push([0, 1, 2, 3].map(() => [0, 0, 1])); }
  const cls = [['a', 'a', 'a'], ['a', 'well', 'a'], ['a', 'a', 'a']];
  const out = patchMeshes(P, N, cls, { inset: { well: 0.1 }, wall: { well: 'rim' }, over: { well: ['lens', -0.01] }, lip: 0.05 });
  assert.equal(out.a.idx.length / 3, 8 * 2 + 12 * 2, 'eight cells plus twelve border lips');
  assert.equal(out.well.idx.length / 3, 2);
  assert.equal(out.rim.idx.length / 3, 8, 'four walls');
  assert.equal(out.lens.idx.length / 3, 2);
  assert.ok(Math.abs(out.lens.pos[2] - 0.01) < 1e-9 && Math.abs(out.well.pos[2] + 0.1) < 1e-9);
  // walls face into the well: towards its centre (1.5, 1.5)
  for (let v = 0; v < out.rim.pos.length; v += 3) {
    const d = [1.5 - out.rim.pos[v], 1.5 - out.rim.pos[v + 1]];
    assert.ok(out.rim.nor[v] * d[0] + out.rim.nor[v + 1] * d[1] > 0);
  }
  // every face of the flat classes points along +z
  for (const k of ['a', 'well', 'lens']) {
    const b = out[k];
    for (let t = 0; t < (k === 'a' ? 48 : b.idx.length); t += 3) {
      if (k === 'a' && b.nor[b.idx[t] * 3 + 2] < 0.5) continue; // a lip
      const [p, q, r] = [0, 1, 2].map((e) => [b.pos[b.idx[t + e] * 3], b.pos[b.idx[t + e] * 3 + 1]]);
      assert.ok((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]) > 0, k + ' winding');
    }
  }
});
