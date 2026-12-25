// The damage materials take the loaded map's own lamp and room light (src/struct_light.js): a program key per
// map, the map's light added to the shader, nothing added on a map without one.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { breakMaterial, chunkMaterial } from '../src/struct_mat.js';
import { damageMaterial } from '../src/damage_view.js';
import { setLightMap, LIGHT_MAPS } from '../src/struct_light.js';

const stock = () => ({ uniforms: {}, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader });
const compiled = (mat) => { const s = stock(); mat.onBeforeCompile(s, null); return s; };
const MARK = { town: 'townLamp(', school: 'scIndoor(', peak: 'pkLampIn(', pier: 'pierGlow(', hkcentral: 'hkLight', namwai: 'saltAir(', oceanpark: 'saltAir(' };

test('each damage material compiles with the loaded map\'s light, under a key of its own', () => {
  assert.deepEqual([...LIGHT_MAPS].sort(), Object.keys(MARK).sort());
  for (const mat of [breakMaterial(), chunkMaterial(), damageMaterial()]) {
    setLightMap('');
    const plain = compiled(mat), keys = new Set([mat.customProgramCacheKey()]);
    for (const m of Object.values(MARK)) assert.ok(!plain.fragmentShader.includes(m), `${mat.name}: no map light on a map without one`);
    for (const [map, mark] of Object.entries(MARK)) {
      assert.equal(setLightMap(map), true);
      assert.equal(setLightMap(map), false, 'the same map again changes nothing');
      const s = compiled(mat), fs = s.fragmentShader;
      assert.ok(fs.split(mark).length >= 3, `${mat.name} on ${map}: declared and used`);
      for (const [other, m] of Object.entries(MARK)) if (other !== map && m !== mark && !(m === 'saltAir(' && map === 'hkcentral')) assert.ok(!fs.includes(m), `${mat.name} on ${map}: not ${other}'s light`);
      assert.ok(fs.indexOf(mark, fs.indexOf('void main')) > 0, 'used in main');
      assert.ok(Object.keys(s.uniforms).length > 0);
      keys.add(mat.customProgramCacheKey());
    }
    assert.equal(keys.size, 8, `${mat.name}: one program per map light`);
    setLightMap('port');
    assert.equal(mat.customProgramCacheKey(), [...keys][0], 'a map that adds no light of its own: the plain program');
  }
  setLightMap('');
});
