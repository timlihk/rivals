// The world materials' light-loop diet (src/shader_diet.js) and its place in the GI hook (src/gi_shader.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { dietLightLoop, dietIblMaps, needsStockSun, installDiet } from '../src/shader_diet.js';
import { hookMaterial } from '../src/gi_shader.js';

// the stock r170 chunk, from the copy three.js keeps in its module (ShaderChunk itself has the diet installed)
const { default: STOCK } = await import('../node_modules/three/src/renderers/shaders/ShaderChunk/lights_fragment_begin.glsl.js');
const { default: MAPS } = await import('../node_modules/three/src/renderers/shaders/ShaderChunk/lights_fragment_maps.glsl.js');
const CALL = 'RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );';

test('diet loop: point and spot lights only when they reach the point', () => {
  const d = dietLightLoop(STOCK);
  assert.ok(d);
  assert.equal(d.split(`if ( directLight.visible ) ${CALL}`).length - 1, 2);
});

test('diet loop: the sun shadow filter and BRDF only where the surface faces the sun, clearcoat exempt', () => {
  const d = dietLightLoop(STOCK);
  const info = d.indexOf('getDirectionalLightInfo( directionalLight, directLight );');
  const open = d.indexOf('if ( FD_SUN_FACING ) {', info), shadow = d.indexOf('getShadow( directionalShadowMap[ i ]', info);
  assert.ok(info > 0 && open > info && shadow > open, 'shadow read inside the facing test');
  assert.ok(d.includes(`if ( FD_SUN_FACING ) ${CALL}`));
  assert.match(d, /#if defined\( USE_CLEARCOAT \) \|\| defined\( FD_STOCK_SUN \)\n#define FD_SUN_FACING true/);
  // every stock RE_Direct call is still there, each behind one test
  assert.equal(d.split(CALL).length - 1, 3);
  // the rest of the chunk (indirect light) is untouched
  assert.ok(d.endsWith(STOCK.slice(STOCK.indexOf('#if ( NUM_RECT_AREA_LIGHTS > 0 )'))));
});

test('diet loop: a changed chunk gives null (stock loop kept)', () => {
  assert.equal(dietLightLoop(STOCK.replace(CALL, 'RE_Direct( x );')), null);
  assert.equal(dietLightLoop(undefined), null);
});

test('IBL: a fully rough surface reuses the sky light lookup as its reflection, only where that lookup ran', () => {
  const d = dietIblMaps(MAPS);
  assert.ok(d);
  const irr = d.indexOf('iblIrradiance += getIBLIrradiance( geometryNormal );'), flag = d.indexOf('#define FD_IBL_SHARED');
  const reuse = d.indexOf('if ( material.roughness >= 1.0 ) radiance += iblIrradiance * RECIPROCAL_PI;');
  assert.ok(irr > 0 && flag > irr && reuse > flag);
  // the flag is defined inside the irradiance block's #if, so without it the stock read stays
  assert.equal(d.split('radiance += getIBLRadiance( geometryViewDir, geometryNormal, material.roughness );').length - 1, 2);
  assert.equal(dietIblMaps('changed'), null);
});

test('install: once, into the chunk table, and every lit material takes it', () => {
  const chunks = { lights_fragment_begin: STOCK, lights_fragment_maps: MAPS };
  assert.equal(installDiet(chunks), true);
  assert.equal(installDiet(chunks), false, 'not twice');
  assert.ok(chunks.lights_fragment_begin.includes('FD_SUN_FACING'));
  assert.ok(chunks.lights_fragment_maps.includes('FD_IBL_SHARED'));
  assert.equal(installDiet({ lights_fragment_begin: 'changed', lights_fragment_maps: 'changed' }), false);
  assert.ok(THREE.ShaderChunk.lights_fragment_begin.includes('if ( FD_SUN_FACING ) {'), 'installed at import');
});

test('the sun streak keeps the stock sun (GI hook defines FD_STOCK_SUN)', () => {
  assert.equal(needsStockSun('uniform float nwStreak;'), true);
  assert.equal(needsStockSun('void main() {}'), false);
});

function compiled(mat) {
  const shader = { vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader, uniforms: {} };
  mat.onBeforeCompile(shader, null);
  return shader.fragmentShader;
}
function worldMat(extra = '') {
  const m = new THREE.MeshStandardMaterial();
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWPosAO;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWPosAO;' + extra);
  };
  m.customProgramCacheKey = () => 'test';
  return m;
}

test('GI hook: FD_STOCK_SUN only on sources that read the shadowed sun after the loop', () => {
  const a = worldMat(), b = worldMat('\nuniform float nwStreak;');
  assert.ok(hookMaterial(a) && hookMaterial(b));
  assert.ok(!compiled(a).includes('#define FD_STOCK_SUN'));
  assert.ok(compiled(b).startsWith('#define FD_STOCK_SUN'));
});
