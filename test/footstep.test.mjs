// Footsteps: cadence from distance at the stride for the speed, in step with the view bob; no step in the
// air, standing, blocked or sliding; the variant picker; each surface's step shape (heel / toe pair,
// spectral centroid, decay, low-band share); the own step's level against the own rifle shot.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { simulate } from '../tools/footstep-seq.mjs';
import { measureStep } from '../tools/footstep-metrics.mjs';
import { createGait, gaitMove, gaitRest, gaitLand, strideFor } from '../src/step_cadence.js';
import { stepPart, stepSurface, STEP_SURFACES } from '../src/audio_synth_steps.js';
import { step } from '../src/audio_events.js';
import { rng, mix, sec } from '../src/audio_dsp.js';
import { STEP_ACTIONS, STEP_BANK, STRIDE } from '../src/config_steps.js';
import { MIX, STEPS, GUNS_AUDIO } from '../src/config_audio.js';
import { PLAYER } from '../src/config.js';

const steady = (speed, o = {}) => simulate([{ until: 12, speed, ...o }]);
const cadence = (r, from = 2) => { const t = r.steps.filter((s) => s.t >= from).map((s) => s.t); return (t.length - 1) / (t[t.length - 1] - t[0]); };

test('cadence follows speed: crouch-walk, ADS walk, walk, sprint', () => {
  const c = {
    crouch: cadence(steady(PLAYER.crouch, { crouch: true })), ads: cadence(steady(3)),
    walk: cadence(steady(PLAYER.walk)), sprint: cadence(steady(PLAYER.sprint, { sprint: true })),
  };
  assert.ok(c.crouch > 1.6 && c.crouch < 2.0, 'crouch ' + c.crouch);
  assert.ok(c.walk > 2.2 && c.walk < 2.6, 'walk ' + c.walk);
  assert.ok(c.sprint > 2.8 && c.sprint < 3.3, 'sprint ' + c.sprint);
  assert.ok(c.crouch < c.ads && c.ads < c.walk && c.walk < c.sprint, JSON.stringify(c));
  // stride grows with speed, inside its limits
  for (let v = 0; v < 10; v += 0.5) {
    assert.ok(strideFor(v + 0.5) >= strideFor(v) - 1e-9);
    assert.ok(strideFor(v) >= STRIDE.min && strideFor(v) <= STRIDE.max);
  }
});

test('the view bob dips at every footfall and the feet alternate', () => {
  for (const [speed, o] of [[PLAYER.walk, {}], [PLAYER.sprint, { sprint: true }], [PLAYER.crouch, { crouch: true }]]) {
    const r = steady(speed, o), late = r.steps.filter((s) => s.t > 1.5);
    const amt = Math.min(1.25, speed / PLAYER.walk);
    for (const s of late) assert.ok(s.bobY < -0.9 * amt, `bob ${s.bobY.toFixed(2)} at a step (speed ${speed})`);
    for (let i = 1; i < late.length; i++) assert.notEqual(late[i].foot, late[i - 1].foot);
  }
});

test('no step standing, blocked by a wall, in the air or sliding; none right after a landing', () => {
  assert.equal(steady(0).steps.length, 0, 'standing');
  assert.equal(steady(PLAYER.walk, { blocked: true }).steps.length, 0, 'pushing into a wall');
  assert.equal(steady(PLAYER.walk, { air: true }).steps.length, 0, 'airborne');
  const r = simulate([{ until: 2, speed: PLAYER.walk }, { until: 2.6, speed: PLAYER.walk, air: true }, { until: 4, speed: PLAYER.walk, land: 6 }]);
  assert.equal(r.steps.filter((s) => s.t > 2.02 && s.t < 2.6 && s.action !== 'land').length, 0, 'no step in the jump');
  const land = r.steps.find((s) => s.action === 'land');
  assert.ok(land, 'the landing');
  const next = r.steps.find((s) => s.t > land.t && s.action !== 'land');
  assert.ok(next.t - land.t > 0.3, 'first step after landing ' + (next.t - land.t).toFixed(3));
  // sliding: the gait rests
  const g = createGait();
  gaitRest(g, 1);
  assert.equal(g.phase, 0);
  // moving off from rest: the first step comes within half a second at walking speed
  const start = steady(PLAYER.walk);
  assert.ok(start.steps[0].t < 0.5, 'first step ' + start.steps[0].t);
  // a landing too soft to be heard does not reset the stride
  const h = createGait();
  gaitMove(h, 1, PLAYER.walk);
  const p = h.phase;
  gaitLand(h, 1);
  assert.equal(h.phase, p);
});

// a fake AudioSys that records which bank variants the step event asks for
function recordingSys() {
  const calls = [];
  let s = 7;
  return {
    calls,
    live: () => true, rnd: () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; },
    ctx: { currentTime: 0 }, wet: 0, steps: null,
    world: { map: { ground: 'gravel', outdoor: 'open' }, indoor: 0, place() {} },
    voices: { hrtf: false, open: (o) => ({ o }), layer: (v, buf, gain, rate, delay) => calls.push({ buf, gain, rate, delay, pan: v.o.pan }) },
    bank: { step: (surf, part, i) => ({ surf, part, i }), gear: (i) => ({ part: 'gear', i }) },
  };
}

test('variant picker never plays the same heel, toe or landing twice in a row; feet pan apart', () => {
  const S = recordingSys();
  for (let k = 0; k < 400; k++) step(S, null, k % 7 === 0 ? 'land' : 'walk', '', '', 'own', 1, k % 2);
  for (const part of ['heel', 'toe', 'land']) {
    const seq = S.calls.filter((c) => c.buf.part === part).map((c) => c.buf.i);
    assert.ok(seq.length > 40, part);
    for (let i = 1; i < seq.length; i++) assert.notEqual(seq[i], seq[i - 1], `${part} repeated at ${i}`);
    assert.equal(new Set(seq).size, STEP_BANK[part], `${part} uses every variant`);
  }
  const toe = S.calls.filter((c) => c.buf.part === 'toe');
  for (const c of toe) assert.ok(c.delay >= STEP_ACTIONS.walk.gap[0] && c.delay <= STEP_ACTIONS.walk.gap[1]);
  const pans = new Set(S.calls.filter((c) => c.buf.part === 'heel').map((c) => Math.sign(c.pan)));
  assert.deepEqual([...pans].sort(), [-1, 1], 'left and right feet');
  // no surface tag: the step uses the world's gravel ground
  assert.ok(S.calls.every((c) => c.buf.part === 'gear' || c.buf.surf === 'gravel'));
  assert.equal(stepSurface('dirt', 'grass'), 'grass');
});

// dry bank buffers composed the way a walk plays them (heel, toe 60 ms later at the walk's toe gain)
const SR = 24000, GAP = 0.06;
function walkStep(surface, v) {
  const h = stepPart(SR, rng(11 + v), surface, 'heel'), t = stepPart(SR, rng(91 + v), surface, 'toe');
  const x = new Float32Array(h.length + sec(SR, GAP));
  mix(x, h, STEP_ACTIONS.walk.heel); mix(x, t, STEP_ACTIONS.walk.toe, sec(SR, GAP));
  return x;
}
// centroid Hz, decay to -20 dB (ms), share of energy under 200 Hz: bands per surface
const BANDS = {
  concrete: { cen: [1100, 2000], t20: [60, 180], low: [0.12, 0.45] },
  gravel: { cen: [1300, 2300], t20: [100, 260], low: [0.1, 0.45] },
  sand: { cen: [850, 1600], t20: [80, 220], low: [0.15, 0.5] },
  grass: { cen: [1500, 2700], t20: [80, 260], low: [0.1, 0.45] },
  wood: { cen: [700, 1400], t20: [60, 200], low: [0.25, 0.6] },
  metal: { cen: [700, 1300], t20: [80, 250], low: [0.03, 0.3] },
  water: { cen: [1400, 2600], t20: [150, 400], low: [0.02, 0.3] },
  rubber: { cen: [300, 800], t20: [60, 200], low: [0.4, 0.85] },
  glass: { cen: [1400, 2400], t20: [60, 180], low: [0.1, 0.45] },
  // Four-seed averages, variant 0, with room so a seed does not sit on the edge.
  asphalt: { cen: [1000, 1600], t20: [70, 150], low: [0.25, 0.55] },
  setts: { cen: [1300, 2000], t20: [70, 160], low: [0.12, 0.4] },
  flags: { cen: [1100, 1900], t20: [70, 170], low: [0.15, 0.45] },
  tile: { cen: [1300, 2100], t20: [70, 160], low: [0.08, 0.35] },
  interior: { cen: [750, 1400], t20: [80, 180], low: [0.25, 0.55] },
  earth: { cen: [550, 1100], t20: [90, 220], low: [0.35, 0.65] },
};

test('every surface: heel and toe transients, centroid, decay and low band inside the set bands', () => {
  assert.deepEqual(Object.keys(BANDS).sort(), [...STEP_SURFACES].sort());
  for (const s of STEP_SURFACES) {
    const B = BANDS[s];
    let cen = 0, t20 = 0, low = 0, pairs = 0;
    for (let v = 0; v < 4; v++) {
      const m = measureStep(walkStep(s, v), SR);
      cen += m.centroidHz / 4; t20 += m.t20Ms / 4; low += m.low200 / 4;
      if (m.onsets.length >= 2 && m.onsets.some((o) => Math.abs(o - m.onsets[0] - GAP * 1000) <= 10)) pairs++;
    }
    assert.ok(pairs >= 3, `${s}: heel / toe pair found in ${pairs} of 4`);
    assert.ok(cen >= B.cen[0] && cen <= B.cen[1], `${s} centroid ${cen.toFixed(0)}`);
    assert.ok(t20 >= B.t20[0] && t20 <= B.t20[1], `${s} T20 ${t20.toFixed(0)} ms`);
    assert.ok(low >= B.low[0] && low <= B.low[1], `${s} under 200 Hz ${low.toFixed(3)}`);
  }
});

// Own steps against the own rifle shot, before the shared compressor: the step's RMS over 100 ms (dry bank
// buffers composed as played, times the action and own gains) against the shot's coherent layer peak sum
// (as test/audio_review.test.mjs). Through the real graph the compressor takes
// ~18 dB off the shot, so these bands correspond to a walk ~10-15 dB under the shot (rms100 / LUFS*).
const LEVEL = { walk: [-44, -36], sprint: [-38, -30], crouch: [-53, -44] }, SPREAD = 4;

test('own steps sit a set distance under the own rifle shot, at a similar level on every surface', () => {
  const shot = 20 * Math.log10((GUNS_AUDIO.ar.body + 1 + 1) * MIX.sfx);
  for (const [a, [lo, hi]] of Object.entries(LEVEL)) {
    const A = STEP_ACTIONS[a], gap = sec(SR, (A.gap[0] + A.gap[1]) / 2), lv = [];
    for (const s of STEP_SURFACES) {
      let r = 0;
      for (let v = 0; v < 4; v++) {
        const h = stepPart(SR, rng(11 + v), s, 'heel'), t = stepPart(SR, rng(91 + v), s, 'toe');
        const x = new Float32Array(h.length + gap);
        mix(x, h, A.heel); mix(x, t, A.toe, gap);
        r += measureStep(x, SR).rms100Db / 4;
      }
      const d = r + 20 * Math.log10(A.gain * STEPS.own * MIX.sfx) - shot;
      assert.ok(d > lo && d < hi, `${a} on ${s}: ${d.toFixed(1)} dB`);
      lv.push(d);
    }
    assert.ok(Math.max(...lv) - Math.min(...lv) < SPREAD, `${a} surfaces spread ${(Math.max(...lv) - Math.min(...lv)).toFixed(1)} dB`);
  }
  assert.ok(STEPS.foe >= 1.1, 'enemy feet are not turned down');
});
