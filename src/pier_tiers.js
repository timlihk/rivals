// Per-tier scenery. Pier materials tagged 'full' carry detail only the desktop tiers draw; 'lite' ones are the
// cheaper stand-ins the tablet and lower tiers draw instead (tags: PIER_TAGS in src/pier_materials.js).
export const pierFullDetail = (level) => level === 'high' || level === 'ultra';
export function applyPierTier(world, level) {
  if (!world || world.userData.pierTier === level) return;
  const full = pierFullDetail(level);
  for (const o of world.children) {
    const t = o.material?.userData.pierTier;
    if (t) o.visible = (t === 'full') === full;
  }
  world.userData.pierTier = level;
}
