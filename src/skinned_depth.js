// Sun-shadow depth material of skinned meshes. three.js draws every shadow caster without a
// customDepthMaterial with one shared depth material, and a material holds one program at a time: each soldier
// between two rigid casters made it look its program up twice (skinned, then rigid again), about seven lookups
// per shadow pass with eight soldiers on Harbour Pier, each building a parameter object and a cache key. Skinned
// casters share this material instead: the same shader as three's own (RGBA-packed depth), never switched.
import * as THREE from 'three';

let shared = null;

export function skinnedDepthMaterial() {
  if (!shared) {
    shared = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
    shared.name = 'skinned depth';
  }
  return shared;
}
