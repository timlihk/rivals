import test from 'node:test';
import assert from 'node:assert/strict';
import { meterLog, meterClip, meterTarget, adaptStep, meterRange, meterConfig, meterWeight } from '../src/exposure_meter.js';
import { EXPOSURE } from '../src/config_camera.js';
import { RENDER } from '../src/config_render.js';

const n = 8, ref = 0.12, L = Math.log2(ref);
const grid = (f) => Float32Array.from({ length: n * n }, (_, i) => f(i % n, Math.floor(i / n)));

test('exposure: a bright sky over a dark doorway in the middle cannot stop the camera down past the clip', () => {
  // top half sky 8 stops over the reference, a dark doorway (2 stops under) in the centre, the rest at the reference
  const scene = grid((x, y) => (y < 4 ? L + 8 : (x >= 3 && x <= 4 && y <= 5 ? L - 2 : L)));
  const raw = meterLog(scene, n), clipped = meterLog(scene, n, RENDER.meter.centre, meterClip(ref));
  assert.ok(raw - L > 2.5, 'unclipped, the sky alone would stop down by stops');
  assert.ok(clipped - L <= EXPOSURE.highClip, 'clipped, the sky pulls by at most highClip');
  assert.ok(meterTarget(clipped, ref) > meterTarget(raw, ref));
});

test('exposure: the centre weighs more than the edge, and the weight is a spot on a floor', () => {
  assert.ok(meterWeight(0, 0) > 1 + EXPOSURE.centre * 0.99);
  assert.ok(meterWeight(0.45, 0.45) < 1.05);
  const centre = grid((x, y) => (x >= 3 && x <= 4 && y >= 3 && y <= 4 ? L - 3 : L));
  const corner = grid((x, y) => (x <= 1 && y <= 1 ? L - 3 : L));
  assert.ok(meterTarget(meterLog(centre, n, RENDER.meter.centre, meterClip(ref)), ref) > meterTarget(meterLog(corner, n, RENDER.meter.centre, meterClip(ref)), ref));
});

test('exposure: adapts faster toward a brighter scene than toward a darker one', () => {
  const dt = 0.1;
  const down = adaptStep(0, -1, dt), up = adaptStep(0, 1, dt);
  assert.ok(Math.abs(down) > Math.abs(up), 'stopping down (light adaptation) is faster');
  assert.ok(EXPOSURE.tauBright < EXPOSURE.tauDark);
  assert.ok(Math.abs(adaptStep(0, 1, EXPOSURE.tauDark) - (1 - Math.exp(-1))) < 1e-9);
  let ev = 0;
  for (let i = 0; i < 600; i++) ev = adaptStep(ev, 1.2, 1 / 60);
  assert.ok(ev <= 1.2 && ev > 1.19, 'converges without overshoot');
});

test('exposure: with the image meter off (the light volume adapts the eye on every tier) it never moves the exposure', () => {
  assert.equal(EXPOSURE.image, false);
  assert.deepEqual(meterRange({ meterRefK: 1 }, { ref: 0.1, range: [-0.5, 0.5] }), [0, 0]);
  assert.equal(Math.abs(meterTarget(L - 10, ref, RENDER.meter, [0, 0])), 0);
});

test('exposure: the clamp is the map look\'s, the night\'s or the default; school and peak get a meter', () => {
  const E = { ...EXPOSURE, image: true };
  assert.deepEqual(meterRange({ meterRefK: 1 }, null, E), [EXPOSURE.minEv, EXPOSURE.maxEv]);
  assert.deepEqual(meterRange({ meterRefK: 1 }, { ref: 0.1, range: [-0.5, 0.5] }, E), [-0.5, 0.5]);
  assert.deepEqual(meterRange({ meterRefK: 0.26 }, { ref: 0.1, range: [-2, 2] }, E), EXPOSURE.night);
  assert.deepEqual(meterRange({ meterRefK: 0.26 }, { ref: 0.1, range: [-2, 0.3] }, E), [EXPOSURE.night[0], 0.3]);
  assert.ok(EXPOSURE.night[0] > EXPOSURE.minEv, 'lamps cannot stop the night down as far as a day');
  assert.equal(meterTarget(L - 10, ref, RENDER.meter, EXPOSURE.night), EXPOSURE.night[1]);
  assert.equal(meterTarget(L + 10, ref, RENDER.meter, EXPOSURE.night), EXPOSURE.night[0]);
  assert.deepEqual(meterConfig({ mapId: 'school' }), EXPOSURE.refs.school);
  assert.ok(meterRange({ meterRefK: 1 }, meterConfig({ mapId: 'school' }), E)[1] < EXPOSURE.maxEv, 'School lifts its shade less');
  assert.deepEqual(meterConfig({ mapId: 'peak' }), { ref: EXPOSURE.refs.peak });
  assert.equal(meterConfig({ mapId: 'nowhere' }), null);
  assert.equal(meterConfig({ daylight: { meter: { ref: 0.09 } }, mapId: 'pier' }).ref, 0.09);
});
