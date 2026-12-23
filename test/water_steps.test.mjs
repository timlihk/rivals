import { test } from 'node:test';
import assert from 'node:assert/strict';
import { waterDepthClass } from '../src/step_water.js';
import { stepPart, waterPart } from '../src/audio_synth_steps.js';
import { step } from '../src/audio_events.js';
import { slideScrape } from '../src/audio_move.js';
import { FX } from '../src/fx.js';
import { TILE } from '../src/fx_atlas.js';
import { STEP_ACTIONS, STEP_VARIANTS } from '../src/config_steps.js';
import { rng } from '../src/audio_dsp.js';
import { measureStep, powerSpectrum } from '../tools/footstep-metrics.mjs';

const SR = 24000;

function hf1500Share(x, sr = SR) {
  return measureStep(x, sr).hf1500;
}

function specDist(a, b, sr = SR) {
  const A = powerSpectrum(a, sr, 1024).pw, B = powerSpectrum(b, sr, 1024).pw;
  let sa = 0, sb = 0;
  for (let k = 1; k < A.length; k++) { sa += A[k]; sb += B[k]; }
  let d = 0;
  for (let k = 1; k < A.length; k++) d += Math.abs(A[k] / sa - B[k] / sb);
  return d / 2;
}

test('waterDepthClass classifies none, film, ankle, and knee depths', () => {
  assert.equal(waterDepthClass(0), 'none');
  assert.equal(waterDepthClass(-0.1), 'none');
  assert.equal(waterDepthClass(NaN), 'none');
  for (const d of [0.005, 0.02, 0.03, 0.049]) assert.equal(waterDepthClass(d), 'film', `film ${d}`);
  for (const d of [0.05, 0.06, 0.08, 0.15, 0.184, 0.219]) assert.equal(waterDepthClass(d), 'ankle', `ankle ${d}`);
  for (const d of [0.22, 0.29, 0.5, 1.0]) assert.equal(waterDepthClass(d), 'knee', `knee ${d}`);
});

// Real-map waterAt checks run in test/maps.test.mjs via test/helpers/map_suites/water_steps_maps.mjs.

test('water splash synthesis distinguishes depths, actions, variants, and positional playback', () => {
  const dryConc = stepPart(SR, rng(11), 'concrete', 'heel', 0);
  const filmSplash = waterPart(SR, rng(11), 'film', 'heel', 0);
  const ankleHeel = waterPart(SR, rng(11), 'ankle', 'heel', 0);
  const kneeHeel = waterPart(SR, rng(11), 'knee', 'heel', 0);

  // Ankle water has clearly more >= 1.5 kHz energy than dry concrete
  assert.ok(hf1500Share(ankleHeel) > hf1500Share(dryConc) + 0.12, `ankle hf1500 ${hf1500Share(ankleHeel)} vs dry ${hf1500Share(dryConc)}`);
  assert.ok(hf1500Share(filmSplash) > 0.35, `film hf1500 ${hf1500Share(filmSplash)}`);

  // Knee-deep is lower-pitched and longer than ankle-deep
  const mAnkle = measureStep(ankleHeel, SR);
  const mKnee = measureStep(kneeHeel, SR);
  assert.ok(mKnee.centroidHz < mAnkle.centroidHz - 100, `knee centroid ${mKnee.centroidHz} vs ankle ${mAnkle.centroidHz}`);
  assert.ok(mKnee.t20Ms > mAnkle.t20Ms + 40, `knee t20 ${mKnee.t20Ms} vs ankle ${mAnkle.t20Ms}`);

  // Consecutive variants differ
  let prev = null;
  for (let i = 0; i < STEP_VARIANTS.length; i++) {
    const x = waterPart(SR, rng(23 + i * 17), 'ankle', 'heel', i);
    if (prev) assert.ok(specDist(prev, x) > 0.08, `water variant ${i} spectrum distance too small`);
    prev = x;
  }

  // Crouch < walk < sprint < land gain hierarchy
  assert.ok(STEP_ACTIONS.crouch.gain < STEP_ACTIONS.walk.gain);
  assert.ok(STEP_ACTIONS.walk.gain < STEP_ACTIONS.sprint.gain);
  assert.ok(STEP_ACTIONS.sprint.gain < STEP_ACTIONS.land.gain);

  // Positional foe water step routes through world.place + sys.steps
  const calls = [];
  let placed = 0;
  let s = 7;
  const sys = {
    live: () => true,
    rnd: () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; },
    ctx: { currentTime: 0 }, wet: 0, snow: 0, steps: { bus: 'steps' },
    world: { map: { ground: 'concrete', outdoor: 'open' }, indoor: 0, place: () => { placed++; } },
    voices: { hrtf: false, open: (o) => ({ o }), layer: (v, buf, gain, rate, delay) => calls.push({ v, buf, gain, rate, delay }) },
    bank: {
      step: (surf, part, i) => ({ surf, part, i }),
      water: (dk, part, i) => ({ surf: 'water:' + dk, part, i }),
      gear: (i) => ({ part: 'gear', i }),
    },
  };
  step(sys, { x: 4, y: 0, z: 3 }, 'walk', 'concrete', 'concrete', 'foe', 1, 0, { waterKind: 'knee', waterDepth: 0.3 });
  assert.equal(placed, 1);
  assert.ok(calls.some((c) => c.v.o.bus === sys.steps && c.buf.surf === 'water:knee'));

  // Water slide creates audio without falling back to dry hard scrape
  const nodes = [];
  const fakeParam = () => ({ value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {}, linearRampToValueAtTime() {}, setTargetAtTime() {}, cancelScheduledValues() {} });
  const fakeAudio = {
    ctx: {
      state: 'running', currentTime: 0,
      createBufferSource: () => ({ buffer: null, loop: false, connect() {}, start() {}, stop() {}, onended: null }),
      createBiquadFilter: () => { const f = { type: '', Q: { value: 0 }, frequency: fakeParam(), connect() {} }; nodes.push(f); return f; },
      createGain: () => ({ gain: fakeParam(), connect() {} }),
    },
    noiseBuf: {},
    _out: () => null,
    noise: (o) => nodes.push({ noise: o }),
    tone: (o) => nodes.push({ tone: o }),
  };
  const h = slideScrape(fakeAudio, 'water', 0.6, 0, 0);
  assert.ok(h && typeof h.stop === 'function');
  assert.ok(nodes.some((n) => n.noise && n.noise.f0 >= 1200), 'water slide has high splash noise');
});

test('FX.footSplash emits ripple and drops only on ankle/knee and desktop quality', () => {
  const spawned = [];
  const fakeFx = { quality: 'high', particles: { spawn: (o) => spawned.push({ tile: o.tile, vy: o.vel.y }) } };
  FX.prototype.footSplash.call(fakeFx, 1, 0.2, 2, 'film', 'walk');
  assert.equal(spawned.length, 0, 'film depth spawns no ripple');
  fakeFx.quality = 'tablet';
  FX.prototype.footSplash.call(fakeFx, 1, 0.2, 2, 'ankle', 'walk');
  assert.equal(spawned.length, 0, 'tablet tier skips footSplash');
  fakeFx.quality = 'low';
  FX.prototype.footSplash.call(fakeFx, 1, 0.2, 2, 'knee', 'land');
  assert.equal(spawned.length, 0, 'low tier skips footSplash');
  fakeFx.quality = 'medium';
  FX.prototype.footSplash.call(fakeFx, 1, 0.2, 2, 'ankle', 'walk');
  assert.equal(spawned[0].tile, TILE.ripple);
  assert.equal(spawned.filter((s) => s.tile === TILE.drop).length, 4);
  spawned.length = 0;
  FX.prototype.footSplash.call(fakeFx, 1, 0.3, 2, 'knee', 'land');
  assert.equal(spawned.filter((s) => s.tile === TILE.ripple).length, 1);
  assert.equal(spawned.filter((s) => s.tile === TILE.drop).length, 9);
});
