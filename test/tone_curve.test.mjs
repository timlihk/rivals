import test from 'node:test';
import assert from 'node:assert/strict';
import { filmic, hueDeg, lum, keepHue, sigmoid, mapContrast, shadowStops, FILMIC_GLSL } from '../src/tone_curve.js';
import { TONE } from '../src/config_camera.js';

const grey = (v, p) => lum(filmic([v, v, v], p));
const oetf = (v) => (v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055);

test('tone: monotonic over 20 stops and bounded to [0, 1]', () => {
  for (const contrast of [1, TONE.contrast, 1.6]) {
    let last = -1;
    for (let ev = -14; ev <= 6; ev += 0.05) {
      const y = grey(0.18 * 2 ** ev, { contrast });
      assert.ok(y >= last - 1e-9, `contrast ${contrast} at ${ev} EV`);
      assert.ok(y >= 0 && y <= 1);
      last = y;
    }
  }
  let s = -1;
  for (let x = 0; x <= 1; x += 0.001) { const v = sigmoid(x); assert.ok(v >= s - 1e-9); s = v; }
});

test('tone: mid-grey is anchored (about half the display range) whatever the contrast', () => {
  const ref = oetf(grey(0.18, { contrast: 1 }));
  assert.ok(Math.abs(ref - 0.5) < 0.02, 'AgX puts mid-grey at about 50% display');
  for (const contrast of [0.9, 1.2, 1.4, 1.7]) assert.ok(Math.abs(oetf(grey(0.18, { contrast })) - ref) < 1e-3);
  assert.ok(grey(0.18 / 16, { contrast: 1.4 }) < grey(0.18 / 16, { contrast: 1 }), 'more contrast: deeper shadows');
  assert.ok(grey(0.18 * 4, { contrast: 1.4 }) > grey(0.18 * 4, { contrast: 1 }), 'more contrast: brighter highlights');
});

test('tone: black stays black, very bright goes to white', () => {
  assert.ok(grey(0) < 1e-3);
  assert.ok(oetf(grey(0.18 * 2 ** 6)) > 0.97);
  const flash = filmic([400, 160, 40]);
  assert.ok(Math.min(...flash) > 0.9, 'a muzzle-flash core desaturates to white');
});

test('tone: saturated lights keep their hue while they brighten (no skew to yellow)', () => {
  for (const col of [[1, 0.45, 0.1], [1, 0.1, 0.05], [0.1, 0.3, 1], [0.2, 1, 0.2], [1, 0.8, 0.3]]) {
    const h0 = hueDeg(col);
    for (const k of [0.1, 0.5, 1, 2, 4]) {
      const out = filmic(col.map((v) => v * k));
      const d = Math.abs(((hueDeg(out) - h0 + 540) % 360) - 180);
      assert.ok(d < 4, `${col} x${k}: hue moved ${d.toFixed(1)} deg`);
    }
  }
  const plain = filmic([4, 1.8, 0.4], { hueKeep: 0 });
  assert.ok(Math.abs(hueDeg(plain) - hueDeg([1, 0.45, 0.1])) > 4, 'plain AgX does skew: the restore is doing the work');
  assert.deepEqual(keepHue([1, 1, 1], [0.5, 0.4, 0.3], 1), [0.5, 0.4, 0.3], 'a grey input leaves the output alone');
});

test('tone: map contrast follows film.curve round the reference; GLSL carries the constants', () => {
  assert.equal(mapContrast(TONE.curveRef), TONE.contrast);
  assert.ok(mapContrast(0.3) > mapContrast(0.24));
  assert.ok(mapContrast(-5) >= 0.8);
  assert.match(FILMIC_GLSL, /vec3 filmicCurve\(vec3 src, float contrast, float sat, float hueK\)/);
  assert.ok(FILMIC_GLSL.includes(TONE.minEv.toFixed(7)));
});

test('tone: the contrast eases off in the shadows, so open shade is not pressed to black', () => {
  const NONE = { from: 99, width: 1, slope: 1 }, to8 = (v) => Math.round(oetf(v) * 255);
  for (const contrast of [1.45, 1.57]) { // the maps stand between these (mapContrast of their curves and photo trims)
    // mid-tones and highlights are the map's contrast, untouched
    for (const ev of [-1, -0.5, 0, 1, 2, 4]) assert.ok(Math.abs(grey(0.18 * 2 ** ev, { contrast }) - grey(0.18 * 2 ** ev, { contrast, toe: NONE })) < 1e-6, `${contrast} at ${ev}`);
    // shade on a dark surface, 3.5 stops under mid-grey: black without the foot (6/255 at 1.45), readable with it
    assert.ok(to8(grey(0.18 * 2 ** -3.5, { contrast, toe: NONE })) < 8);
    assert.ok(to8(grey(0.18 * 2 ** -3.5, { contrast })) >= 12, `contrast ${contrast}`);
    assert.ok(grey(0.18 * 2 ** -3.5, { contrast }) > 2 * grey(0.18 * 2 ** -3.5, { contrast, toe: NONE }), 'at least twice the light on screen');
    // still deeper than the plain curve: the look keeps its punch
    assert.ok(grey(0.18 * 2 ** -3.5, { contrast }) < grey(0.18 * 2 ** -3.5, { contrast: 1 }));
    let last = -Infinity;
    for (let d = -4; d <= 12; d += 0.05) { const g = shadowStops(d, contrast); assert.ok(g > last); last = g; }
  }
  assert.equal(shadowStops(5, 0.7), 5 * 0.7, 'a contrast under the foot slope is left alone');
  assert.equal(shadowStops(TONE.toe.from, 1.5), TONE.toe.from * 1.5);
  assert.ok(FILMIC_GLSL.includes(TONE.toe.slope.toFixed(7)) && FILMIC_GLSL.includes(TONE.toe.width.toFixed(7)));
});
