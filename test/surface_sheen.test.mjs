// Surface detail: roughness patches on floors, rust and the per-box foot band on painted steel.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { SD_PRESETS, setSurfaceDetail, surfaceShader } from '../src/surface_detail.js';

const FS = [
  '#include <common>', 'varying vec3 vWPosAO;', 'void main() {', '#include <map_fragment>',
  '#include <roughnessmap_fragment>', '#include <metalnessmap_fragment>', '#include <normal_fragment_maps>',
  '#include <aomap_fragment>', '}',
].join('\n');
const compiled = (preset) => {
  const mat = setSurfaceDetail(new THREE.MeshStandardMaterial(), preset);
  const shader = { uniforms: {}, fragmentShader: FS };
  surfaceShader(shader, mat);
  return shader;
};

test('floors get roughness patches, walls and steel do not', () => {
  for (const [name, p] of Object.entries(SD_PRESETS)) {
    const floor = name.startsWith('ground');
    assert.equal((p.sheen || 0) > 0, floor, name);
    assert.ok((p.sheen || 0) <= 1 && (p.rust || 0) <= 1, name);
  }
});

test('rust only on painted steel; the foot band repeats per container', () => {
  const rusty = Object.keys(SD_PRESETS).filter((k) => SD_PRESETS[k].rust > 0).sort();
  assert.deepEqual(rusty, ['corrugated', 'metal']);
  assert.ok(Math.abs(SD_PRESETS.corrugated.tier - 2.59) < 1e-9);
  assert.equal(SD_PRESETS.metal.tier || 0, 0);
});

test('the shader carries the preset as one uniform and keeps roughness in range', () => {
  const s = compiled('corrugated');
  assert.deepEqual(s.uniforms.sdR.value.toArray(), [0, 1, 2.59]);
  assert.deepEqual(compiled('ground').uniforms.sdR.value.toArray(), [1, 0, 0]);
  assert.match(s.fragmentShader, /uniform vec3 sdR;/);
  assert.match(s.fragmentShader, /roughnessFactor = clamp\(roughnessFactor \* \(1\.0 \+ sdR\.x \* mix\(-0\.5, 0\.22, sdRv\)\), 0\.05, 1\.0\);/);
  assert.match(s.fragmentShader, /metalnessFactor \*= 1\.0 - sdRust;/);
  assert.ok(!s.fragmentShader.includes('#include <metalnessmap_fragment>'));
});
