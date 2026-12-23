// Overcast veil: a dome just inside the photographed sky (src/sky.js) that blends it toward the fog
// colour at the horizon (so the sky meets fogged geometry without a seam) and toward a darker, cloudier
// zenith above. Also carries moving clouds, stars at night and the sky side of a lightning flash.
// Drawn as a transparent pass, so only the pixels where the sky is visible are shaded.
import * as THREE from 'three';
import { createEnvBaker } from './render_env.js';
import { NIGHT_DECL, NIGHT_MAIN, nightUniforms } from './weather_night_sky.js';

export const R = 3500; // inside the photographed dome (4000), well inside the camera's far plane

const VS = [
  'varying vec3 vW;',
  'void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
].join('\n');

const FS = [
  'uniform vec3 uHorizon, uZenith, uFlashCol, uBelow;',
  'uniform float uA0, uA1, uClouds, uStars, uFlash, uTime, uGround;',
  'uniform vec2 uWind;',
  'varying vec3 vW;',
  NIGHT_DECL,
  'float h2(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }',
  'float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);',
  '  return mix(mix(h2(i), h2(i + vec2(1.0, 0.0)), f.x), mix(h2(i + vec2(0.0, 1.0)), h2(i + vec2(1.0, 1.0)), f.x), f.y); }',
  'void main() {',
  '  vec3 d = normalize(vW - cameraPosition);',
  '  float k = smoothstep(-0.02, 0.42, d.y);',
  '  vec3 col = mix(uHorizon, uZenith, k);',
  '  col = mix(col, uBelow, uGround * smoothstep(0.0, -0.06, d.y));',
  '  float a = mix(uA0, uA1, k);',
  '  float n = 0.5;',
  '  if (uClouds > 0.0) {',
  '    vec2 cp = d.xz / max(d.y + 0.08, 0.08) * 1.4 + uWind * uTime * 0.004;',
  '    n = vn(cp) * 0.55 + vn(cp * 2.3 + 7.1) * 0.3 + vn(cp * 5.1 - 3.7) * 0.15;',
  '    float cl = uClouds * k * (1.0 - uNight);', // night clouds are drawn by NIGHT_MAIN
  '    col *= mix(1.0, 0.72 + 0.6 * n, cl);',
  '    a = clamp(a + max(n - 0.5, 0.0) * 0.4 * cl, 0.0, 1.0);', // clouds only ever thicken the veil
  '  }',
  NIGHT_MAIN, // stars, Milky Way, moon, airglow, light pollution, night clouds (src/weather_night_sky.js)
  '  col += uFlashCol * uFlash * (0.4 + 0.6 * n) * (0.4 + 0.6 * k);',
  '  gl_FragColor = vec4(col, a);',
  '}',
].join('\n');

export const veilUniforms = (night, env) => ({
  ...night, uNightEnv: { value: env ? 1 : 0 },
  uHorizon: { value: new THREE.Color() }, uZenith: { value: new THREE.Color() }, uFlashCol: { value: new THREE.Color() },
  uBelow: { value: new THREE.Color() }, uGround: { value: 0 },
  uA0: { value: 0 }, uA1: { value: 0 }, uClouds: { value: 0 }, uStars: { value: 0 }, uFlash: { value: 0 }, uTime: { value: 0 },
  uWind: { value: new THREE.Vector2(1, 0.5) },
});
export const domeMesh = (uniforms, transparent) => new THREE.Mesh(new THREE.SphereGeometry(R, 48, 24), new THREE.ShaderMaterial({
  uniforms, vertexShader: VS, fragmentShader: FS, side: THREE.BackSide, transparent, depthWrite: false, fog: false,
}));

// Image-based lighting for an overcast sky: the veil itself (with a darker ground below the horizon)
// rendered into a PMREM, so wet ground reflects grey cloud instead of the photo's sunny sky.
// `night`: the veil's night uniforms (shared objects), so the bake carries the moon and the city glow.
export function makeOvercastEnv(renderer, night = nightUniforms()) {
  const envBaker = createEnvBaker(renderer); // no scratch target or depth buffer kept (render_env.js)
  const u = veilUniforms(night, true), scene = new THREE.Scene();
  u.uA0.value = 1; u.uA1.value = 1; u.uGround.value = 1;
  scene.add(domeMesh(u, false));
  let target = null, preset = null, nightKey = '';
  renderer.domElement?.addEventListener?.('webglcontextrestored', () => { preset = null; });
  return {
    // v: preset.veil; fog: weathered fog colour; ground: colour below the horizon; nk: night sky state key
    build(v, fog, ground, nk = '') {
      if (target && preset === v && nightKey === nk && u.uHorizon.value.equals(fog) && u.uBelow.value.equals(ground)) return target.texture;
      nightKey = nk;
      preset = null;
      u.uHorizon.value.copy(fog);
      u.uZenith.value.setRGB(fog.r * v.top[0], fog.g * v.top[1], fog.b * v.top[2]);
      u.uBelow.value.copy(ground);
      u.uClouds.value = v.clouds * 0.5;
      target?.dispose();
      target = envBaker.bake(scene, 1, R * 1.5);
      preset = v;
      return target.texture;
    },
  };
}

export function makeVeil(scene) {
  const night = nightUniforms();
  const uniforms = veilUniforms(night, false);
  const dome = domeMesh(uniforms, true);
  dome.frustumCulled = false;
  dome.renderOrder = -9;
  dome.userData.noAO = true;
  dome.visible = false;
  scene.add(dome);
  return {
    dome, u: uniforms, night,
    // v: preset.veil or null; fog: the (already weathered) fog colour
    configure(v, fog) {
      dome.visible = !!v;
      if (!v) return;
      uniforms.uHorizon.value.copy(fog);
      uniforms.uBelow.value.copy(fog);
      uniforms.uZenith.value.setRGB(fog.r * v.top[0], fog.g * v.top[1], fog.b * v.top[2]);
      uniforms.uA0.value = v.a0; uniforms.uA1.value = v.a1;
      uniforms.uClouds.value = v.clouds; uniforms.uStars.value = v.stars;
    },
  };
}
