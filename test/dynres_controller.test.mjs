// Desktop world-scale controller (src/dynres_controller.js) against a vsync-locked display: a frame
// whose cost is c ms shows as ceil(c / 16.7) refreshes, as Chrome reports it. Requirements from the spec: no
// reaction to single hitches; a real GPU overload steps down within a few seconds; no down / up pairs and about one
// change per 30 s at most once settled; a step that buys nothing (a CPU-limited frame) is undone and not retried soon.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorldScaleController } from '../src/dynres_controller.js';
import { DYNRES } from '../src/config_dynres.js';

const T = 1000 / 60;
const L = DYNRES.levels;
const vsync = (cost) => Math.max(1, Math.ceil(cost / T - 1e-3)) * T;
// A pipelined GPU (as Chrome's): frames finish back to back, each is shown at the first refresh after it is done,
// so a 22 ms frame shows as a mix of 16.7 and 33.3 intervals averaging 22.
function pipeline() {
  let done = 0, shown = 0;
  return (cost) => { done = Math.max(done, shown - T) + cost; const at = Math.max(shown + T, Math.ceil(done / T - 1e-6) * T); const iv = at - shown; shown = at; return iv; };
}

// Play `secs`: cost(scale, i) is the frame's GPU cost (ms); the interval comes from the pipelined model (or
// interval(scale, i) when given). The probe reads the cost every DYNRES.probeEvery s. Returns [{ t, s }] of the changes.
function play(c, { cost, interval, secs, probe = true, t0 = 0 }) {
  const out = [], pipe = pipeline();
  let t = 0, i = 0, nextProbe = DYNRES.probeEvery;
  while (t < secs) {
    const g = cost(c.scale, i);
    const ms = interval ? interval(c.scale, i) : pipe(g);
    i++;
    t += ms / 1000;
    if (probe && t >= nextProbe) { nextProbe = t + DYNRES.probeEvery; c.measure(g); }
    const k = c.feed(ms);
    if (k !== null) out.push({ t: +(t0 + t).toFixed(2), s: k });
  }
  return out;
}
// GPU cost that scales with the world's pixels: fixed + world * s^2
const gpu = (fixed, world) => (s) => fixed + world * s * s;

test('on budget at scale 1: no change in five minutes, noisy or not', () => {
  const c = createWorldScaleController({ targetMs: T });
  assert.deepEqual(play(c, { cost: () => 9, secs: 300 }), []);
  assert.deepEqual(play(c, { cost: (s, i) => (i % 7 ? 12 : 15.5), secs: 120 }), []);
  assert.equal(c.scale, 1);
});

test('single hitches, and a pair of them, never step down', () => {
  const c = createWorldScaleController({ targetMs: T });
  const hitchy = (s, i) => (i % 150 === 0 ? 120 : i % 150 === 1 ? 45 : 10); // a 120 ms and a 45 ms frame every 2.5 s
  assert.deepEqual(play(c, { cost: hitchy, secs: 120 }), []);
  const burst = (s, i) => (i > 300 && i < 330 ? 30 : 10); // half a second of misses
  assert.deepEqual(play(c, { cost: burst, secs: 30 }), []);
});

test('a real GPU overload steps down within a few seconds and settles at a level that holds 60', () => {
  const c = createWorldScaleController({ targetMs: T });
  const f = gpu(6, 16); // 22 ms at 1: every frame misses; 0.78 gives 15.7 ms
  const steps = play(c, { cost: f, secs: 60 });
  assert.ok(steps.length >= 1, 'stepped');
  assert.ok(steps[0].t <= 3, 'first step within 3 s: ' + steps[0].t);
  for (const { s } of steps) assert.ok(L.includes(s));
  for (let i = 1; i < steps.length; i++) assert.ok(steps[i].s < steps[i - 1].s, 'only down while settling: ' + JSON.stringify(steps));
  assert.ok(f(c.scale) <= T, 'holds the frame at ' + c.scale);
  assert.ok(steps.length === 1, 'one change: ' + JSON.stringify(steps)); // may land a level low (the 60% model)
  // then five minutes of the same play: no change at all (the level above would miss again)
  assert.deepEqual(play(c, { cost: f, secs: 300, t0: 60 }), []);
});

test('far over budget: the first step goes straight to the level predicted to fit (here the floor)', () => {
  const c = createWorldScaleController({ targetMs: T });
  const steps = play(c, { cost: gpu(4, 30), secs: 4 });
  assert.equal(steps.length, 1, JSON.stringify(steps));
  assert.equal(steps[0].s, L[L.length - 1], JSON.stringify(steps));
});

test('the floor holds: never below the map floor, the preset step-down takes over there', () => {
  const c = createWorldScaleController({ targetMs: T });
  c.setFloor(0.85);
  play(c, { cost: gpu(10, 30), secs: 60 });
  assert.equal(c.scale, 0.85);
});

test('headroom comes back (a quieter scene): one step up per 30 s at most, each one measured', () => {
  const c = createWorldScaleController({ targetMs: T });
  play(c, { cost: gpu(6, 16), secs: 30 });
  const low = c.scale;
  assert.ok(low < 1);
  const steps = play(c, { cost: gpu(3, 6), secs: 240, t0: 30 }); // now 9 ms at native
  assert.ok(steps.length >= 1, 'climbs back');
  assert.equal(c.scale, 1);
  for (let i = 0; i < steps.length; i++) {
    assert.ok(steps[i].s > (i ? steps[i - 1].s : low), 'only up');
    if (i) assert.ok(steps[i].t - steps[i - 1].t >= DYNRES.upDwell, 'spaced by the dwell: ' + JSON.stringify(steps));
  }
});

test('marginal GPU (the level above would just miss): no hunting in ten minutes', () => {
  const c = createWorldScaleController({ targetMs: T });
  const f = gpu(4, 13.5); // 17.5 ms at 1 (misses), 15.4 at 0.92 (holds), predicted 0.92 -> 1 is over costUnder
  const steps = play(c, { cost: f, secs: 600 });
  assert.equal(steps.length, 1, 'one step down, then nothing: ' + JSON.stringify(steps));
});

test('a step up that fails is not retried for longer each time', () => {
  // the probe under-reads (a cost 30% below the truth): it allows a step up that then misses
  const c = createWorldScaleController({ targetMs: T });
  const f = gpu(4, 13.5);
  const steps = [];
  let t = 0;
  for (let k = 0; k < 12; k++) {
    const s = play(c, { cost: (sc, i) => f(sc, i), interval: (sc) => vsync(f(sc)), secs: 60, t0: t, probe: false });
    // feed the under-reading probe by hand
    steps.push(...s);
    for (let j = 0; j < 5; j++) c.measure(f(c.scale) * 0.7);
    t += 60;
  }
  const ups = steps.filter((x, i) => i && x.s > steps[i - 1].s);
  assert.ok(ups.length <= 4, 'few failed step ups in 12 minutes: ' + JSON.stringify(steps));
  for (let i = 2; i < ups.length; i++) assert.ok(ups[i].t - ups[i - 1].t > ups[i - 1].t - ups[i - 2].t, 'spacing grows: ' + JSON.stringify(ups));
});

test('a CPU-limited frame: a step that buys nothing is undone and not retried soon', () => {
  const c = createWorldScaleController({ targetMs: T });
  // 24 ms interval whatever the scale; the probe gives no reading (a browser without the timer)
  const steps = play(c, { cost: () => 24, secs: 300, probe: false });
  assert.ok(steps.length >= 2 && steps[1].s === 1, 'stepped and undone: ' + JSON.stringify(steps));
  assert.ok(steps.length <= 6, 'retried rarely: ' + JSON.stringify(steps));
  for (let i = 2; i < steps.length; i += 2) assert.ok(steps[i].t - steps[i - 1].t >= DYNRES.noGainHold, 'held off: ' + JSON.stringify(steps));
  assert.equal(c.scale, 1);
});

test('a CPU-limited frame with a GPU reading: no step down at all', () => {
  const c = createWorldScaleController({ targetMs: T });
  // the GPU needs 8 ms, the frame takes 24 (main thread)
  const steps = play(c, { cost: () => 8, interval: () => vsync(24), secs: 300 });
  assert.deepEqual(steps, []);
});

test('setFloor lifts a scale below a new floor; reset goes back to full', () => {
  const c = createWorldScaleController({ targetMs: T });
  play(c, { cost: gpu(4, 40), secs: 20 });
  assert.ok(c.scale <= 0.78);
  assert.equal(c.setFloor(0.92), 0.92);
  assert.equal(c.scale, 0.92);
  c.reset(1);
  assert.equal(c.scale, 1);
});

test('a hitch followed by a short catch-up burst (measured on pier) does not step down', () => {
  // acc-n1 pier high: a 100 ms frame (clamped to 50 by the game loop) then seven 33 ms frames, all else 16.7
  const c = createWorldScaleController({ targetMs: T });
  for (let r = 0; r < 40; r++) { // every phase of the burst against the 0.5 s windows
    for (let i = 0; i < 300 + r; i++) { c.feed(T); if (i % 90 === 0) c.measure(16); }
    // the frames after it, as recorded (1 = 16.7, 2 = 33.3)
    for (const k of [3, 2, 1, 2, 1, 1, 2, 1, 1, 1, 2, 1, 1, 1, 1, 1, 2, 1, 1, 1, 1, 1, 2, 1, 1, 1, 1, 1, 1, 2]) assert.equal(c.feed(k === 3 ? 50 : k * T), null, 'burst ' + r);
  }
  for (let i = 0; i < 600; i++) assert.equal(c.feed(T), null);
  assert.equal(c.changes, 0);
});

test('GPU-limited with a large fixed cost and a noisy probe (pier at dpr 2): steps are kept, it settles under budget', () => {
  // measured: about 24 ms of GPU at full scale; a 0.92 step saves under 10%; readings vary about 12%
  const c = createWorldScaleController({ targetMs: T });
  let seed = 7;
  const noise = () => { seed = (seed * 16807) % 2147483647; return 0.88 + 0.24 * (seed / 2147483647); };
  const f = (s) => 9 + 15 * s * s;
  const steps = play(c, { cost: (s) => f(s) * noise(), secs: 120 });
  assert.equal(c.counts.undos, 0, 'no step undone: ' + JSON.stringify(steps));
  assert.ok(f(c.scale) <= T, 'under budget at ' + c.scale + ': ' + JSON.stringify(steps));
  assert.ok(steps.length <= 3 && steps[steps.length - 1].t < 60, 'settled within 60 s, at most 3 steps: ' + JSON.stringify(steps));
});

test('a probe that gives up hands the decision back to the intervals', () => {
  const c = createWorldScaleController({ targetMs: T });
  play(c, { cost: () => 8, interval: () => vsync(8), secs: 5 }); // readings say the GPU is idle
  c.probeLost();
  assert.equal(c.probing, false);
  const steps = play(c, { cost: gpu(6, 16), secs: 10, probe: false });
  assert.ok(steps.length >= 1 && steps[0].s < 1, 'steps on intervals: ' + JSON.stringify(steps));
});

test('the first step from full scale goes two levels (the upscale passes it adds), unless the floor is higher', () => {
  const c = createWorldScaleController({ targetMs: T });
  const steps = play(c, { cost: gpu(4, 13.5), secs: 10 });
  assert.equal(steps[0].s, L[2], JSON.stringify(steps));
  const p = createWorldScaleController({ targetMs: T });
  p.setFloor(0.92); // Peak
  assert.equal(play(p, { cost: gpu(4, 13.5), secs: 10 })[0].s, 0.92);
});

test('hkcentral start (measured 1080p readings: 20-26 ms at 1, 17.5 at 0.85, 15 at 0.78): one step, none undone', () => {
  for (const [a, b] of [[8, 12], [8, 16], [6, 18]]) for (const seed0 of [3, 7, 11, 19, 23]) {
    const c = createWorldScaleController({ targetMs: T });
    let seed = seed0;
    const noise = () => { seed = (seed * 16807) % 2147483647; return 0.88 + 0.24 * (seed / 2147483647); };
    const steps = play(c, { cost: (sc) => (a + b * sc * sc) * noise(), secs: 60 });
    assert.ok(steps.length <= 1, a + '+' + b + ' seed ' + seed0 + ': ' + JSON.stringify(steps));
    assert.equal(c.counts.undos, 0);
  }
});

test('GPU far over (hkcentral at dpr 2: 42 ms at 1, 30 at 0.85): settles at the floor within a few seconds', () => {
  const c = createWorldScaleController({ targetMs: T });
  const steps = play(c, { cost: (sc) => -1 + 43 * sc * sc, secs: 30 });
  assert.equal(c.scale, L[L.length - 1], JSON.stringify(steps));
  assert.ok(steps[steps.length - 1].t < 6, JSON.stringify(steps));
  assert.equal(c.counts.undos, 0);
});

test('a probe that has not read yet holds the first step until its readings come', () => {
  const c = createWorldScaleController({ targetMs: T });
  c.expectProbe();
  assert.deepEqual(play(c, { cost: () => 24, interval: () => vsync(24), secs: 5, probe: false }), []);
  const steps = play(c, { cost: () => 24, interval: () => vsync(24), secs: 5 }); // readings arrive: GPU-limited
  assert.equal(steps.length, 1);
});

// ---- a second lever at the floor, CPU-late frames, a faster way back

test('a level that held before is returned to soon after a burst, without a reading that says so', () => {
  // pier on High: 99% of frames on time at full scale with a GPU reading of 15.5 ms, then a fight
  const c = createWorldScaleController({ targetMs: T });
  assert.deepEqual(play(c, { cost: () => 15.5, secs: 40 }), []);
  assert.deepEqual(c.proven, [1], 'full scale is proven after 40 calm seconds');
  const down = play(c, { cost: (s) => 8 + 12 * s * s, secs: 6, t0: 40 }); // the fight: 20 ms at full scale
  assert.ok(down.length >= 1 && c.scale < 1, 'stepped down in the fight: ' + JSON.stringify(down));
  const low = c.scale;
  // the fight is over; the reading at the lower level (13-14 ms) still predicts over costUnder at the level above
  const back = play(c, { cost: (s) => 6 + 9.5 * s * s, secs: 60, t0: 46 });
  assert.ok(back.length >= 1 && back[0].s > low, 'steps back up: ' + JSON.stringify(back));
  assert.ok(back[0].t - 46 <= DYNRES.upDwellKnown + DYNRES.upCalm + 2, 'within the short dwell: ' + JSON.stringify(back));
  assert.ok(back[0].t - 46 >= DYNRES.upCalm, 'not before the calm stretch');
});

test('a proven step up that fails loses its proof: no pumping between two levels', () => {
  const c = createWorldScaleController({ targetMs: T });
  play(c, { cost: () => 15, secs: 30 });
  // from here on full scale misses (the weather turned): 17.5 ms at 1, 15.4 at 0.92
  const steps = play(c, { cost: gpu(4, 13.5), secs: 600, t0: 30 });
  const ups = steps.filter((x, i) => i && x.s > steps[i - 1].s);
  assert.ok(ups.length <= 1, 'at most one failed return in ten minutes: ' + JSON.stringify(steps));
  assert.ok(c.scale < 1);
});

test('late frames in which the main thread was busy step nothing down, with or without a reading', () => {
  for (const probe of [true, false]) {
    const c = createWorldScaleController({ targetMs: T });
    let t = 0, changes = 0;
    while (t < 120) { // every frame 33 ms, 26 ms of it the page's own work; the GPU reads 12 ms
      if (probe && Math.round(t * 2) !== Math.round((t + 0.0333) * 2)) c.measure(12);
      if (c.feed(2 * T, 26) !== null) changes++;
      t += 0.0333;
    }
    assert.equal(changes, 0, probe ? 'with a reading' : 'without a reading');
    assert.equal(c.takeStuck(), false, 'and it is not reported as stuck');
  }
});

test('stuck: late and GPU-limited at the floor is reported once, then again only after the hold', () => {
  const c = createWorldScaleController({ targetMs: T });
  c.setFloor(0.85);
  const f = gpu(10, 30); // 31.7 ms at the floor: every frame late whatever the level
  let t = 0, first = null, second = null;
  const pipe = pipeline();
  let nextProbe = DYNRES.probeEvery;
  while (t < 60) {
    const g = f(c.scale), ms = pipe(g);
    t += ms / 1000;
    if (t >= nextProbe) { nextProbe = t + DYNRES.probeEvery; c.measure(g); }
    const k = c.feed(ms, 5);
    if (k !== null) continue;
    if (c.takeStuck()) { if (first === null) first = t; else if (second === null) second = t; }
  }
  assert.equal(c.scale, 0.85);
  assert.ok(first !== null && first < 20, 'reported within 20 s of the start: ' + first);
  assert.ok(second !== null && second - first >= DYNRES.stuckHold, 'the second report waits for the hold: ' + first + ' ' + second);
});

test('not stuck: on time at the floor, or late with room left, reports nothing', () => {
  const c = createWorldScaleController({ targetMs: T });
  play(c, { cost: gpu(6, 16), secs: 60 }); // settles at a level that holds
  assert.equal(c.takeStuck(), false);
  const d = createWorldScaleController({ targetMs: T });
  d.setFloor(1); // a map without a world scale (Peak), frames on time
  play(d, { cost: () => 12, secs: 30 });
  assert.equal(d.takeStuck(), false);
  const e = createWorldScaleController({ targetMs: T });
  e.setFloor(1); // ... and the same map late: the only lever is the preset
  play(e, { cost: () => 22, secs: 12 });
  assert.equal(e.takeStuck(), true);
});

// the game's path: every frame reports the main thread's time (4 to 7 ms on High on a desktop GPU)
function playBusy(c, { cost, secs, read = (g) => g, busy = () => 5, t0 = 0 }) {
  const out = [], pipe = pipeline();
  let t = 0, i = 0, nextProbe = DYNRES.probeEvery;
  while (t < secs) {
    const g = cost(c.scale, i), ms = pipe(g);
    i++; t += ms / 1000;
    if (t >= nextProbe) { nextProbe = t + DYNRES.probeEvery; c.measure(read(g)); }
    const k = c.feed(ms, busy(ms, i));
    if (k !== null) out.push({ t: +(t0 + t).toFixed(2), s: k });
  }
  return out;
}

test('a reading that says 14 ms on a GPU that needs 22 no longer forbids the step down', () => {
  // the fence pair's reading on a desktop GPU: about 0.65 of the synced cost, 13 to 19 ms on every map
  const c = createWorldScaleController({ targetMs: T });
  c.expectProbe();
  const f = gpu(6, 16); // 22 ms at 1, 15.7 at 0.78
  const steps = playBusy(c, { cost: f, secs: 60, read: (g) => g * 0.65 });
  assert.ok(steps.length >= 1 && steps[0].t <= 4, 'steps down within 4 s: ' + JSON.stringify(steps));
  assert.ok(f(c.scale) <= T, 'settles where the frame fits: ' + c.scale);
  assert.equal(c.counts.undos, 0, JSON.stringify(steps));
  // the same reading without the busy time (the old rule): no step, the frames stay late
  const o = createWorldScaleController({ targetMs: T });
  o.expectProbe();
  const pipe = pipeline();
  let changes = 0;
  for (let t = 0, i = 0; t < 30;) { const ms = pipe(f(o.scale)); t += ms / 1000; if (i++ % 30 === 0) o.measure(f(o.scale) * 0.65); if (o.feed(ms) !== null) changes++; }
  assert.equal(changes, 0);
});

test('with the busy time: on budget stays put, a CPU-limited match steps nothing, stuck is reported with a low reading', () => {
  const a = createWorldScaleController({ targetMs: T });
  a.expectProbe();
  assert.deepEqual(playBusy(a, { cost: () => 12, secs: 120, read: () => 15 }), []);
  const b = createWorldScaleController({ targetMs: T });
  b.expectProbe();
  let t = 0, n = 0;
  while (t < 120) { if (n++ % 30 === 0) b.measure(14); assert.equal(b.feed(2 * T, 22), null); t += 2 * T / 1000; }
  assert.equal(b.scale, 1);
  assert.equal(b.takeStuck(), false);
  const c = createWorldScaleController({ targetMs: T });
  c.expectProbe(); c.setFloor(0.85);
  let got = false;
  const pipe = pipeline();
  for (let tt = 0, i = 0; tt < 40;) { const g = 10 + 30 * c.scale * c.scale, ms = pipe(g); tt += ms / 1000; if (i++ % 30 === 0) c.measure(14); c.feed(ms, 5); if (c.takeStuck()) got = true; }
  assert.equal(c.scale, 0.85);
  assert.ok(got, 'stuck at the floor is reported although the reading says 14 ms');
});

test('with the busy time an unproven level above is tried after the dwell, whatever the reading says', () => {
  // a step taken for a passing load (a neighbour on the GPU, the first seconds of a match): the frame fits at full
  // again, the reading still says 15 ms, which predicts 30 ms at full and used to forbid the way back for good
  const c = createWorldScaleController({ targetMs: T });
  c.expectProbe();
  let heavy = true;
  const cost = (sc) => (heavy ? 8 + 16 * sc * sc : 4 + 8 * sc * sc); // 24 ms at full, then 12
  playBusy(c, { cost, secs: 20, read: () => 15 });
  assert.ok(c.scale < 1, 'stepped down under the load: ' + c.scale);
  heavy = false;
  const steps = playBusy(c, { cost, secs: 150, read: () => 15, t0: 20 });
  assert.equal(c.scale, 1, 'back at full: ' + JSON.stringify(steps));
  assert.ok(steps[0].t - 20 >= DYNRES.upCalm, 'not before the dwell: ' + JSON.stringify(steps));
});

test('a tried level that does not hold is tried again only after a longer wait each time', () => {
  const c = createWorldScaleController({ targetMs: T });
  c.expectProbe();
  const f = gpu(6, 16); // 22 ms at 1, 15.7 at 0.78: full never fits
  const steps = playBusy(c, { cost: f, secs: 600, read: (g) => g * 0.65 });
  const ups = steps.filter((s, i) => i > 0 && s.s > steps[i - 1].s);
  assert.ok(ups.length >= 1 && ups.length <= 5, 'tries in ten minutes: ' + JSON.stringify(steps));
  const gaps = ups.map((u, i) => (i ? u.t - ups[i - 1].t : 0)).slice(1);
  for (let i = 1; i < gaps.length; i++) assert.ok(gaps[i] > gaps[i - 1] * 1.5, 'each wait longer: ' + JSON.stringify(gaps));
  assert.ok(f(c.scale) <= T || steps[steps.length - 1].t > 590, 'rests where the frame fits: ' + c.scale);
});
