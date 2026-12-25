// Sun-shadow depth material of skinned meshes. three.js draws every shadow caster without a
// customDepthMaterial with one shared depth material, and a material holds one program at a time: each soldier
// between two rigid casters made it look its program up twice (skinned, then rigid again), about seven lookups
// per shadow pass with eight soldiers on Harbour Pier, each building a parameter object and a cache key. Skinned
// casters share this material instead: the same shader as three's own (RGBA-packed depth), never switched.
import * as THREE from 'three';
import { LOOK_DEPTH_HIDE, LOOK_DEPTH_PARS } from './soldier_look_shader.js';

let shared = null;

export function skinnedDepthMaterial() {
  if (!shared) {
    shared = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
    shared.name = 'skinned depth';
    // goggles and carried kit a man does not have cast no shadow either (every skinned caster is a soldier)
    shared.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\n' + LOOK_DEPTH_PARS)
        .replace('#include <project_vertex>', '#include <project_vertex>\n' + LOOK_DEPTH_HIDE);
    };
  }
  return shared;
}
