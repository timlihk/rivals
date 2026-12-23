// Shadow-budget helpers for The Peak: backdrop terrain, Central skyline, Kowloon ridge, far trees and
// viaduct substructure build into a secondary WorldBuilder whose meshes never draw into the sun shadow map.
// Thin play-area railings / balustrades use noCast() so they still receive shadows without wasting shadow tris.
import { WorldBuilder } from './geo.js';
import { PEAK_BOUNDS } from './peak_config.js';

export function castsIntoPlay(x, z, margin = 16) {
  return x > PEAK_BOUNDS.minX - margin && x < PEAK_BOUNDS.maxX + margin &&
    z > PEAK_BOUNDS.minZ - margin && z < PEAK_BOUNDS.maxZ + margin;
}

export function farBuilder() {
  return new WorldBuilder();
}

export function flushFar(b, far) {
  const group = far.build();
  group.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = false;
    o.userData.noGTAO = true; // hundreds of metres out: screen-space AO adds nothing, the normal pass costs a full redraw
    if (o.material?.userData?.noReceiveShadow) o.receiveShadow = false;
  });
  b.group.add(group);
  for (const c of far.colliders) b.colliders.push(c);
  return group;
}

const copies = new WeakMap();
export function noCast(mat) {
  if (copies.has(mat)) return copies.get(mat);
  const m = mat.clone();
  m.onBeforeCompile = mat.onBeforeCompile;
  m.customProgramCacheKey = mat.customProgramCacheKey;
  m.userData = { ...mat.userData, noShadow: true, noCastSource: mat };
  copies.set(mat, m);
  return m;
}
