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

test('a costly measurement steps down when frames are also being missed, without waiting for a slow window', () => {
  const c = createScaleController({ start: 1 });
  const someLate = (i) => (i % 40 === 7 ? 33.3 : B); // one late frame in forty: the window means stay inside the budget
  run(c, someLate, 1.5); c.measure(30);
  assert.equal(c.scale, 1, 'one costly reading is not enough');
  run(c, someLate, 1.5); c.measure(30);
  assert.ok(c.scale < 1, 'two costly readings in a row, with late frames in both periods');
});

test('a costly reading alone does not lower the resolution while every frame is on time', () => {
  // The fence probe (no timer query: iPadOS) can read a frame's cost as 17-25 ms while the display gets a frame
  // every 16.7 ms (measured, headless Chrome with the timer query hidden: the scale fell to the floor in
  // a match without one late frame). The display is the witness: no late frame, no step.
  const c = createScaleController({ start: 1 });
  for (let k = 0; k < 20; k++) { run(c, B, 1.5); c.measure(22); }
  assert.equal(c.scale, 1);
  assert.equal(c.changes, 0);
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

test('frame gate: a steady whole number of refreshes per drawn frame on other displays', () => {
  // the pattern of ticks drawn over n ticks, as the gaps (in ticks) between drawn frames
  const gaps = (cap, hz, n = 600) => { const g = createFrameGate(cap), out = new Set(); let last = -1; for (let i = 0; i < n; i++) if (g.due(1 / hz)) { if (last >= 0) out.add(i - last); last = i; } return [...out]; };
  assert.deepEqual(gaps(RENDER.fps.cap, 75), [1], '75 Hz: every refresh (the fixed 2 ms slack drew every second one, 37.5 a second)');
  assert.deepEqual(gaps(RENDER.fps.cap, 144), [2], '144 Hz: every second refresh, 72 a second (was every third, 48)');
  assert.deepEqual(gaps(RENDER.fps.cap, 120), [2]);
  assert.deepEqual(gaps(RENDER.fps.cap, 90), [2], '90 Hz stays at an even 45');
  assert.deepEqual(gaps(RENDER.fps.cap, 100), [2]);
  assert.deepEqual(gaps(RENDER.fps.cap, 240), [4]);
  assert.deepEqual(gaps(RENDER.fps.cap, 59.94), [1]);
  assert.deepEqual(gaps(RENDER.fps.saver, 60), [2]);
  assert.deepEqual(gaps(RENDER.fps.saver, 120), [4]);
});

test('frame gate: the short interval after a late frame is still drawn on a 60 Hz display', () => {
  const g = createFrameGate(RENDER.fps.cap);
  const drawn = [16.7, 16.7, 22, 11.3, 16.7, 16.6, 27, 6.4, 16.7].map((ms) => g.due(ms / 1000));
  assert.ok(drawn.every(Boolean), JSON.stringify(drawn));
  // on a 120 Hz display jitter does not turn into extra frames: still every second tick
  const h = createFrameGate(RENDER.fps.cap);
  const fast = [8.3, 8.4, 9.5, 7.2, 8.3, 8.3, 10, 6.7].map((ms) => h.due(ms / 1000));
  assert.deepEqual(fast, [false, true, false, true, false, true, false, true]);
  // and a missed tick there (16.7 ms) is drawn at once, with no debt carried into the next
  const k = createFrameGate(RENDER.fps.cap);
  assert.deepEqual([8.3, 8.3, 16.7, 8.3, 8.3].map((ms) => k.due(ms / 1000)), [false, true, true, false, true]);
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

test('slow frames with measured GPU headroom do not lower the resolution', () => {
  // a slow CPU (game logic, a collection, a late compile): the synced cost of a frame stays far under the budget,
  // so fewer pixels would buy nothing and the picture would only get softer
  const c = createScaleController({ start: 1 });
  c.measure(6);
  let t = 0;
  const steps = run(c, (i) => { t += 33.3; if (t >= RENDER.scale.probeEvery * 1000) { t = 0; c.measure(6); } return 33.3; }, 20);
  assert.deepEqual(steps, []);
  assert.equal(c.scale, 1);
  assert.equal(c.changes, 0);
  // one 120 ms hitch in an otherwise smooth run
  assert.deepEqual(run(c, (i) => { if (i % 90 === 0) c.measure(6); return i % 200 === 50 ? 120 : B; }, 20), []);
});

test('the headroom reading has to be fresh, and a cost near the budget still steps down', () => {
  const stale = createScaleController({ start: 1 });
  stale.measure(6);
  assert.deepEqual(run(stale, 33.3, RENDER.scale.costFresh * 0.9), [], 'held while the reading is fresh');
  assert.ok(run(stale, 33.3, 3).length >= 1, 'no newer reading (the probe was lost): the intervals decide again');
  const busy = createScaleController({ start: 1 });
  busy.measure(B * 0.8); // the GPU is not clearly idle
  assert.ok(run(busy, 33.3, 1).length >= 1);
});

test('during the countdown only frames that are late throughout lower the resolution', () => {
  // match set-up runs on the CPU in the countdown: long single frames between frames that are on time
  const strict = (c, ms, secs) => { const out = []; let t = 0, i = 0; while (t < secs * 1000) { const m = ms(i++); const k = c.feed(m, true); if (k) out.push(k); t += m; } return out; };
  const hitchy = (i) => (i % 10 === 3 ? 120 : B);
  const a = createScaleController({ start: 1 });
  assert.deepEqual(strict(a, hitchy, 5), [], 'set-up hitches');
  a.measure(30, true); strict(a, hitchy, 1.5); a.measure(30, true); strict(a, hitchy, 1.5); a.measure(30, true);
  assert.equal(a.scale, 1, 'nor do costly readings step it down there');
  assert.equal(a.cost, 30, 'the reading is kept');
  assert.ok(run(createScaleController({ start: 1 }), hitchy, 5).length >= 1, 'the same frames in play do');
  const b = createScaleController({ start: 1 });
  assert.ok(strict(b, () => 33.3, 3).length >= 2, 'a GPU that misses every refresh is met before the fight starts');
});

// ---- late frames and what limits them
const S = RENDER.scale;

test('a scale that held the frame rate is returned to after a burst, without a cost reading', () => {
  // pier on the tablet preset: on time at full scale, a handful of late frames at 110 s, 0.92 for the rest of the match
  const c = createScaleController({ start: 1 });
  run(c, B, 30, (i) => { if (i % 90 === 0) c.measure(24); }); // the probe over-reads: 24 ms with every frame on time
  assert.equal(c.scale, 1);
  assert.equal(c.proven, 1);
  run(c, (i) => (i % 3 === 0 ? 33.3 : B), 1.2, (i) => { if (i % 30 === 0) c.measure(24); }); // the burst
  const low = c.scale;
  assert.ok(low < 1, 'stepped down in the burst');
  const back = run(c, B, 40, (i) => { if (i % 90 === 0) c.measure(24); });
  assert.equal(c.scale, 1, 'back at full scale: ' + JSON.stringify(back));
  for (let i = 1; i < back.length; i++) assert.ok(back[i] > back[i - 1], 'only up: ' + JSON.stringify(back));
});

test('a return that fails waits twice as long the next time', () => {
  const c = createScaleController({ start: 1 });
  run(c, B, 15);
  // from here on full scale is too much: late frames whenever the scale is 1
  const times = [];
  let t = 0, prev = c.scale;
  for (let i = 0; i < 60 * 480; i++) {
    const ms = c.scale > 0.95 ? 33.3 : B;
    c.feed(ms); t += ms / 1000;
    if (c.scale > 0.95 && prev <= 0.95) times.push(+t.toFixed(1)); // a return to full scale
    prev = c.scale;
  }
  assert.ok(times.length >= 2 && times.length <= 6, 'a few returns in eight minutes: ' + JSON.stringify(times));
  for (let i = 2; i < times.length && times[i] - times[i - 1] < 100; i++) assert.ok(times[i] - times[i - 1] > (times[i - 1] - times[i - 2]) * 1.4, 'spacing grows: ' + JSON.stringify(times));
});

test('late frames the main thread caused do not lower the resolution, reading or not', () => {
  // DevTools CPU x4 on Central: 33 ms frames with 20 ms of them in the page's own update and render
  const c = createScaleController({ start: 1 });
  let t = 0;
  for (let i = 0; i < 30 * 30; i++) { assert.equal(c.feed(33.3, false, 20), null); t += 33.3; }
  assert.equal(c.scale, 1);
  const d = createScaleController({ start: 1 });
  for (let i = 0; i < 30 * 30; i++) { if (i % 45 === 0) d.measure(22); d.feed(33.3, false, 20); } // even with a high reading
  assert.equal(d.scale, 1, 'two costly readings do not count frames the CPU made late');
  const e = createScaleController({ start: 1 });
  for (let i = 0; i < 60; i++) e.feed(33.3, false, 4); // the same intervals with the main thread idle: the GPU's
  assert.ok(e.scale < 1);
});

test('a fresh reading under the budget holds the scale; one at the budget does not', () => {
  const c = createScaleController({ start: 1 });
  let t = 0;
  c.measure(B * 0.62);
  const steps = run(c, () => { t += 33.3; if (t >= S.probeEvery * 1000) { t = 0; c.measure(B * 0.62); } return 33.3; }, 20, null);
  assert.deepEqual(steps, [], 'about 10 ms of GPU, the scale fell to 0.55');
  const d = createScaleController({ start: 1 });
  d.measure(B * 0.95);
  assert.ok(run(d, 33.3, 1).length >= 1);
});
