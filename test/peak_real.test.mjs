// PEAKREAL pilot: pack plan, budgets, shared scan state, shader hooks and the photographed sky (src/peak_real_*.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { selectPacks, packsToRelease } from '../src/asset_pack_plan.js';
import { ASSET_PACK_CONFIG } from '../src/asset_pack_format.js';
import { REAL_GROUPS, SURFACE_KEYS, SURFACES, LEAF_KEYS } from '../src/peak_real_config.js';
import { realPackNames, parseRealPack, realGroupFiles, REAL_TIERS } from '../src/peak_real_packs.js';
import { surfaceUniforms, setSurfaceMaps, clearSurface, surfaceReady, stepFades, fadeOf } from '../src/peak_real_state.js';
import { realGlsl } from '../src/peak_materials.js';
import { photoDome, paintPhoto } from '../src/peak_real_sky.js';
import { PEAK_SUN } from '../src/peak_fx.js';
import { PEAK_SUN_DIR } from '../tools/peakreal/peak_sun.mjs';
import { CREDITS } from '../src/credits_data.js';
import { realMap } from '../src/real_maps.js';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const MIB = 1024 * 1024;
const dirFiles = (tier) => fs.readdirSync(path.join(ROOT, 'assets/peakreal', tier));
const groupBytes = (tier, group) => realGroupFiles(tier, group, dirFiles(tier))
  .reduce((sum, f) => sum + fs.statSync(path.join(ROOT, 'assets', f)).size, 0);

test('peakreal: The Peak asks for its scan packs, by tier, never on low; a map without scans asks for none', () => {
  const high = selectPacks({ map: 'peak', quality: 'high' });
  const tablet = selectPacks({ map: 'peak', quality: 'tablet' });
  for (const g of Object.keys(REAL_GROUPS)) {
    assert.ok(high.includes('real-full-' + g), 'high has ' + g);
    assert.ok(tablet.includes('real-tablet-' + g), 'tablet has ' + g);
  }
  assert.ok(!high.some((n) => n.startsWith('real-tablet')) && !tablet.some((n) => n.startsWith('real-full')));
  assert.ok(selectPacks({ map: 'peak', quality: 'high', touch: true }).includes('real-tablet-ground'));
  assert.ok(!selectPacks({ map: 'peak', quality: 'low' }).some((n) => n.startsWith('real-')));
  for (const map of ASSET_PACK_CONFIG.maps.filter((m) => !realMap(m))) {
    assert.ok(!selectPacks({ map, quality: 'high' }).some((n) => n.startsWith('real-')), map + ' has no scan packs');
  }
  assert.ok(packsToRelease(high, { map: 'namwai', quality: 'high' }).includes('real-full-sky'), 'leaving the Peak drops them');
  assert.ok(high.indexOf('real-full-sky') > high.indexOf(ASSET_PACK_CONFIG.packIds.audio), 'after the audio, never ahead of the match');
});

test('peakreal: pack names parse back and every name is a legal pack name', () => {
  for (const tier of REAL_TIERS) for (const name of realPackNames('peak', tier)) {
    assert.match(name, ASSET_PACK_CONFIG.packNameRe);
    assert.equal(parseRealPack(name).tier, tier);
  }
  assert.equal(parseRealPack('real-full-nope'), null);
  assert.equal(parseRealPack('sky-full-peak'), null);
  assert.deepEqual(realPackNames('bridge', 'full'), ['real-bridge-full-sky', 'real-bridge-full-deck', 'real-bridge-full-steel', 'real-bridge-full-banks']);
  assert.deepEqual(realPackNames('pier', 'full'), ['real-pier-full-sky', 'real-pier-full-deck', 'real-pier-full-steel']);
  assert.deepEqual(realPackNames('nope', 'full'), []);
});

test('peakreal: every surface has all three maps in both tiers, and each group fits a pack', () => {
  for (const tier of REAL_TIERS) {
    const files = dirFiles(tier);
    for (const key of SURFACE_KEYS) for (const ch of ['col', 'nor', 'orh']) assert.ok(files.includes(`${key}_${ch}.ktx2`), `${tier}/${key}_${ch}`);
    assert.ok(files.includes('sky.ktx2'));
    for (const k of LEAF_KEYS) assert.ok(files.includes(`leaves_${k}.ktx2`), `${tier}/leaves_${k}`);
    for (const group of Object.keys(REAL_GROUPS)) assert.ok(groupBytes(tier, group) < ASSET_PACK_CONFIG.maxPackBytes, tier + ' ' + group);
  }
  // the spec's budgets: extra download at most 30 MB (full) and 10 MB (tablet), codec pack (~0.9 MB) included
  const codec = 1 * MIB;
  const total = (tier) => Object.keys(REAL_GROUPS).reduce((s, g) => s + groupBytes(tier, g), codec);
  assert.ok(total('full') <= 30e6, 'full ' + total('full'));
  assert.ok(total('tablet') <= 10e6, 'tablet ' + total('tablet'));
});

test('peakreal: the sky was rolled onto the sun the Peak is lit by', () => {
  const s = new THREE.Vector3(...PEAK_SUN).normalize();
  PEAK_SUN_DIR.forEach((v, i) => assert.ok(Math.abs(v - s.getComponent(i)) < 1e-9));
});

test('peakreal: scan uniforms are shared, start on the procedural look, fade in and clear', () => {
  const a = surfaceUniforms('rock'), b = surfaceUniforms('rock');
  assert.equal(a, b, 'one uniform set per surface, shared by every material');
  assert.equal(a.pkrock_on.value, 0);
  assert.equal(surfaceReady('rock'), false);
  assert.throws(() => surfaceUniforms('marble'));
  const maps = { col: new THREE.Texture(), nor: new THREE.Texture(), orh: new THREE.Texture() };
  setSurfaceMaps('rock', maps);
  assert.equal(a.pkrock_c.value, maps.col);
  assert.equal(stepFades(0.8, 1.6), true);
  assert.ok(Math.abs(fadeOf('rock') - 0.5) < 1e-9);
  stepFades(5, 1.6);
  assert.equal(fadeOf('rock'), 1);
  assert.equal(stepFades(0.1, 1.6), false, 'nothing left to fade');
  const freed = clearSurface('rock');
  assert.deepEqual(freed, [maps.col, maps.nor, maps.orh], 'the GPU maps are handed back to be disposed');
  assert.equal(fadeOf('rock'), 0);
  assert.equal(surfaceReady('rock'), false);
});

test('peakreal: shader text declares each scan and its samplers once', () => {
  const g = realGlsl({ real: ['granite', 'masonry'], tri: [] });
  assert.match(g, /#define PK_REAL_granite/);
  assert.match(g, /uniform sampler2D pkgranite_c,pkgranite_n,pkgranite_o;/);
  assert.match(g, /pkRS pkmasonryPx\(/);
  assert.match(g, /const vec2 pkGI=/);
  assert.equal((g.match(/struct pkRS/g) || []).length, 1);
  assert.equal(realGlsl({}), '');
  assert.match(realGlsl({ real: ['rock'], tri: ['rock'] }), /pkRS pkrockTri\(/);
  for (const key of SURFACE_KEYS) assert.ok(SURFACES[key].tile > 0 && SURFACES[key].mean.length === 3, key);
});

test('peakreal: every Peak body that samples a scan lists it in its options', () => {
  for (const file of ['src/peak_materials.js', 'src/peak_arch_mats.js', 'src/peak_far_mats.js']) {
    const src = fs.readFileSync(path.join(ROOT, file), 'utf8');
    // the shared masonry function (MASONRY_GLSL) samples its scan only where a body opts in, so skip it
    const libEnd = src.indexOf('export function realGlsl');
    for (const m of src.matchAll(/#ifdef PK_REAL_([a-z]+)/g)) {
      if (m.index < libEnd) continue;
      const after = src.slice(m.index);
      const opts = /real: \[([^\]]*)\]/.exec(after);
      assert.ok(opts && opts[1].includes("'" + m[1] + "'"), `${file}: ${m[1]} is declared for its body`);
    }
    // one scan (three samplers) per material: two pushed the plaza and walk shaders past 16 texture units on ultra
    for (const m of src.matchAll(/real: \[([^\]]*)\]/g)) assert.ok(m[1].split(',').length <= 1, `${file}: one scan per material (${m[1]})`);
  }
});

test('peakreal: the photo dome is cloudDome reading the photo, and painting renders once into the plate', () => {
  const photo = new THREE.Texture(), sun = new THREE.Vector3(...PEAK_SUN).normalize();
  const mat = photoDome(photo, sun)('void main(){}', new THREE.Texture(), 64);
  assert.equal(mat.uniforms.pkPhoto.value, photo);
  assert.match(mat.fragmentShader, /min\(pkPhotoGrad\(d\),vec3\(limit\)\)/);
  assert.doesNotMatch(mat.fragmentShader, /textureLod\(plate,st,0\.\)/);
  const calls = [];
  const renderer = { getRenderTarget: () => 'prev', setRenderTarget: (t) => calls.push(t), render: () => calls.push('draw') };
  paintPhoto(photo, sun)(renderer, 'plate');
  assert.deepEqual(calls, ['plate', 'draw', 'prev']);
});

test('peakreal: every scan and the sky are credited as CC0 with their Poly Haven page', () => {
  const meta = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/peakreal/peakreal.json'), 'utf8'));
  const items = JSON.stringify(CREDITS);
  for (const [id, s] of Object.entries(meta.sources)) {
    assert.equal(s.licence, 'CC0 1.0', id);
    assert.ok(items.includes('https://polyhaven.com/a/' + id), id + ' credited');
  }
});
