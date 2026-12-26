// The surface library of Headland Park: every world material of the map is one of a few procedural families
// (src/oceanpark_surface.js, src/oceanpark_surface2.js) laid over the photo-scanned concrete and paint sets
// the map already loads, so the map adds no image and no texture download.
import * as THREE from 'three';
import { withAO } from './materials.js';
import { airU, scattering } from './pier_air.js';
import { parkU } from './oceanpark_uniforms.js';
import { parkNoise } from './oceanpark_noise.js';
import { COMMON, ROUGH, METAL, NORMAL } from './oceanpark_glsl.js';
import { paving, wall, kerb, concrete } from './oceanpark_surface.js';
import { grass, paint, galv } from './oceanpark_surface2.js';
import { sea, lagoon, MIRROR_DECL, MIRROR, SHORE_DECL, coastTexture } from './oceanpark_water.js';
import { OP_LAGOON } from './oceanpark_config.js';
import { TURF_GLSL, TURF_UNIFORMS } from './turf.js';
import { OP_REAL_FAMILY } from './oceanpark_real_config.js';
import { realDecl, realSample } from './peak_real_glsl.js';
import { bindSurfaces } from './peak_real_state.js';

const v3 = (r, g, b) => `vec3(${r},${g},${b})`;
const f = (x) => (Number.isInteger(x) ? x + '.' : String(x));
// Paving finishes: granite flags on the promenades and plaza, clay pavers on the upper terraces, slate
// round the lagoon and the overlooks.
export const PAVING = Object.freeze({
  plaza: { unit: [0.9, 0.6], joint: '.009', micro: '1.7', damp: '.40', pool: '.625', shift: '.22', fleck: '2.6', grain: '.9', mica: '.26', quartz: '.035',
    c0: v3(0.36, 0.335, 0.30), c1: v3(0.44, 0.405, 0.355), c2: v3(0.40, 0.33, 0.29), mean: [0.30, 0.28, 0.25], jointCol: v3(0.115, 0.105, 0.09), moss: '.9', rough: '.74', nk: '.9' },
  path: { unit: [0.215, 0.1075], joint: '.006', micro: '1.1', damp: '.43', pool: '.66', shift: '.0', fleck: '3.4', grain: '.8', mica: '.20', quartz: '.02',
    c0: v3(0.40, 0.165, 0.095), c1: v3(0.50, 0.235, 0.125), c2: v3(0.27, 0.125, 0.085), mean: [0.34, 0.16, 0.09], jointCol: v3(0.17, 0.15, 0.12), moss: '1.', rough: '.82', nk: '1.2' },
  seaside: { unit: [0.6, 0.6], joint: '.008', micro: '1.5', damp: '.37', pool: '.61', shift: '.5', fleck: '2.9', grain: '.95', mica: '.18', quartz: '.025',
    c0: v3(0.205, 0.235, 0.255), c1: v3(0.275, 0.30, 0.31), c2: v3(0.25, 0.27, 0.235), mean: [0.19, 0.21, 0.22], jointCol: v3(0.07, 0.075, 0.075), moss: '.8', rough: '.66', nk: '1.1' },
});

const BODIES = { wall, kerb, concrete, grass, paint, galv };

// Installs one family on a MeshStandardMaterial. `defines` is GLSL placed before the body.
function finish(mat, family, body, defines = '', o = {}) {
  // the scans this family samples (src/oceanpark_real_config.js): declared ahead of the family's helpers
  const real = OP_REAL_FAMILY[family.split('-')[0]] || [];
  const realHead = real.length ? real.map((k) => '#define PK_REAL_' + k + '\n').join('') + realDecl(real) + real.map(realSample).join('') : '';
  withAO(mat, 'op-' + family, (s) => {
    Object.assign(s.uniforms, parkU, airU, o.uniforms);
    bindSurfaces(s, real);
    s.fragmentShader = s.fragmentShader
      .replace('#include <clipping_planes_pars_fragment>', '#include <clipping_planes_pars_fragment>\n' + realHead + (o.water ? COMMON.replace(/float opOpen[^]*?\n}\n/, '') : COMMON) + (o.decl || ''))
      .replace('#include <packing>', '#include <packing>\n' + scattering)
      .replace('#include <map_fragment>', defines + '\n' + body)
      .replace('#include <roughnessmap_fragment>', ROUGH)
      .replace('#include <metalnessmap_fragment>', METAL)
      .replace('#include <normal_fragment_maps>', NORMAL)
      .replace('#include <fog_fragment>', '#include <fog_fragment>\ngl_FragColor.rgb+=saltAir(normalize(vWPosAO-cameraPosition),length(vViewPosition));');
    if (o.mirror) s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', MIRROR + '\n#include <opaque_fragment>');
  });
  if (o.tint) mat.userData.mirrorTint = o.tint;
  mat.name = 'Headland ' + family;
  return mat;
}

// park paint is a painted corrugated sheet on walls and a painted deck on floors: building damage
// (src/damage_skin.js COAT) marks the walls as metal and a floor by the collider's surface
const coatOnly = (mat) => { mat.userData.damageFinish = 'coat'; return mat; };

const libraries = new WeakMap();
// base: the game's material library (photo sets). Returns the park's families.
export function parkSurfaces(base) {
  if (libraries.has(base)) return libraries.get(base);
  parkU.opNoise.value = parkNoise();
  const scan = base.floor, coat = base.paint(0.5, 0.5, 0.5);
  const mineral = (o = {}) => new THREE.MeshStandardMaterial({ map: scan.map, normalMap: scan.normalMap, roughness: 1, metalness: 0, ...o });
  const pave = (key) => finish(mineral(), 'paving-' + key, paving(PAVING[key]), '', { tint: PAVING[key].mean });
  const tinted = new Map();
  const concreteOf = (r, g, b) => {
    const key = [r, g, b].join(',');
    if (!tinted.has(key)) tinted.set(key, finish(mineral(), 'concrete-' + key, concrete, `#define OP_TINT vec3(${f(r)},${f(g)},${f(b)})`, { tint: [r * 0.8, g * 0.8, b * 0.8] }));
    return tinted.get(key);
  };
  const paints = new Map();
  const colour = (r, g, b) => new THREE.Color().setRGB(r, g, b, THREE.SRGBColorSpace);
  const paintOf = (r, g, b) => {
    const key = [r, g, b].join(',');
    if (!paints.has(key)) paints.set(key, coatOnly(finish(new THREE.MeshStandardMaterial({ map: coat.map, normalMap: coat.normalMap, color: colour(r, g, b), roughness: 0.5 }), 'paint', paint)));
    return paints.get(key);
  };
  const lib = {
    pavePlaza: pave('plaza'), pavePath: pave('path'), paveSeaside: pave('seaside'),
    retain: finish(mineral(), 'wall', BODIES.wall, '', { tint: [0.30, 0.27, 0.23] }),
    kerb: finish(mineral(), 'kerb', BODIES.kerb, '', { tint: [0.36, 0.35, 0.32] }),
    concrete: concreteOf,
    grass: finish(new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0 }), 'grass', BODIES.grass, '', { tint: [0.06, 0.10, 0.025], decl: TURF_GLSL, uniforms: TURF_UNIFORMS }),
    paint: paintOf,
    galv: finish(new THREE.MeshStandardMaterial({ color: colour(0.66, 0.68, 0.69), roughness: 0.4, metalness: 0.8 }), 'galv', BODIES.galv),
  };
  const coast = coastTexture(), waves = base.water.normalMap;
  const water = (family, body, o) => {
    const m = finish(new THREE.MeshStandardMaterial({ normalMap: waves, roughness: 0.1, metalness: 0 }), family, body, '', { water: true, ...o });
    m.userData.waterSurface = m.userData.noShadow = m.userData.noAOMesh = m.userData.noMirror = true;
    return m;
  };
  lib.sea = water('sea', sea, { decl: SHORE_DECL(coast.R), uniforms: { opCoast: { value: coast.tex } } });
  lib.sea.userData.waterDepth = 1.5;
  lib.lagoon = water('lagoon', lagoon, { decl: MIRROR_DECL, mirror: true });
  lib.lagoon.userData.waterDepth = OP_LAGOON.depth;
  libraries.set(base, lib);
  return lib;
}
