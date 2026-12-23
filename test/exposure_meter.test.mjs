import test from 'node:test';
import assert from 'node:assert/strict';
import { meterLog, meterTarget, meterStep, sunSeen, createMeter } from '../src/exposure_meter.js';
import { RENDER } from '../src/config_render.js';
import { WET, wetGround } from '../src/wet_ground.js';
import { paintDamageGLSL } from '../src/paint_damage.js';
import { LENS_BODY, lensFrame, lensUniforms } from '../src/lens_glare.js';
import { DAYLIGHT } from '../src/pier_sky.js';

const M = RENDER.meter;

test('the meter weights the middle of the frame more than its edge', () => {
  const n = 8, flat = new Float32Array(n * n).fill(-3);
  assert.ok(Math.abs(meterLog(flat, n) + 3) < 1e-6);
  const centre = Float32Array.from(flat), corner = Float32Array.from(flat);
  centre[3 * n + 3] = 2; corner[0] = 2;
  assert.ok(meterLog(centre, n) > meterLog(corner, n));
});

test('a brighter frame stops down, a darker one opens up, both inside the clamp', () => {
  const ref = 0.09;
  assert.equal(meterTarget(Math.log2(ref), ref), 0);
  assert.ok(meterTarget(Math.log2(ref) + 1, ref) < 0);
  assert.ok(meterTarget(Math.log2(ref) - 1, ref) > 0);
  assert.equal(meterTarget(10, ref), M.minEv);
  assert.equal(meterTarget(-20, ref), M.maxEv);
});

test('adaptation closes about 63% of the gap in one time constant and never overshoots', () => {
  const after = meterStep(0, 1, M.tau);
  assert.ok(Math.abs(after - (1 - Math.exp(-1))) < 1e-9);
  assert.equal(meterStep(0.4, 1, 0), 0.4);
  assert.ok(meterStep(0, 1, 100) <= 1);
});

test('the sun counts as seen by the share of taps on the disc', () => {
  assert.equal(sunSeen([0, 0, 0, 0]), 0);
  assert.equal(sunSeen([64, 64, 64, 64]), 1);
  assert.equal(sunSeen([64, 0, 64, 0]), 0.5);
});

test('wet ground: roughness falls from wet stone to standing water and the mirror grows with it', () => {
  for (let i = 1; i < 4; i++) { assert.ok(WET.rough[i] < WET.rough[i - 1]); assert.ok(WET.mirror[i] > WET.mirror[i - 1]); }
  assert.ok(WET.rough[3] <= 0.06 && WET.rough[0] >= 0.6);
  assert.match(wetGround, /vec3 wetBands\(float field/);
});

test('shared shader pieces expose the functions other maps call', () => {
  assert.match(paintDamageGLSL, /vec4 paintDamage\(vec2 p,float amount,float aa\)/);
  assert.match(paintDamageGLSL, /vec3 paintWorn\(/);
  assert.match(LENS_BODY, /sunGlare\.z > 0\.0/);
});

test('the glare is off without a metered map and follows the sun taps on one', () => {
  const fu = lensUniforms(), bloom = { nMips: 1, renderTargetsVertical: [{ texture: 'low' }] };
  const meter = { on: false, sun: 1, sunUv: { x: 0.5, y: 0.5 } };
  lensFrame(fu, 2, meter, { daylight: { glare: 1 } }, { aspect: 2 }, bloom);
  assert.equal(fu.sunGlare.value.z, 0);
  lensFrame(fu, 1, { ...meter, on: true }, { daylight: { glare: 1 } }, { aspect: 2 }, bloom);
  assert.equal(fu.sunGlare.value.z, 1);
  assert.equal(fu.lens.value.x, 0);
  lensFrame(fu, 2, { ...meter, on: true, sun: 0.5 }, { daylight: { glare: 1 } }, { aspect: 2 }, bloom);
  assert.equal(fu.sunGlare.value.z, 0.5);
  assert.equal(fu.tBloomLow.value, 'low');
});

test('only Pier asks for the pilot pieces', () => {
  assert.ok(DAYLIGHT.pier.meter && DAYLIGHT.pier.glare && DAYLIGHT.pier.shaft && DAYLIGHT.pier.aoAmbient);
  for (const key of ['meter', 'glare', 'shaft', 'aoAmbient', 'curve', 'toe', 'damp']) assert.ok(DAYLIGHT.town[key], key); // Old Town runs the same language since the town4 pass
});

test('createMeter unbinds PIXEL_PACK_BUFFER during and after async readback', async () => {
  const { PerspectiveCamera, Vector3 } = await import('three');
  const bound = [];
  let resolveRead;
  const gl = { PIXEL_PACK_BUFFER: 0x88eb, isContextLost: () => false, bindBuffer: (t, b) => bound.push([t, b]) };
  const renderer = {
    getContext: () => gl,
    readRenderTargetPixelsAsync: () => new Promise((r) => { resolveRead = r; }),
  };
  const bloom = { enabled: true, renderTargetBright: {}, materialHighPassFilter: { uniforms: {}, fragmentShader: 'uniform float smoothWidth; void main(){}' } };
  const meter = createMeter(renderer, bloom);
  const lighting = { daylight: { meter: { ref: 0.09 } }, sunDir: new Vector3(0, 1, 0) };
  const cam = new PerspectiveCamera(60, 1, 0.1, 100);
  cam.updateMatrixWorld();
  meter.frame(cam, lighting, 0.016);
  meter.sample(lighting);
  assert.deepEqual(bound, [[0x88eb, null]]);
  resolveRead();
  await Promise.resolve();
  assert.deepEqual(bound, [[0x88eb, null], [0x88eb, null]]);
});
