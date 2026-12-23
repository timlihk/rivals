// Weather round 2: night lights (lamp heads found from the lamp material, nearest-N selection, viewmodel
// mute), per-material wetness and the readability settings in WEATHER.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { WEATHER } from '../src/config.js';
import { PRESETS } from '../src/weather_presets.js';
import { findLamps, NightLights } from '../src/weather_lights.js';
import { WX_UNIFORMS, WX_MAX_LAMPS, setWetClass, weatherShader } from '../src/weather_surface.js';

const lampMat = new THREE.MeshStandardMaterial();
const lampBox = (x, y, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.1, 0.25), lampMat); m.position.set(x, y, z); return m; };
const scene = (...meshes) => { const g = new THREE.Group(); meshes.forEach((m) => g.add(m)); return g; };

test('lamp heads: separate posts stay apart, a mast bar of four heads is one lamp', () => {
  const root = scene(lampBox(0, 6, 0), lampBox(20, 6, 0),
    lampBox(-40, 11, 10), lampBox(-39.47, 11, 10), lampBox(-40.53, 11, 10), lampBox(-38.9, 11, 10),
    new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial())); // other material: ignored
  const L = findLamps(root, lampMat);
  assert.equal(L.length, 3);
  const mast = L.find((l) => l.x < -30);
  assert.ok(Math.abs(mast.y - 11) < 0.2 && Math.abs(mast.x + 39.7) < 0.5, JSON.stringify(mast));
});

test('night lights: low (vehicle) lamps dropped, nearest lamps fill the slots, the viewmodel is muted', () => {
  const heads = [];
  for (let i = 0; i < 20; i++) heads.push(lampBox(i * 10, 6, 0));
  const root = scene(...heads, lampBox(5, 0.7, 3)); // a headlight
  const nl = new NightLights();
  nl.onMap(root, lampMat, () => 0);
  assert.equal(nl.lamps.length, 20);
  assert.ok(nl.lamps.every((l) => l.r >= 8 && l.r <= 20));
  const p = PRESETS.night, q = WEATHER.quality.high;
  nl.update(0.016, { x: 101, y: 1.6, z: 0 }, p, q);
  const n = Math.min(WX_MAX_LAMPS, Math.round(WEATHER.nightLamps * q));
  assert.equal(WX_UNIFORMS.wxLampN.value, n);
  const xs = WX_UNIFORMS.wxLamp.value.slice(0, n).map((v) => v.x).sort((a, b) => a - b);
  assert.ok(xs.every((x) => Math.abs(x - 101) <= 60), xs.join());
  assert.ok(WX_UNIFORMS.wxFillCol.value.r > 0 && WX_UNIFORMS.wxSolAmb.value.r > 0);
  nl.mute(true);
  assert.equal(WX_UNIFORMS.wxLampN.value, 0);
  assert.equal(WX_UNIFORMS.wxFillCol.value.r + WX_UNIFORMS.wxSolAmb.value.r + WX_UNIFORMS.wxRimCol.value.r, 0);
  nl.mute(false);
  assert.equal(WX_UNIFORMS.wxLampN.value, n);
  assert.ok(WX_UNIFORMS.wxFillCol.value.r > 0);
  nl.update(1, { x: 0, y: 1.6, z: 0 }, PRESETS.clear, q); // no night block: everything off
  assert.equal(WX_UNIFORMS.wxLampN.value, 0);
  assert.equal(WX_UNIFORMS.wxFillCol.value.r + WX_UNIFORMS.wxSolAmb.value.r, 0);
});

test('per-material wetness: planks go damp without puddles; the hook reads the material value', () => {
  const planks = new THREE.MeshStandardMaterial(), soldier = new THREE.MeshStandardMaterial();
  setWetClass(planks, 0.55, 0);
  const sh = (mat, key) => {
    const s = { uniforms: {}, fragmentShader: '#include <common>\n#include <roughnessmap_fragment>\n#include <emissivemap_fragment>' };
    weatherShader(s, key, mat);
    return s;
  };
  const a = sh(planks, 'pbr');
  assert.equal(a.uniforms.wxK.value.x, 0.55);
  assert.equal(a.uniforms.wxK.value.y, 0);
  assert.equal(a.uniforms.wxK.value.z, 0);
  assert.ok(a.fragmentShader.includes('wxPool') && a.fragmentShader.includes('wxK.y'));
  const s = sh(soldier, 'soldier-skinned');
  assert.equal(s.uniforms.wxK.value.z, 1, 'soldier gets the rim / minimum ambient');
  setWetClass(planks, 0.3, 0.1); // live: the compiled shader sees the change
  assert.equal(a.uniforms.wxK.value.x, 0.3);
  for (const [k, w, p] of WEATHER.wetClass) assert.ok(typeof k === 'string' && w >= 0 && w <= 1 && p >= 0 && p <= 1, k);
});

test('readability settings: night has its lights, interiors adapt in rain / storm, pool is valid', () => {
  assert.ok(WEATHER.lumFloor > 0 && WEATHER.lumFloor < 50);
  for (const k of WEATHER.randomPool) assert.ok(PRESETS[k] && WEATHER.choices.includes(k), k);
  assert.ok(!WEATHER.randomPool.includes('random'));
  const n = PRESETS.night.night;
  for (const c of ['lamp', 'fill', 'rim', 'solAmb']) assert.equal(n[c].length, 3, c);
  assert.ok(n.fillR > 5 && n.fillR <= 25);
  for (const k of ['rain', 'storm']) assert.ok(PRESETS[k].indoor.exp > 0 && PRESETS[k].indoor.amb > 0, k);
});
