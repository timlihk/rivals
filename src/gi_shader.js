// Material side of the baked indirect light (src/render_gi.js): a shader hook chained onto every world
// material that already carries the world-position varying (withAO in materials.js, the soldier), which
//  - scales the image-based sky light by the volume's cosine-weighted sky visibility (interiors, shade,
//    the ground under vehicles and between containers lose the sky they cannot see),
//  - occludes reflections of the sky the same way along the reflected direction,
//  - adds the one-bounce sun light gathered by the bake (sunlit ground lighting walls, ceilings and
//    doorways), tinted by the map's ground and scaled by the current sun every frame,
//  - beyond the sun's shadow box on large maps (it follows the camera), shadows the sun with the bake's
//    coarse sun visibility so distant buildings still cast shade,
//  - replaces the plain distance fog with height fog (thinner higher up) plus the sun's in-scattering.
// Everything is driven by uniforms, so weather and quality changes never recompile.
import * as THREE from 'three';
import { RENDER } from './config_render.js';
import { INTERIOR_LIGHT as IN } from './config_lighting.js';
import { needsStockSun } from './shader_diet.js'; // first: its light-loop diet is in the chunk LOOP is made from
import { UX_UNIFORMS, UX_DECL, UX_SHADOW, UX_BODY, patchLightLoop } from './gi_ultra.js';
import { RF_UNIFORMS, RF_DECL, reflectBody, reflectTier } from './reflect_capture.js';

const empty3D = () => {
  const t = new THREE.Data3DTexture(new Uint8Array([255, 128, 128, 128]), 1, 1, 1);
  t.needsUpdate = true;
  return t;
};

// giVol: the three volumes side by side along x (A | B | C, each nx wide), so the hook costs one texture unit.
export const GI_UNIFORMS = {
  giVol: { value: empty3D() },
  giEdge: { value: 0.5 }, // half a probe in section-local x (0..1), keeps filtering inside a section
  giMin: { value: new THREE.Vector3() }, giSize: { value: new THREE.Vector3(1, 1, 1) },
  giW: { value: new THREE.Vector4(0.5, 0.75, RENDER.gi.normalOffset, RENDER.gi.specOcc) }, // W0, W1y, offset, spec occ
  giParams: { value: new THREE.Vector4(RENDER.gi.viewOffset, RENDER.gi.localOcc, RENDER.gi.skyBounceK, 0) }, // view bias, local occ, sky bounce k
  giMode: { value: 0 },                 // 0 off, 1 visibility, 2 visibility + multi-bounce
  giSun: { value: new THREE.Color(0, 0, 0) }, // sun radiance scale for the bounce
  giFog: { value: new THREE.Vector4(RENDER.fog.heightRef, RENDER.fog.falloff, RENDER.fog.sunPower, 0) },
  giSunDir: { value: new THREE.Vector3(0, 1, 0) },
  giFogSun: { value: new THREE.Color(0, 0, 0) }, // in-scattered sun colour (multiplies the fog colour)
  giShadow: { value: new THREE.Vector4(0, 0, 0, 0) }, // large maps: shadow box centre x, z, fade from / to (m)
  giShadowK: { value: 1 }, // sun shadow strength (weather)
  giAmb: { value: new THREE.Color(0.04, 0.04, 0.04) }, // deep-interior residual floor when sky and bounce are both dark
  giPen: { value: new THREE.Vector4() }, // soft sun shadow (SOFT below): texels per depth unit (0 = stock filter), widest, search, bias per texel
};

const DECL = [
  'uniform highp sampler3D giVol; uniform vec3 giMin, giSize; uniform vec4 giW, giParams, giFog; uniform float giMode, giEdge;',
  'uniform vec3 giSun, giSunDir, giFogSun, giAmb; uniform vec4 giShadow; uniform float giShadowK;',
  'float giVisAt(vec4 a, vec3 n) {',
  '  vec3 f1 = a.yzw * 3.0 - 1.5;',
  '  return clamp((a.x + 0.6667 * dot(f1, n)) / max(giW.x + 0.6667 * giW.y * n.y, 1e-3), 0.0, 1.0);',
  '}',
  'float giDirLobe(vec3 rVec, vec3 n) {',
  '  float r = min(1.0, length(rVec));',
  '  if (r < 1e-4) return 1.0;',
  '  float q = max(0.0, 0.5 * (1.0 + dot(rVec, n) / r));',
  '  float p = 1.0 + 1.5 * r;',
  '  float a = (1.0 - r) / (1.0 + r);',
  '  return a + (1.0 - a) * (p + 1.0) * pow(q, p);',
  '}',
  // sky visibility of a surface point, as the body samples it: for a material whose own path skips the body
  // (building damage's cheap path, src/damage_shader.js) so it still loses outdoor fog indoors
  '#define GI_HOOKED',
  'float giSurfVis(vec3 wp, vec3 n) {',
  '  vec3 p = (wp + n * giW.z + normalize(cameraPosition - wp) * giParams.x - giMin) * giSize;',
  '  p.x = clamp(p.x, giEdge, 1.0 - giEdge) * 0.25;',
  '  return giVisAt(texture(giVol, p), n);',
  '}',
].join('\n');

const ENC0 = RENDER.gi.bounceEnc.toFixed(3), SKY_ENC = (RENDER.gi.skyEnc || 1.6).toFixed(3);
// giN, giSO (reflection occlusion), giVR (sky visibility along the reflection), giSkyB (multi-bounce
// sky colour) and giBounce (bounce irradiance) stay in scope for the ultra tier's body (src/gi_ultra.js).
const BODY = [
  'vec3 giN = normalize(inverseTransformDirection(normal, viewMatrix));',
  'vec3 giVDir = normalize(cameraPosition - vWPosAO);',
  'float giSO = 1.0, giVR = 1.0; vec3 giBounce = vec3(0.0); vec3 giSkyB = vec3(0.0); // giVSurf: top of main (MAIN_RE)',
  'if (giMode > 0.5) {',
  '  vec3 giP = (vWPosAO + giN * giW.z + giVDir * giParams.x - giMin) * giSize;',
  '  giP.x = clamp(giP.x, giEdge, 1.0 - giEdge) * 0.25;',
  '  vec4 giS = texture(giVol, giP);',
  '  float giV = giVisAt(giS, giN);',
  '  giVSurf = giV;',
  '  vec3 giR = reflect(-giVDir, giN);',
  '  giVR = giVisAt(giS, giR);',
  '  if (giShadow.w > 0.0) {',
  '    float gsf = smoothstep(giShadow.z, giShadow.w, max(abs(vWPosAO.x - giShadow.x), abs(vWPosAO.z - giShadow.y)));',
  '    if (gsf > 0.0) {',
  '      vec3 gq = (vWPosAO + giSunDir * 0.8 - giMin) * giSize;',
  '      gq.x = clamp(gq.x, giEdge, 1.0 - giEdge) * 0.25 + 0.25;',
  '      float gsk = mix(1.0, texture(giVol, gq).a, gsf * giShadowK);',
  '      reflectedLight.directDiffuse *= gsk; reflectedLight.directSpecular *= gsk;',
  '    }',
  '  }',
  '  if (giMode > 1.5) {',
  '    vec3 gb0 = texture(giVol, giP + vec3(0.25, 0.0, 0.0)).rgb / ' + ENC0 + ';',
  '    vec4 gc = texture(giVol, giP + vec3(0.5, 0.0, 0.0));',
  '    vec3 gR = gc.rgb * 2.0 - 1.0;',
  '    float giNear = gc.a;',
  '    vec4 gd = texture(giVol, giP + vec3(0.75, 0.0, 0.0));',
  '    vec3 giSkyB0 = gd.rgb / ' + SKY_ENC + ';',
  '    float gsy = gd.a * 2.0 - 1.0;',
  '    float giOcc = mix(1.0, giNear, giParams.y);',
  '    giOcc = giOcc * (0.6 + 0.4 * giOcc);',
  '    vec3 giF1 = giS.yzw * 3.0 - 1.5;',
  '    float giSkyDir = clamp(1.0 + 1.4 * gsy * giN.y - 0.35 * dot(giF1.xz, giN.xz), 0.25, 2.2);',
  '    giSkyB = giSkyB0 * (giSkyDir * giParams.z * giOcc);',
  '    reflectedLight.indirectDiffuse *= vec3(giV * giOcc) + giSkyB + (1.0 - giV) * giAmb * giOcc;',
  '    giVR *= mix(1.0, giNear, giParams.y * 0.65);',
  '    vec3 giE = gb0 * giDirLobe(gR, giN);',
  '    giBounce = giE * giSun * mix(0.65, 1.0, giNear);',
  '    reflectedLight.indirectDiffuse += giBounce * material.diffuseColor;',
  '  } else {',
  '    reflectedLight.indirectDiffuse *= giV + (1.0 - giV) * giAmb;',
  '  }',
  '  float giIso = clamp(giS.x / max(giW.x, 1e-3), 0.0, 1.0);',
  '  float giOpenSpec = smoothstep(' + IN.specVisLo.toFixed(3) + ', ' + IN.specVisHi.toFixed(3) + ', min(giIso, max(giV, giVR * ' + IN.specReflWeight.toFixed(3) + ')));',
  '  giSO = mix(' + IN.specIndoorFloor.toFixed(3) + ', mix(1.0, giVR, giW.w), giOpenSpec * giOpenSpec);',
  '  reflectedLight.indirectSpecular *= giSO;',
  '}',
].join('\n') + '\n' + UX_BODY;

// Sun shadows that are sharp where a thing stands and soften with the distance to what casts them (the High preset;
// Ultra has its own, src/gi_ultra.js). Six taps find the mean depth of the blockers round the point, the filter
// widens with the gap to them, twelve taps on a disc turned per pixel take it. A point with no blocker near it, or
// one at a contact, keeps three's own smooth filter; RENDER.shadow.soft holds the numbers (src/render_gi.js sets giPen).
const SOFT = `
uniform vec4 giPen;
float giSunShadow(sampler2D map, vec2 size, float intensity, float bias, float radius, vec4 coord) {
  #ifdef SHADOWMAP_TYPE_PCF_SOFT
  if (giPen.x > 0.0) {
    vec3 p = coord.xyz / coord.w;
    if (p.x > 0.0 && p.x < 1.0 && p.y > 0.0 && p.y < 1.0 && p.z <= 1.0) {
      float rot = 6.2831853 * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
      float zr = p.z + bias, sum = 0.0, n = 0.0;
      for (int i = 0; i < 6; i++) {
        float a = float(i) * 2.3999632 + rot;
        float z = unpackRGBAToDepth(texture2D(map, p.xy + vec2(cos(a), sin(a)) * (sqrt((float(i) + 0.5) / 6.0) * giPen.z) / size));
        if (z < zr) { sum += z; n += 1.0; }
      }
      float r = n > 0.0 ? min((zr - sum / n) * giPen.x, giPen.y) : 0.0;
      if (r > 1.6) {
        zr -= r * giPen.w;
        float lit = 0.0;
        for (int i = 0; i < 12; i++) {
          float a = float(i) * 2.3999632 + rot;
          lit += texture2DCompare(map, p.xy + vec2(cos(a), sin(a)) * (sqrt((float(i) + 0.5) / 12.0) * r) / size, zr);
        }
        return mix(1.0, lit / 12.0, intensity);
      }
    }
  }
  #endif
  return getShadow(map, size, intensity, bias, radius, coord);
}`;
const SUN_CALL = 'getShadow( directionalShadowMap[ i ]';
const softLoop = (chunk) => (chunk.split(SUN_CALL).length === 2 ? chunk.replace(SUN_CALL, 'giSunShadow( directionalShadowMap[ i ]') : null);

// Height fog: density falls off exponentially with the mean height of the view ray; the sun brightens the
// fog around its direction. Distance-based (not depth-based) so the fog does not shift as the view turns.
const FOG = [
  '#ifdef USE_FOG',
  '  vec3 fgD = vWPosAO - cameraPosition;',
  '  float fgL = length(fgD);',
  '  float fgH = 0.5 * (vWPosAO.y + cameraPosition.y) - giFog.x;',
  '  float fgK = exp(-giFog.y * clamp(fgH, -12.0, 80.0));',
  '  #ifdef FOG_EXP2',
  '    float fgDen = fogDensity * fgK * fgL;',
  '    float fogFactor = 1.0 - exp(-fgDen * fgDen);',
  '  #else',
  '    float fogFactor = smoothstep(fogNear, fogFar, vFogDepth) * min(fgK, 1.0);',
  '  #endif',
  '  if (giMode > 0.5) {',
  '    float fgOpen = smoothstep(' + IN.fogVisLo.toFixed(3) + ', ' + IN.fogVisHi.toFixed(3) + ', max(giVSurf, giFog.w));',
  '    fogFactor *= mix(' + IN.fogIndoorFloor.toFixed(3) + ', 1.0, fgOpen);',
  '  }',
  '  float fgS = pow(max(dot(fgD / max(fgL, 1e-3), giSunDir), 0.0), giFog.z);',
  '  gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor * (1.0 + giFogSun * fgS), fogFactor);',
  '#endif',
].join('\n');

// giVSurf (the surface's sky visibility, read by FOG) is declared at the top of main(), not in BODY: a material
// may put the light loop and BODY inside a branch of its own (building damage, src/damage_view.js)
const MAIN_RE = /void\s+main\s*\(\s*\)\s*\{/;

// Ultra tier on: materials compile the ultra code (#define UX); part of the program cache key.
// reflect: the composer tier whose screen-space reflections are compiled in (#define RFX, src/reflect_capture.js), or null.
export const GI_FLAGS = { ultra: false, reflect: null };
const reflectOf = () => (GI_FLAGS.ultra ? null : reflectTier(GI_FLAGS.reflect));
const LOOP = patchLightLoop(THREE.ShaderChunk.lights_fragment_begin);
const SOFT_LOOP = softLoop(THREE.ShaderChunk.lights_fragment_begin);

function patch(shader) {
  const fs = shader.fragmentShader;
  if (!fs.includes('varying vec3 vWPosAO') || !fs.includes('#include <lights_fragment_end>') || fs.includes('sampler3D giVol')) return;
  Object.assign(shader.uniforms, GI_UNIFORMS);
  let out = fs
    .replace('#include <common>', '#include <common>\n' + DECL)
    .replace(MAIN_RE, (m) => m + '\n\tfloat giVSurf = 1.0;')
    .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n' + (MAIN_RE.test(fs) ? '' : 'float giVSurf = 1.0;\n') + BODY)
    .replace('#include <fog_fragment>', FOG);
  if (GI_FLAGS.ultra && LOOP) {
    Object.assign(shader.uniforms, UX_UNIFORMS);
    out = '#define UX\n' + out
      .replace('#include <common>', '#include <common>\n' + UX_DECL)
      .replace('#include <shadowmap_pars_fragment>', '#include <shadowmap_pars_fragment>\n' + UX_SHADOW)
      .replace('#include <lights_fragment_begin>', LOOP);
  } else if (SOFT_LOOP && out.includes('#include <shadowmap_pars_fragment>')) {
    out = out.replace('#include <shadowmap_pars_fragment>', '#include <shadowmap_pars_fragment>\n' + SOFT)
      .replace('#include <lights_fragment_begin>', SOFT_LOOP);
  }
  const rf = reflectOf();
  if (rf) {
    Object.assign(shader.uniforms, RF_UNIFORMS);
    out = '#define RFX\n' + out
      .replace('#include <common>', '#include <common>\n' + RF_DECL)
      .replace(UX_BODY, () => UX_BODY + '\n' + reflectBody(rf));
  }
  // reads the sun's shadowed colour after the loop: the sun keeps its stock path (src/shader_diet.js)
  shader.fragmentShader = needsStockSun(fs) ? '#define FD_STOCK_SUN\n' + out : out;
}

// Chains the hook onto a material (once). Returns true when it was newly hooked.
export function hookMaterial(mat) {
  if (!mat || !mat.isMeshStandardMaterial || mat.userData.giHooked) return false;
  const prev = mat.onBeforeCompile, prevKey = mat.customProgramCacheKey;
  // only materials that already have a custom hook can carry the world-position varying
  if (prevKey === THREE.Material.prototype.customProgramCacheKey) return false;
  mat.userData.giHooked = true;
  mat.onBeforeCompile = function (shader, renderer) {
    prev.call(this, shader, renderer);
    patch(shader);
  };
  mat.customProgramCacheKey = function () { return prevKey.call(this) + (GI_FLAGS.ultra ? '|giu' : reflectOf() ? '|gir-' + GI_FLAGS.reflect : '|gi'); };
  mat.needsUpdate = true;
  return true;
}

// After GI_FLAGS changes: every hooked material under the roots recompiles (the warm-up sees the new versions).
export function refreshHooked(...roots) {
  const seen = new Set();
  for (const root of roots) root.traverse((o) => {
    if (!o.isMesh || !o.material) return;
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
      if (m.userData.giHooked && !seen.has(m)) { seen.add(m); m.needsUpdate = true; }
    }
  });
  return seen.size;
}

// Hooks every eligible material under `root`; returns how many were newly hooked.
export function hookTree(root) {
  let n = 0;
  root.traverse((o) => {
    if (!o.isMesh || !o.material) return;
    if (Array.isArray(o.material)) {
      for (const m of o.material) if (hookMaterial(m)) n++;
    } else if (hookMaterial(o.material)) n++;
  });
  return n;
}
