// Shadow budget of Headland Park: everything outside the play area (the headland terrain, the islands, cliff
// rocks, the Ferris wheel, the coaster tails, the cable car line, backdrop buildings) is collected in a
// second WorldBuilder whose merged meshes never draw into the sun shadow map, and thin pieces inside the
// play area (railing balusters) use a non-casting copy of their material. The tablet and low tiers redraw
// the shadow map every second frame, so these meshes cost one pass instead of two.
import { WorldBuilder } from './geo.js';
import { OP_FAR } from './oceanpark_config.js';
import { OP_PLAY } from '../assets/maps/hk_oceanpark/oceanpark_data.js';

// True when (x, z) is close enough to the play rectangle that its shadow can fall on playable ground.
// Sun sits to the south (+z), so south/east/west margins reach play while far north never casts south into play.
export function castsIntoPlay(x, z, margin = OP_FAR.margin) {
  return x > OP_PLAY.minX - margin && x < OP_PLAY.maxX + margin && z > OP_PLAY.minZ - 2 && z < OP_PLAY.maxZ + margin;
}

// A builder for backdrop geometry (colliders added to it are handed on to the main builder).
export function farBuilder() {
  return new WorldBuilder();
}

// Merges the backdrop builder and hangs its meshes, shadow casting off, under the main builder's group.
export function flushFar(b, far) {
  const group = far.build();
  group.traverse((o) => { if (o.isMesh) o.castShadow = false; });
  b.group.add(group);
  for (const c of far.colliders) b.colliders.push(c);
  return group;
}

// A copy of `mat` that receives shadows but never casts one (same shader hooks, so the same program).
const copies = new WeakMap();
export function noCast(mat) {
  if (copies.has(mat)) return copies.get(mat);
  const m = mat.clone();
  m.onBeforeCompile = mat.onBeforeCompile;
  m.customProgramCacheKey = mat.customProgramCacheKey;
  m.userData = { ...mat.userData, noShadow: true };
  copies.set(mat, m);
  return m;
}
