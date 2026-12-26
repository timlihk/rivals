// Material of the first-person arms (viewmodel_hand.js): the photographed-looking glove and sleeve maps of the arm
// model, plus what the game adds on top: fine weave and leather grain for close views, a grazing cloth sheen,
// wetness (uGearWet: soaked cloth, beads on the glove), the glove's own dye (uLeather) and the Pier outfit's oilskin sleeve (uOil).
// Vertex attribute `cloth`: 0 on the glove, 1 on the cuff and sleeve, 0.5 on bare skin (shown as painted: no dye,
// weave or cloth sheen) unless FP_ARM.cuffShare makes that band a knit cuff.
import * as THREE from 'three';
import { contactShadows } from './viewmodel_shadow_filter.js';
import { gloveSwatch } from './viewmodel_textile.js';
import { droplets, pierDamp } from './pier_outfit.js';
import { uGearWet } from './viewmodel_wet.js';
import { uWeaponFx } from './weapon_shader.js';
import { armTextures } from './viewmodel_arm_textures.js';
import { FP_ARM, FP_CLOTH } from './viewmodel_config.js';

const VS_DECL = '#include <common>\nattribute float cloth;\nvarying float vCloth;\nvarying vec2 vArmUv;';
const VS = '#include <uv_vertex>\nvCloth = cloth; vArmUv = uv;';
const FS_DECL = `#include <common>
uniform sampler2D uWeave; uniform float uGearWet, uWeaponFx, uOil, uFine; uniform vec3 uOilCol; uniform vec4 uArm, uLeather, uCuff; uniform vec2 uGlove;
varying float vCloth; varying vec2 vArmUv;
float armH; float armBead; float armWet; float armSkin;
`;
// uArm: sleeve pattern contrast, weave repeats over the map, bump height (m), sheen
const FS_MAP = `#include <map_fragment>
armSkin = step(0.25, vCloth) * step(vCloth, 0.75);
vec3 armRaw = diffuseColor.rgb;
float armLum = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722));
vec3 armCloth = mix(vec3(armLum) * vec3(1.06, 1.0, 0.86), diffuseColor.rgb, uArm.x);
armCloth = mix(armCloth, uOilCol * (0.72 + armLum * 2.4), uOil);
// the glove keeps its own panels (suede, pale leather, ribbed cloth; the lime of the cloth brought to olive), with a
// share of one dye over all of them
vec3 armOwn = diffuseColor.rgb;
armOwn.g -= max(0.0, armOwn.g - max(armOwn.r, armOwn.b)) * 0.7;
vec3 armGlove = mix(uLeather.rgb * (0.35 + armLum * 6.5), armOwn * uGlove.x, uGlove.y);
// the band between glove and sleeve is a knit cuff (uCuff: its dye and its share): as bare skin it was one smooth
// peach ring round the wrist
vec3 armBand = mix(armRaw, uCuff.rgb * (0.45 + armLum * 1.6), uCuff.a);
diffuseColor.rgb = mix(mix(armGlove, armCloth, vCloth), armBand, armSkin);
armH = 0.0; armBead = 0.0; armWet = 0.0;`;
const FS_DETAIL = `
{
  vec2 weaveUv = vArmUv * uArm.y * vec2(mix(1.0, 0.5, vCloth), 1.0); // the sleeve's block is laid out twice as fine along the arm
  float weaveVis = 1.0 - smoothstep(0.3, 1.2, length(fwidth(weaveUv)) * 8.0);
  vec4 weave = texture2D(uWeave, weaveUv);
  float knit = mix(1.0 - armSkin, 1.0, uCuff.a); // the cuff is cloth too
  float thread = (mix(weave.g, weave.r, max(vCloth, armSkin)) - 0.5) * knit;
  // near the lens one thread is many pixels wide: a finer yarn inside it keeps the sleeve from reading as a smooth print
  float weaveNear = (1.0 - smoothstep(0.03, 0.1, length(fwidth(weaveUv)) * 8.0)) * step(0.25, vCloth);
  if (weaveNear > 0.0) thread += (texture2D(uWeave, weaveUv * 3.7).r - 0.5) * uFine * weaveNear;
  armH = thread * weaveVis;
  if (uWeaponFx > 0.5) diffuseColor.rgb *= 1.0 + thread * 0.26 * weaveVis;
}`;
const FS_WET = `
if (uGearWet > 0.001) {
  armWet = uGearWet * mix(0.8, mix(1.0, 0.35, uOil), vCloth);
  diffuseColor.rgb *= 1.0 - 0.26 * armWet;
}`;
const FS_BEADS = `
if (uGearWet > 0.001) {
  vec2 beadUv = vArmUv * 210.0;
  float beadVis = 1.0 - smoothstep(0.3, 1.4, length(fwidth(beadUv)));
  armBead = pierBead(beadUv) * uGearWet * beadVis * mix(0.8, mix(0.35, 1.0, uOil), vCloth);
}`;
const FS_ROUGH = `#include <roughnessmap_fragment>
roughnessFactor *= mix(uLeather.a, mix(1.0, 0.62, uOil), vCloth);
roughnessFactor = mix(roughnessFactor, roughnessFactor * 0.68, armWet);
roughnessFactor = clamp(mix(roughnessFactor, 0.1, armBead * 0.8), 0.08, 1.0);`;
const FS_NORMAL = `#include <normal_fragment_maps>
{
  float h = (armH * (uWeaponFx > 0.5 ? 1.0 : 0.6) + armBead * 1.6) * uArm.z;
  vec3 sp = -vViewPosition, sx = dFdx(sp), sy = dFdy(sp), r1 = cross(sy, normal), r2 = cross(normal, sx);
  float det = dot(sx, r1) * faceDirection;
  if (abs(det) > 1e-12) normal = normalize(abs(det) * normal - sign(det) * (dFdx(h) * r1 + dFdy(h) * r2));
}
{
  float graze = 1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0);
  diffuseColor.rgb *= 1.0 + uArm.w * graze * graze * graze * (1.0 - metalnessFactor) * (1.0 - armWet * 0.6) * (1.0 - armSkin * (1.0 - uCuff.a));
}`;

const shared = {};

// Pier dresses the player in an oilskin jacket: the sleeve takes its colour and sheds water.
const uOil = { value: 0 };
export function setOilskin(on) { uOil.value = on ? 1 : 0; }

// detail: 'hd' | 'tablet' | 'lite' (lite: maps only, no weave or beads).
export function gloveMaterial(detail = 'hd') {
  if (shared[detail]) return shared[detail];
  const A = FP_ARM, fine = detail !== 'lite', maps = armTextures(detail);
  const m = new THREE.MeshStandardMaterial({ name: 'fp_arm_' + detail, color: A.tint, map: maps.color, normalMap: maps.normal,
    roughnessMap: maps.orm, aoMap: maps.orm, roughness: A.roughness, metalness: 0, envMapIntensity: A.env });
  m.normalScale.setScalar(A.normal);
  m.userData.oilskin = new THREE.Color(FP_CLOTH.oilskin);
  const dye = new THREE.Color(A.leather), leather = new THREE.Vector4(dye.r, dye.g, dye.b, A.polish);
  const cuff = new THREE.Color(A.cuff);
  const own = { uCuff: { value: new THREE.Vector4(cuff.r, cuff.g, cuff.b, A.cuffShare) }, uFine: { value: A.fine }, uWeave: { value: gloveSwatch() }, uOil, uOilCol: { value: m.userData.oilskin }, uLeather: { value: leather }, uArm: { value: new THREE.Vector4(A.pattern, A.weave, A.bump, A.sheen) },
    uGlove: { value: new THREE.Vector2(A.gloveGain, A.gloveOwn) } };
  m.onBeforeCompile = (shader) => {
    contactShadows(shader);
    Object.assign(shader.uniforms, own, { pierDamp, uGearWet, uWeaponFx });
    shader.vertexShader = shader.vertexShader.replace('#include <common>', VS_DECL).replace('#include <uv_vertex>', VS);
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', FS_DECL + droplets)
      .replace('#include <map_fragment>', FS_MAP + (fine ? FS_DETAIL : '') + FS_WET + (fine ? FS_BEADS : ''))
      .replace('#include <roughnessmap_fragment>', FS_ROUGH);
    if (fine) shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_maps>', FS_NORMAL);
  };
  m.customProgramCacheKey = () => 'fp-arm-' + (fine ? 'fine' : 'lite');
  shared[detail] = m;
  return m;
}
