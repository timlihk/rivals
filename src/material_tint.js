// Shared photo-material tint. The Iron Bridge deck, banks and office blocks that used to live here
// left with that map; namwai, school, town and the other remaining maps still tint a source material.
import * as THREE from 'three';

// Same photo texture and shader hooks as `src`, with its own colour (cached per source + colour).
const tints = new Map();
export function tint(src, r, g, b) {
  const key = src.uuid + r + ',' + g + ',' + b;
  if (tints.has(key)) return tints.get(key);
  const m = new THREE.MeshStandardMaterial({
    map: src.map, normalMap: src.normalMap, roughnessMap: src.roughnessMap, metalnessMap: src.metalnessMap, aoMap: src.aoMap,
    roughness: src.roughness, metalness: src.metalness, color: new THREE.Color().setRGB(r, g, b, THREE.SRGBColorSpace),
  });
  m.onBeforeCompile = src.onBeforeCompile;
  m.customProgramCacheKey = src.customProgramCacheKey;
  m.userData.aoHooked = true;
  tints.set(key, m);
  return m;
}
