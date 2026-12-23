// Frees the GPU copy of textures the arena no longer draws. A map switch used to leave the old world's
// own textures (the Hong Kong sign atlas and display canvases, decals) on the GPU for the rest of the
// session; on tablet and low the prop models that a map loads but does not place are trimmed too.
// dispose() only drops the GPU copy: three uploads the texture again from its image if it is ever drawn,
// so only textures that still hold a CPU image are released (never the photo slots, whose image is a
// placeholder once WebGL owns the pixels, nor render-target textures).

// Every texture referenced by the materials (and shader uniforms) of the meshes under the roots.
export function texturesOf(roots, out = new Set()) {
  for (const root of roots) {
    root?.traverse?.((o) => {
      if (!o.material) return;
      for (const m of Array.isArray(o.material) ? o.material : [o.material]) addMaterial(m, out);
    });
  }
  return out;
}

export function addMaterial(m, out) {
  if (!m) return out;
  for (const v of Object.values(m)) if (v && v.isTexture) out.add(v);
  if (m.uniforms) for (const u of Object.values(m.uniforms)) if (u && u.value && u.value.isTexture) out.add(u.value);
  if (m.userData) for (const v of Object.values(m.userData)) if (v && v.isTexture) out.add(v); // e.g. hk_display.js displayMap
  return out;
}

export function releasable(t) {
  if (!t || !t.isTexture || t.isRenderTargetTexture) return false;
  if (t.userData && t.userData.uploadedSize) return false; // photo slot: the pixels live only on the GPU
  const img = t.image;
  if (!img) return false;
  if (typeof img.close === 'function') return false; // ImageBitmap: may be closed already
  return true;
}

// Disposes candidates that are neither in use nor kept. Returns how many were released.
export function releaseUnused(candidates, inUse, keep = new Set()) {
  let n = 0;
  for (const t of candidates) {
    if (inUse.has(t) || keep.has(t) || !releasable(t)) continue;
    t.dispose();
    n++;
  }
  return n;
}

// The photo slots of assets_env.js are managed by their own loader.
export function photoSlots(env) {
  const out = new Set();
  for (const set of Object.values(env?.tex || {})) for (const t of Object.values(set)) if (t && t.isTexture) out.add(t);
  return out;
}

// After a world change: release what the old world used and the new scene does not.
export function releaseWorldTextures(game, oldTextures, extra = []) {
  const inUse = texturesOf([game.scene, game.vmScene]);
  const candidates = new Set([...oldTextures, ...extra]);
  return releaseUnused(candidates, inUse, photoSlots(game.envAssets));
}
