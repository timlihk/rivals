// Precipitation: one instanced draw for the drops (rain streaks or snow flakes) and one for the rain
// splashes. Every particle's motion lives in the vertex shader: positions wrap inside a box that
// follows the camera, so there is no per-particle work in JavaScript. Drops below the first surface
// above them (the rain-cover map) are dropped, so nothing falls through roofs, decks or containers.
import * as THREE from 'three';
import { reactiveBlend } from './taa_math.js';
import { WX_UNIFORMS } from './weather_surface.js';

const BOX = { rain: [30, 16, 30], snow: [30, 14, 30] }; // m, the camera-centred particle volume
const SPLASH_R = 12;                                     // m, half-size of the splash area around the camera

const wrapPos = (v, p) => { const r = v % p; return r < 0 ? r + p : r; };
const clampRate = (v) => (v > 50 ? 50 : v < -50 ? -50 : v);

const COMMON = [
  'uniform sampler2D wxCover; uniform vec4 wxCoverXf;',
  'uniform float uTime, uFog;',
  'uniform vec3 uCam;',
  'uniform vec2 uDrift;',
  'float roofAt(vec2 xz) { return texture2D(wxCover, (xz - wxCoverXf.xy) * wxCoverXf.zw).r; }',
  'float hash1(float n) { return fract(sin(n) * 43758.5453); }',
].join('\n');

const DROP_VS = [
  COMMON,
  'uniform vec3 uBox; uniform vec2 uWind; uniform float uFall, uLen, uWidth, uSnow, uPx;',
  'attribute vec4 aSeed;',
  'varying vec2 vUv; varying float vA;',
  'void main() {',
  '  float sp = uFall * (0.8 + 0.4 * aSeed.w);',
  '  vec3 vel = vec3(uWind.x, -sp, uWind.y);',
  '  vec3 p = aSeed.xyz * uBox + vec3(uDrift.x, -sp * uTime, uDrift.y);',
  '  if (uSnow > 0.5) p.xz += vec2(sin(uTime * (0.6 + aSeed.w) + aSeed.x * 40.0), cos(uTime * (0.5 + aSeed.y) + aSeed.z * 40.0)) * 0.6;',
  '  vec3 base = uCam - uBox * 0.5;',
  '  p = base + mod(p - base, uBox);',
  '  vec3 rel = p - uCam;',
  '  float edge = 1.0 - smoothstep(0.7, 1.0, max(abs(rel.x), abs(rel.z)) / (uBox.x * 0.5));',
  '  float dist = length(rel);',
  '  float near = smoothstep(0.8, 2.6, dist);',
  '  float open = step(roofAt(p.xz), p.y);',
  '  vA = edge * near * open * exp(-dist * dist * uFog * uFog);',
  '  vec3 toCam = normalize(cameraPosition - p);',
  '  vec3 axis, side;',
  '  if (uSnow > 0.5) {',
  '    side = normalize(vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]));',
  '    axis = normalize(vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]));',
  '  } else {',
  '    axis = normalize(vel);',
  '    side = normalize(cross(axis, toCam));',
  '  }',
  '  float s = uSnow > 0.5 ? (0.6 + 0.8 * aSeed.w) : 1.0;',
  '  float wd = max(uWidth * s, dist * uPx * 1.3);', // never thinner than ~1 px: thin far drops fade instead of flickering
  '  vA *= min(1.0, uWidth * s / wd * 1.6);',
  '  vec3 wp = p + side * position.x * wd + axis * position.y * uLen * s;',
  '  vUv = uSnow > 0.5 ? vec2(position.x, position.y + 0.5) : position.xy;',
  '  gl_Position = vA > 0.001 ? projectionMatrix * viewMatrix * vec4(wp, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);',
  '}',
].join('\n');

const DROP_FS = [
  'uniform vec3 uColor; uniform float uAlpha, uSnow;',
  'varying vec2 vUv; varying float vA;',
  'void main() {',
  '  float a;',
  '  if (uSnow > 0.5) { float r = length(vUv * 2.0); a = 1.0 - smoothstep(0.35, 1.0, r); }',
  '  else { a = (1.0 - abs(vUv.x) * 2.0) * smoothstep(-1.0, -0.3, vUv.y); }',
  '  a *= vA * uAlpha;',
  '  if (a < 0.004) discard;',
  '  gl_FragColor = vec4(uColor, a);',
  '}',
].join('\n');

// Splash rings: each instance relocates every cycle (hash of its seed and cycle number) to a spot
// near the camera and sits on the first surface there, growing and fading.
const SPLASH_VS = [
  COMMON,
  'uniform float uR, uPeriod, uFall; uniform vec2 uWind, uWindRate; uniform vec3 uBox;',
  'attribute vec4 aSeed;',
  'varying vec2 vUv; varying float vA;',
  'void main() {',
  '  float sp = uFall * (0.8 + 0.4 * aSeed.w);',
  '  vec3 base = uCam - uBox * 0.5;',
  '  vec3 drop = base + mod(aSeed.xyz * uBox + vec3(uDrift.x, -sp * uTime, uDrift.y) - base, uBox);',
  '  float y = roofAt(drop.xz);',
  '  float elapsed = (y-drop.y)/sp, age = clamp(elapsed/uPeriod,0.0,1.0);',
  '  vec2 xz = drop.xz - (uWind * elapsed - 0.5 * uWindRate * elapsed * elapsed);',
  '  float landed = step(0.0,elapsed)*step(elapsed,uPeriod)*step(abs(roofAt(xz)-y),0.1);',
  '  float dist = distance(vec3(xz, y).xzy, uCam);',
  '  vA = landed * (1.0 - age) * step(-500.0, y) * (1.0 - smoothstep(uR * 0.6, uR, dist)) * exp(-dist * dist * uFog * uFog);',
  '  float sz = mix(0.06, 0.3, sqrt(age)) * (0.7 + 0.6 * aSeed.y);',
  '  vec3 wp = vec3(xz.x + position.x * sz, y + 0.025, xz.y + position.y * sz);',
  '  vUv = position.xy;',
  '  gl_Position = vA > 0.001 ? projectionMatrix * viewMatrix * vec4(wp, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);',
  '}',
].join('\n');

const SPLASH_FS = [
  'uniform vec3 uColor; uniform float uAlpha;',
  'varying vec2 vUv; varying float vA;',
  'void main() {',
  '  float r = length(vUv * 2.0);',
  '  float a = smoothstep(0.35, 0.8, r) * (1.0 - smoothstep(0.8, 1.0, r)) * vA * uAlpha;',
  '  if (a < 0.004) discard;',
  '  gl_FragColor = vec4(uColor, a);',
  '}',
].join('\n');

export function quadGeometry(count, y0, y1) {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-0.5, y0, 0, 0.5, y0, 0, 0.5, y1, 0, -0.5, y1, 0]), 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  const seeds = new Float32Array(count * 4);
  for (let i = 0; i < seeds.length; i++) seeds[i] = Math.random();
  g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 4));
  g.instanceCount = 0;
  return g;
}

function makeMesh(geo, vs, fs, uniforms) {
  const m = new THREE.ShaderMaterial({
    uniforms, vertexShader: vs, fragmentShader: fs, transparent: true, depthWrite: false, fog: false,
    ...reactiveBlend(THREE), // drops and flakes stay out of the TAA history (src/taa_math.js)
  });
  const mesh = new THREE.Mesh(geo, m);
  mesh.frustumCulled = false;
  mesh.renderOrder = 5;
  mesh.userData.noAO = true;
  mesh.visible = false;
  return mesh;
}

export class Precipitation {
  constructor(scene, maxDrops, maxSplashes) {
    this.maxDrops = maxDrops; this.maxSplashes = maxSplashes;
    const shared = { wxCover: WX_UNIFORMS.wxCover, wxCoverXf: WX_UNIFORMS.wxCoverXf, uTime: { value: 0 }, uFog: { value: 0 }, uCam: { value: new THREE.Vector3() }, uDrift: { value: new THREE.Vector2() } };
    this.u = shared;
    this._prevWind = new THREE.Vector2(); this._hasWind = false;
    this.dropU = {
      ...shared, uBox: { value: new THREE.Vector3(...BOX.rain) }, uWind: { value: new THREE.Vector2() }, uFall: { value: 9 },
      uLen: { value: 0.55 }, uWidth: { value: 0.012 }, uSnow: { value: 0 }, uPx: { value: 0.001 }, uColor: { value: new THREE.Color() }, uAlpha: { value: 0.3 },
    };
    this.splashU = { ...shared, uWind: this.dropU.uWind, uWindRate: { value: new THREE.Vector2() }, uBox: this.dropU.uBox, uFall: this.dropU.uFall, uR: { value: SPLASH_R }, uPeriod: { value: 0.5 }, uColor: { value: new THREE.Color() }, uAlpha: { value: 0.55 } };
    this.drops = makeMesh(quadGeometry(maxDrops, -1, 0), DROP_VS, DROP_FS, this.dropU);
    this.splashes = makeMesh(quadGeometry(maxSplashes, -0.5, 0.5), SPLASH_VS, SPLASH_FS, this.splashU);
    this.splashes.geometry.setAttribute('aSeed', this.drops.geometry.attributes.aSeed);
    scene.add(this.drops); scene.add(this.splashes);
  }

  // p: preset.precip or null; counts: [drops, splashes] already scaled by density and quality
  configure(p, counts) {
    const on = !!p;
    this.drops.visible = on; this.splashes.visible = on && p.kind === 'rain';
    if (!on) { this._hasWind = false; this.u.uDrift.value.set(0, 0); this.splashU.uWindRate.value.set(0, 0); return; }
    if (p.kind !== this.kind) { this._hasWind = false; this.splashU.uWindRate.value.set(0, 0); }
    const snow = p.kind === 'snow', U = this.dropU;
    U.uSnow.value = snow ? 1 : 0;
    U.uBox.value.fromArray(snow ? BOX.snow : BOX.rain);
    U.uFall.value = p.fall;
    U.uLen.value = snow ? 0.06 : (p.length ?? 0.45 + p.fall * 0.03);
    U.uWidth.value = snow ? 0.06 : (p.width ?? 0.014);
    U.uAlpha.value = snow ? 0.85 : (p.alpha ?? 0.5);
    this.kind = p.kind;
    this.setCounts(counts[0], counts[1]);
  }

  setCounts(drops, splashes) {
    this.drops.geometry.instanceCount = Math.min(this.maxDrops, drops);
    this.splashes.geometry.instanceCount = Math.min(this.maxSplashes, splashes);
  }

  // per frame: time, camera position, wind (x, z), fog density, base colour (scene radiance units),
  // radians per screen pixel (keeps far streaks at least a pixel wide), frame step dt
  update(time, cam, wx, wz, fog, color, px, dt = 0) {
    this.dropU.uPx.value = px;
    this.u.uTime.value = time;
    this.u.uCam.value.copy(cam);
    this.u.uFog.value = fog;
    this.dropU.uWind.value.set(wx, wz);
    if (dt > 0 && dt < 60 && Number.isFinite(wx) && Number.isFinite(wz)) {
      if (!this._hasWind) {
        this._prevWind.set(wx, wz);
        this._hasWind = true;
        this.splashU.uWindRate.value.set(0, 0);
      } else {
        const inv = dt > 1e-6 ? 1 / dt : 0;
        this.splashU.uWindRate.value.set(clampRate((wx - this._prevWind.x) * inv), clampRate((wz - this._prevWind.y) * inv));
      }
      const dx = 0.5 * (this._prevWind.x + wx) * dt, dz = 0.5 * (this._prevWind.y + wz) * dt;
      const bx = this.dropU.uBox.value.x || 30, bz = this.dropU.uBox.value.z || 30;
      this.u.uDrift.value.set(wrapPos(this.u.uDrift.value.x + dx, bx), wrapPos(this.u.uDrift.value.y + dz, bz));
      this._prevWind.set(wx, wz);
    }
    this.dropU.uColor.value.copy(color).multiplyScalar(this.kind === 'snow' ? 1.5 : 1.25);
    this.splashU.uColor.value.copy(color).multiplyScalar(1.4);
  }
}
