// Shader diet for the world materials: work the light loop does for nothing, skipped. Every change
// gives the same picture, because the skipped work is multiplied by zero in the stock code:
//   - a light whose colour is zero (a point or spot light past its cutoff distance: three.js sets visible false)
//     adds nothing, so its BRDF is not evaluated;
//   - the sun's shadow-map filter (PCF soft, 9+ reads) only scales the sun's light, and a surface turned away from
//     the sun gets none (RE_Direct_Physical multiplies by saturate(dot(N, L))), so it is not read there;
//   - a fully rough surface (roughness 1) reads its sky reflection along the normal at the roughest level, which is
//     the sky light lookup it has just made (getIBLIrradiance / PI), so that one is reused instead of read again.
// The loop replaces three.js's own chunk once at start-up, so every lit material takes it (world, soldiers,
// props, the first-person weapon). Clearcoat materials keep the sun's full path (their coat lights with its own
// normal), and so does a shader that defines FD_STOCK_SUN because it reads the sun's shadowed colour after the loop
// (Nam Wai's sun streak; the GI hook adds the define, src/gi_shader.js).
// Measuring switch, as src/surface_detail.js: window.__fmDietOff = true before the page boots keeps the stock
// loop.
import * as THREE from 'three';

const RE_CALL = 'RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );';
const DIR_INFO = 'getDirectionalLightInfo( directionalLight, directLight );';
const DIR_SHADOW_IF = '#if defined( USE_SHADOWMAP ) && ( UNROLLED_LOOP_INDEX < NUM_DIR_LIGHT_SHADOWS )';

// a clearcoat lights its coat with its own normal, the sun streak reads the shadowed sun: no sun skip there
const FACING = [
  '#undef FD_SUN_FACING',
  '#if defined( USE_CLEARCOAT ) || defined( FD_STOCK_SUN )',
  '#define FD_SUN_FACING true',
  '#else',
  '#define FD_SUN_FACING ( dot( geometryNormal, directLight.direction ) > 0.0 )',
  '#endif',
  '',
].join('\n');

export const dietOn = () => !globalThis.__fmDietOff;

// The stock light loop (THREE.ShaderChunk.lights_fragment_begin, r170) with the skips; null if its text changed
// (a three.js update): the caller then keeps the stock loop.
export function dietLightLoop(chunk) {
  if (typeof chunk !== 'string') return null;
  const calls = chunk.split(RE_CALL).length - 1;
  const dir = chunk.indexOf(DIR_INFO), shadow = chunk.indexOf(DIR_SHADOW_IF, dir);
  if (calls !== 3 || dir < 0 || shadow < 0) return null;
  const endIf = chunk.indexOf('#endif', shadow);
  if (endIf < 0) return null;
  const head = chunk.slice(0, dir), sunShadow = chunk.slice(shadow, endIf + '#endif'.length), tail = chunk.slice(endIf + '#endif'.length);
  // point and spot lights (the two calls before the sun's): only lights that reach this point
  const lights = head.split(RE_CALL).join(`if ( directLight.visible ) ${RE_CALL}`);
  // the sun: the shadow filter only where the surface faces the sun (a GLSL `if`, so the reads are really skipped)
  const sun = [
    DIR_INFO,
    '\t\tif ( FD_SUN_FACING ) {',
    sunShadow,
    '\t\t}',
  ].join('\n');
  return FACING + lights + sun + tail.replace(RE_CALL, `if ( FD_SUN_FACING ) ${RE_CALL}`);
}

// The stock image-based light chunk (lights_fragment_maps, r170) with the rough-surface reuse; null if changed.
const RADIANCE = 'radiance += getIBLRadiance( geometryViewDir, geometryNormal, material.roughness );';
const IRRADIANCE = 'iblIrradiance += getIBLIrradiance( geometryNormal );';
export function dietIblMaps(chunk) {
  if (typeof chunk !== 'string' || chunk.split(RADIANCE).length !== 2 || chunk.split(IRRADIANCE).length !== 2) return null;
  return chunk.replace(IRRADIANCE, IRRADIANCE + '\n\t\t#define FD_IBL_SHARED').replace(RADIANCE, [
    '#ifdef FD_IBL_SHARED',
    '\t\tif ( material.roughness >= 1.0 ) radiance += iblIrradiance * RECIPROCAL_PI;',
    '\t\telse ' + RADIANCE,
    '\t\t#else',
    '\t\t' + RADIANCE,
    '\t\t#endif',
  ].join('\n'));
}

// Whether a material's fragment source needs the sun's stock path (see the header).
export const needsStockSun = (fragmentShader) => /nwStreak/.test(fragmentShader);

// Puts the diet loop in place of the stock chunk (once); false if the chunk is not the one it was written for.
export function installDiet(chunks = THREE.ShaderChunk) {
  if (!dietOn() || chunks.lights_fragment_begin.includes('FD_SUN_FACING')) return false;
  const loop = dietLightLoop(chunks.lights_fragment_begin), ibl = dietIblMaps(chunks.lights_fragment_maps);
  if (loop) chunks.lights_fragment_begin = loop;
  if (ibl) chunks.lights_fragment_maps = ibl;
  return !!(loop || ibl);
}
installDiet();
