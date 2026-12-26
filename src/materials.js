// PBR material library built on the photo-scanned texture sets (textures.js / assets_env.js).
import { finiteGuard } from './shader_finite.js';
import * as THREE from 'three';
import { weatherShader } from './weather_surface.js';
import { surfaceShader, surfaceKey } from './surface_detail.js';
import { makeWorldMaterials } from './materials_world.js';
import './three_fixes.js';

// World-position varying shared by the world shaders (GI volume, weather, surface detail). The baked
// sky-visibility volume this hook once sampled (aoVol, never filled since its bake was replaced by the GI
// volume, src/gi_shader.js) is gone: it cost every world material a texture unit and multiplied by 1.
// aoMix stays as that factor's name for the hooks that read it (src/soldier_team_shader.js).
const AO_FS_DECL = 'varying vec3 vWPosAO;';
const AO_FS = 'float aoMix = 1.0;';
// A packed ORM set (pbr() below binds set.orm as roughness, metalness and AO map) costs one texture unit,
// not three: metalness (b) and AO (r) read the same texture through the roughness map's sampler and UV
// (the same texture has the same uv channel and transform). WebGL allows 16 units per fragment shader and
// Central's ultra road needs every one it can keep (test/shader_units.test.mjs).
const MAIN_RE = /void\s+main\s*\(\s*\)\s*\{/;
const ORM_SHARE = { metalnessMap: ['METALNESSMAP', 'vMetalnessMapUv'], aoMap: ['AOMAP', 'vAoMapUv'] };
export function ormShared(mat) {
  const r = mat && mat.roughnessMap;
  return r ? Object.keys(ORM_SHARE).filter((k) => mat[k] === r) : [];
}
function shareOrmSampler(shader, mat) {
  const shared = ormShared(mat);
  if (!shared.length) return;
  const defs = shared.map((k) => `#ifdef USE_${ORM_SHARE[k][0]}\n#define ${k} roughnessMap\n#define ${ORM_SHARE[k][1]} vRoughnessMapUv\n#endif`);
  shader.fragmentShader = shader.fragmentShader.replace(MAIN_RE, (m) => '#ifdef USE_ROUGHNESSMAP\n' + defs.join('\n') + '\n#endif\n' + m);
}
// Adds the world-position varying to a material. Safe to call again to chain an extra shader hook (hooks run in
// order; the surface-detail layer, src/surface_detail.js, always runs last because it resolves the
// chunk includes the other hooks anchor on).
export function withAO(mat, key, extra) {
  if (mat.userData.aoHooked) {
    if (mat.userData.aoHooks) { if (extra) mat.userData.aoHooks.push(extra); } else {
      const prev = mat.onBeforeCompile; // a copy that shares another material's hook (tint, strata)
      mat.onBeforeCompile = function (shader) { if (prev) prev.call(this, shader); if (extra) extra(shader); };
    }
  } else {
    const prev = mat.onBeforeCompile, hooks = extra ? [extra] : [];
    mat.userData.aoHooked = true;
    Object.defineProperty(mat.userData, 'aoHooks', { value: hooks, enumerable: false }); // not cloned / serialised
    mat.onBeforeCompile = function (shader) {
      const self = this && this.isMaterial ? this : mat; // a tinted copy or clone that shares this hook
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vWPosAO;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWPosAO = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\n' + AO_FS_DECL)
        .replace('#include <aomap_fragment>', '#include <aomap_fragment>\n' + AO_FS);
      weatherShader(shader, key, mat); // wet ground / snow cover (src/weather_surface.js)
      if (prev) prev(shader);
      for (const h of hooks) h(shader);
      surfaceShader(shader, mat);
      shareOrmSampler(shader, self);
      shader.fragmentShader = finiteGuard(shader.fragmentShader); // src/shader_finite.js
    };
  }
  mat.userData.aoKey = key;
  mat.customProgramCacheKey = function () { return mat.userData.aoKey + surfaceKey(mat) + (ormShared(this && this.isMaterial ? this : mat).length ? '|orm' : ''); };
  return mat;
}
// World-position varying + macro-variation sampler shared by the ground materials.
const WPOS_VS = (vs) => vs
  .replace('#include <common>', '#include <common>\nvarying vec3 vWPos;')
  .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
const MACRO_DECL = '#include <common>\nuniform sampler2D macroMap;\nvarying vec3 vWPos;';
const MACRO_SAMPLE = [
  'vec3 macro = texture2D(macroMap, vWPos.xz / 68.0 + 0.37).rgb;',
  'vec3 macro2 = texture2D(macroMap, vWPos.xz / 23.0 + 0.11).rgb;',
].join('\n');

// Sand / deck: large-scale tone and grime variation only.
function groundCompile(macroMap) {
  return (shader) => {
    shader.uniforms.macroMap = { value: macroMap };
    shader.vertexShader = WPOS_VS(shader.vertexShader);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', MACRO_DECL)
      .replace('#include <map_fragment>', [
        '#include <map_fragment>', MACRO_SAMPLE,
        'diffuseColor.rgb *= mix(0.86, 1.08, macro.r) * mix(1.0, 0.86, macro.b * 0.7);',
      ].join('\n'));
  };
}

// Concrete yard: macro variation, wet puddles, sawn slab joints every FLOOR_JOINT metres.
const FLOOR_JOINT = '4.0';
function floorCompile(macroMap) {
  return (shader) => {
    shader.uniforms.macroMap = { value: macroMap };
    shader.vertexShader = WPOS_VS(shader.vertexShader);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', MACRO_DECL)
      .replace('#include <map_fragment>', [
        '#include <map_fragment>', MACRO_SAMPLE,
        'vec2 jg = abs(fract(vWPos.xz / ' + FLOOR_JOINT + ' + 0.5) - 0.5) * ' + FLOOR_JOINT + ';',
        'float jd = min(jg.x, jg.y);',
        'float jaa = max(fwidth(jd), 1e-4);',
        'float joint = 1.0 - smoothstep(0.004, 0.004 + jaa * 1.5, jd);',
        'float jdirt = 1.0 - smoothstep(0.0, 0.06 + jaa, jd);',
        'float wet = smoothstep(0.705, 0.75, macro.g * 0.8 + macro2.r * 0.2);',
        'diffuseColor.rgb *= mix(0.88, 1.07, macro.r) * mix(1.0, 0.88, macro.b * 0.7);',
        'diffuseColor.rgb *= (1.0 - 0.6 * joint) * (1.0 - 0.12 * jdirt);',
        'diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.55, wet);',
      ].join('\n'))
      .replace('#include <roughnessmap_fragment>', [
        '#include <roughnessmap_fragment>',
        'roughnessFactor = mix(mix(roughnessFactor, 0.03, wet), 1.0, joint);',
      ].join('\n'))
      .replace('#include <normal_fragment_maps>', [
        '#include <normal_fragment_maps>',
        'normal = normalize(mix(normal, nonPerturbedNormal, wet * 0.97));',
      ].join('\n'));
  };
}

// Tinted paint layer with the photographed rust composited back on top (texture alpha = rust mask).
// A world-space macro lookup fades the rust in patches so repeated tiles do not show the same streaks.
function rustCompile(amount, macroMap) {
  return (shader) => {
    shader.uniforms.rustAmt = { value: amount };
    shader.uniforms.macroMap = { value: macroMap };
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float rustAmt;\nuniform sampler2D macroMap;')
      .replace('#include <map_fragment>', [
        '#include <map_fragment>',
        'float rustVar = texture2D(macroMap, (vWPosAO.xz + vWPosAO.y * 0.37) / 9.0).g;',
        'float rustK = sampledDiffuseColor.a * rustAmt * smoothstep(0.42, 0.68, rustVar);',
        'diffuseColor.rgb = mix(diffuseColor.rgb, sampledDiffuseColor.rgb, rustK);',
      ].join('\n'));
  };
}

export function makeMaterials(T) {
  const M = {};
  const pbr = (set, o = {}) => withAO(new THREE.MeshStandardMaterial({
    map: set.map, normalMap: set.normalMap, roughnessMap: set.orm, metalnessMap: set.orm, aoMap: set.orm,
    roughness: 1, metalness: 1, ...o,
  }), 'pbr');
  const srgb = (r, g, b) => new THREE.Color().setRGB(r, g, b, THREE.SRGBColorSpace);

  // Concrete yard: photo slab texture, sawn joints on a world-space grid, large-scale tone / grime
  // variation so the tile never reads as a repeat, and wet patches that turn into mirror puddles.
  M.floor = withAO(pbr(T.floor), 'floor-macro', floorCompile(T.macro));
  M.wall = pbr(T.wall);
  M.wood = pbr(T.wood);
  M.tread = pbr(T.tread);
  M.asphalt = pbr(T.asphalt);

  // Painted steel and corrugated container steel share one approach: the texture's neutral paint
  // layer is tinted by the material colour and the photographed rust (alpha mask) shows through.
  const paintCache = new Map();
  M.paint = (r, g, b, o = {}) => {
    const key = r + ',' + g + ',' + b + ',' + (o.rough || 0);
    if (!paintCache.has(key)) paintCache.set(key, withAO(pbr(T.paint, { color: srgb(r, g, b) }), 'paint-rust', rustCompile(0.85, T.macro)));
    return paintCache.get(key);
  };
  const corrCache = new Map();
  M.corr = (r, g, b) => {
    const key = r + ',' + g + ',' + b;
    if (!corrCache.has(key)) {
      // some boxes are freshly painted, some badly weathered
      const amt = 0.45 + 0.55 * Math.abs(Math.sin(r * 91.7 + g * 47.3 + b * 13.1));
      corrCache.set(key, withAO(pbr(T.corr, { color: srgb(r, g, b) }), 'paint-rust', rustCompile(amt, T.macro)));
    }
    return corrCache.get(key);
  };

  M.steel = M.paint(0.20, 0.21, 0.22);
  M.rail = M.paint(0.80, 0.60, 0.08);
  M.rubber = new THREE.MeshStandardMaterial({ color: 0x0c0c0d, roughness: 0.9, metalness: 0 });
  M.glass = new THREE.MeshStandardMaterial({ color: 0x8fa3b3, roughness: 0.06, metalness: 0.85 });
  M.lampOff = new THREE.MeshStandardMaterial({ color: 0xd8d8d0, roughness: 0.25, metalness: 0.1, emissive: 0xfff2d0, emissiveIntensity: 0.15 });
  M.cone = new THREE.MeshStandardMaterial({ color: srgb(0.85, 0.27, 0.05), roughness: 0.55 });
  M.coneWhite = new THREE.MeshStandardMaterial({ color: srgb(0.85, 0.85, 0.82), roughness: 0.5 });
  for (const k of ['rubber', 'glass', 'lampOff', 'cone', 'coneWhite']) withAO(M[k], 'simple');

  // --- shared surfaces (pier, bridge, town)
  M.sand = withAO(pbr(T.sand), 'ground-macro', groundCompile(T.macro));
  M.planks = withAO(pbr(T.planks), 'ground-macro', groundCompile(T.macro));
  M.stone = pbr(T.stone);
  M.clay = withAO(new THREE.MeshStandardMaterial({ color: srgb(0.62, 0.36, 0.22), roughness: 0.8 }), 'simple');
  M.marble = pbr(T.stone, { color: new THREE.Color(1.06, 1.05, 1.03) });
  M.water = withAO(new THREE.MeshStandardMaterial({
    color: srgb(0.05, 0.13, 0.16), roughness: 0.09, metalness: 0.7,
    normalMap: T.waterN, normalScale: new THREE.Vector2(0.6, 0.6),
  }), 'water');
  M.water.userData.noShadow = true;
  return makeWorldMaterials(M, T, pbr);
}
