// Per-tier scenery of Headland Park. Trim materials made with parkTrim() carry detail only the desktop
// tiers draw; their meshes are hidden on the tablet and low tiers and never cast a shadow, so those tiers
// pay exactly what they paid before (src/oceanpark_runtime.js applies the tier when the map loads and
// whenever the quality preset changes).
import { classifyDevice } from './device_profile.js';

export const parkFullDetail = (level) => level === 'high' || level === 'ultra' || level === 'medium';

// Chamfers of the columns are baked into the merged world geometry, which no runtime tier can take back,
// so the device class decides them once, when the map is built: a phone or a tablet gets the plain boxes
// it had before, a desktop the rounded sections.
export const parkLeanDevice = (profile) => profile.cls !== 'desktop';
let leanBuild = null;
export function parkLeanBuild() {
  if (leanBuild === null) leanBuild = typeof window === 'undefined' ? false : parkLeanDevice(classifyDevice(navigator, window));
  return leanBuild;
}

const copies = new WeakMap();
// A copy of `mat` for desktop-only trim: receives shadows, never casts one, and hides on the lean tiers.
export function parkTrim(mat) {
  let m = copies.get(mat);
  if (!m) {
    m = mat.clone();
    m.onBeforeCompile = mat.onBeforeCompile;
    m.customProgramCacheKey = mat.customProgramCacheKey;
    m.userData = { ...mat.userData, noShadow: true, parkTier: 'full' };
    copies.set(mat, m);
  }
  return m;
}

// Shows the 'full' trim meshes on the desktop tiers and hides them on the others.
export function applyParkTier(world, level) {
  if (!world || world.userData.parkTier === level) return;
  const full = parkFullDetail(level);
  const walk = (list) => {
    for (const o of list) {
      const t = o.material?.userData.parkTier;
      if (t) o.visible = (t === 'full') === full;
      else if (o.isGroup) walk(o.children); // the backdrop builder's group (src/oceanpark_far.js)
    }
  };
  walk(world.children);
  world.userData.parkTier = level;
}
