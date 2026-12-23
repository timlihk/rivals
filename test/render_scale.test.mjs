// Dynamic resolution (src/render_scale.js): the pixel budget, the step response of the controller, its
// bounds, and that it does not oscillate on noisy or borderline input.
import test from 'node:test';
import assert from 'node:assert/strict';
import { pixelRatioForBudget, createScaleController, createFrameGate } from '../src/render_scale.js';
import { RENDER } from '../src/config_render.js';

const B = RENDER.scale.budgetMs; // 16.67 ms
// feed `secs` seconds of frames; `ms` may be a function of the frame index
const run = (c, ms, secs, each) => {
  const out = [];
  let t = 0, i = 0, guard = 0;
  while (t < secs * 1000 && guard++ < 200000) {
    const m = typeof ms === 'function' ? ms(i++) : ms;
    const k = c.feed(m);
    if (k) out.push(k);
    if (each) each(i);
    t += m;
  }
  return out;
};

test('pixel ratio is capped by the budget, the device ratio and the preset cap', () => {
  // 1366 x 1024 CSS at dpr 2 = 5.6 MP; a 2 MP budget keeps it near 0.6
  const r = pixelRatioForBudget(1366, 1024, 2, 2.0e6, 2);
  assert.ok(Math.abs(r * r * 1366 * 1024 - 2.0e6) < 1e4, 'shaded pixels land on the budget');
  assert.ok(r < 2 && r > 0.5);
  assert.equal(pixelRatioForBudget(1366, 1024, 2, 0, 2), 2, 'no budget: the cap decides');
  assert.equal(pixelRatioForBudget(800, 600, 3, 2.0e6, 2), 2, 'a small screen keeps the cap');
  assert.equal(pixelRatioForBudget(1024, 768, 2, 1.0e6, 1), 1, 'the preset cap wins over the device ratio');
  assert.ok(pixelRatioForBudget(4000, 3000, 2, 1.0e6, 2) > 0.25, 'never degenerate');
});

test('sustained slow frames step the scale down to the floor and stop there', () => {
  const c = createScaleController({ start: 1 });
  const steps = run(c, 33.3, 6); // every frame misses vsync
  assert.ok(steps.length >= 3 && steps.length <= 8, 'a few steps, not one per window: ' + steps.length);
  assert.equal(c.scale, RENDER.scale.min);
  assert.deepEqual(run(c, 33.3, 10), [], 'at the floor nothing changes any more');
  for (const s of steps) assert.ok(s >= RENDER.scale.min && s <= 1);
});

test('a single slow window is not enough when the next ones are fine', () => {
  const c = createScaleController({ start: 1, dropWindows: 2 });
  assert.deepEqual(run(c, 33.3, 0.6), [], 'one bad window only');
  assert.equal(c.scale, 1);
});

test('the scale only goes up with measured headroom, and only after the cool-down', () => {
  const c = createScaleController({ start: 0.8 });
  assert.deepEqual(run(c, B, 6), [], 'on budget without a cost measurement: nothing to prove headroom');
  c.measure(4); // 4 ms of real work per frame: plenty of room
  const up = run(c, B, 12);
  assert.ok(up.length >= 2, 'steps up with headroom: ' + up.length);
  assert.equal(c.scale, RENDER.scale.max);
  assert.deepEqual(run(c, B, 10), [], 'at the ceiling nothing changes');
});

test('a costly measurement steps down even when the intervals look fine', () => {
  const c = createScaleController({ start: 1 });
  c.measure(30); c.measure(30);
  assert.ok(c.scale < 1, 'two costly frames in a row');
  const before = c.scale;
  c.measure(30); c.measure(30); c.measure(30);
  assert.ok(c.scale <= before);
});

test('noise around the budget costs nothing', () => {
  const c = createScaleController({ start: 0.9 });
  const noisy = (i) => (i % 2 ? 19.5 : 14.2); // mean 16.85 ms: inside the band
  c.measure(12); // real cost without headroom: nothing to gain, nothing to lose
  assert.deepEqual(run(c, noisy, 30), []);
  assert.equal(c.scale, 0.9);
});

test('a borderline device settles instead of oscillating', () => {
  // cost right at the step-up threshold: it may go up once, be undone, and then stay put
  const c = createScaleController({ start: 0.8 });
  const borderline = (i) => (i % 3 === 0 ? 21 : 15.5);
  c.measure(9.9);
  let changes = 0;
  for (let k = 0; k < 12; k++) { run(c, borderline, 10, () => { if (k % 2 === 0) c.measure(9.9); }); changes = c.changes; }
  assert.ok(changes <= 4, 'at most a couple of corrections in two minutes, got ' + changes);
  assert.ok(c.scale >= RENDER.scale.min && c.scale <= RENDER.scale.max);
});

test('a step down is not undone straight away, and a failed step up backs off', () => {
  const c = createScaleController({ start: 1 });
  run(c, 33.3, 1.0);
  const low = c.scale;
  assert.ok(low < 1);
  c.measure(4);
  const during = run(c, B, RENDER.scale.coolDown * 0.9);
  assert.ok(during.every((s) => s <= low), 'no step up while cooling down: ' + JSON.stringify(during));
  const after = run(c, B, 30);
  assert.ok(after.some((s) => s > c.scale - 1e-9 && after.indexOf(s) >= 0), 'after the cool-down it tries again');
  assert.ok(c.scale > low, 'and with real headroom it gets back up');
});

test('hitches, pauses and zero-length frames are ignored', () => {
  const c = createScaleController({ start: 1 });
  assert.deepEqual(run(c, 900, 3), [], 'tab switches and hitches');
  assert.deepEqual(run(c, 0, 3), []);
  assert.equal(c.scale, 1);
  c.measure(0); c.measure(5000);
  assert.equal(c.scale, 1);
});

test('the budget follows the frame cap: 30 fps play is not a slow GPU', () => {
  const c = createScaleController({ start: 1, budgetMs: 1000 / RENDER.fps.saver });
  assert.deepEqual(run(c, 33.3, 20), []);
  assert.equal(c.scale, 1);
});

test('frame gate: 60 Hz display draws every frame at the 60 cap and every second frame at 30', () => {
  const count = (gate, dt, n) => { let k = 0; for (let i = 0; i < n; i++) if (gate.due(dt)) k++; return k; };
  assert.equal(count(createFrameGate(RENDER.fps.cap), 1 / 60, 600), 600, 'no frame is dropped at 60 Hz');
  assert.equal(count(createFrameGate(RENDER.fps.saver), 1 / 60, 600), 300, 'the battery saver halves the drawing, not the ticks');
  assert.equal(count(createFrameGate(RENDER.fps.cap), 1 / 120, 600), 300, 'a 120 Hz display is held at 60');
  assert.equal(count(createFrameGate(RENDER.fps.saver), 1 / 120, 600), 150, 'and at 30 in the battery saver');
  assert.equal(count(createFrameGate(RENDER.fps.cap), 1 / 50, 500), 500, 'a 50 Hz display is not starved');
  // a slow machine that cannot reach the cap still draws every frame it gets
  assert.equal(count(createFrameGate(RENDER.fps.cap), 0.05, 100), 100);
  const g = createFrameGate(RENDER.fps.saver);
  g.due(0.01); g.reset();
  assert.equal(g.due(0.01), false, 'reset clears the accumulator');
});

test('reset returns to a given scale and clears the streaks', () => {
  const c = createScaleController({ start: 1 });
  run(c, 33.3, 2);
  c.reset(0.75);
  assert.equal(c.scale, 0.75);
  assert.deepEqual(run(c, B, 1), []);
  c.reset();
  assert.equal(c.scale, RENDER.scale.start);
});
