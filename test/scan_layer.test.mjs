// Scan layers (src/scan_layer.js) of Container Port and Iron Bridge: the shader patch, the copies and the texture
// units of every world material with the scans bound (counter: test/helpers/shader_units.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { hookTree, GI_FLAGS } from '../src/gi_shader.js';
import { MAX_UNITS, SPARE, TIERS, mapGroup, programs } from './helpers/shader_units.mjs';
import { patchLayer, scanCopy, scanLayer, layerKeys } from '../src/scan_layer.js';
import { boxLayer, plateLayer, photoLayer, weathered } from '../src/port_real.js';
import { PORT_REAL_GROUPS, PORT_SURFACES, PORT_PAINT } from '../src/port_real_config.js';
import { BRIDGE_REAL_GROUPS, BRIDGE_SURFACES } from '../src/bridge_real_config.js';
import { BRIDGE_WATER } from '../src/bridge_real_config.js';
import { PORT_WATER } from '../src/port_real_config.js';
import { BANK_WOODS, woodSites, bankWoods } from '../src/bridge_banks.js';
import { waterLayer, waterMaterial } from '../src/water_layer.js';

const FRAG = 'uniform float a;\n#include <common>\nvarying vec3 vWPosAO;\nvoid main() {\n#include <alphamap_fragment>\nfloat metalnessFactor = metalness;\n#include <normal_fragment_begin>\n#include <clearcoat_normal_fragment_begin>\n}';
const VERT = '#include <common>\nvoid main() {\n#include <uv_vertex>\n}';
const shader = () => ({ fragmentShader: FRAG, vertexShader: VERT, uniforms: {} });

test('patchLayer puts the layer after the base colour, the roughness and the normal map, declarations before main', () => {
  const s = shader();
  patchLayer(s, { tag: 't', keys: ['ptyard'], decl: 'float mine=0.;', colour: 'COLOUR;', rough: 'ROUGH;', normal: 'NORMAL;' });
  const f = s.fragmentShader, at = (t) => f.indexOf(t);
  assert.ok(at('float mine=0.;') > at('varying vec3 vWPosAO;') && at('float mine=0.;') < at('void main'));
  assert.ok(at('void main') < at('slFrame();') && at('slFrame();') < at('COLOUR;') && at('COLOUR;') < at('#include <alphamap_fragment>'));
  assert.ok(at('ROUGH;') > at('metalnessFactor = metalness') && at('ROUGH;') < at('#include <normal_fragment_begin>'));
  assert.ok(at('NORMAL;') > at('#include <normal_fragment_begin>') && at('NORMAL;') < at('#include <clearcoat_normal_fragment_begin>'));
  assert.match(f, /pkptyardHex/);
  assert.match(s.vertexShader, /varying vec2 slUV;[\s\S]*slUV=uv;/);
});

test('patchLayer fails loudly when the library shader changed shape', () => {
  const s = shader(); s.fragmentShader = FRAG.replace('#include <alphamap_fragment>', '');
  assert.throws(() => patchLayer(s, { tag: 't' }), /scan_layer/);
  assert.throws(() => patchLayer(shader(), { tag: 't', swap: [['not there', 'x']] }), /swap/);
});

test('a scan copy shares the hook chain and leaves the library material alone', () => {
  const lib = new THREE.MeshStandardMaterial();
  let ran = 0;
  lib.onBeforeCompile = () => { ran += 1; };
  lib.customProgramCacheKey = () => 'lib';
  lib.userData = { aoHooked: true };
  const copy = scanLayer(scanCopy(lib), photoLayer('ptyard', { hex: true }));
  assert.notEqual(copy, lib);
  assert.equal(lib.customProgramCacheKey(), 'lib');
  assert.equal(copy.customProgramCacheKey(), 'lib|scan-ptyard');
  assert.equal(lib.userData.scanLayer, undefined);
  const s = shader(); copy.onBeforeCompile(s, null);
  assert.equal(ran, 1);
  assert.ok(s.uniforms.pkptyard_on, 'the scan is bound');
  assert.equal(scanLayer(copy, photoLayer('ptwall')), copy, 'layered once');
  const bare = new THREE.MeshStandardMaterial(); bare.onBeforeCompile = null;
  assert.equal(scanLayer(bare, photoLayer('ptwall')).onBeforeCompile, null, 'a material without hooks keeps its look');
});

test('every layer reads registered scans only, three samplers at most', () => {
  const known = new Set([...Object.keys(PORT_SURFACES), ...Object.keys(BRIDGE_SURFACES)]);
  const layers = [boxLayer(), plateLayer(), plateLayer({ plate: 'bgsteel', rust: 'bgrust' }), photoLayer('ptyard'), photoLayer('bgbank')];
  for (const l of layers) {
    for (const k of layerKeys(l)) assert.ok(known.has(k), l.tag + ': ' + k);
    const samplers = (l.keys || []).length * 3 + (l.lite || []).length * 2 + (l.tone || []).length;
    assert.ok(samplers <= 3, l.tag + ' reads ' + samplers + ' maps');
  }
  for (const [groups, surfaces] of [[PORT_REAL_GROUPS, PORT_SURFACES], [BRIDGE_REAL_GROUPS, BRIDGE_SURFACES]]) {
    assert.deepEqual(Object.values(groups).flat().sort(), Object.keys(surfaces).sort());
  }
});

test('port paint leans toward slate and stays a colour', () => {
  const red = weathered([0.5, 0.05, 0.04]);
  assert.ok(red[0] < 0.5 && red[1] > 0.05 * PORT_PAINT.gain && red[0] > red[1]);
  assert.deepEqual(weathered([0.5, 0.05, 0.04]), red);
});

test('bank woods: the same trees for everyone, none by the road or the river', () => {
  const clump = (x, z) => 0.5 + 0.5 * Math.sin(x * 0.05) * Math.cos(z * 0.05);
  const a = woodSites(1, clump), b = woodSites(1, clump), w = woodSites(-1, clump);
  assert.deepEqual(a, b);
  assert.ok(a.length > 200 && w.length > 200, 'woods: ' + a.length + ' / ' + w.length);
  for (const [x, z] of [...a, ...w]) {
    assert.ok(Math.abs(x) >= BANK_WOODS.near - BANK_WOODS.cell, 'clear of the river and the bridge');
    assert.ok(Math.abs(z) >= BANK_WOODS.road, 'clear of the approach road');
  }
  assert.ok(w.every(([x]) => x < 0) && a.every(([x]) => x > 0));
});

for (const map of ['port', 'bridge']) {
  const group = mapGroup(map);
  for (const [tierName, tier] of Object.entries(TIERS)) {
    test(`${map} ${tierName}: every world material fits the texture units with its scans, one spare`, () => {
      GI_FLAGS.ultra = tier.ultra;
      try {
        hookTree(group);
        const list = programs(group, tier);
        const report = (p) => `${p.name} ${p.units}: ${p.used.map((u) => u.name).join(', ')}`;
        assert.ok(list.some((p) => p.used.some((u) => /^pk(pt|bg)/.test(u.name))), 'the counter sees the scans');
        assert.deepEqual(list.filter((p) => p.units > MAX_UNITS - SPARE).map(report), [], `over ${MAX_UNITS - SPARE} units`);
      } finally { GI_FLAGS.ultra = false; }
    });
  }
}

const text = (l) => [l.decl, l.colour, l.rough, l.normal, l.light].filter(Boolean).join('\n');

test('patchLayer puts a light stage after the material is set up', () => {
  const frag = FRAG.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n#include <lights_physical_fragment>');
  const s = { fragmentShader: frag, vertexShader: VERT, uniforms: {} };
  patchLayer(s, { tag: 't', keys: [], light: 'LIGHT;' });
  assert.ok(s.fragmentShader.indexOf('LIGHT;') > s.fragmentShader.indexOf('#include <lights_physical_fragment>'));
  assert.throws(() => patchLayer(shader(), { tag: 't', keys: [], light: 'LIGHT;' }));
});

test('water layers: no texture, every number a GLSL float, the tablet version does less', () => {
  for (const cfg of [PORT_WATER, BRIDGE_WATER]) {
    const full = waterLayer(cfg), lite = waterLayer(cfg, { lite: true });
    for (const l of [full, lite]) {
      assert.equal(layerKeys(l).length, 0);
      assert.doesNotMatch(text(l), /texture2D|sampler2D/);
      assert.doesNotMatch(text(l).replace(/\b\d+\.\d*|\.\d+|\de-?\d+/g, 'F'), /[(,*+\-\/=<> ]\d+[,)*+\-\/; ]/, 'bare integer in ' + l.tag);
      assert.doesNotMatch(text(l), /NaN|undefined|Infinity/);
    }
    const count = (l, re) => (text(l).match(re) || []).length;
    assert.equal(count(full, /float ph=/g), cfg.waves.length);
    assert.ok(count(lite, /float ph=/g) < count(full, /float ph=/g));
    assert.equal(count(full, /vec3 t0=/g), cfg.boxes.length);
    assert.ok(count(lite, /vec3 t0=/g) < count(full, /vec3 t0=/g));
    assert.notEqual(full.tag, lite.tag); // two programs, never one cache entry
    for (const w of cfg.waves) assert.ok(2 * Math.PI * w[3] / w[2] < 0.45, 'wave steeper than water holds'); // slope = 2 pi h / L
    for (const bx of cfg.boxes) for (let i = 0; i < 3; i++) assert.ok(bx.min[i] < bx.max[i]);
  }
});

test('the water copy keeps the library water alone, is found by the water code and is skipped on stand-ins', () => {
  const lib = new THREE.MeshStandardMaterial();
  lib.onBeforeCompile = () => {}; lib.customProgramCacheKey = () => 'lib';
  const w = waterMaterial({ water: lib }, PORT_WATER, { tag: 'ptwater' });
  assert.notEqual(w, lib);
  assert.equal(w.userData.waterSurface, true);
  assert.notEqual(w.customProgramCacheKey(), lib.customProgramCacheKey());
  assert.equal(lib.userData.waterSurface, undefined);
});

test('tablet scan layers read colour only and drop the relief', () => {
  for (const [full, lite] of [[boxLayer(), boxLayer({ lite: true })], [plateLayer(), plateLayer({ lite: true })], [photoLayer('ptyard', { hex: true }), photoLayer('ptyard', { hex: true, lite: true })]]) {
    const n = (l) => (l.keys || []).length * 3 + (l.lite || []).length * 2 + (l.tone || []).length;
    assert.ok(n(lite) < n(full), lite.tag + ' reads ' + n(lite) + ' of ' + n(full));
    assert.notEqual(lite.tag, full.tag);
    assert.ok(!lite.normal, lite.tag + ' keeps a normal stage');
  }
});

test('bank woods: near trees stand on trunks in the rock batch, far ones are crowns only, no extra mesh', () => {
  const added = [];
  const b = { add: (mat, geo) => { added.push([mat, geo]); } };
  const M = { sand: new THREE.MeshStandardMaterial() }, bark = new THREE.MeshStandardMaterial();
  bankWoods(b, M, bark, () => 0, () => 1);
  const barkGeo = added.filter(([m]) => m === bark);
  assert.equal(barkGeo.length, 1);
  assert.equal(added.length, 2);
  assert.equal(added.find(([m]) => m !== bark)[0].userData.noShadow, true); // far woods stay out of the sun's shadow pass
  const pos = barkGeo[0][1].attributes.position;
  let far = 0;
  for (let i = 0; i < pos.count; i++) far = Math.max(far, Math.abs(pos.getX(i)));
  assert.ok(far <= BANK_WOODS.coarse + 2, 'a trunk beyond the near woods at ' + far);
  assert.ok(far >= BANK_WOODS.near);
});
