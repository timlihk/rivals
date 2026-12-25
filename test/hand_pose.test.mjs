// Glove hand fitting maths (src/viewmodel_hand_pose.js), time-sliced jobs (src/slice_job.js) and the sliced
// AO bake stages (src/weapon_ao.js): the sliced form must give exactly what the blocking form gives.
import test from 'node:test';
import assert from 'node:assert/strict';
import { HAND, Occ, fingerChain, closeFinger, closeThumb, flexSide, seatPalm, farEdge, fitGrip, blendFit, handSpheres, emptyFit } from '../src/viewmodel_hand_pose.js';
import { runSlice, drain, sliceMeter } from '../src/slice_job.js';
import { voxelize, voxelizeSteps, bakeSoup, bakeSoupSteps, groupSteps, sphereDirs } from '../src/weapon_ao.js';
import { thumbBasis } from '../src/viewmodel_hand.js';

// A bar along X (the gripped axis) of radius R whose top touches z = top, centred at y = yc.
const bar = (R, yc, top) => (x, y, z) => Math.abs(x) < 0.07 && Math.hypot(y - yc, z - (top - R)) <= R;
const STYLE = {
  autoBack: [0.045, 0.085], seat: 0.03, lean: [0.03, 0, -0.03, -0.08], start: [0.3, 0.3, 0.2], trigger: [0.22, 0.3, 0.2],
  thumb: { from: [0.15, -0.25, -1], to: [0.1, 0.9, -0.45], toward: [0, 1, -0.1], max: [0.5, 0.6], free: [0.55, 0.3, 0.4] },
};

test('hand proportions: about 19 cm long and 9 cm across the palm', () => {
  const mid = HAND.fingers[1], len = mid.k[1] + mid.len[0] + mid.len[1] + mid.len[2] + mid.rt;
  assert.ok(len > 0.18 && len < 0.2, `length ${len}`);
  const wide = HAND.palm.xr + HAND.palm.xl;
  assert.ok(wide > 0.078 && wide < 0.095, `palm ${wide}`);
  // fingers taper and the little finger is the shortest
  for (const f of HAND.fingers) assert.ok(f.rt < f.r && f.len[0] > f.len[1] && f.len[1] > f.len[2]);
  const total = (f) => f.len[0] + f.len[1] + f.len[2];
  assert.ok(total(HAND.fingers[3]) < Math.min(...HAND.fingers.slice(0, 3).map(total)));
});

test('Occ: marks cells, ignores points outside, counts once', () => {
  const o = new Occ([0, 0, 0], [0.1, 0.1, 0.1], 0.01);
  o.mark(0.015, 0.025, 0.035); o.mark(0.016, 0.026, 0.036); o.mark(5, 5, 5);
  assert.equal(o.count, 1);
  assert.ok(o.at(0.011, 0.021, 0.031) && !o.at(0.031, 0.021, 0.031) && !o.at(-1, 0, 0));
});

test('Occ.tri covers a triangle without gaps and clips to the box', () => {
  const o = new Occ([0, 0, 0], [0.1, 0.1, 0.02], 0.002);
  const work = o.tri(0.01, 0.01, 0.01, 0.09, 0.01, 0.01, 0.01, 0.09, 0.01);
  assert.ok(work > 100);
  for (let i = 0; i < 200; i++) {
    const a = (i * 0.618) % 1, b = (i * 0.377) % 1, u = a + b > 1 ? 1 - a : a, v = a + b > 1 ? 1 - b : b;
    assert.ok(o.at(0.01 + u * 0.08, 0.01 + v * 0.08, 0.01), `hole at ${u}, ${v}`);
  }
  assert.ok(!o.at(0.085, 0.085, 0.01), 'outside the triangle stays empty');
  const n = o.count;
  assert.equal(o.tri(0.5, 0.5, 0.5, 0.6, 0.5, 0.5, 0.5, 0.6, 0.5), 1, 'a far triangle is dropped at once');
  assert.equal(o.count, n);
});

test('fingerChain: straight finger runs along +Y, a curl bends toward the palm (-Z)', () => {
  const f = HAND.fingers[1], s = fingerChain(f, 1, 0, [0, 0, 0]);
  assert.ok(Math.abs(s[10] - (f.k[1] + f.len[0] + f.len[1] + f.len[2])) < 1e-12 && Math.abs(s[9] - f.k[0]) < 1e-12);
  const c = fingerChain(f, 1, 0, [Math.PI / 2, 0, 0]);
  assert.ok(Math.abs(c[11] - (f.k[2] - f.len[0] - f.len[1] - f.len[2])) < 1e-9);
  // mirrored hand: x flips, the rest is the same
  const m = fingerChain(f, -1, 0.1, [0.4, 0.5, 0.2]), r = fingerChain(f, 1, 0.1, [0.4, 0.5, 0.2]);
  for (let i = 0; i < 12; i += 3) assert.ok(Math.abs(m[i] + r[i]) < 1e-12 && m[i + 1] === r[i + 1] && m[i + 2] === r[i + 2]);
});

test('closeFinger stops on contact and never enters the object', () => {
  const f = HAND.fingers[1], occ = bar(0.02, f.k[1] + 0.025, f.k[2] - 0.02);
  const r = closeFinger(f, 1, occ, {});
  assert.ok(r.hit[0] && r.curls[0] > 0.05 && r.curls[0] < 1.2, `curls ${r.curls}`);
  const p = fingerChain(f, 1, 0, r.curls);
  for (let j = 1; j <= 3; j++) assert.ok(!occ(p[j * 3], p[j * 3 + 1], p[j * 3 + 2] + 0.004), `joint ${j} inside`);
  // nothing to touch: every joint ends at its limit
  const open = closeFinger(f, 1, () => false, { max: [1, 1.2, 0.8] });
  assert.deepEqual(open.curls, [1, 1.2, 0.8]);
  assert.deepEqual(open.hit, [false, false, false]);
});

test('seatPalm rests the palm on the object, else returns the default', () => {
  const top = -0.01, s = seatPalm(HAND, 1, bar(0.02, 0, top), 0.06, 0.5);
  // the padded palm gives by HAND.palm.press against what it holds
  assert.ok(Math.abs(s - (top - HAND.palm.zPalm - HAND.palm.press)) < 0.004, `seat ${s}`);
  assert.equal(seatPalm(HAND, 1, () => false, 0.06, 0.5), 0.5);
});

test('farEdge finds the far side of the gripped part under a finger', () => {
  const occ = (x, y, z) => y > -0.01 && y < 0.03 && z < 0 && z > -0.04;
  assert.ok(Math.abs(farEdge(occ, 0.01, 0) - 0.03) <= 0.002);
  assert.equal(farEdge(() => false, 0.01, 0), null);
});

test('closeThumb: free pose when nothing is near, unit vectors always', () => {
  const free = closeThumb(HAND.thumb, 1, STYLE.thumb, () => false);
  assert.equal(free.hit, false);
  assert.deepEqual(free.curls, [0.3, 0.4]);
  const hit = closeThumb(HAND.thumb, -1, STYLE.thumb, bar(0.02, 0.03, -0.02));
  for (const t of [free, hit]) {
    assert.ok(Math.abs(Math.hypot(...t.dir) - 1) < 1e-9 && Math.abs(Math.hypot(...t.e) - 1) < 1e-9);
    assert.ok(Math.abs(t.dir[0] * t.e[0] + t.dir[1] * t.e[1] + t.dir[2] * t.e[2]) < 1e-9, 'flex side is perpendicular');
  }
  assert.ok(hit.curls[0] <= 0.5 && hit.curls[1] <= 0.6);
  const e = flexSide([0, 1, 0], [0, 1, 0]);
  assert.ok(Math.abs(Math.hypot(...e) - 1) < 1e-9, 'degenerate toward still gives a unit vector');
});

test('fitGrip wraps a bar: fingers closed on it, trigger finger laid straight, mirror symmetric', () => {
  const occ = bar(0.018, 0, 0);
  const R = fitGrip(HAND, 1, STYLE, occ, false), T = fitGrip(HAND, 1, STYLE, occ, true);
  assert.ok(R.back >= 0.045 && R.back <= 0.085 && R.seat > 0 && R.seat < 0.05);
  for (const c of R.fingers) assert.ok(c[0] + c[1] + c[2] > 1.2, `wrapped ${c}`);
  assert.ok(T.fingers[0][0] <= 0.22 + 1e-9 && T.fingers[0][0] + T.fingers[0][1] + T.fingers[0][2] <= 0.72 + 1e-9, 'index stays out of the wrap');
  // no finger joint ends up inside the bar
  R.fingers.forEach((c, i) => {
    const p = fingerChain(HAND.fingers[i], 1, R.lean[i], c);
    for (let j = 1; j <= 3; j++) assert.ok(!occ(p[j * 3], p[j * 3 + 1] - R.back, p[j * 3 + 2] + R.seat + 0.005), `finger ${i} joint ${j}`);
  });
  const L = fitGrip(HAND, -1, STYLE, occ, false);
  assert.deepEqual(L.fingers, R.fingers);
  assert.ok(Math.abs(L.thumb.dir[0] + R.thumb.dir[0]) < 1e-9 && Math.abs(L.thumb.dir[1] - R.thumb.dir[1]) < 1e-9);
});

test('fitGrip with nothing in reach uses the free finger pose', () => {
  const f = fitGrip(HAND, 1, { ...STYLE, autoBack: null, back: 0.07, max: [0.5, 0.6, 0.4], free: [0.25, 0.3, 0.2] }, () => false, false);
  assert.equal(f.back, 0.07);
  assert.equal(f.seat, 0.03);
  for (const c of f.fingers) assert.deepEqual(c, [0.25, 0.3, 0.2]);
});

test('blendFit: end points, midpoint, unit thumb vectors, no new objects', () => {
  const a = fitGrip(HAND, 1, STYLE, bar(0.018, 0, 0), false), b = fitGrip(HAND, 1, STYLE, bar(0.03, 0.01, 0.004), false), out = emptyFit();
  const d = out.thumb.dir, f0 = out.fingers[0];
  assert.deepEqual(blendFit(a, b, 0, out).fingers, a.fingers);
  blendFit(a, b, 1, out).fingers.forEach((c, i) => c.forEach((x, j) => assert.ok(Math.abs(x - b.fingers[i][j]) < 1e-12)));
  const m = blendFit(a, b, 0.5, out);
  assert.ok(m === out && out.thumb.dir === d && out.fingers[0] === f0);
  assert.ok(Math.abs(m.back - (a.back + b.back) / 2) < 1e-12);
  assert.ok(Math.abs(Math.hypot(...m.thumb.dir) - 1) < 1e-9 && Math.abs(Math.hypot(...m.thumb.e) - 1) < 1e-9);
  assert.ok(Math.abs(m.thumb.dir[0] * m.thumb.e[0] + m.thumb.dir[1] * m.thumb.e[1] + m.thumb.dir[2] * m.thumb.e[2]) < 1e-9);
});

test('handSpheres cover the fitted fingers and the palm', () => {
  const fit = fitGrip(HAND, -1, STYLE, bar(0.018, 0, 0), false), S = handSpheres(HAND, -1, fit);
  assert.ok(S.length > 60 && S.every((s) => s.length === 4 && s[3] > 0.005 && s[3] < 0.02));
  const tip = fingerChain(HAND.fingers[1], -1, fit.lean[1], fit.fingers[1]).slice(6, 9);
  assert.ok(S.some((s) => Math.hypot(s[0] - tip[0], s[1] - tip[1], s[2] - tip[2]) < 0.012), 'a sphere near the last joint');
});

test('thumbBasis is a right-handed orthonormal frame with Y along the thumb', () => {
  const d = [0.6, 0.7, -0.3].map((v) => v / Math.hypot(0.6, 0.7, 0.3)), e = flexSide(d, [0, 0, -1]), m = thumbBasis(d, e).elements;
  const X = [m[0], m[1], m[2]], Y = [m[4], m[5], m[6]], Z = [m[8], m[9], m[10]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  for (const v of [X, Y, Z]) assert.ok(Math.abs(Math.hypot(...v) - 1) < 1e-9);
  assert.ok(Math.abs(dot(X, Y)) < 1e-9 && Math.abs(dot(Y, Z)) < 1e-9 && Math.abs(dot(X, Z)) < 1e-9);
  const c = [X[1] * Y[2] - X[2] * Y[1], X[2] * Y[0] - X[0] * Y[2], X[0] * Y[1] - X[1] * Y[0]];
  assert.ok(dot(c, Z) > 0.999);
  assert.ok(dot(Y, d) > 0.999 && dot(Z, e) < -0.999, 'Y along the thumb, flexing turns toward -Z');
});

test('runSlice honours its budget, resumes, and reports the return value', () => {
  let clock = 0;
  function* work() { for (let i = 0; i < 10; i++) { clock += 1; yield; } return 'done'; }
  const job = work(), meter = sliceMeter();
  let r = runSlice(job, 3, () => clock), n = 0;
  assert.equal(r.done, false);
  assert.equal(r.ms, 3);
  meter.add(r.ms);
  while (!r.done) { r = runSlice(job, 3, () => clock); meter.add(r.ms); assert.ok(r.ms <= 3); n++; }
  assert.equal(r.value, 'done');
  assert.equal(n, 3);
  assert.deepEqual(meter.stats(), { ms: 10, slices: 4, maxSlice: 3 });
  assert.equal(drain(work()), 'done');
  // a step longer than the budget still makes progress (one step per slice)
  clock = 0;
  const slow = (function* () { clock += 50; yield; clock += 50; yield; })();
  assert.equal(runSlice(slow, 3, () => clock).ms, 50);
});

test('sliced AO stages give exactly the blocking result and yield often', () => {
  // a 6 cm floor with a wall: 2 big triangles + wall
  const quad = (a, b, c, d) => [...a, ...b, ...c, ...a, ...c, ...d];
  const soup = new Float32Array([...quad([0, 0, 0], [0.06, 0, 0], [0.06, 0, 0.06], [0, 0, 0.06]), ...quad([0.03, 0, 0], [0.03, 0.03, 0], [0.03, 0.03, 0.06], [0.03, 0, 0.06])]);
  const nrm = new Float32Array(soup.length);
  for (let i = 0; i < 18; i += 3) nrm[i + 1] = 1;
  for (let i = 18; i < 36; i += 3) nrm[i] = 1;
  const V = voxelize([soup], 0.0024), job = voxelizeSteps([soup], 0.0024);
  let r = job.next(), yields = 0;
  while (!r.done) { yields++; r = job.next(); }
  assert.deepEqual(r.value.n, V.n);
  assert.deepEqual(r.value.grid, V.grid);
  assert.ok(yields >= 1);
  const dirs = sphereDirs(28), a = bakeSoup(V, soup, nrm, dirs), b = drain(bakeSoupSteps(V, soup, nrm, dirs));
  assert.deepEqual(a, b);
  assert.ok(Math.min(...a) >= 0.12 - 1e-6 && Math.max(...a) <= 1 + 1e-6);
  const g = drain(groupSteps(soup, 4e3));
  assert.equal(g.start.length - 1, 8, 'eight distinct corners');
  assert.equal(g.ids.length, 12);
});
