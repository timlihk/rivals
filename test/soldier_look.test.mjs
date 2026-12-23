// Cloth part mask (src/soldier_atlas.js partAttribute) and the high-tier cloth detail switch.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { partAttribute } from '../src/soldier_atlas.js';
import { CLOTH } from '../src/soldier_config.js';
import { teamShader } from '../src/soldier_team_shader.js';
import { clothShader } from '../src/soldier_cloth_shader.js';

const bones = ['Bip01_Pelvis', 'Bip01_Spine', 'Bip01_Spine2', 'Bip01_L_UpperArm', 'Bip01_L_Forearm',
  'Bip01_L_Hand', 'Bip01_L_Finger1', 'Bip01_L_Thigh', 'Bip01_L_Calf'];
function geo(rows) {
  const g = new THREE.BufferGeometry();
  const n = rows.length;
  g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(n * 3), 3));
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(rows.flatMap((r) => [r[0], r[2] ?? 0, 0, 0]), 4));
  g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(rows.flatMap((r) => [r[1], r[3] ?? 0, 0, 0]), 4));
  return g;
}

test('partAttribute classifies sleeves, gloves, thighs and shins from the bind skin weights', () => {
  const g = geo([[3, 1], [5, 0.8, 6, 0.2], [7, 1], [8, 1], [1, 1], [3, 0.4, 1, 0.6]]);
  const p = partAttribute(g, bones.map((name) => ({ name })));
  assert.equal(p.itemSize, 4);
  assert.equal(p.normalized, true);
  const row = (i) => [0, 1, 2, 3].map((k) => Math.round(p.getComponent(i, k) * 255));
  assert.deepEqual(row(0), [255, 0, 0, 0]);   // upper arm -> sleeve
  assert.deepEqual(row(1), [0, 255, 0, 0]);   // hand + finger -> glove
  assert.deepEqual(row(2), [0, 0, 255, 0]);   // thigh
  assert.deepEqual(row(3), [0, 0, 0, 255]);   // calf -> shin
  assert.deepEqual(row(4), [0, 0, 0, 0]);     // spine -> torso cloth
  assert.deepEqual(row(5), [102, 0, 0, 0]);   // 0.4 of the arm channel
});

test('cloth high-detail terms sit under SOLDIER_HQ and are absent from the tablet shader', () => {
  const chunks = ['common', 'begin_vertex', 'project_vertex', 'color_fragment', 'opaque_fragment',
    'dithering_fragment', 'fog_fragment', 'roughnessmap_fragment', 'normal_fragment_maps'];
  const body = chunks.map((c) => `#include <${c}>`).join('\n');
  const s = { uniforms: {}, vertexShader: body, fragmentShader: body };
  teamShader(s);
  clothShader(s);
  const f = s.fragmentShader;
  assert.ok(f.includes('attribute vec4 team, kit, part;') || s.vertexShader.includes('attribute vec4 team, kit, part;'));
  assert.ok(s.vertexShader.includes('vPart=part;'));
  assert.ok(CLOTH.hq.foldUV[0] > 0);
  assert.equal(CLOTH.hq.ripUV, undefined);
  // Every added fold/weave statement lives inside an #ifdef SOLDIER_HQ block, so a build without the
  // define executes exactly the previous tablet fragment path.
  const hqLines = f.split('\n').filter((l) => !/^\s*\/\//.test(l) && /\b(foldG|anNoise|anHash|rpK|rpAA|rpS|rp|grime|crease|clothW|foldUV)\b/.test(l));
  assert.ok(hqLines.length > 4);
  let inHq = false, guarded = 0;
  for (const line of f.split('\n')) {
    if (line.trim() === '#ifdef SOLDIER_HQ') inHq = true;
    else if (line.trim() === '#endif') inHq = false;
    else if (hqLines.includes(line)) { assert.ok(inHq, 'unguarded HQ line: ' + line.trim()); guarded++; }
  }
  assert.equal(guarded, hqLines.length);
});

test('cloth detail has no regular sine grid left on uniform, gear, gloves or boots', () => {
  const body = ['common', 'begin_vertex', 'project_vertex', 'color_fragment', 'opaque_fragment',
    'dithering_fragment', 'fog_fragment', 'roughnessmap_fragment', 'normal_fragment_maps']
    .map((c) => `#include <${c}>`).join('\n');
  const s = { uniforms: {}, vertexShader: body, fragmentShader: body };
  teamShader(s);
  clothShader(s);
  const f = s.fragmentShader;
  assert.ok(!/ripUV|ripDepth|ripFade|rpS|rpK|rpAA|weaveK|glS|bqS/.test(f));
  // Only the original subpixel garment weave/rib sines remain, both under the existing footprint cut.
  const sines = f.split('\n').filter((l) => /sin\(/.test(l) && !/^\s*\/\//.test(l));
  assert.equal(sines.length, 2, sines.join('\n'));
  assert.ok(sines.every((l) => /weaveUV|webUV/.test(l)));
});
