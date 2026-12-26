// The sounds of a map's own surfaces are rendered ahead (src/audio_surfaces.js, SoundBank.planLater):
// a first step on gravel or a body falling on flagstones no longer synthesises its buffer in that frame.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mapStepSurfaces } from '../src/audio_surfaces.js';
import { SoundBank, FX_N } from '../src/audio_bank.js';
import { STEP_BANK } from '../src/config_steps.js';
import { stepSurface } from '../src/audio_synth_steps.js';
import { materialOf } from '../src/impact_material.js';
import { loadMaps } from './helpers/map_harness.mjs';

const box = (surface, extra = {}) => ({ minX: 0, minY: 0, minZ: 0, maxX: 10, maxY: 1, maxZ: 10, surface, ...extra });
const fakeCtx = () => ({ sampleRate: 48000, createBuffer: (c, n, sr) => ({ length: n, sampleRate: sr, copyToChannel() {} }) });
const STEPS_PER_SURFACE = Object.values(STEP_BANK).reduce((a, b) => a + b, 0);

test('surfaces come from the colliders, the most common first', () => {
  const solids = [box('metal'), box('wood'), box('wood'), box('wood'), box('concrete', { foot: 'tile' }), box('metal')];
  assert.deepEqual(mapStepSurfaces(solids, {}), ['wood', 'metal', 'tile']);
  assert.deepEqual(mapStepSurfaces([], {}), []);
  assert.deepEqual(mapStepSurfaces(null, {}), []);
});

test('a collider whose footing depends on the place is sampled', () => {
  const street = box('concrete', { minX: -50, maxX: 50, minZ: -50, maxZ: 50, footAt: (x) => (x < 0 ? 'asphalt' : x > 40 ? 'setts' : '') });
  const got = mapStepSurfaces([street, box('wood')], {});
  assert.ok(got.includes('asphalt') && got.includes('setts') && got.includes('concrete') && got.includes('wood'), got.join(' '));
  assert.ok(got.indexOf('asphalt') < got.indexOf('setts'), 'the larger share first');
});

test('every surface a foot can meet on the real maps is found', async () => {
  const H = await loadMaps();
  let namwai = null;
  for (const key of ['namwai', 'school']) {
    const { physics } = H.build(key);
    const list = mapStepSurfaces(physics.solids, {}), found = new Set(list);
    if (key === 'namwai') namwai = list;
    for (const s of physics.solids) {
      const tag = s.surface || '';
      assert.ok(found.has(stepSurface(tag ? materialOf(tag, s) : '', tag, s.foot || '')), `${key}: ${tag} / ${s.foot || ''}`);
    }
    assert.ok(found.size >= 4, `${key}: ${[...found].join(' ')}`);
  }
  for (const s of ['gravel', 'grass', 'asphalt', 'flags']) assert.ok(namwai.includes(s), `namwai has ${s}`);
});

test('planLater: body falls on the planned surfaces, then steps and falls of the others; the plan goes first', () => {
  const bank = new SoundBank(fakeCtx());
  const made = [];
  bank.get = (key) => { made.push(key); return {}; };
  const planned = ['concrete', 'metal', 'wood'];
  const n = bank.planLater(planned, ['metal', 'gravel', 'concrete', 'grass']);
  assert.equal(n, 2 * FX_N + 2 * (STEPS_PER_SURFACE + FX_N));
  assert.equal(bank.pending(), n);
  bank.queue.push(() => made.push('plan'));
  while (bank.warm(1000));
  assert.equal(made[0], 'plan', 'the plan is rendered before anything later');
  const later = made.slice(1);
  assert.deepEqual(later.slice(0, 2 * FX_N), ['fall:metal:0', 'fall:metal:1', 'fall:metal:2', 'fall:wood:0', 'fall:wood:1', 'fall:wood:2'].slice(0, 2 * FX_N));
  assert.ok(!later.some((k) => k.startsWith('step:concrete') || k.startsWith('step:metal')), 'planned surfaces are not planned twice');
  assert.equal(later.filter((k) => k.startsWith('step:gravel:')).length, STEPS_PER_SURFACE);
  assert.equal(later.filter((k) => k.startsWith('fall:grass:')).length, FX_N);
  assert.ok(later.indexOf('step:gravel:heel:0') < later.indexOf('step:grass:heel:0'), 'in the order given');
  assert.equal(bank.pending(), 0);
});

test('warm renders one overrunning job a call, and a new map replaces the old later list', () => {
  const bank = new SoundBank(fakeCtx());
  let made = 0;
  bank.get = () => { const t = performance.now(); while (performance.now() - t < 3); made++; return {}; };
  bank.planLater(['concrete'], ['gravel']);
  assert.equal(bank.warm(2.5), true);
  assert.equal(made, 1, 'a 3 ms job against a 2.5 ms budget: one a frame');
  const left = bank.pending();
  bank.planLater(['concrete'], []);
  assert.equal(bank.pending(), 0, `the ${left} jobs of the old map are dropped`);
  assert.equal(bank.warm(2.5), false);
});
