// Reticle geometry (src/reticle_spec.js): every reticle is procedural data in mrad, the stadia that exist
// in src/aim_reticles.js keep their positions, and the launcher ladder is a pure function of a drop table.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  RETICLE_CFG, RETICLE_IDS, capsule, checkSpec, chevronSpec, circle, digits, dot, holoSpec, addHoldMarks,
  milDotSpec, milHashSpec, polyline, redDotSpec, reticleSpec, textWidth,
} from '../src/reticle_spec.js';
import { RETICLES, holdOverMils, milsFromRange } from '../src/aim_optics.js';

const close = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) <= eps, `${a} != ${b} (eps ${eps})`);

// a capsule covering (nearly) a point: used to look for a mark at some mrad position
const hasMark = (prims, x, y, tol = 0.05) => prims.some((p) => Math.hypot(p.a[0] - x, p.a[1] - y) <= tol && Math.hypot(p.b[0] - x, p.b[1] - y) <= tol);
// a capsule lying along a horizontal line at `y` between x0 and x1
const hasBar = (prims, y, x0, x1, tol = 1e-6) => prims.some((p) => Math.abs(p.a[1] - y) <= tol && Math.abs(p.b[1] - y) <= tol
  && Math.min(p.a[0], p.b[0]) <= Math.min(x0, x1) + tol && Math.max(p.a[0], p.b[0]) >= Math.max(x0, x1) - tol);

test('every reticle is valid, non-empty and made of finite numbers', () => {
  for (const id of RETICLE_IDS) {
    const spec = reticleSpec(id);
    checkSpec(spec);
    assert.equal(spec.id, id);
    assert.ok(spec.primitives.length >= 1);
    assert.ok(spec.illumColor.length === 3 && spec.illumColor.every((c) => Number.isFinite(c) && c >= 0 && c <= 1));
    assert.equal(spec.plane, 'ffp');
    for (const p of spec.primitives) {
      for (const v of [p.a[0], p.a[1], p.b[0], p.b[1], p.w, p.alpha]) assert.ok(Number.isFinite(v));
    }
  }
  assert.throws(() => reticleSpec('nope'), RangeError);
  assert.throws(() => reticleSpec('launcher'), RangeError, 'cancelled optic');
});

test('the red dot is a 2 MOA illuminated dot', () => {
  const s = redDotSpec();
  assert.equal(s.primitives.length, 1);
  const p = s.primitives[0];
  assert.deepEqual(p.a, p.b);
  close(p.w * 2, RETICLE_CFG.redDotMoa * RETICLE_CFG.moaMrad, 1e-12); // diameter
  close(p.w * 2, 0.581776, 1e-5); // 2 MOA in mrad
  assert.equal(p.illum, 1);
  close(p.alpha, 1, 0);
});

test('illuminated centre dots cover all four central pixel samples at 1x', () => {
  for (const spec of [redDotSpec(), holoSpec(), milDotSpec(), milHashSpec()]) {
    const mark = spec.primitives.find(p => p.illum && [...p.a, ...p.b].every(v => v === 0));
    // On an even-sized display each centre sample is half a pixel away on both axes.
    const coverage = mark.minPx - Math.SQRT1_2 + 0.5;
    assert.ok(coverage >= 0.99, spec.id);
  }
});

test('the holographic ring is the aim_reticles ring, dimmer than the centre dot', () => {
  const s = holoSpec();
  const ring = s.primitives.filter((p) => Math.abs(Math.hypot(p.a[0], p.a[1]) - RETICLES.holo.ringMrad) < 1e-9);
  assert.ok(ring.length > 30, 'the ring is a dense polyline: ' + ring.length);
  for (const p of ring) {
    close(Math.hypot(p.b[0], p.b[1]), RETICLES.holo.ringMrad, 0.02); // chord endpoints sit on the circle
    assert.ok(p.alpha < 1 && p.alpha >= 0.1, 'ring alpha ' + p.alpha);
    assert.equal(p.illum, 1);
  }
  const centre = s.primitives[s.primitives.length - 1];
  assert.deepEqual(centre.a, [0, 0]);
  close(centre.w, RETICLE_CFG.holoDotMrad, 0);
  assert.ok(centre.alpha > ring[0].alpha);
});

test('the 4x prism puts a chevron tip on the aiming point over the aim_reticles BDC ladder', () => {
  const s = chevronSpec();
  const tip = s.primitives.filter((p) => Math.hypot(p.a[0], p.a[1]) < 0.29 || Math.hypot(p.b[0], p.b[1]) < 0.29);
  assert.ok(tip.some((p) => p.illum === 1), 'the chevron is illuminated');
  // every line in RETICLES.bdc is present at its mrad position
  for (const l of RETICLES.bdc.lines) {
    if (l.axis === 'x') assert.ok(hasBar(s.primitives, l.atMrad, l.fromMrad, l.toMrad), 'bdc x line at ' + l.atMrad);
    else assert.ok(s.primitives.some((p) => Math.abs(p.a[0]) <= 1e-9 && Math.abs(p.b[0]) <= 1e-9
      && Math.min(p.a[1], p.b[1]) <= l.fromMrad + 1e-6 && Math.max(p.a[1], p.b[1]) >= l.toMrad - 1e-6), 'bdc y line');
  }
  // the drop bars are below the centre (negative y) and the chevron wings straddle x = 0
  assert.ok(s.primitives.some((p) => p.a[0] < -1 && p.b[0] < -1));
  assert.ok(!s.primitives.some((p) => p.illum && Math.min(p.a[1], p.b[1]) < -RETICLE_CFG.chevron.drop - 0.3), 'nothing lit below the chevron');
});

test('the 6x DMR hashes every mil on both wires and lights only the centre', () => {
  const s = milHashSpec();
  const lit = s.primitives.filter((p) => p.illum);
  assert.equal(lit.length, 1);
  assert.deepEqual(lit[0].a, [0, 0]);
  for (let i = 1; i <= 8; i++) {
    for (const sign of [-1, 1]) {
      assert.ok(s.primitives.some((p) => Math.abs(p.a[0] - sign * i) < 1e-9 && Math.abs(p.b[0] - sign * i) < 1e-9 && p.illum === 0), 'vertical hash at ' + sign * i);
      assert.ok(s.primitives.some((p) => Math.abs(p.a[1] - sign * i) < 1e-9 && Math.abs(p.b[1] - sign * i) < 1e-9 && p.illum === 0), 'horizontal hash at ' + sign * i);
    }
  }
  // even mils get a longer hash than odd mils
  const tick = (i) => { const p = s.primitives.find((q) => Math.abs(q.a[0] - i) < 1e-9 && Math.abs(q.b[0] - i) < 1e-9); return Math.abs(p.b[1] - p.a[1]); };
  assert.ok(tick(2) > tick(1), 'tick(2)=' + tick(2) + ' tick(1)=' + tick(1));
  assert.ok(tick(3) < tick(4));
});

test('the sniper mil-dot keeps the aim_reticles grid and ranges a 1.8 m target', () => {
  const s = milDotSpec();
  for (const l of RETICLES.mildot.lines) {
    if (l.axis === 'x') assert.ok(hasBar(s.primitives, l.atMrad, l.fromMrad, l.toMrad));
  }
  // a dot every mil along both axes, out to 8
  for (let i = 1; i <= 8; i++) {
    for (const sign of [1, -1]) {
      assert.ok(hasMark(s.primitives, sign * i, 0), 'mil dot at x=' + sign * i);
      assert.ok(hasMark(s.primitives, 0, sign * i), 'mil dot at y=' + sign * i);
    }
  }
  // the ranging ladder: a tick at each range's apparent mil height, labelled in hundreds of metres
  for (const r of RETICLE_CFG.ranging.ranges) {
    const y = -milsFromRange(RETICLE_CFG.ranging.heightM, r);
    assert.ok(s.primitives.some((p) => Math.abs(p.a[1] - y) < 1e-9 && Math.abs(p.b[1] - y) < 1e-9 && Math.abs(p.a[0] - p.b[0]) > 0.3),
      'ranging tick at ' + y.toFixed(2) + ' mrad for ' + r + ' m');
  }
  assert.ok(s.primitives.filter((p) => p.illum).length === 1, 'only the centre dot is lit');
});

test('hold marks follow the supplied table in angular units', () => {
  const s = chevronSpec(), start = s.primitives.length;
  const table = [{ rangeM: 10, dropM: 0.1 }, { rangeM: 25, dropM: 0.75 }];
  addHoldMarks(s, table);
  for (const row of table) {
    const y = -holdOverMils(row.dropM, row.rangeM);
    assert.ok(s.primitives.slice(start).some(p => p.a[1] === y && p.b[1] === y));
  }
});

test('enlarging the engraving preserves the projected drop-bar elevation', () => {
  for (const scale of [2, 2.2]) {
    const s = { primitives: [] };
    addHoldMarks(s, [{ rangeM: 100, dropM: 0.15 }], scale);
    close(s.primitives[0].a[1] * scale, -1.5);
    close(s.primitives[0].b[1] * scale, -1.5);
  }
});

test('digit glyphs: widths, alignment and validation', () => {
  const h = 1;
  close(textWidth('8', h), RETICLE_CFG.number.cell, 1e-12);
  close(textWidth('88', h), RETICLE_CFG.number.cell + RETICLE_CFG.number.advance, 1e-12);
  close(textWidth('', h), 0, 0);
  const left = digits('12', 0, 0, { h });
  const right = digits('12', 0, 0, { h, align: 'right' });
  const centre = digits('12', 0, 0, { h, align: 'centre' });
  assert.deepEqual(left.map(p => p.digit), [1, 2]);
  // the last cell's right edge is where the anchor says: '2' ends on the full-height right bar
  const w = textWidth('12', h);
  const maxInk = (prims) => Math.max(...prims.map((p) => Math.max(p.a[0], p.b[0])));
  close(maxInk(right), 0, 1e-9);
  close(maxInk(centre), w / 2, 1e-9);
  close(maxInk(left), w, 1e-9);
  assert.ok(left.every((p) => p.illum === 0 && Number.isFinite(p.w) && p.w > 0));
  assert.throws(() => digits('1a', 0, 0), RangeError);
  assert.throws(() => digits('1', 0, 0, { h: 0 }), RangeError);
});

test('primitive builders validate their input', () => {
  assert.deepEqual(capsule(0, 0, 1, 0, 0.1).a, [0, 0]);
  assert.equal(capsule(0, 0, 1, 0, 0.1, { illum: true }).illum, 1);
  assert.throws(() => capsule(NaN, 0, 1, 0, 0.1), TypeError);
  assert.throws(() => capsule(0, 0, 1, 0, 0), RangeError);
  assert.equal(polyline([0, 0, 1, 0, 1, 1], 0.1).length, 2);
  assert.throws(() => polyline([0, 0, 1], 0.1), TypeError);
  const c = circle(0, 0, 2, 8, 0.1);
  assert.equal(c.length, 8);
  assert.ok(c.every((p) => Math.abs(Math.hypot(p.a[0], p.a[1]) - 2) < 1e-9));
  assert.throws(() => checkSpec({ primitives: [{ a: [0, 0], b: [0, 0], w: NaN }] }), TypeError);
  assert.throws(() => checkSpec({ primitives: [] }), TypeError);
  assert.deepEqual(dot(2, 3, 0.2).a, [2, 3]);
});

test('a lit dot is a solid disc of at least 3 CSS px with no dark ring', async () => {
  const { RETICLE_FRAG } = await import('../src/reticle_shader.js');
  assert.ok(RETICLE_CFG.emitterMinPx >= 1.5);
  const lit = RETICLE_FRAG.slice(RETICLE_FRAG.indexOf('all(equal(vA, vB))'), RETICLE_FRAG.indexOf('} else if (vIllum > 0.5)'));
  assert.match(lit, /a = cov \* vAlpha;/, 'the dot only covers what it draws over');
  assert.ok(!/\brim\b/.test(lit), 'no absorbing ring round the dot');
});
