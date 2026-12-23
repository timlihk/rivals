// GTAO in a sub-rectangle of its targets (src/world_rect.js): while the desktop world scale is below
// 1, the AO pass (src/render_passes.js ScaledGTAOPass) draws its normals, AO and denoise into the lower-left corner
// of its full-size targets and blends into the world's corner of the scene target. Its programs read their textures
// through rectUv(uv) = min(uv * k, last texel centre); at scale 1, k = 1 and the clamp is the edge texel the
// sampler's clamp-to-edge returns anyway, so the image is the same. The patch is applied to the shader strings once,
// before the first compile: a level step only changes the uniforms below.
import * as THREE from 'three';
import { rectUv, scaledRect } from './world_rect.js';

const DECL = '\nuniform vec2 uRectK, uRectMax;\nvec2 rectUv(vec2 uv) { return min(uv * uRectK, uRectMax); }\n';

// Every normalized-uv read of the AO's own textures goes through rectUv (texel reads by integer coordinate are only
// used by the depth-normal fallback, which this pass does not use: its normals come from tNormal).
export function patchRectShader(src) {
  let out = src
    .replace(/textureLod\(\s*tDepth\s*,\s*uv\.xy\s*,\s*0\.0\s*\)/g, 'textureLod(tDepth, rectUv(uv.xy), 0.0)')
    .replace(/textureLod\(\s*tNormal\s*,\s*uv\s*,\s*0\.\s*\)/g, 'textureLod(tNormal, rectUv(uv), 0.)')
    .replace(/textureLod\(\s*tDiffuse\s*,\s*(sampleUv|vUv)\s*,\s*0\.0\s*\)/g, 'textureLod(tDiffuse, rectUv($1), 0.0)')
    .replace(/texture2D\(\s*tDiffuse\s*,\s*vUv\s*\)/g, 'texture2D(tDiffuse, rectUv(vUv))');
  // the declaration goes after the last uniform / include block line that precedes the first function
  const at = out.indexOf('#include <packing>');
  if (at >= 0) out = out.slice(0, at + '#include <packing>'.length) + DECL + out.slice(at + '#include <packing>'.length);
  else out = out.replace('varying vec2 vUv;', 'varying vec2 vUv;' + DECL);
  return out;
}

const rectUniforms = () => ({ uRectK: { value: new THREE.Vector2(1, 1) }, uRectMax: { value: new THREE.Vector2(1, 1) } });

// Patch the three materials of a GTAOPass (AO, denoise, blend) and share one pair of rect uniforms between them:
// they all read textures of the same size (the AO targets).
export function installGtaoRect(pass) {
  const u = rectUniforms();
  for (const m of [pass.gtaoMaterial, pass.pdMaterial, pass.blendMaterial]) {
    m.fragmentShader = patchRectShader(m.fragmentShader);
    Object.assign(m.uniforms, u);
    m.needsUpdate = true;
  }
  pass.rectUniforms = u;
  return u;
}

// Point the pass at the world rect [w, h] (chain pixels). Its targets stay as they are; the AO's own rect is the
// world rect at the pass's share (aoScale), its resolution uniforms follow the rect (noise tiling, screen radius).
export function applyGtaoRect(pass, worldWH) {
  const t = pass.normalRenderTarget;
  const tw = t.width, th = t.height;
  const [w, h] = worldWH ? scaledRect(worldWH, pass.scale, [tw, th]) : [tw, th];
  for (const rt of [pass.normalRenderTarget, pass.gtaoRenderTarget, pass.pdRenderTarget]) rt.viewport.set(0, 0, w, h);
  pass.gtaoMaterial.uniforms.resolution.value.set(w, h);
  pass.pdMaterial.uniforms.resolution.value.set(w, h);
  const { k, max } = rectUv([w, h], [tw, th]);
  pass.rectUniforms.uRectK.value.set(k[0], k[1]);
  pass.rectUniforms.uRectMax.value.set(max[0], max[1]);
  return [w, h];
}
