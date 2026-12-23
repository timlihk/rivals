// What the world's materials do while the composer's TAA runs (src/taa_pass.js; tunables in config_camera.js TAA).
//   cut-outs   alphaToCoverage is off: without MSAA its ramp would be drawn solid and every leaf would grow by
//              half a pixel (src/leaf_edge.js keeps a plain cut when the define is gone). The jitter resolves the
//              edge over frames instead, and the pixel carries TAA.cutoutTag in the scene alpha so the resolve can
//              give wind-swayed leaves (no motion vectors) their own history cap.
//   detail     base colour and normal maps sample TAA.lodBias mips sharper: the jitter averages the extra detail
//              out, so a still frame keeps the texture detail MSAA gave it instead of a pixel-wide box blur.
// Both are material defines, so a switch recompiles the programs once. The scene is walked when the state
// changes and then once every TAA.materialScan frames, for meshes streamed in afterwards.
import * as THREE from 'three';
import { TAA } from './config_camera.js';

const BIAS = 'TAA_LOD_BIAS';
const CUT = 'TAA_CUTOUT';

// The chunk patches are inert without the defines, so every other tier compiles exactly as before.
function patchChunks(chunks) {
  if (chunks.map_fragment.includes(BIAS)) return;
  chunks.map_fragment = chunks.map_fragment.replace('texture2D( map, vMapUv )',
    `texture2D( map, vMapUv\n#ifdef ${BIAS}\n, ${BIAS}\n#endif\n)`);
  chunks.normal_fragment_maps = chunks.normal_fragment_maps.split('texture2D( normalMap, vNormalMapUv )').join(
    `texture2D( normalMap, vNormalMapUv\n#ifdef ${BIAS}\n, ${BIAS}\n#endif\n)`);
  chunks.opaque_fragment += `\n#ifdef ${CUT}\ngl_FragColor.a = ${TAA.cutoutTag.toFixed(3)};\n#endif\n`;
}
patchChunks(THREE.ShaderChunk);

const setDefine = (m, key, value) => {
  const has = m.defines && key in m.defines;
  if (value == null ? !has : has && m.defines[key] === value) return false;
  if (value == null) delete m.defines[key];
  else m.defines = { ...(m.defines || {}), [key]: value };
  return true;
};

// One material into (on) or out of (off) the TAA state. Returns true when it needs a recompile.
export function taaMaterial(m, on) {
  if (!m || m.isShaderMaterial && !m.lights && !m.map) return false; // full-screen and helper shaders
  const ud = m.userData;
  let dirty = false;
  if (m.alphaToCoverage || ud.taaA2c) {
    ud.taaA2c = true;
    if (m.alphaToCoverage === on) { m.alphaToCoverage = !on; dirty = true; }
  }
  const cutout = m.alphaTest > 0 && !m.transparent;
  dirty = setDefine(m, CUT, on && cutout ? '1' : null) || dirty;
  // a shader that samples its own maps reads the bias and writes the tag itself (userData.taaBias, e.g. Peak woodland)
  dirty = setDefine(m, 'TAA_CUTOUT_TAG', on && cutout && ud.taaBias ? TAA.cutoutTag.toFixed(3) : null) || dirty;
  dirty = setDefine(m, BIAS, on && TAA.lodBias && (m.map || m.normalMap || ud.taaBias) ? TAA.lodBias.toFixed(2) : null) || dirty;
  if (dirty) m.needsUpdate = true;
  return dirty;
}

// Walks the scene; returns the number of materials changed.
export function taaMaterials(root, on) {
  let n = 0;
  const seen = new Set();
  root?.traverse((o) => {
    const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
    for (const m of mats) {
      if (seen.has(m)) continue;
      seen.add(m);
      if (taaMaterial(m, on)) n++;
    }
  });
  return n;
}
