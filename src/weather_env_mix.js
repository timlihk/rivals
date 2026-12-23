// Sky light (image-based lighting) while the weather changes between the map's photographed sky and an
// overcast one: the photo environment as the background with the overcast veil over it at the blend's alpha,
// baked into a PMREM like makeOvercastEnv (src/weather_sky.js). The change re-bakes it a few times over its
// tens of seconds (WX_CHANGE.envSteps), so reflections and ambient light turn grey in small steps instead of
// jumping when the photo sky is swapped for the cloud dome. warm() bakes once at map load so the two programs
// it uses (the cube-UV background and the veil dome) are linked before play.
import * as THREE from 'three';
import { createEnvBaker } from './render_env.js';
import { veilUniforms, domeMesh, R } from './weather_sky.js';

export function makeEnvMix(renderer, night) {
  const baker = createEnvBaker(renderer);
  const u = veilUniforms(night, true), scene = new THREE.Scene();
  u.uGround.value = 1;
  scene.add(domeMesh(u, true));
  let target = null;
  const api = {
    // photo: the map's photo PMREM texture; v: blended veil (or null); fog: weathered fog colour; ground: below
    // the horizon. Returns the new texture; the previous bake is released (the caller has switched to this one).
    bake(photo, v, fog, ground) {
      scene.background = photo;
      u.uHorizon.value.copy(fog);
      u.uBelow.value.copy(ground);
      const top = v ? v.top : [1, 1, 1];
      u.uZenith.value.setRGB(fog.r * top[0], fog.g * top[1], fog.b * top[2]);
      u.uA0.value = v ? v.a0 : 0; u.uA1.value = v ? v.a1 : 0;
      u.uClouds.value = v ? v.clouds * 0.5 : 0;
      const prev = target;
      target = baker.bake(scene, 1, R * 1.5);
      scene.background = null;
      prev?.dispose();
      return target.texture;
    },
    warm(photo, fog) {
      if (!photo) return;
      api.bake(photo, { a0: 0.5, a1: 0.5, top: [1, 1, 1], clouds: 0.5 }, fog, fog);
      api.release();
    },
    release() { target?.dispose(); target = null; },
  };
  return api;
}
