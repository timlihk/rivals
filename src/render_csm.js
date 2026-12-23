// Near shadow cascade for the ultra tier: a directional light of intensity 0 that only carries a shadow map
// (three renders it like any shadow-casting light) over a small box around the camera, pushed ahead along the
// view. The sun's existing shadow (src/sky.js: the fixed box on small maps, the camera-following box on large
// ones) is the far cascade; the material side (src/gi_ultra.js) blends the two and filters the near one.
// The box is snapped to whole shadow texels in light space so its edges do not swim as the camera moves.
import * as THREE from 'three';
import { RENDER } from './config_render.js';

const C = RENDER.ultra.csm;
const SUN_TAN = 0.00465; // tan of the sun's angular radius

// Light-space snap of a point (pure; tests): rounds x and y of p (already in light space) to the texel grid.
export function snapToTexels(p, texel) {
  return { x: Math.round(p.x / texel) * texel, y: Math.round(p.y / texel) * texel, z: p.z };
}

// Penumbra scale in texels per unit of normalised (0..1) light-space depth difference.
export function penumbraK(depthRange, texelWorld, sunK = C.sunK) {
  return (depthRange * SUN_TAN * 2 * sunK) / Math.max(texelWorld, 1e-6);
}

export function createNearCascade(scene, lighting) {
  const light = new THREE.DirectionalLight(0x000000, 0);
  light.name = 'nearCascade';
  light.castShadow = true;
  light.shadow.mapSize.set(C.size, C.size);
  light.shadow.bias = C.bias;
  light.shadow.normalBias = C.normalBias;
  const sc = light.shadow.camera;
  const depth = C.half * 2 + 60; // casters up to ~30 m above the box and behind it
  sc.left = -C.half; sc.right = C.half; sc.top = C.half; sc.bottom = -C.half;
  sc.near = 1; sc.far = depth;
  sc.updateProjectionMatrix();
  const texel = (2 * C.half) / C.size;
  const rot = new THREE.Matrix4(), inv = new THREE.Matrix4();
  const _p = new THREE.Vector3(), _f = new THREE.Vector3(), _o = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0);
  let on = false;

  const api = {
    light, texel,
    get on() { return on; },
    enable(v) {
      if (v === on) return;
      on = v;
      if (on) { scene.add(light); scene.add(light.target); return; }
      scene.remove(light); scene.remove(light.target);
      // free the cascade's shadow map (2048 RGBA8 + depth, 32 MiB) when ultra is left; three makes a new one
      if (light.shadow.map) { light.shadow.map.dispose(); light.shadow.map = null; }
    },
    // Penumbra uniform for the material side (depth range of the shadow camera in m).
    penumbra() { return penumbraK(sc.far - sc.near, texel); },
    // Centre the box on the camera, pushed ahead along its horizontal view, snapped to texels.
    update(camera) {
      if (!on) return;
      const sun = lighting.sunDir;
      camera.getWorldDirection(_f);
      _f.y = 0;
      if (_f.lengthSq() < 1e-6) _f.set(0, 0, -1);
      _f.normalize().multiplyScalar(C.half * C.ahead);
      _p.copy(camera.position).add(_f);
      rot.lookAt(_o.copy(sun), _o.set(0, 0, 0), Math.abs(sun.y) > 0.99 ? _up.set(0, 0, 1) : _up.set(0, 1, 0));
      inv.copy(rot).invert();
      _p.applyMatrix4(inv);
      const s = snapToTexels(_p, texel);
      _p.set(s.x, s.y, s.z).applyMatrix4(rot);
      light.target.position.copy(_p);
      light.position.copy(sun).multiplyScalar(depth * 0.5 + C.half).add(_p);
      light.target.updateMatrixWorld();
      light.updateMatrixWorld();
    },
  };
  return api;
}
