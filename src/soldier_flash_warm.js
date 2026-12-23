// Every hit-flash program a soldier can need at the running tier, for the match warm-up (src/match_prep.js).
// The flash copy of the shared soldier material (src/soldier_team_shader.js flashMaterial) is one of them. A flash
// copy of a second soldier_atlas material with STANDARD alone, a clone of the shared one, compiled in play in about
// 1 run in 20 (183-283 ms frames) before its source was found, so these programs are compiled
// behind the loading veil too: STANDARD alone, and STANDARD with the figure AA defines (src/soldier_aa.js) that a
// tracked copy takes on. A flash copy and its base share the cache key function, so one stand-in per define set
// also covers a plain body drawn with that set.
import { baseMaterial, flashHooks, flashMaterial } from './soldier_team_shader.js';

const AA_KEYS = ['TABLET_FIGURE', 'MSAA_FIGURE', 'TAA_FIGURE'];
const definesKey = (d) => Object.keys(d || {}).sort().map((k) => k + '=' + d[k]).join(',');
const standIns = new WeakMap();

function warmSets(mat) {
  const aa = {};
  for (const k of AA_KEYS) if (k in (mat.defines || {})) aa[k] = mat.defines[k];
  return [{ ...mat.defines }, { STANDARD: '' }, { STANDARD: '', ...aa }];
}

function standIn(mat, defines) {
  let byKey = standIns.get(mat);
  if (!byKey) { byKey = new Map(); standIns.set(mat, byKey); }
  const k = definesKey(defines);
  let w = byKey.get(k);
  if (!w) {
    w = flashHooks(mat, mat.clone());
    w.defines = { ...defines };
    byKey.set(k, w);
  }
  return w;
}

// The flash copy drawn in play first, then one stand-in for each other define set (duplicates dropped).
export function flashWarmMaterials(mat) {
  mat = baseMaterial(mat);
  const f = flashMaterial(mat), seen = new Set([definesKey(mat.defines)]), out = [f];
  for (const d of warmSets(mat).slice(1)) {
    const k = definesKey(d);
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(standIn(mat, d));
  }
  return out;
}
