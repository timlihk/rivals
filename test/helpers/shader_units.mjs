// Texture units per fragment program: the counter shared by test/shader_units.test.mjs (Central) and
// test/school_real_units.test.mjs (Hillside School with its scanned surfaces). Each world material, GI-hooked as
// the game hooks it, is compiled to its fragment source the way three.js r170 would (material defines, the tier's
// directional shadow maps, chunks resolved) and the samplers its code uses are counted, an array by its length.
import * as THREE from 'three';
import { loadMaps } from './map_harness.mjs';

const { MAPS } = await loadMaps();
const { makeMaterials } = await import('../../src/materials.js');
const { WorldBuilder } = await import('../../src/geo.js');

export const MAX_UNITS = 16, SPARE = 1;
// tier -> sun shadow maps in the fragment program (ultra: two cascades, src/render_csm.js)
export const TIERS = { ultra: { ultra: true, dirShadows: 2 }, high: { ultra: false, dirShadows: 1 } };
const MAP_DEFINES = {
  map: 'USE_MAP', normalMap: 'USE_NORMALMAP', roughnessMap: 'USE_ROUGHNESSMAP', metalnessMap: 'USE_METALNESSMAP',
  aoMap: 'USE_AOMAP', emissiveMap: 'USE_EMISSIVEMAP', alphaMap: 'USE_ALPHAMAP', lightMap: 'USE_LIGHTMAP', bumpMap: 'USE_BUMPMAP',
};

function realMaterials() {
  const tex = () => { const t = new THREE.Texture(); t.clone = () => tex(); return t; };
  const T = new Proxy({}, { get: (t, k) => (k in t ? t[k] : (t[k] = { map: tex(), normalMap: tex(), orm: tex() })) });
  return makeMaterials(T);
}

// The built world group of a map (its materials as the game makes them, every texture a stand-in).
export function mapGroup(key) {
  const wb = new WorldBuilder(), warn = console.warn;
  console.warn = () => {};
  try { MAPS[key].build(wb, realMaterials(), new Proxy({}, { get: () => null })); } finally { console.warn = warn; }
  return wb.build();
}

function prefix(mat, dirShadows) {
  const d = ['STANDARD', 'USE_ENVMAP', 'ENVMAP_TYPE_CUBE_UV', 'ENVMAP_MODE_REFLECTION', 'USE_SHADOWMAP', 'SHADOWMAP_TYPE_PCF_SOFT', 'USE_FOG', 'FOG_EXP2'];
  for (const [k, def] of Object.entries(MAP_DEFINES)) if (mat[k]) d.push(def);
  if (mat.normalMap) d.push('USE_NORMALMAP_TANGENTSPACE');
  if (mat.vertexColors) d.push('USE_COLOR');
  if (mat.side === THREE.DoubleSide) d.push('DOUBLE_SIDED');
  const nums = { NUM_DIR_LIGHTS: dirShadows, NUM_DIR_LIGHT_SHADOWS: dirShadows };
  return { flags: new Set(d), values: new Map(Object.entries(nums)) };
}

const resolve = (src) => src.replace(/^[ \t]*#include +<(\w+)>/gm, (m, name) => {
  if (!(name in THREE.ShaderChunk)) throw new Error('no chunk ' + name);
  return resolve(THREE.ShaderChunk[name]);
});

// A small GLSL preprocessor: #define / #undef, #if / #ifdef / #ifndef / #elif / #else / #endif, macros expanded by
// name where they are defined (enough to see which identifiers the code names; argument lists are left in place).
function preprocess(src, { flags, values }) {
  const macros = new Map([...flags].map((f) => [f, ''])); for (const [k, v] of values) macros.set(k, String(v));
  const num = (e) => {
    const js = e.replace(/defined\s*\(\s*(\w+)\s*\)|defined\s+(\w+)/g, (m, a, b) => (macros.has(a || b) ? '1' : '0'))
      .replace(/\b[A-Za-z_]\w*\b/g, (n) => (macros.has(n) && /^[\d.\s]+$/.test(macros.get(n)) ? macros.get(n) : '0'));
    return !!Function('return (' + js + ');')();
  };
  const out = [], stack = []; // each entry: [this branch on, some branch taken]
  const on = () => stack.every((s) => s[0]);
  for (const line of src.split('\n')) {
    const t = line.trim(); let m;
    if ((m = t.match(/^#\s*if(n?)def\s+(\w+)/))) { const v = macros.has(m[2]) !== !!m[1]; stack.push([v, v]); continue; }
    if ((m = t.match(/^#\s*if\s+(.*)$/))) { const v = on() && num(m[1]); stack.push([v, v]); continue; }
    if ((m = t.match(/^#\s*elif\s+(.*)$/))) { const s = stack[stack.length - 1], v = !s[1] && num(m[1]); s[0] = v; s[1] = s[1] || v; continue; }
    if (/^#\s*else\b/.test(t)) { const s = stack[stack.length - 1]; s[0] = !s[1]; s[1] = true; continue; }
    if (/^#\s*endif\b/.test(t)) { stack.pop(); continue; }
    if (!on()) continue;
    if ((m = t.match(/^#\s*define\s+(\w+)(\([^)]*\))?\s*(.*)$/))) { macros.set(m[1], m[3].trim()); continue; }
    if ((m = t.match(/^#\s*undef\s+(\w+)/))) { macros.delete(m[1]); continue; }
    if (t.startsWith('#')) continue;
    let text = line; // expanded with the macros defined so far
    for (let i = 0; i < 4; i++) text = text.replace(/\b[A-Za-z_]\w*\b/g, (n) => (macros.has(n) && macros.get(n) !== '' ? macros.get(n) : n));
    out.push(text);
  }
  return { code: out.join('\n'), macros };
}

// samplers the code names outside their declarations, each counted by its array length
export function samplerUnits(fragmentShader, defs) {
  const { code, macros } = preprocess(resolve(fragmentShader), defs);
  const decl = /uniform\s+(?:(?:lowp|mediump|highp)\s+)?(?:[iu]?sampler\w+)\s+([^;]+);/g;
  const body = code.replace(decl, ' ');
  const used = [];
  for (const m of code.matchAll(decl)) {
    for (const part of m[1].split(',')) {
      const d = part.trim().match(/^(\w+)\s*(?:\[\s*(\w+)\s*\])?/);
      if (!d || !new RegExp('\\b' + d[1] + '\\b').test(body)) continue;
      const n = d[2] ? Number(macros.get(d[2]) ?? d[2]) : 1;
      used.push({ name: d[1], units: Number.isFinite(n) ? n : 1 });
    }
  }
  return used;
}

export function programs(group, tier) {
  const seen = new Map();
  group.traverse((o) => {
    if (!o.isMesh) return;
    for (const mat of Array.isArray(o.material) ? o.material : [o.material]) {
      if (!mat || !mat.isMeshStandardMaterial || typeof mat.onBeforeCompile !== 'function') continue;
      const key = mat.customProgramCacheKey() + '|' + Object.keys(MAP_DEFINES).filter((k) => mat[k]).join(',') + '|' + mat.side + mat.vertexColors;
      if (seen.has(key)) continue;
      const lib = THREE.ShaderLib.physical;
      const shader = { uniforms: THREE.UniformsUtils.clone(lib.uniforms), vertexShader: lib.vertexShader, fragmentShader: lib.fragmentShader, defines: {} };
      mat.onBeforeCompile(shader, null);
      const used = samplerUnits(shader.fragmentShader, prefix(mat, tier.dirShadows));
      seen.set(key, { name: mat.name || '(' + key.split('|')[0] + ')', used, units: used.reduce((s, u) => s + u.units, 0) });
    }
  });
  return [...seen.values()];
}

