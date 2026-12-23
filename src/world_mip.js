// Negative mip bias for the world while it is drawn below the chain size (src/post.js, desktop world scale).
// A smaller world picks coarser mips (the texel follows the low-resolution pixel), which the upscale then has to
// sharpen back. A bias of about log2(scale) picks the mips native resolution would. Cut-outs (alphaTest) are left
// out: a sharper alpha mip makes leaf edges crawl. Uses the TAA detail define of src/taa_materials.js (the
// chunks it patches read `TAA_LOD_BIAS`); never touches a material while the TAA owns that define.
const BIAS = 'TAA_LOD_BIAS';

const setDefine = (m, value) => {
  const has = m.defines && BIAS in m.defines;
  if (value == null ? !has : has && m.defines[BIAS] === value) return false;
  if (value == null) { const { [BIAS]: _, ...rest } = m.defines; m.defines = rest; }
  else m.defines = { ...(m.defines || {}), [BIAS]: value };
  m.needsUpdate = true;
  return true;
};

// bias 0 (or null) takes the define off again. Returns the number of materials changed.
export function worldMipBias(root, bias) {
  const v = bias ? bias.toFixed(2) : null;
  const seen = new Set();
  let n = 0;
  root?.traverse((o) => {
    const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
    for (const m of mats) {
      if (seen.has(m)) continue;
      seen.add(m);
      if (m.isShaderMaterial && !m.lights) continue;
      if (m.alphaTest > 0 || m.alphaToCoverage || m.userData.taaA2c || m.userData.taaBias) continue;
      if (!(m.map || m.normalMap)) continue;
      if (m.userData.worldMip === undefined && m.defines && BIAS in m.defines) continue; // the TAA's
      m.userData.worldMip = v;
      if (setDefine(m, v)) n++;
    }
  });
  return n;
}
