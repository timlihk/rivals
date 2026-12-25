// The light a map gives its own surfaces besides the sun, the sky and the baked volume: each map adds its lamps
// and the light of its rooms to its materials in the shader (Old Town src/town_history.js, the School
// src/school_light.js, The Peak src/peak_indoor.js, the Pier src/pier_light.js). The damage materials (broken
// faces, chunks, marks) are shared by all maps, so without it a broken face in a lamp-lit room is black beside
// a bright wall. Central, Nam Wai and Headland Park add the sunlit haze of their air to every surface (and
// Central its street lamps at night to the ground): without it a broken face stands dark against the veil over
// everything round it. Iron Bridge and Container Port add nothing of their own: the sun, the sky and the baked
// volume are all their surfaces take, and the damage materials take those already. litByMap(mat) lets a material take the light of whichever map is loaded; setLightMap(key)
// names the map (the materials compile once more, under a key of their own).
import { withAO } from './materials.js';
import { TOWN_LAMP_U, lampDecl, lampGlow } from './town_history.js';
import { SC_FX_U, SC_LAMP_U, SC_LIGHT_GLSL } from './school_light.js';
import { PEAK_LAMP_U, PEAK_INDOOR_GLSL, PEAK_LAMP_GAIN } from './peak_indoor.js';
import { lampU, lampField } from './pier_light.js';
import { airU, scattering } from './pier_air.js';
import { airHook as centralAir } from './hk_materials.js';
import { lampLight as centralLamps } from './hk_light.js';

const N = 'inverseTransformDirection(normal,viewMatrix)';
const emit = (s, code) => { s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + code); };
const head = (s, code) => { s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + code); };
// (the way from the eye to the surface itself: a broken face's vWPosAO is where it reads its light, src/struct_mat.js)
const haze = (s) => {
  Object.assign(s.uniforms, airU);
  s.fragmentShader = s.fragmentShader.replace('void main() {', scattering + '\nvoid main() {')
    .replace('#include <fog_fragment>', '#include <fog_fragment>\ngl_FragColor.rgb+=saltAir(normalize(inverseTransformDirection(-vViewPosition,viewMatrix)),length(vViewPosition));');
};
const ADAPT = {
  hkcentral: (s) => { centralLamps(s); centralAir(s); },
  namwai: haze,
  oceanpark: haze,
  town: (s) => { Object.assign(s.uniforms, TOWN_LAMP_U); s.fragmentShader = s.fragmentShader.replace('void main() {', lampDecl + '\nvoid main() {'); emit(s, lampGlow); },
  school: (s) => {
    s.uniforms.scFx = SC_FX_U.scFx; s.uniforms.scWx = SC_FX_U.scWx; Object.assign(s.uniforms, SC_LAMP_U);
    head(s, SC_LIGHT_GLSL);
    emit(s, `{vec3 scL=scIndoor(vWPosAO,normalize(${N}));if(scL.x>=0.)totalEmissiveRadiance+=diffuseColor.rgb*scL;}`);
    // (as the School's own finishes: indoors the map's ambient light and the sun that leaks under the slabs are cut)
    s.fragmentShader = s.fragmentShader.replace('vec3 totalDiffuse', 'reflectedLight.indirectDiffuse*=scAmb;reflectedLight.indirectSpecular*=scAmb;reflectedLight.directDiffuse*=scDir;reflectedLight.directSpecular*=scDir;\nvec3 totalDiffuse');
  },
  peak: (s) => {
    Object.assign(s.uniforms, PEAK_LAMP_U);
    head(s, PEAK_INDOOR_GLSL);
    emit(s, `totalEmissiveRadiance+=diffuseColor.rgb*${PEAK_LAMP_GAIN.toFixed(2)}*pkLampIn(vWPosAO,normalize(${N}))*vec3(1.,.95,.86);`);
  },
  pier: (s) => {
    Object.assign(s.uniforms, lampU);
    head(s, lampField);
    emit(s, `totalEmissiveRadiance+=diffuseColor.rgb*(1.-metalnessFactor)*pierGlow(vWPosAO,${N});`);
  },
};
export const LIGHT_MAPS = Object.keys(ADAPT);

const CUR = { key: '' }, MATS = new Set();
export function litByMap(mat) {
  if (!mat || mat.userData.litByMap) return mat;
  mat.userData.litByMap = mat.userData.aoKey;
  MATS.add(mat);
  withAO(mat, mat.userData.aoKey, (s) => { const f = ADAPT[CUR.key]; if (f) f(s); });
  mat.userData.aoKey = mat.userData.litByMap + '|' + CUR.key;
  return mat;
}
export function setLightMap(key) {
  const k = ADAPT[key] ? key : '';
  if (k === CUR.key) return false;
  CUR.key = k;
  for (const m of MATS) { m.userData.aoKey = m.userData.litByMap + '|' + k; m.needsUpdate = true; }
  return true;
}
