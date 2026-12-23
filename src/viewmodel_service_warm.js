// A service weapon model (GLB from the weapons pack) that replaces the weapon in the hands is made ready before
// it is shown: its shader programs compiled in the background (renderer.compileAsync, against the view-model
// scene's lights and a render target of the composer's format, as the composer draws it) and its textures
// uploaded, so the frame that swaps it in does not compile or upload. Until then the model it replaces stays up.
import * as THREE from 'three';
import { texturesOf } from './viewmodel_warm.js';

let rt = null;
function target(g) {
  const src = g.post && g.post.composer && g.post.composer.readBuffer;
  const type = src ? src.texture.type : THREE.HalfFloatType, samples = src ? src.samples : 0;
  if (!rt || rt.texture.type !== type || rt.samples !== samples) {
    if (rt) rt.dispose();
    rt = new THREE.WebGLRenderTarget(1, 1, { type, samples });
  }
  return rt;
}

// g: the game; holder: the model's holder (already in the view-model scene, hidden). Never throws.
export async function warmServiceView(g, holder) {
  const r = g && g.renderer;
  if (!r || typeof r.compileAsync !== 'function' || !g.vmScene || !g.vmCamera) return;
  const prev = r.getRenderTarget();
  let ready;
  try {
    r.setRenderTarget(target(g));
    ready = r.compileAsync(holder, g.vmCamera, g.vmScene);
  } catch { return; } finally { r.setRenderTarget(prev); }
  try { await ready; } catch { return; }
  const seen = new Set();
  holder.traverse((o) => {
    if (!o.isMesh || !o.material) return;
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
      for (const t of texturesOf(m)) if (!seen.has(t)) { seen.add(t); try { r.initTexture(t); } catch { /* uploaded at first draw */ } }
    }
  });
}
