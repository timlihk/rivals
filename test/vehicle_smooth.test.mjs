// Smooth shading of the lofted vehicle bodies (src/vehicle_loft.js, vehicle_body.js, vehicle_fascia.js,
// vehicle_look.js, vehicle_batch.js): exact section tangents, the crowned roof sweep, normals taken from
// the surface itself (unit length, agreeing with the facets, continuous over the panels, no ridge on the
// centre line), no degenerate triangles, stations that hold the silhouette, weathering without hard
// per-vertex switches, and shadow shells that sit inside the body they shade.
import './helpers/map_harness.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { roundedPath, pathAtV, refineStations, cellTris } from '../src/vehicle_loft.js';
import { bodyShape, bodyGrid, sharedGrid, archWarp, RES } from '../src/vehicle_body.js';
import { SEDAN, HATCH, ESTATE, PICKUP, VAN } from '../src/vehicle_types.js';
const { inside, depth, rayHit, rayHitFast } = await import('../src/vehicle_surface.js');
const { fasciaGrid } = await import('../src/vehicle_fascia.js');
const { paintFn, CLEAN } = await import('../src/vehicle_look.js');
const { insetSet, CAST_INSET } = await import('../src/vehicle_batch.js');

const CARS = [SEDAN, HATCH, ESTATE, PICKUP, VAN];
const CTRL = [[0, 0], [1, 0], [1, 0.5], [0.9, 1], [0.6, 1.4], [0.3, 1.5], [0, 1.5]];
const RADII = [0, 0.07, 0.2, 0.03, 0.07, Infinity, 0];
const deg = (a, b) => Math.acos(Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + (a[2] || 0) * (b[2] || 0)))) * 180 / Math.PI;
const P3 = (g, k) => [g.pos[k * 3], g.pos[k * 3 + 1], g.pos[k * 3 + 2]], N3 = (g, k) => [g.nor[k * 3], g.nor[k * 3 + 1], g.nor[k * 3 + 2]];
const faceNormal = (a, b, c) => {
  const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...n);
  return { n: l > 0 ? n.map((x) => x / l) : n, area: l / 2 };
};

test('roundedPath tangents: unit length, those of the curve itself, continuous where runs meet arcs', () => {
  const coarse = roundedPath(CTRL, RADII, [0, 3, 4, 3, 3, 6, 0], [0, 0, 1, 0, 0, 0]);
  const fine = roundedPath(CTRL, RADII, [0, 400, 400, 400, 400, 400, 0], [399, 399, 399, 399, 399, 399]);
  assert.equal(coarse.tan.length, coarse.pts.length);
  for (const t of [...coarse.tan, ...fine.tan]) assert.ok(Math.abs(Math.hypot(t[0], t[1]) - 1) < 1e-9, 'unit tangent');
  // the fine path's own chords give the true direction: the stated tangents must match them
  for (let k = 1; k < fine.pts.length - 1; k++) {
    const d = [fine.pts[k + 1][0] - fine.pts[k - 1][0], fine.pts[k + 1][1] - fine.pts[k - 1][1]], l = Math.hypot(d[0], d[1]);
    if (l < 1e-7) continue;
    assert.ok(deg(fine.tan[k], [d[0] / l, d[1] / l]) < 1.5, `tangent off the curve at ${k}`);
  }
  for (let k = 1; k < fine.tan.length; k++) assert.ok(deg(fine.tan[k], fine.tan[k - 1]) < 2, `tangent jumps at ${k}`);
  // every coarse sample lies on the fine curve with the same tangent
  for (let k = 0; k < coarse.pts.length; k++) {
    let best = 0, bd = Infinity;
    fine.pts.forEach((p, i) => { const d = Math.hypot(p[0] - coarse.pts[k][0], p[1] - coarse.pts[k][1]); if (d < bd) { bd = d; best = i; } });
    assert.ok(bd < 2e-3, 'coarse sample on the curve');
    assert.ok(deg(coarse.tan[k], fine.tan[best]) < 2.5, `coarse tangent ${k}`);
  }
});

test('sweep corner: one parabolic arc over both runs, tangent to its neighbours, never flat in the middle', () => {
  const { pts, tags, tan } = roundedPath(CTRL, RADII, [0, 3, 3, 3, 3, 9, 0], [0, 0, 0, 0, 0, 0]);
  const k0 = tags.indexOf('c5'), k1 = tags.lastIndexOf('c5') + 1;
  const len = Math.hypot(pts[k1][0] - pts[k0][0], pts[k1][1] - pts[k0][1]);
  assert.ok(len > 0.55, `the sweep spans nearly both runs (${len})`);
  assert.ok(deg(tan[k0], [-0.3 / Math.hypot(0.3, 0.1), 0.1 / Math.hypot(0.3, 0.1)]) < 0.01, 'leaves along the first run');
  assert.ok(deg(tan[k1], [-1, 0]) < 0.01, 'arrives along the last run');
  const turns = [];
  for (let k = k0 + 1; k <= k1; k++) turns.push(deg(tan[k], tan[k - 1]));
  assert.ok(Math.min(...turns) > 0.5, 'it keeps turning all the way: no flat run inside the sweep');
  for (const p of pts) assert.ok(p.every(Number.isFinite));
  // a plain path is unchanged by the sweep code: radius 0 keeps a sharp corner
  const sharp = roundedPath([[0, 0], [1, 0], [1, 1]], [0, 0, 0], [0, 3, 0], [0, 0]);
  assert.deepEqual(sharp.pts[1], [1, 0]);
});

test('pathAtV: the exact section width at a height, matching a finely sampled path', () => {
  const fine = roundedPath(CTRL, RADII, [0, 300, 300, 300, 300, 300, 0], [0, 0, 0, 0, 0, 0]).pts;
  const sample = (v) => { for (let k = 1; k < fine.length; k++) { const [u0, v0] = fine[k - 1], [u1, v1] = fine[k]; if (v1 > v0 && v >= v0 && v <= v1) return u0 + (u1 - u0) * (v - v0) / (v1 - v0); } return null; };
  for (let v = 0.005; v < 1.495; v += 0.0137) assert.ok(Math.abs(pathAtV(CTRL, RADII, v) - sample(v)) < 2e-4, `width at ${v}`);
  assert.equal(pathAtV(CTRL, RADII, 2), null);
  assert.equal(pathAtV(CTRL, RADII, -1), null);
});

test('refineStations: keeps the given stations and holds every tracked line within the chord tolerance', () => {
  const f = (x) => [Math.sqrt(Math.max(0, 1 - x * x)), 0.3 * x * x];
  const base = [-1, -0.5, 0, 0.5, 1], xs = refineStations(base, f, 0.002, 0.004, 12);
  for (const b of base) assert.ok(xs.includes(b));
  for (let i = 1; i < xs.length; i++) {
    assert.ok(xs[i] > xs[i - 1]);
    if (xs[i] - xs[i - 1] <= 0.008) continue;
    const a = f(xs[i - 1]), b = f(xs[i]), m = f((xs[i] + xs[i - 1]) / 2);
    m.forEach((v, k) => assert.ok(Math.abs(v - (a[k] + b[k]) / 2) <= 0.002 + 1e-12, `chord error at ${xs[i]}`));
  }
  assert.deepEqual(refineStations([0, 1, 2], (x) => [3 * x + 1], 0.001), [0, 1, 2], 'a straight line needs no more stations');
});

for (const spec of CARS) {
  test(`${spec.kind} near shell: unit normals that agree with the facets, no degenerate triangles`, () => {
    const sh = bodyShape(spec), g = bodyGrid(sh, 'near', archWarp(sh, spec.flare), false);
    for (let k = 0; k < g.S * g.R; k++) assert.ok(Math.abs(Math.hypot(...N3(g, k)) - 1) < 1e-5, 'unit normal');
    let tris = 0, thin = 0, off = 0, corners = 0;
    for (let i = 0; i < g.S - 1; i++) for (let j = 0; j < g.R; j++) for (const t of cellTris(g, i, j)) {
      const f = faceNormal(P3(g, t[0]), P3(g, t[1]), P3(g, t[2]));
      tris++;
      if (f.area < 1e-9) { thin++; continue; }
      for (const k of t) { corners++; if (deg(N3(g, k), f.n) > 60) off++; }
    }
    assert.equal(thin, 0, `${thin} degenerate triangles of ${tris}`);
    // the only corners far off their facet are on real creases (arch lips, the nose and tail tips)
    assert.ok(off / corners < 0.03, `${off}/${corners} normals more than 60 degrees off their facet`);
  });

  test(`${spec.kind} near shell: normals continuous over the roof and bonnet, crowned on the centre line`, () => {
    const sh = bodyShape(spec), g = bodyGrid(sh, 'near', null, false), h = g.h;
    const jTop = g.tags.indexOf('c6'); // first point of the roof sweep
    let worstRing = 0, worstMirror = 0;
    for (let i = 0; i < g.S; i++) {
      const c = N3(g, i * g.R + h - 1);
      assert.ok(Math.abs(c[2]) < 1e-9, 'centre-line normal has no sideways lean');
      // across the roof sweep neighbouring normals turn a little at a time, and the two sides meet without a ridge
      for (let j = jTop + 1; j < h; j++) worstRing = Math.max(worstRing, deg(N3(g, i * g.R + j), N3(g, i * g.R + j - 1)));
      worstMirror = Math.max(worstMirror, deg(N3(g, i * g.R + h - 2), N3(g, i * g.R + h)));
    }
    assert.ok(worstRing < 14, `roof normals jump ${worstRing} degrees between neighbours`);
    assert.ok(worstMirror < 8, `ridge of ${worstMirror} degrees on the centre line`);
    // along the roof centre line, between the screens: a smooth run from station to station
    const peak = spec.top.reduce((m, q) => (q[1] > m[1] ? q : m))[0];
    for (let i = 1; i < g.S; i++) {
      if (Math.abs(g.xs[i] - peak) > 0.25 || Math.abs(g.xs[i - 1] - peak) > 0.25) continue;
      assert.ok(deg(N3(g, i * g.R + h - 1), N3(g, (i - 1) * g.R + h - 1)) < 6, `roof crease at x=${g.xs[i]}`);
    }
  });

  test(`${spec.kind}: wheel arches are round and the silhouette lines keep to their curves`, () => {
    const sh = bodyShape(spec), g = bodyGrid(sh, 'near', null, false);
    for (const a of sh.arches) {
      const xs = g.xs.filter((x) => Math.abs(x - a.x) <= a.r + 1e-6);
      assert.ok(xs.length >= RES.near.archN, `${xs.length} stations on the arch`);
      // sagitta of the widest gap between arch stations
      let worst = 0;
      for (let k = 1; k < xs.length; k++) {
        const y0 = sh.botY(xs[k - 1]), y1 = sh.botY(xs[k]), ym = sh.botY((xs[k] + xs[k - 1]) / 2);
        worst = Math.max(worst, Math.abs(ym - (y0 + y1) / 2) * Math.cos(Math.atan2(y1 - y0, xs[k] - xs[k - 1])));
      }
      assert.ok(worst < 0.004, `arch facets stand ${worst} m off the circle`);
    }
    for (let i = 1; i < g.S; i++) {
      const a = g.xs[i - 1], b = g.xs[i];
      if (b - a <= 0.024) continue;
      for (const f of [sh.top, sh.hwAt, sh.belt, sh.shoulder]) assert.ok(Math.abs(f((a + b) / 2) - (f(a) + f(b)) / 2) <= RES.near.chord + 1e-9, `profile off its chord near x=${a}`);
    }
  });

  test(`${spec.kind}: fascia normals follow the panel and turn smoothly along it`, () => {
    const sh = bodyShape(spec);
    for (const e of [0, 1]) {
      const g = fasciaGrid(sh, e, 'near'), S = g.P.length, C = g.P[0].length;
      let off = 0, n = 0, worst = 0;
      for (let i = 0; i < S - 1; i++) for (let j = 0; j < C - 1; j++) {
        const f = faceNormal(g.P[i][j], g.P[i][j + 1], g.P[i + 1][j + 1]);
        if (f.area < 1e-9) continue;
        const fn = f.n[0] * g.N[i][j][0] + f.n[1] * g.N[i][j][1] + f.n[2] * g.N[i][j][2] < 0 ? f.n.map((v) => -v) : f.n;
        n++; if (deg(fn, g.N[i][j]) > 45) off++;
        if (i > 1 && i < S - 2) worst = Math.max(worst, deg(g.N[i][j], g.N[i][j + 1]));
      }
      assert.ok(off / n < 0.06, `${off}/${n} fascia normals off their facets`);
      assert.ok(worst < 40, `fascia normals jump ${worst} degrees between columns`);
    }
  });

  test(`${spec.kind}: the shadow shell, drawn CAST_INSET in, does not stand proud of the upper body`, () => {
    const sh = bodyShape(spec), g = bodyGrid(sh, 'far', null, false), reach = CAST_INSET + 0.03; // inset + the sun's normal bias
    let n = 0, proud = 0;
    for (let i = 0; i < g.S - 1; i++) for (let j = 0; j < g.R; j++) for (const t of cellTris(g, i, j)) {
      const c = [0, 1, 2].map((a) => (P3(g, t[0])[a] + P3(g, t[1])[a] + P3(g, t[2])[a]) / 3);
      const m = [0, 1, 2].map((a) => N3(g, t[0])[a] + N3(g, t[1])[a] + N3(g, t[2])[a]), l = Math.hypot(...m) || 1;
      if (Math.abs(c[0]) > spec.L / 2 - 0.02 || c[1] < 0.75) continue; // panels the sun shades: bonnet, roof, deck, shoulders
      n++;
      if (!inside(sh, c[0] - m[0] / l * reach, c[1] - m[1] / l * reach, c[2] - m[2] / l * reach)) proud++;
    }
    assert.ok(n > 50 && proud / n < 0.02, `${proud}/${n} shadow facets proud of the body`);
  });
}

test('insetSet: every casting vertex moves in along its normal; glass and plates are left out', () => {
  const mk = () => { const s = new THREE.SphereGeometry(1, 12, 8); s.deleteAttribute('uv'); return s; };
  const set = { paint: mk(), trim: mk(), glass: mk(), plate: mk() }, out = insetSet(set);
  assert.deepEqual(Object.keys(out).sort(), ['paint', 'trim']);
  const p = out.paint.attributes.position, q = set.paint.attributes.position;
  for (let i = 0; i < p.count; i++) {
    assert.ok(Math.abs(Math.hypot(p.getX(i), p.getY(i), p.getZ(i)) - (1 - CAST_INSET)) < 1e-5);
    assert.ok(Math.abs(Math.hypot(q.getX(i), q.getY(i), q.getZ(i)) - 1) < 1e-5, 'the drawn shell is untouched');
  }
  assert.deepEqual(insetSet(null), {});
});

test('paintFn: weathering has no hard switches, so it cannot print the mesh onto the paint', () => {
  const vr = { ...CLEAN, story: 'old', age: 0.9, dirt: 0.8, spray: 0.9, dust: 0.8, rust: 0.9, dents: true };
  for (const spec of [SEDAN, PICKUP]) {
    const f = paintFn(spec, [0.5, 0.035, 0.035], vr), step = 0.01;
    let worst = 0, at = null;
    const walk = (p0, dir, n, count) => {
      let prev = null;
      for (let k = 0; k < count; k++) {
        const p = [p0[0] + dir[0] * step * k, p0[1] + dir[1] * step * k, p0[2] + dir[2] * step * k], r = f(p, n);
        if (prev) for (const d of [Math.abs(r.a[0] - prev.a[0]), Math.abs(r.a[2] - prev.a[2]), Math.abs(r.c[0] - prev.c[0]) * 3]) if (d > worst) { worst = d; at = p; }
        prev = r;
      }
    };
    for (const s of [1, -1]) {
      for (let y = 0.2; y <= 1.0; y += 0.1) walk([-2.14, y, s * 0.86], [1, 0, 0], [0, 0, s], 428); // along each side
      for (let x = -2.1; x <= 2.1; x += 0.3) walk([x, 0.18, s * 0.86], [0, 1, 0], [0, 0, s], 100);   // up each side
    }
    for (let z = -0.6; z <= 0.6; z += 0.3) walk([-2.14, 1.0, z], [1, 0, 0], [0, 1, 0], 428);         // along the top
    for (let y = 0.25; y <= 0.9; y += 0.1) { walk([2.15, y, -0.8], [0, 0, 1], [1, 0, 0], 160); walk([-2.15, y, -0.8], [0, 0, 1], [-1, 0, 0], 160); } // across nose and tail
    // turning the normal (round a corner) must not switch anything either
    let prev = null;
    for (let a = 0; a <= 90; a += 1) {
      const n = [Math.cos(a * Math.PI / 180), 0, Math.sin(a * Math.PI / 180)], r = f([2.0, 0.5, 0.6], n), r2 = f([-2.0, 0.6, 0.6], [-n[0], 0, n[2]]);
      if (prev) for (const [u, v] of [[r, prev[0]], [r2, prev[1]]]) worst = Math.max(worst, Math.abs(u.a[0] - v.a[0]), Math.abs(u.a[2] - v.a[2]), Math.abs(u.c[0] - v.c[0]) * 3);
      prev = [r, r2];
    }
    assert.ok(worst < 0.2, `${spec.kind}: a weathering value steps by ${worst} over 1 cm at ${at}`);
  }
});

test('sharedGrid: cars of a type that are warped alike share one loft; a dented one gets its own', () => {
  const sh = bodyShape(SEDAN), dent = [{ x: 0.4, y: 0.7, r: 0.3, d: 0.02, s: 1 }];
  const a = sharedGrid(sh, 'near', archWarp(sh, SEDAN.flare)), b = sharedGrid(sh, 'near', archWarp(sh, SEDAN.flare));
  assert.equal(a, b);
  assert.notEqual(sharedGrid(sh, 'near', archWarp(sh, SEDAN.flare, dent)), a);
  assert.notEqual(sharedGrid(sh, 'far', archWarp(sh, SEDAN.flare)), a);
  assert.deepEqual(Array.from(bodyGrid(sh, 'near', archWarp(sh, SEDAN.flare)).pos), Array.from(a.pos), 'the same grid as an unshared build');
  const plain = (x, y, z) => [x, y, z];
  assert.notEqual(sharedGrid(sh, 'near', plain), sharedGrid(sh, 'near', plain), 'a warp without a key is never shared');
});

test('fascia columns close up round the body corners', () => {
  for (const spec of [PICKUP, VAN]) {
    const g = fasciaGrid(bodyShape(spec), 1, 'near'), row = g.P[Math.floor(g.P.length / 2)];
    let worst = 0;
    for (let j = 1; j < row.length - 1; j++) {
      const d0 = Math.atan2(row[j][0] - row[j - 1][0], row[j][2] - row[j - 1][2]), d1 = Math.atan2(row[j + 1][0] - row[j][0], row[j + 1][2] - row[j][2]);
      worst = Math.max(worst, Math.abs(d1 - d0) * 180 / Math.PI);
    }
    assert.ok(worst < 30, `${spec.kind}: the tail outline turns ${worst} degrees at one column`);
  }
});

test('depth agrees with inside(), and rayHitFast lands where rayHit does', () => {
  for (const spec of [SEDAN, PICKUP, VAN]) {
    const sh = bodyShape(spec);
    for (let k = 0; k < 4000; k++) {
      const x = (((k * 0.6180339) % 1) - 0.5) * (spec.L + 0.4), y = ((k * 0.7548777) % 1) * 1.9, z = (((k * 0.5698403) % 1) - 0.5) * (spec.W + 0.3);
      assert.equal(depth(sh, x, y, z) >= 0, inside(sh, x, y, z), `${spec.kind} at ${x},${y},${z}`);
    }
    for (const e of [0, 1]) for (let a = 0; a < 1.7; a += 0.05) for (let y = 0.25; y < 1; y += 0.06) {
      const d = [(e ? -1 : 1) * Math.cos(a), 0, Math.sin(a)], p = rayHit(sh, sh.wrapX[e], y, 0, ...d, 3, 18), q = rayHitFast(sh, sh.wrapX[e], y, 0, ...d, 3, 18);
      assert.ok(Math.hypot(p[0] - q[0], p[2] - q[2]) < 3e-5, `${spec.kind}: hits differ at angle ${a}, height ${y}`);
      assert.equal(inside(sh, q[0], q[1], q[2]), inside(sh, p[0], p[1], p[2]), 'the hit is on the inside of the skin whenever rayHit\'s is');
    }
  }
});
