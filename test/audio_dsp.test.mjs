// Sound recipes (src/audio_dsp.js, src/audio_synth*.js, src/audio_ir.js): deterministic, finite, in range,
// shaped as intended (decaying, filtered, DC-free).
import test from 'node:test';
import assert from 'node:assert/strict';
import { rng, filter, normalize, peak, nwave, envAD, white, grains, sec } from '../src/audio_dsp.js';
import { mechClick, thump, gunBody, crack, whiz, ricochet, impact, IMPACT_MATERIALS } from '../src/audio_synth.js';
import { footstep, gear, bodyFall, casing, stepSurface, STEP_SURFACES } from '../src/audio_synth_steps.js';
import { impulse } from '../src/audio_ir.js';
import { IR, GUNS_AUDIO } from '../src/config_audio.js';

const SR = 24000;
const energy = (x, a, b) => { let s = 0; for (let i = a; i < b; i++) s += x[i] * x[i]; return s; };
const mean = (x) => x.reduce((a, b) => a + b, 0) / x.length;
function sane(x, name) {
  assert.ok(x.length > 0, name + ' empty');
  for (let i = 0; i < x.length; i++) assert.ok(Number.isFinite(x[i]), name + ' NaN at ' + i);
  assert.ok(peak(x) <= 1.0001 && peak(x) > 0.05, name + ' peak ' + peak(x));
}

test('rng is deterministic per seed', () => {
  const a = rng(7), b = rng(7), c = rng(8);
  const sa = [a(), a(), a()], sb = [b(), b(), b()];
  assert.deepEqual(sa, sb);
  assert.notEqual(sa[0], c());
  for (let i = 0; i < 1000; i++) { const v = a(); assert.ok(v >= 0 && v < 1); }
});

test('low-pass removes most of a high tone, keeps a low one', () => {
  const tone = (f) => Float32Array.from({ length: SR }, (_, i) => Math.sin(2 * Math.PI * f * i / SR));
  const hi = filter(tone(8000), 'lp', 500, 0.7, SR), lo = filter(tone(100), 'lp', 500, 0.7, SR);
  assert.ok(energy(hi, SR / 2, SR) < 0.01 * energy(lo, SR / 2, SR));
});

test('normalize, N-wave, envelope', () => {
  assert.ok(Math.abs(peak(normalize(white(1000, rng(1)), 0.5)) - 0.5) < 1e-6);
  const n = nwave(100, SR, 1, 10);
  assert.equal(n[10], 1); assert.ok(n[10 + Math.round(SR / 1000) - 1] < -0.99); assert.equal(n[5], 0);
  const e = envAD(new Float32Array(SR).fill(1), SR, 0.001, 0.05);
  assert.ok(e[SR - 1] < 1e-3 && e[sec(SR, 0.002)] > 0.9);
  assert.ok(peak(grains(SR, SR, rng(2), 20, 0.1)) > 0);
});

test('gun layers for every weapon recipe are sane and decay', () => {
  for (const [k, G] of Object.entries(GUNS_AUDIO)) {
    const m = mechClick(48000, rng(1), G.mech), t = thump(SR, rng(2), G.thump);
    sane(m, k + ' mech'); sane(t, k + ' thump');
    assert.ok(energy(m, 0, m.length / 4) > 4 * energy(m, m.length * 3 / 4, m.length), k + ' mech decays');
    assert.ok(Math.abs(mean(t)) < 0.01, k + ' thump DC');
  }
  const b = gunBody(48000, rng(3), 1); sane(b, 'body');
});

test('cracks are short and bright, whizzes and ricochets sane', () => {
  const c = crack(48000, rng(1), 0.3);
  sane(c, 'crack');
  const first = energy(c, 0, sec(48000, 0.01)), rest = energy(c, sec(48000, 0.01), c.length);
  assert.ok(first > rest, 'crack energy is in the first 10 ms');
  sane(whiz(SR, rng(2)), 'whiz'); sane(ricochet(48000, rng(3)), 'ricochet');
});

test('impacts exist for every material and are DC-free', () => {
  for (const m of IMPACT_MATERIALS) { const x = impact(48000, rng(4), m); sane(x, 'impact ' + m); assert.ok(Math.abs(mean(x)) < 0.01, m + ' DC'); }
  sane(impact(48000, rng(4), 'unknown'), 'impact fallback');
});

test('footsteps for every surface, light and heavy; gear, falls, cases', () => {
  for (const s of STEP_SURFACES) {
    sane(footstep(SR, rng(5), s, false), 'step ' + s);
    sane(footstep(SR, rng(5), s, true), 'land ' + s);
    sane(bodyFall(SR, rng(6), s), 'fall ' + s);
  }
  sane(gear(SR, rng(7)), 'gear');
  const multi = casing(48000, rng(8), 'concrete', 'rifle'), single = casing(48000, rng(8), 'concrete', 'rifle', true);
  sane(multi, 'casing'); sane(single, 'tink');
  assert.ok(single.length < multi.length);
  sane(casing(48000, rng(9), 'gravel', 'shell'), 'shell on gravel');
});

test('step surface mapping', () => {
  assert.equal(stepSurface('dirt', 'sand'), 'sand');
  assert.equal(stepSurface('dirt', 'gravel'), 'gravel');
  assert.equal(stepSurface('dirt', 'dirt'), 'gravel');
  assert.equal(stepSurface('metal', 'steel'), 'metal');
  assert.equal(stepSurface('wood', ''), 'wood');
  assert.equal(stepSurface('', 'water'), 'water');
  assert.equal(stepSurface('flesh', 'flesh'), 'concrete');
});

test('impulse responses: stereo, decaying, different per channel', () => {
  for (const [k, P] of Object.entries(IR)) {
    const [l, r] = impulse(SR, P);
    assert.equal(l.length, sec(SR, P.dur));
    const n = l.length;
    assert.ok(energy(l, 0, n / 5) > 20 * energy(l, n * 4 / 5, n), k + ' decays');
    let diff = 0; for (let i = 0; i < n; i++) diff += Math.abs(l[i] - r[i]);
    assert.ok(diff > 1, k + ' channels differ');
  }
});

test('breaking things: every kind and level is sane; a shattered pane lasts longer than a crack', async () => {
  const { breakSound, BREAK_KINDS } = await import('../src/audio_synth_break.js');
  for (const k of BREAK_KINDS) for (const l of [1, 2]) sane(breakSound(48000, rng(3), k, l), `break ${k} ${l}`);
  assert.ok(breakSound(48000, rng(1), 'glass', 2).length > breakSound(48000, rng(1), 'glass', 1).length);
});
