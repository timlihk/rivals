// Image-based lighting bakes (sky.js, weather_sky.js) through a PMREMGenerator that keeps no GPU memory
// between bakes. Stock three r170 fromScene() leaves two things allocated after it returns:
//   - its scratch ping-pong target (same size as the result, 768x1024 RGBA16F = 6 MiB), kept for the
//     next bake; it is released here after every bake and three allocates it again when needed (a map
//     load or a weather change), so a lost and restored context needs nothing special either;
//   - a depth buffer on the result target (3 MiB). The environment scenes are one back-faced dome that
//     neither writes nor needs depth, so the result is rendered without one. The baked texels are the
//     same.
import * as THREE from 'three';

class DepthlessPMREM extends THREE.PMREMGenerator {
  // three r170 internal: renders the six faces into the result target; fromScene() asked for depth
  _sceneToCubeUV(scene, near, far, target) {
    target.depthBuffer = false;
    super._sceneToCubeUV(scene, near, far, target);
  }
}

export function createEnvBaker(renderer, { keepDepth = false } = {}) {
  const pmrem = keepDepth ? new THREE.PMREMGenerator(renderer) : new DepthlessPMREM(renderer);
  return {
    pmrem,
    // scene: an environment scene centred on the origin; returns the PMREM render target (caller owns it)
    bake(scene, near, far) {
      const target = pmrem.fromScene(scene, 0, near, far);
      const scratch = pmrem._pingPongRenderTarget; // three r170 internal; kept as an object, freed on the GPU
      if (scratch) scratch.dispose();
      return target;
    },
  };
}
