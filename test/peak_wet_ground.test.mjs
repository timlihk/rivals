// The Peak's rained ground (src/peak_materials.js): damp stone and shallow puddles, no white sheets.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { worldSurface } from '../src/peak_materials.js';

// Runs the material hooks over three's standard shader and returns the patched fragment shader source.
function patched(opts) {
  const m = worldSurface(new THREE.MeshStandardMaterial(), 'wet-test', 'pkRough=.8;', opts);
  const shader = { uniforms: {}, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
  m.onBeforeCompile(shader);
  return shader.fragmentShader;
}
const wet = patched({ wet: true });
const dry = patched({});

test('peak wet ground: the mirror is weighted by the film own Fresnel, not the one of smooth water', () => {
  assert.match(wet, /EnvironmentBRDF\(normal,V,vec3\(\.02\),1\.,pkRough\)/);
  // the grazing-angle Fresnel of a smooth film is what turned the damp patches into white sheets
  assert.doesNotMatch(wet, /pow\(1\.-clamp\(dot\(normal,normalize\(vViewPosition\)\),0\.,1\.\),5\.\)/);
});

test('peak wet ground: damp stone mirrors less than a puddle and keeps a rough film', () => {
  const damp = /float film=pkWetK\*mix\(([\d.]+),1\.,pkPuddle\)/.exec(wet);
  assert.ok(damp, 'the film weight is a blend between damp stone and puddle');
  assert.ok(+damp[1] > 0 && +damp[1] < 1, 'damp stone weight ' + damp[1] + ' must sit below the puddle weight of 1');
  assert.match(wet, /pkPuddle=smoothstep\(\.64,\.76,w\)/, 'the puddle is the low middle of the damp patch');
  const rough = /pkRough=mix\(mix\(pkRough,([\d.]+),pkWetK\*[\d.]+\),([\d.]+),pkPuddle\)/.exec(wet);
  assert.ok(rough, 'damp stone and puddle have their own roughness');
  assert.ok(+rough[1] > 0.4, 'damp stone roughness ' + rough[1] + ' must stay satin, not mirror-like');
  assert.ok(+rough[2] < +rough[1], 'the puddle is smoother than the damp stone around it');
});

test('peak wet ground: the whole wet path is behind the planar mirror switch, so tablet draws the dry surface', () => {
  assert.match(wet, /if\(pierMirrors>\.5&&pkUp>\.5\)/);
  assert.match(wet, /if\(pkWetK>\.01&&abs\(vWPosAO\.y-nwPlaneY\)<\.08\)/);
  assert.doesNotMatch(dry, /pkPuddle/);
  assert.doesNotMatch(dry, /seaReflection/);
});
