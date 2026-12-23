// Material side of the ultra tier (src/render_ultra.js), chained by the GI hook (src/gi_shader.js) onto every
// world material that carries the world-position varying. Compiled in only on ultra (#define UX, part of the
// program cache key), each feature then switched by uniforms so the step-down never recompiles:
//  - ambient occlusion and contact shadows from the previous frame's half-resolution screen-space pass,
//    reprojected with last frame's view-projection and depth-validated (disocclusions fall back to none);
//    AO darkens indirect light only (and occludes reflections by roughness), contact shadows the sun only,
//  - a second, near shadow cascade (an intensity-0 light that only carries a shadow map), blended into the
//    existing camera-following sun shadow, filtered with a PCSS-like blocker search and a rotated disk,
//  - screen-space reflections traced against last frame's depth and colour for smooth surfaces (wet ground,
//    puddles, glass, polished metal), falling back to the environment map where rays miss, with the baked
//    volume's sky visibility turning missed rays indoors into the room's bounced light instead of sky.
import * as THREE from 'three';
import { RENDER } from './config_render.js';

const U = RENDER.ultra;

export const UX_UNIFORMS = {
  uxOn: { value: 0 },                          // 1 while the world is drawn on ultra, 0 for the view model / warm-up
  uxSS: { value: null },                       // half res: r AO, g contact shadow, b linear view depth (m)
  uxColor: { value: null },                    // half res HDR world colour of the last frame, mip-mapped
  uxPrevVP: { value: new THREE.Matrix4() },    // last frame's view-projection (unjittered)
  uxRes: { value: new THREE.Vector4(1, 1, 1, 1) }, // uxSS size, 1 / size
  uxFeat: { value: new THREE.Vector4(1, 1, 1, 1) }, // AO strength, contact strength, SSR on, PCSS on
  uxCsm: { value: new THREE.Vector4(U.csm.blend, U.csm.search, 1, U.csm.minPen) }, // blend, search, penumbra k, min
  uxSsr: { value: new THREE.Vector4(U.ssr.maxRough, U.ssr.step0, U.ssr.thickness, U.ssr.mips) },
  uxSpecOcc: { value: U.ssr.specOcc },
  uxFrame: { value: 0 },
};

const SSR_STEPS = U.ssr.steps | 0;

// After <common>: reprojection and the screen-space lookup.
export const UX_DECL = [
  '#ifdef UX',
  'uniform float uxOn, uxSpecOcc, uxFrame; uniform sampler2D uxSS, uxColor; uniform mat4 uxPrevVP;',
  'uniform vec4 uxRes, uxFeat, uxCsm, uxSsr;',
  'float uxIgn(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }',
  'vec3 uxProj(vec3 w) { vec4 c = uxPrevVP * vec4(w, 1.0); return vec3(c.xy / c.w * 0.5 + 0.5, c.w); }',
  // depth-aware bilinear fetch of the AO / contact pair at a world point (1 = unoccluded where invalid)
  'vec2 uxAOC(vec3 w) {',
  '  if (uxOn < 0.5) return vec2(1.0);',
  '  vec3 p = uxProj(w);',
  '  if (p.z <= 0.0 || p.x <= 0.0 || p.y <= 0.0 || p.x >= 1.0 || p.y >= 1.0) return vec2(1.0);',
  '  vec2 st = p.xy * uxRes.xy - 0.5; vec2 f = fract(st); vec2 b = (floor(st) + 0.5) * uxRes.zw;',
  '  vec4 a = texture2D(uxSS, b), c = texture2D(uxSS, b + vec2(uxRes.z, 0.0));',
  '  vec4 d = texture2D(uxSS, b + vec2(0.0, uxRes.w)), e = texture2D(uxSS, b + uxRes.zw);',
  '  vec4 wt = vec4((1.0 - f.x) * (1.0 - f.y), f.x * (1.0 - f.y), (1.0 - f.x) * f.y, f.x * f.y);',
  '  vec4 dz = abs(vec4(a.b, c.b, d.b, e.b) - p.z) / max(p.z, 0.1);',
  '  wt *= clamp(1.0 - dz * 22.0, 0.0, 1.0);',
  '  float ws = wt.x + wt.y + wt.z + wt.w;',
  '  if (ws < 1e-3) return vec2(1.0);',
  '  vec2 r = (a.rg * wt.x + c.rg * wt.y + d.rg * wt.z + e.rg * wt.w) / ws;',
  '  return mix(vec2(1.0), r, clamp(ws * 3.0, 0.0, 1.0));',
  '}',
  '#endif',
].join('\n');

// After <shadowmap_pars_fragment>: the sun's shadow from the near cascade (directional shadow 1) blended into
// the far one (shadow 0). Shadow maps hold packed linear depth (orthographic), so a blocker search can
// estimate the penumbra from the receiver-to-blocker distance.
export const UX_SHADOW = [
  '#if defined(UX) && defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 1',
  '#define UX_CSM',
  'vec2 uxVogel(int i, float n, float ang) { float r = sqrt((float(i) + 0.5) / n); float t = float(i) * 2.39996323 + ang; return r * vec2(cos(t), sin(t)); }',
  'float uxSoft(sampler2D sm, vec4 sc, vec2 size, float bias) {',
  '  sc.xyz /= sc.w; sc.z += bias;',
  '  vec2 ts = 1.0 / size;',
  '  float ang = uxIgn(gl_FragCoord.xy + uxFrame * 5.588238) * 6.2831853;',
  '  float pen = uxCsm.w;',
  '  if (uxFeat.w > 0.5) {',
  '    float bs = 0.0, bn = 0.0;',
  '    for (int i = 0; i < 6; i++) {',
  '      float d = unpackRGBAToDepth(texture2D(sm, sc.xy + uxVogel(i, 6.0, ang) * uxCsm.y * ts));',
  '      if (d < sc.z) { bs += d; bn += 1.0; }',
  '    }',
  '    if (bn < 0.5) return 1.0;',
  '    pen = clamp((sc.z - bs / bn) * uxCsm.z, uxCsm.w, ' + U.csm.maxPen.toFixed(1) + ');',
  '  }',
  '  float s = 0.0;',
  '  for (int i = 0; i < 10; i++) s += texture2DCompare(sm, sc.xy + uxVogel(i, 10.0, ang) * pen * ts, sc.z);',
  '  return s * 0.1;',
  '}',
  'float uxSunShadow(float contact) {',
  '  DirectionalLightShadow fs = directionalLightShadows[0], ns = directionalLightShadows[1];',
  '  vec4 nc = vDirectionalShadowCoord[1];',
  '  vec2 q = abs(nc.xy / nc.w - 0.5) * 2.0;',
  '  float e = max(q.x, q.y);',
  '  float sh = 1.0;',
  '  if (e < 1.0 && uxOn > 0.5) {',
  '    sh = uxSoft(directionalShadowMap[1], nc, ns.shadowMapSize, ns.shadowBias);',
  '    float t = smoothstep(uxCsm.x, 1.0, e);',
  '    if (t > 0.0) sh = mix(sh, getShadow(directionalShadowMap[0], fs.shadowMapSize, 1.0, fs.shadowBias, fs.shadowRadius, vDirectionalShadowCoord[0]), t);',
  '  } else sh = getShadow(directionalShadowMap[0], fs.shadowMapSize, 1.0, fs.shadowBias, fs.shadowRadius, vDirectionalShadowCoord[0]);',
  '  return mix(1.0, sh * contact, fs.shadowIntensity);',
  '}',
  '#endif',
].join('\n');

// Replacement for the directional shadow line inside the (unrolled) light loop of <lights_fragment_begin>:
// light 0 (the sun) takes the cascaded shadow, light 1 (the cascade carrier) contributes nothing.
export function patchLightLoop(chunk) {
  const line = chunk.split('\n').find((l) => l.includes('getShadow( directionalShadowMap[ i ]'));
  if (!line) return null;
  const rep = [
    '#if defined(UX_CSM) && UNROLLED_LOOP_INDEX == 0',
    '\t\tdirectLight.color *= ( directLight.visible && receiveShadow ) ? uxSunShadow( mix(1.0, uxAoc.g, uxFeat.y) ) : 1.0;',
    '#elif defined(UX_CSM) && UNROLLED_LOOP_INDEX == 1',
    '\t\tdirectLight.color = vec3( 0.0 );',
    '#else',
    line,
    '#endif',
  ].join('\n');
  return '#ifdef UX\nvec2 uxAoc = uxAOC(vWPosAO);\n#endif\n' + chunk.replace(line, rep);
}

// After the GI body (inside main, after <lights_fragment_end>): AO on indirect light, SSR. Expects giN
// (world normal), giSO (the GI's reflection occlusion) and giVR (sky visibility along the reflection) from the
// GI body.
export const UX_BODY = [
  '#ifdef UX',
  'if (uxOn > 0.5) {',
  '  float uxA = mix(1.0, uxAoc.r, uxFeat.x);',
  '  float uxNV = clamp(dot(geometryNormal, geometryViewDir), 0.0, 1.0);',
  '  float uxSA = clamp(pow(uxNV + uxA, exp2(-16.0 * material.roughness - 1.0)) - 1.0 + uxA, 0.0, 1.0);',
  '  reflectedLight.indirectDiffuse *= uxA;',
  '  #if defined(RE_IndirectSpecular) && defined(USE_ENVMAP)',
  '  vec3 uxSS1 = vec3(0.0), uxMS1 = vec3(0.0);',
  '  computeMultiscattering(geometryNormal, geometryViewDir, material.specularColor, material.specularF90, material.roughness, uxSS1, uxMS1);',
  // missed rays: indoors reflect the room (bounced light) rather than the sky
  '  vec3 uxLocal = (iblIrradiance * (giSkyB + giAmb) + giBounce) * RECIPROCAL_PI;',
  '  vec3 uxEnv = mix(radiance, uxLocal, (1.0 - giVR) * uxSpecOcc);',
  '  float uxRm = uxSsr.x;',
  '  if (uxFeat.z > 0.5 && material.roughness < uxRm) {',
  '    vec3 uxV = normalize(vWPosAO - cameraPosition);',
  '    vec3 uxR = reflect(uxV, giN);',
  '    float st = uxSsr.y * (0.6 + 0.8 * uxIgn(gl_FragCoord.xy + uxFrame * 7.31));',
  '    float t = st; vec3 hit = vec3(-1.0); float lastT = 0.0;',
  '    for (int i = 0; i < ' + SSR_STEPS + '; i++) {',
  '      vec3 p = uxProj(vWPosAO + uxR * t);',
  '      if (p.z <= 0.05 || p.x < 0.0 || p.y < 0.0 || p.x > 1.0 || p.y > 1.0) break;',
  '      float dz = p.z - texture2D(uxSS, p.xy).b;',
  '      if (dz > 0.0) { if (dz < uxSsr.z * (0.3 + t)) hit = vec3(p.xy, t); break; }',
  '      lastT = t; st *= ' + U.ssr.grow.toFixed(3) + '; t += st;',
  '    }',
  '    if (hit.x >= 0.0) {',
  '      float a = lastT, b = hit.z;',
  '      for (int j = 0; j < 4; j++) {',
  '        float m = 0.5 * (a + b); vec3 p = uxProj(vWPosAO + uxR * m);',
  '        if (p.z - texture2D(uxSS, p.xy).b > 0.0) { b = m; hit.xy = p.xy; } else a = m;',
  '      }',
  '      vec2 ed = smoothstep(0.0, 0.08, hit.xy) * smoothstep(1.0, 0.92, hit.xy);',
  '      float conf = ed.x * ed.y * smoothstep(uxRm, uxRm * 0.7, material.roughness) * (1.0 - smoothstep(0.55, 0.9, dot(uxR, -uxV)));',
  '      vec3 col = textureLod(uxColor, hit.xy, material.roughness / uxRm * uxSsr.w).rgb;',
  '      uxEnv = mix(uxEnv, col, conf);',
  '    }',
  '  }',
  '  reflectedLight.indirectSpecular += uxSS1 * (uxEnv - radiance * giSO);',
  '  #endif',
  '  reflectedLight.indirectSpecular *= uxSA;',
  '}',
  '#endif',
].join('\n');
