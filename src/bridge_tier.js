// Per-tier scenery of the Iron Bridge. bridgeFull(mat) makes a copy of a world material for detail only the
// desktop tiers draw (high, ultra); the other tiers hide it and draw exactly what they drew before. The copies
// share the source's shader hooks and program key, so no new program is compiled; each adds one merged mesh (one
// draw call) whatever it holds. main.js render() calls applyBridgeTier every
// frame on this map; it only walks the world when the quality level changes.
import { tint } from './material_tint.js';

export const bridgeFullDetail = (level) => level === 'high' || level === 'ultra';

const copies = [new WeakMap(), new WeakMap()]; // [casts a shadow, flat]
// shadow = false: the copy never casts a shadow (small trim the shadow map would only alias)
export function bridgeFull(mat, shadow = true) {
  const map = copies[shadow ? 0 : 1];
  let m = map.get(mat);
  if (!m) {
    m = mat.clone();
    m.onBeforeCompile = mat.onBeforeCompile;
    m.customProgramCacheKey = mat.customProgramCacheKey;
    m.userData = { ...mat.userData, bridgeTier: 'full', ...(shadow ? {} : { noShadow: true }) };
    map.set(mat, m);
  }
  return m;
}

// The other way round: a copy for what only the tiers without the desktop detail draw (the plain office blocks
// the modelled fronts replace). Hidden on high and ultra.
const lites = new WeakMap();
export function bridgeLite(mat) {
  let m = lites.get(mat);
  if (!m) {
    m = mat.clone();
    m.onBeforeCompile = mat.onBeforeCompile;
    m.customProgramCacheKey = mat.customProgramCacheKey;
    m.userData = { ...mat.userData, bridgeTier: 'lite' };
    lites.set(mat, m);
  }
  return m;
}

// The few desktop materials all the bridge detail shares (each is one draw call, none casts a shadow: the square
// cables and the members every tier draws already cast the shadows that read): the truss paint, galvanised
// steel (also the unlit lamp lenses), the pylons' painted concrete and a dark asphalt grey (patches, cast covers,
// the piers' tide band).
export function bridgeKit(M) {
  return {
    truss: bridgeFull(M.paint(0.42, 0.16, 0.1), false),
    galv: bridgeFull(M.paint(0.6, 0.62, 0.63), false),
    conc: bridgeFull(M.paint(0.55, 0.56, 0.57), false),
    dark: bridgeFull(tint(M.asphalt, 0.82, 0.82, 0.8), false),
  };
}

export function applyBridgeTier(world, level) {
  if (!world || world.userData.bridgeTier === level) return;
  const full = bridgeFullDetail(level);
  for (const o of world.children) {
    const tier = o.material?.userData?.bridgeTier;
    if (tier === 'full') o.visible = full; else if (tier === 'lite') o.visible = !full;
  }
  world.userData.bridgeTier = level;
}
