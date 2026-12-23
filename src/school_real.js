// Hillside School scanned surfaces: binds the scans a School body samples (src/school_real_config.js
// SC_REAL_KINDS) to each of its materials, the plain and the packed ones (src/school_look.js). The hook adds
// the scan library (src/peak_real_glsl.js) with the School's helpers (src/school_real_glsl.js), the shared scan
// uniforms (src/peak_real_state.js) and its relief after the library's own; the bodies' snippets do the rest.
// The program cache key changes with it ('-real'), so a hooked program is never shared with an unhooked one.
import { withAO } from './materials.js';
import { realDecl, realSample } from './peak_real_glsl.js';
import { bindSurfaces } from './peak_real_state.js';
import { SC_REAL_KINDS } from './school_real_config.js';
import { scRealCommon, SC_REAL_GRAD, SC_REAL_NORMAL } from './school_real_glsl.js';

// The scans a body kind samples ('scpropm', a packed copy, takes those of 'scprop').
export function scRealKeys(kind) {
  if (Object.hasOwn(SC_REAL_KINDS, kind)) return SC_REAL_KINDS[kind];
  const base = kind.endsWith('m') ? kind.slice(0, -1) : '';
  return Object.hasOwn(SC_REAL_KINDS, base) ? SC_REAL_KINDS[base] : [];
}

const PRE_END = 'vec2 nwStPert=V2(0.);';

// The fragment-shader text of the hook (exported for the tests).
export function scRealPatch(fs, keys) {
  const head = keys.map((k) => '#define PK_REAL_' + k + '\n').join('') + realDecl(keys) + keys.map(realSample).join('') + scRealCommon(keys);
  if (!fs.includes(PRE_END) || !fs.includes('#include <emissivemap_fragment>')) throw new Error('school_real: the surface library changed shape');
  return fs.replace('#include <common>', '#include <common>\n' + head)
    .replace(PRE_END, PRE_END + '\n' + SC_REAL_GRAD)
    .replace('#include <emissivemap_fragment>', SC_REAL_NORMAL + '#include <emissivemap_fragment>');
}

// mat: a School surface material (src/namwai_mats.js nwMat, already lit by scLit); kind: its body.
export function scReal(mat, kind) {
  const keys = scRealKeys(kind);
  if (!keys.length || mat.userData.scReal) return mat;
  mat.userData.scReal = keys;
  withAO(mat, mat.userData.aoKey + '-real', (s) => {
    bindSurfaces(s, keys);
    s.fragmentShader = scRealPatch(s.fragmentShader, keys);
  });
  return mat;
}
