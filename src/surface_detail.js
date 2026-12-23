// Surface detail: one shared shader layer (run last in the withAO hook chain, materials.js) that makes
// the photo materials stop reading as repeated, factory-clean tiles.
//   - anti-tiling: each texture is read twice with offsets that change across world-space noise cells
//     and blended (texture-repetition technique after Inigo Quilez), so a 2 m tile never shows a grid;
//   - macro variation: large-scale tone and warm/cool shift from a world-space noise texture;
//   - grime: dark, rougher band where walls meet the ground, vertical rain/rust streaks on walls and
//     container sides, dust settling on upward faces (ledges, container roofs, rock benches);
//   - sheen: on floors the roughness drifts in patches (worn smooth here, dusty there), so a low sun or a wet
//     day does not lay one even gloss over the whole yard; no extra texture reads;
//   - rust: on painted steel the streaks and the foot band turn rust-brown and matte instead of only darker,
//     and the band repeats every `tier` metres of height (a stack of boxes rusts along each box's bottom rail).
// Opt-in per material with setSurfaceDetail(mat, preset); props with authored UVs never get it.
// Driven by uniforms only: the graphics preset switches features without recompiling.
import * as THREE from 'three';
import { SURFACE } from './config_surface.js';

const black = new THREE.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1);
black.needsUpdate = true;
export const SD_UNIFORMS = {
  sdNoise: { value: black },
  sdQ: { value: 2 }, // 0 low (off), 1 medium (variation + grime), 2 high (+ anti-tiling), 3 ultra
  sdWaterY: { value: -1e4 }, // active map waterline height (m); -1e4 disables tidal band on dry maps
};
// tablet runs anti-tiling too (2): at 1 its ground and plaster showed the photo tile as a grid at the main device's
// viewing distances. Cost: one more read per texture on the `anti` presets only.
// Measuring switches, as src/namwai_fx.js: set window.__sdOff = 'anti' and / or 'wide' before the page boots
// ('anti': the tablet goes back to 1; 'wide': no tone drift on the regular presets).
const OFF = new Set(String(globalThis.__sdOff || '').split(','));
const QUALITY = { low: 0, tablet: OFF.has('anti') ? 1 : 2, medium: 1, high: 2, ultra: 3 };
export function setSurfaceNoise(tex) { SD_UNIFORMS.sdNoise.value = tex; }
export function setSurfaceWaterY(y) { SD_UNIFORMS.sdWaterY.value = Number.isFinite(y) ? y : -1e4; }
export function setSurfaceQuality(name) {
  const q = QUALITY[name] ?? 2;
  if (SD_UNIFORMS.sdQ.value !== q) SD_UNIFORMS.sdQ.value = q;
}

// Presets: macro (tone variation), grime (wall foot + streaks), dust (upward faces), anti (anti-tiling;
// only for textures without a regular structure such as boards, bricks or corrugation).
export const SD_PRESETS = SURFACE.presets;
export function setSurfaceDetail(mat, preset) {
  const p = typeof preset === 'string' ? SD_PRESETS[preset] : preset;
  if (!mat || !p || mat.userData.sd) return mat;
  mat.userData.sd = { anti: !!p.anti, wide: OFF.has('wide') ? 0 : p.wide || 0, k: new THREE.Vector4(p.macro || 0, p.grime || 0, p.dust || 0, p.streak ?? p.grime ?? 0),
    r: new THREE.Vector3(p.sheen || 0, p.rust || 0, p.tier || 0) };
  return mat;
}
// Part of the program cache key (the anti-tiling flag changes the generated code).
export const surfaceKey = (mat) => (mat.userData.sd ? (mat.userData.sd.anti ? '|sdA' : '|sd') : '');

const SH = SURFACE.shoreline;
const DECL = [
  'uniform sampler2D sdNoise; uniform float sdQ, sdW, sdWaterY; uniform vec4 sdK; uniform vec3 sdR;',
  'float sdIdx, sdBl, sdRv, sdRust, sdTide; vec2 sdP; vec3 sdN;',
  // two offset reads, blended across noise cells; gradients of the real uv so mip selection is seamless
  'vec4 sdTex(sampler2D t, vec2 uv) {',
  '  if (sdQ < 1.5) return texture2D(t, uv);',
  '  vec2 dx = dFdx(uv), dy = dFdy(uv);',
  '  vec4 a = textureGrad(t, uv + sin(vec2(3.0, 7.0) * sdIdx), dx, dy);',
  '  vec4 b = textureGrad(t, uv + sin(vec2(3.0, 7.0) * (sdIdx + 1.0)), dx, dy);',
  '  return mix(a, b, sdBl);',
  '}',
].join('\n');

// World normal and a 2D world coordinate on the dominant plane (xz for floors, along-wall + y for walls).
const PRELUDE = [
  'sdN = normalize((vec4(vNormal, 0.0) * viewMatrix).xyz);',
  'sdP = abs(sdN.y) > 0.7 ? vWPosAO.xz : vec2(abs(sdN.x) > abs(sdN.z) ? vWPosAO.z : vWPosAO.x, vWPosAO.y);',
  '{ float sdC = texture2D(sdNoise, sdP * 0.043 + 0.21).g * 7.0;',
  '  sdIdx = floor(sdC); sdBl = smoothstep(0.25, 0.75, fract(sdC)); }',
].join('\n');

// After the albedo read: tone variation, wall-foot grime, streaks, dust. diffuseColor is linear.
const WEATHER = [
  'float sdGrime = 0.0; sdRv = 0.5; sdRust = 0.0; sdTide = 0.0;',
  'if (sdQ > 0.5) {',
  '  vec3 sdM = texture2D(sdNoise, sdP * 0.019 + 0.37).rgb;',
  '  vec3 sdM2 = texture2D(sdNoise, sdP * 0.071 + 0.53).rgb;',
  '  float sdV = 1.0 - abs(sdN.y);',
  // sheen patches: two scales (about 14 m and 3.5 m), sharpened so there are distinct worn and dusty areas
  '  sdRv = smoothstep(0.30, 0.70, sdM.b * 0.62 + sdM2.g * 0.38);',
  '  diffuseColor.rgb *= mix(1.0 - 0.2 * sdK.x, 1.0 + 0.1 * sdK.x, sdM.r * 0.7 + sdM2.r * 0.3);',
  '  diffuseColor.rgb *= mix(vec3(1.0), vec3(1.05, 1.0, 0.92), (sdM.g - 0.5) * 1.6 * sdK.x);',
  // wide (a preset's `wide`): coursed stone and patterned paving cannot take anti-tiling, so the same stones come
  // round every tile. Tone and warmth drifting over several metres, at two scales off the tile's period, carry
  // the eye across the repeat (sdW 0 skips both reads).
  '  if (sdW > 0.0) {',
  '    vec3 sdM3 = texture2D(sdNoise, sdP * 0.0113 + 0.71).rgb, sdM4 = texture2D(sdNoise, sdP * 0.0337 + 0.13).rgb;',
  '    diffuseColor.rgb *= mix(1.0 - 0.30 * sdW, 1.0 + 0.16 * sdW, sdM3.g * 0.6 + sdM4.b * 0.4);',
  '    diffuseColor.rgb *= mix(vec3(1.0), vec3(0.93, 0.97, 1.06), (sdM3.r - 0.5) * 1.5 * sdW);',
  '  }',
  // foot of walls: dark, damp band of uneven height above the ground plane (y = 0 on every map)
  '  float sdH = sdR.z > 0.0 ? mod(vWPosAO.y + 0.02, sdR.z) : vWPosAO.y;',
  '  float sdFoot = (1.0 - smoothstep(0.0, 0.35 + 0.9 * sdM2.b, sdH)) * step(-0.25, vWPosAO.y);',
  // streaks: noise stretched 20:1 vertically, fading in below ledges / tops
  '  float sdS = texture2D(sdNoise, vec2(sdP.x * 0.29, sdP.y * 0.014 + 0.17)).b;',
  '  sdS = smoothstep(0.52, 0.78, sdS * 0.8 + sdM2.g * 0.2);',
  '  sdGrime = sdV * (sdFoot * sdK.y + sdS * sdK.w * 0.55);',
  '  diffuseColor.rgb *= 1.0 - 0.5 * clamp(sdGrime, 0.0, 1.0);',
  '  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.92, 0.82, 0.66), clamp(sdGrime, 0.0, 1.0) * 0.6);',
  // rust: the core of each streak and the lowest part of the foot band, broken up by the small-scale noise
  '  if (sdR.y > 0.0) {',
  '    sdRust = sdV * sdR.y * clamp(smoothstep(0.35, 0.95, sdS) * sdK.w * 0.7 + smoothstep(0.45, 1.0, sdFoot) * sdK.y, 0.0, 1.0)',
  '      * smoothstep(0.25, 0.65, sdM2.r * 0.55 + sdM.g * 0.45);',
  '    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.115, 0.047, 0.022) * (0.7 + 0.6 * sdM2.b), sdRust * 0.8);',
  '  }',
  '  float sdUp = smoothstep(0.65, 0.95, sdN.y) * smoothstep(0.35, 0.75, sdM2.r * 0.6 + sdM.b * 0.4);',
  '  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.30, 0.27, 0.23), sdUp * sdK.z * 0.55);',
  '  sdGrime += sdUp * sdK.z * 0.5;',
  '  if (vWPosAO.y < sdWaterY + ' + (SH.tideBandH + SH.tideSaltH + 0.4).toFixed(2) + ') {',
  '    float sdWH = vWPosAO.y - sdWaterY + (sdM2.r - 0.5) * 0.24 + (sdM.g - 0.5) * 0.14;',
  '    sdTide = sdV * (1.0 - smoothstep(' + (SH.tideBandH * 0.45).toFixed(2) + ', ' + SH.tideBandH.toFixed(2) + ', sdWH)) * step(-0.6, sdWH);',
  '    float sdAlg = sdV * (1.0 - smoothstep(0.05, ' + SH.tideAlgaeH.toFixed(2) + ', sdWH)) * step(-0.5, sdWH) * (0.55 + 0.45 * sdM2.g);',
  '    float sdSalt = sdV * exp(-pow((sdWH - ' + (SH.tideBandH + SH.tideSaltH * 0.5).toFixed(2) + ') / ' + SH.tideSaltH.toFixed(2) + ', 2.0)) * (0.4 + 0.6 * sdM2.b);',
  '    diffuseColor.rgb *= 1.0 - ' + SH.tideDark.toFixed(2) + ' * sdTide;',
  '    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.032, 0.046, 0.026) * (0.7 + 0.6 * sdM.b), sdAlg * 0.80);',
  '    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.46, 0.45, 0.41), sdSalt * ' + SH.tideSaltK.toFixed(2) + ');',
  '  }',
  '}',
].join('\n');
const ROUGH = [
  'roughnessFactor = min(1.0, roughnessFactor + 0.18 * clamp(sdGrime, 0.0, 1.0) + 0.3 * sdRust);',
  // worn patches down to about half the roughness, dusty ones a little above it (floors only: sdR.x is 0 elsewhere)
  'roughnessFactor = clamp(roughnessFactor * (1.0 + sdR.x * mix(-0.5, 0.22, sdRv)), 0.05, 1.0);',
  'roughnessFactor = mix(roughnessFactor, ' + SH.tideRough.toFixed(2) + ', sdTide * 0.88);',
].join('\n');
const METAL = 'metalnessFactor *= 1.0 - sdRust;';

const CHUNKS = {
  map_fragment: ['map', 'vMapUv'],
  roughnessmap_fragment: ['roughnessMap', 'vRoughnessMapUv'],
  metalnessmap_fragment: ['metalnessMap', 'vMetalnessMapUv'],
  normal_fragment_maps: ['normalMap', 'vNormalMapUv'],
  aomap_fragment: ['aoMap', 'vAoMapUv'],
};
// '#include <name>' -> the chunk source with its texture read routed through sdTex.
function expand(name, anti) {
  const [tex, uv] = CHUNKS[name];
  const src = THREE.ShaderChunk[name];
  return anti ? src.split(`texture2D( ${tex}, ${uv} )`).join(`sdTex( ${tex}, ${uv} )`) : src;
}

// Adds the layer to a MeshStandardMaterial shader that already has the vWPosAO varying (withAO).
// Must run after every other hook: it resolves the chunk includes the other hooks anchor on.
export function surfaceShader(shader, mat) {
  const sd = mat && mat.userData.sd;
  let fs = shader.fragmentShader;
  if (!sd || !fs.includes('#include <map_fragment>') || !fs.includes('vWPosAO')) return;
  Object.assign(shader.uniforms, SD_UNIFORMS);
  shader.uniforms.sdK = { value: sd.k };
  shader.uniforms.sdW = { value: sd.wide };
  shader.uniforms.sdR = { value: sd.r };
  fs = fs.replace('#include <common>', '#include <common>\n' + DECL)
    .replace('#include <map_fragment>', PRELUDE + '\n' + expand('map_fragment', sd.anti) + '\n' + WEATHER)
    .replace('#include <roughnessmap_fragment>', expand('roughnessmap_fragment', sd.anti) + '\n' + ROUGH)
    .replace('#include <metalnessmap_fragment>', expand('metalnessmap_fragment', sd.anti) + '\n' + METAL);
  if (sd.anti) {
    for (const name of ['normal_fragment_maps', 'aomap_fragment']) {
      fs = fs.replace(`#include <${name}>`, expand(name, true));
    }
  }
  shader.fragmentShader = fs;
}
