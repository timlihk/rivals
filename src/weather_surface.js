// Weather on surfaces: one shared shader hook (added to every world material by withAO in materials.js)
// that makes open ground wet (darker, glossier, puddles on flat ground) or lays snow on upward faces.
// "Open" comes from the rain-cover height map: anything below the first surface above it stays dry.
// The same hook adds the night lights: warm pools under the map's lamps, a soft fill around the player's
// eye and a rim on the soldier, all as unshadowed analytic terms (no THREE lights, so no light-count
// recompiles). Driven only by uniforms, so changing the weather never recompiles or rebuilds anything.
import * as THREE from 'three';
import { RAIN_DETAIL as R } from './config_world.js';

const noCover = new THREE.DataTexture(new Float32Array([-1000]), 1, 1, THREE.RedFormat, THREE.FloatType);
noCover.needsUpdate = true;

// wxCoverXf: (x0, z0, 1 / width, 1 / depth) of the cover map in world metres.
export const WX_UNIFORMS = {
  wxCover: { value: noCover },
  wxCoverXf: { value: new THREE.Vector4(0, 0, 1, 1) },
  wxRain: { value: 0 }, wxTime: { value: 0 },
  wxWet: { value: 0 },
  wxSnow: { value: 0 },
  wxLamp: { value: Array.from({ length: 12 }, () => new THREE.Vector4(0, -1e4, 0, 1)) }, // xyz, radius
  wxLampN: { value: 0 },
  wxLampCol: { value: new THREE.Color(0, 0, 0) },
  wxFill: { value: new THREE.Vector4(0, -1e4, 0, 1) }, // eye xyz, radius
  wxFillCol: { value: new THREE.Color(0, 0, 0) },
  wxFillK: { value: 1 }, // strength of the eye fill (the colour also tells map shaders that it is night)
  wxRimCol: { value: new THREE.Color(0, 0, 0) },
  wxSolAmb: { value: new THREE.Color(0, 0, 0) }, // flat light on the soldier only (minimum ambient)
};
export const WX_MAX_LAMPS = 12;
// Per-material weather response: x wetness, y puddles, z soldier rim (multipliers on the weather).
const DEFAULT_K = { soldier: [1, 0, 1], other: [1, 1, 0] };
const wxK = (mat, key) => {
  if (!mat) return { value: new THREE.Vector3(...(key === 'soldier-skinned' ? DEFAULT_K.soldier : DEFAULT_K.other)) };
  if (!mat.userData.wxK) mat.userData.wxK = { value: new THREE.Vector3(...(key === 'soldier-skinned' ? DEFAULT_K.soldier : DEFAULT_K.other)) };
  return mat.userData.wxK;
};
// How wet a material class gets in rain: wood and planks go damp (darker, a little glossier), no puddles.
export function setWetClass(mat, wet, puddles) {
  if (!mat) return;
  const k = wxK(mat, '').value;
  k.x = wet; k.y = puddles;
}

const DECL = [
  '#define WX_HOOKED', // the weather's terms are in this program (src/reflect_capture.js reads the wetness)
  'uniform sampler2D wxCover; uniform vec4 wxCoverXf; uniform float wxWet, wxSnow; uniform vec3 wxK;',
  'uniform vec4 wxLamp[' + WX_MAX_LAMPS + ']; uniform float wxLampN; uniform vec3 wxLampCol, wxFillCol, wxRimCol, wxSolAmb; uniform vec4 wxFill; uniform float wxFillK;',
  'uniform float wxRain, wxTime;',
  'float wxPool(vec3 d, float r, vec3 n) { float d2 = dot(d, d); float a = max(1.0 - d2 / (r * r), 0.0);',
  '  return a * a * (3.0 - 2.0 * a) * (0.3 + 0.7 * max(dot(n, d * inversesqrt(max(d2, 1e-4))), 0.0)); }',
  'float wxHash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }',
  'float wxNoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);',
  '  return mix(mix(wxHash(i), wxHash(i + vec2(1.0, 0.0)), f.x), mix(wxHash(i + vec2(0.0, 1.0)), wxHash(i + vec2(1.0, 1.0)), f.x), f.y); }',
].join('\n');

// Runs after the normal maps, before lighting: diffuseColor, roughnessFactor, metalnessFactor, normal.
const BODY = [
  'float wxPuddleWet = 0.;',
  'float wxOpenV = 0.;', // how open to the sky this point is (0 under cover), for a map's own weather terms
  'vec3 wxWN = normalize((vec4(nonPerturbedNormal, 0.0) * viewMatrix).xyz);',
  'if (wxWet + wxSnow > 0.001) {',
  '  vec2 wxP = vWPosAO.xz + wxWN.xz * 0.35;',
  '  float wxRoof = texture2D(wxCover, (wxP - wxCoverXf.xy) * wxCoverXf.zw).r;',
  '  float wxOpen = smoothstep(-0.3, -0.05, vWPosAO.y - wxRoof);',
  '  wxOpenV = wxOpen;',
  '  float wxUp = clamp(wxWN.y, 0.0, 1.0);',
  '  float wxW = wxWet * wxOpen * wxK.x;',
  '  if (wxW > 0.0) {',
  '    float wxFace = mix(0.45, 1.0, wxUp);',
  '    diffuseColor.rgb *= 1.0 - 0.42 * wxW * wxFace * (1.0 - 0.7 * metalnessFactor);',
  '    roughnessFactor = mix(roughnessFactor, roughnessFactor * 0.62 + 0.1, wxW * wxFace);',
  '#ifndef USE_SKINNING',
  '    float wxPud = smoothstep(0.64, 0.72, wxNoise(vWPosAO.xz * 0.21) * 0.7 + wxNoise(vWPosAO.xz * 0.93) * 0.3) * smoothstep(0.95, 0.995, wxUp);',
  '    wxPud *= wxK.y;',
  '    wxPuddleWet = wxPud * wxW;',
  '    roughnessFactor = mix(roughnessFactor, 0.06, wxPud * wxW);',
  '    normal = normalize(mix(normal, nonPerturbedNormal, wxPud * wxW));',
  '    if (wxRain > 0.0 && wxUp > 0.95 && dot(vViewPosition,vViewPosition) < 324.0) {',
  `      vec2 cell = vWPosAO.xz / ${R.rippleCell};`,
  '      float seed = wxHash(floor(cell));',
  '      vec2 offset = fract(cell) - (0.35 + 0.30 * fract(seed * vec2(13.3, 47.1)));',
  '      float r = length(offset), age = fract(wxTime * (0.8 + seed * 0.35) + seed);',
  '      float crest = (r - age * 0.34) * 39.0;',
  '      float ring = crest * exp(-crest * crest) * (1.0-age) * smoothstep(0.0,0.14,age);',
  `      vec2 tilt = offset / max(0.001,r) * ring * ${R.rippleSlope} * wxW * wxRain * mix(0.27,1.0,wxPud);`,
  '      vec3 eye = normalize(vViewPosition);',
  '      float facing = dot(normal,eye);',
  '      normal = normalize(normal + mat3(viewMatrix) * vec3(tilt.x,0.0,tilt.y));',
  // Grazing reflection on the crest remains readable even under the diffuse overcast dome.
  '      float glint = max(0.0, facing-dot(normal,eye));',
  '      totalEmissiveRadiance += glint * mix(0.12,0.60,wxPud) * vec3(0.75,0.85,1.0);',
  '    }',
  '    diffuseColor.rgb *= 1.0 - 0.3 * wxPud * wxW;',
  '#endif',
  '  }',
  '  float wxS = wxSnow * wxOpen * smoothstep(0.3, 0.75, wxUp) * (0.62 + 0.38 * wxNoise(vWPosAO.xz * 1.9));',
  '  wxPuddleWet *= 1.0 - wxS;',
  '  if (wxS > 0.0) {',
  '    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.8, 0.83, 0.88), wxS);',
  '    roughnessFactor = mix(roughnessFactor, 0.85, wxS);',
  '    metalnessFactor = mix(metalnessFactor, 0.0, wxS);',
  '    normal = normalize(mix(normal, nonPerturbedNormal, wxS * 0.8));',
  '  }',
  '}',
].join('\n');

// Night lights, added as emitted light so they need no shadow or light-count changes.
const LIGHTS = [
  'if (wxLampN + wxFillCol.r + wxRimCol.r > 0.0) {',
  '  vec3 wxL = wxFillCol * wxFillK * wxPool(wxFill.xyz - vWPosAO, wxFill.w, wxWN);',
  '  for (int i = 0; i < ' + WX_MAX_LAMPS + '; i++) {',
  '    if (float(i) >= wxLampN) break;',
  '    wxL += wxLampCol * wxPool(wxLamp[i].xyz - vWPosAO, wxLamp[i].w, wxWN);',
  '  }',
  '  totalEmissiveRadiance += diffuseColor.rgb * wxL * (1.0 - 0.8 * metalnessFactor);',
  '  float wxRim = 1.0 - abs(dot(normalize(nonPerturbedNormal), normalize(vViewPosition)));',
  '  totalEmissiveRadiance += wxK.z * (wxRimCol * wxRim * wxRim * wxRim + diffuseColor.rgb * wxSolAmb);',
  '}',
].join('\n');

// Adds the hook to a compiled MeshStandardMaterial shader that already has the vWPosAO varying.
// `mat` (optional) carries the per-material response set by setWetClass.
export function weatherShader(shader, key, mat) {
  const fs = shader.fragmentShader;
  if (key === 'water' || !fs.includes('#include <emissivemap_fragment>') || !fs.includes('roughnessmap_fragment')) return;
  Object.assign(shader.uniforms, WX_UNIFORMS);
  shader.uniforms.wxK = wxK(mat, key);
  shader.fragmentShader = fs
    .replace('#include <common>', '#include <common>\n' + DECL)
    .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + BODY + '\n' + LIGHTS);
}

// Point the shared uniforms at a new cover map: { tex, x0, z0, w, d }.
export function setCoverTexture(tex, x0, z0, w, d) {
  WX_UNIFORMS.wxCover.value = tex;
  WX_UNIFORMS.wxCoverXf.value.set(x0, z0, 1 / w, 1 / d);
}
