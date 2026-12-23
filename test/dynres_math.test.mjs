// Desktop dynamic resolution, pure parts (src/dynres_math.js): target frame time, world target sizes, levels,
// the URL override and where the world scale applies.
import test from 'node:test';
import assert from 'node:assert/strict';
import { targetFrameMs, worldSize, snapLevel, parseScaleParam, worldScaleAllowed, worldFloor, sharpStops, mapSharpTable, dynResSetting, DYNRES_SETTINGS } from '../src/dynres_math.js';
import { UPSCALE } from '../src/config_dynres.js';
import { DYNRES } from '../src/config_dynres.js';

test('the target is the frame cap, or a slower display interval when one is known', () => {
  assert.ok(Math.abs(targetFrameMs(60) - 16.667) < 0.01);
  assert.ok(Math.abs(targetFrameMs(30) - 33.333) < 0.01, 'battery saver');
  assert.ok(Math.abs(targetFrameMs(60, 8.33) - 16.667) < 0.01, 'a 120 Hz display is still drawn at the 60 cap');
  assert.equal(targetFrameMs(60, 20), 20, 'a 50 Hz display');
  assert.ok(Math.abs(targetFrameMs(60, 1) - 16.667) < 0.01, 'a broken reading is ignored');
  assert.ok(Math.abs(targetFrameMs(0) - 1000) < 1e-9 || targetFrameMs(0) > 0, 'never a division by zero');
});

test('world size: whole pixels, never zero, the chain itself at scale 1', () => {
  assert.deepEqual(worldSize(1920, 1080, 1), [1920, 1080]);
  assert.deepEqual(worldSize(1920, 1080, 0.7), [1344, 756]);
  assert.deepEqual(worldSize(1919.6, 1080.2, 1), [1920, 1080]);
  assert.deepEqual(worldSize(3, 2, 0.1), [1, 1]);
  assert.deepEqual(worldSize(1920, 1080, 1.2), [1920, 1080], 'never above the chain');
  assert.deepEqual(worldSize(1920, 1080, NaN), [1920, 1080]);
});

test('levels are few, descending from 1, and the floor is in the target range', () => {
  const L = DYNRES.levels;
  assert.equal(L[0], 1);
  for (let i = 1; i < L.length; i++) assert.ok(L[i] < L[i - 1] && L[i - 1] - L[i] <= 0.09, 'small steps');
  assert.ok(L[L.length - 1] >= 0.6 - 1e-9 && L[L.length - 1] <= 0.75);
  assert.equal(worldFloor('pier'), DYNRES.floor, 'the shipped automatic floor');
  assert.ok(L.includes(DYNRES.floor));
  assert.equal(worldFloor('pier', { ...DYNRES, floor: undefined }), L[L.length - 1], 'no floor: the last level');
  for (const [map, f] of Object.entries(DYNRES.mapFloor)) { assert.equal(worldFloor(map), f); assert.ok(L.includes(f), map + ' floor is a level'); }
  assert.ok(L.length <= 8, 'a few fixed sizes');
  assert.equal(snapLevel(1), 0);
  assert.equal(snapLevel(0.71), L.indexOf(0.7));
  assert.equal(snapLevel(0.1), L.length - 1);
});

test('the URL override: scale, plain and the sharpen strength', () => {
  assert.deepEqual(parseScaleParam(''), { scale: null, plain: false, rcas: null, denoise: null, kernel: null, edge: null, aa: null, fig: null, mipb: null });
  assert.deepEqual(parseScaleParam('?scale=0.7'), { scale: 0.7, plain: false, rcas: null, denoise: null, kernel: null, edge: null, aa: null, fig: null, mipb: null });
  assert.deepEqual(parseScaleParam('?scale=0.7&up=plain'), { scale: 0.7, plain: true, rcas: null, denoise: null, kernel: null, edge: null, aa: null, fig: null, mipb: null });
  assert.equal(parseScaleParam('?scale=5').scale, 1, 'clamped to 1');
  assert.equal(parseScaleParam('?scale=0.01').scale, 0.3, 'clamped to 0.3');
  assert.equal(parseScaleParam('?scale=abc').scale, null);
  assert.equal(parseScaleParam('?scale=').scale, null);
  assert.equal(parseScaleParam('?rcas=off').rcas, 'off');
  assert.equal(parseScaleParam('?rcas=0.5').rcas, 0.5);
  assert.equal(parseScaleParam('?rcas=-1').rcas, null);
  assert.equal(parseScaleParam('?rcasnz=1').denoise, true);
  assert.equal(parseScaleParam('?rcasnz=0').denoise, false);
  assert.equal(parseScaleParam('?up=cr').kernel, 'cr');
  assert.equal(parseScaleParam('?up=plain').kernel, null);
  assert.deepEqual(parseScaleParam('?rcasedge=0.05,0.2').edge, [0.05, 0.2]);
  assert.equal(parseScaleParam('?rcasedge=0.05').edge, null);
  assert.deepEqual(parseScaleParam('?preaa=0.05,0.125,0.25').aa, [0.05, 0.125, 0.25]);
  assert.equal(parseScaleParam('?mipb=-0.5').mipb, -0.5);
  assert.equal(parseScaleParam('?rcasfig=0').fig, 0);
  assert.equal(parseScaleParam('?rcasfig=off').fig, 'off');
});

test('the world scale runs only on desktop presets in the list, with the setting on', () => {
  assert.equal(worldScaleAllowed({ cls: 'desktop', quality: 'high', setting: 'on' }), true);
  assert.equal(worldScaleAllowed({ cls: 'desktop', quality: 'medium', setting: 'on' }), DYNRES.tiers.includes('medium'));
  assert.equal(worldScaleAllowed({ cls: 'desktop', quality: 'high', setting: 'off' }), false);
  assert.equal(worldScaleAllowed({ cls: 'desktop', quality: 'ultra', setting: 'on' }), false, 'ultra keeps its own governor');
  assert.equal(worldScaleAllowed({ cls: 'tablet', quality: 'tablet', setting: 'on' }), false, 'touch keeps the chain scale');
  assert.equal(worldScaleAllowed({ cls: 'desktop', quality: 'low', setting: 'on' }), false);
});

test('dynamic resolution is off unless chosen: no setting, and 18g\'s saved default \'auto\', are off', () => {
  assert.equal(dynResSetting(undefined), 'off');
  assert.equal(dynResSetting('auto'), 'off', '18g stored auto as everyone\'s default');
  assert.equal(dynResSetting('off'), 'off');
  assert.equal(dynResSetting('on'), 'on');
  assert.deepEqual(DYNRES_SETTINGS, ['off', 'on']);
  assert.equal(worldScaleAllowed({ cls: 'desktop', quality: 'high', setting: 'auto' }), false);
  assert.equal(worldScaleAllowed({ cls: 'desktop', quality: 'high', setting: undefined }), false);
});

test('sharpen strength per level: weaker as the scale nears 1, a stop value for every level below 1', () => {
  const L = DYNRES.levels.slice(1);
  for (const s of L) assert.ok(Number.isFinite(sharpStops(s)), 'level ' + s);
  for (let i = 1; i < L.length; i++) assert.ok(sharpStops(L[i]) <= sharpStops(L[i - 1]), 'lower scale, stronger sharpen');
  assert.equal(sharpStops(0.921), sharpStops(0.92), 'snaps to the nearest level');
  assert.equal(sharpStops(0.5, UPSCALE.byLevel), UPSCALE.byLevel[0.7]);
});

test('a map can override the sharpen strength of a level', () => {
  const cfg = { byLevel: { 0.92: 0.5, 0.7: 0.25 }, byMap: { peak: { 0.92: 0 } } };
  assert.equal(sharpStops(0.92, mapSharpTable('peak', cfg)), 0);
  assert.equal(sharpStops(0.92, mapSharpTable('town', cfg)), 0.5);
  assert.equal(sharpStops(0.7, mapSharpTable('peak', cfg)), 0.25);
  assert.deepEqual(mapSharpTable(null, cfg), cfg.byLevel);
});
