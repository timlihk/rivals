// Camera artefacts of the final pass (src/render_passes.js), all inside that pass: a veiling glare and a soft
// flare when the sun is on screen and not hidden, and a faint dirt pattern on the lens lit by the glare and by
// the bloom. The sun's visibility comes from the exposure meter's taps on the HDR frame (src/exposure_meter.js),
// so nothing is tested per pixel. A map turns it on with `glare` in its daylight table; the tier picks how much
// (0 off, 1 the veil only, 2 flare and dirt as well: Pier's are in src/config_pier.js).
import * as THREE from 'three';
import { mapLook } from './map_look.js';

export const LENS = Object.freeze({
  tint: [1.0, 0.80, 0.55],
  core: 0.0050, coreR: 0.0065,   // tight halo: strength and squared radius (screen heights)
  veil: 0.045, veilFall: 3.2,   // broad veil and its fall-off
  ghost: 0.05, streak: 0.07,   // flare
  dirt: 0.30, bloomDirt: 0.07, // dirt lit by the glare / by the smallest bloom level
});
export const lensUniforms = () => ({
  sunGlare: { value: new THREE.Vector4(-1, -1, 0, 1) }, // sun uv, strength (0 = branch not taken), aspect
  lens: { value: new THREE.Vector2(0, 0) },             // x flare, y dirt
  tBloomLow: { value: null },
});
export const LENS_DECL = [
  'uniform vec4 sunGlare; uniform vec2 lens; uniform sampler2D tBloomLow;',
  'float lensDirt(vec2 p) {',
  '  float d = 0.0;',
  '  for (int k = 0; k < 2; k++) {',
  '    vec2 q = p * (k == 0 ? 7.0 : 17.0) + float(k) * 13.7, i = floor(q), f = fract(q);',
  '    vec3 h = fract(vec3(i.xyx) * vec3(0.1031, 0.1030, 0.0973)); h += dot(h, h.yzx + 33.33); h = fract((h.xxy + h.yzz) * h.zyx);',
  '    float r = 0.10 + 0.28 * h.z;',
  '    d += smoothstep(r, r * 0.55, length(f - 0.25 - 0.5 * h.xy)) * step(0.45, h.z) * (k == 0 ? 0.6 : 0.4) * (0.4 + 0.6 * h.x);',
  '  }',
  '  vec2 m = p - vec2(0.5 * sunGlare.w, 0.5);',
  '  return d * smoothstep(0.10, 0.42, length(m)); // the middle of the lens, where the player aims, stays clean',
  '}',
].join('\n');
const n = (v) => v.toFixed(4);
export const LENS_BODY = [
  '  if (sunGlare.z > 0.0) {',
  '    vec2 gd = (vUv - sunGlare.xy) * vec2(sunGlare.w, 1.0);',
  '    float g2 = dot(gd, gd);',
  `    float veil = ${n(LENS.veil)} * exp(-g2 * ${n(LENS.veilFall)});`,
  `    float gl = ${n(LENS.core)} / (g2 + ${n(LENS.coreR)}) + veil;`,
  '    if (lens.x > 0.0) {',
  '      vec2 ax = (vec2(0.5) - sunGlare.xy) * vec2(sunGlare.w, 1.0), c = (vUv - 0.5) * vec2(sunGlare.w, 1.0);',
  '      float g1 = length(c - ax * 0.55), gB = length(c - ax * 1.25);',
  `      gl += lens.x * (${n(LENS.ghost)} * (smoothstep(0.075, 0.03, g1) + 0.6 * smoothstep(0.16, 0.10, gB) * smoothstep(0.06, 0.12, gB))`,
  `        + ${n(LENS.streak)} * exp(-gd.y * gd.y * 700.0 - gd.x * gd.x * 5.0));`,
  '    }',
  `    if (lens.y > 0.0) gl += lens.y * ${n(LENS.dirt)} * lensDirt(vUv * vec2(sunGlare.w, 1.0)) * (veil + 0.03);`,
  `    col += sunGlare.z * vec3(${LENS.tint.map(n).join(', ')}) * gl;`,
  '  }',
  `  if (lens.y > 0.0) col += lens.y * ${n(LENS.bloomDirt)} * lensDirt(vUv * vec2(sunGlare.w, 1.0)) * min(texture2D(tBloomLow, vUv).rgb, vec3(1.0));`,
].join('\n');

// Per frame, before the composer draws: strength from the meter's sun taps, faded toward the frame's edge.
export function lensFrame(fu, level, meter, lighting, camera, bloom) {
  const on = level > 0 && meter.on;
  const uv = meter.sunUv, edge = on ? Math.min(1, Math.max(0, 4 * Math.min(uv.x, 1 - uv.x, uv.y, 1 - uv.y) + 0.2)) : 0;
  const k = on ? meter.sun * edge * (mapLook(lighting)?.glare || 0) : 0;
  fu.sunGlare.value.set(uv.x, uv.y, k > 0.004 ? k : 0, camera.aspect);
  const full = on && level > 1;
  fu.lens.value.set(full ? 1 : 0, full ? 1 : 0);
  fu.tBloomLow.value = full ? bloom.renderTargetsVertical[bloom.nMips - 1].texture : null;
}
