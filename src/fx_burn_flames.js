// The flames of fuel burning on the ground (src/fx_burn.js): low, wide tongues that lick upward, drawn as a few
// upright quads per patch turned to the camera about the vertical (on a wall: lying in the wall's plane and climbing
// it, with no pool), with a soft procedural flame in the shader (no texture, one draw for every patch). Brightest and yellow at the fuel, orange above, red and broken at the tips.
// Each patch also has a flat quad on the ground: the burning pool the tongues stand in, with a glow around it.
import * as THREE from 'three';
import { GROUND_FIRE as G } from './fx_look.js';

const F = G.flames;
const VERT = /* glsl */`
attribute vec4 aFlame; // across (-1..1), up (0..1; the pool on the ground: -2..-1 for its other axis), seed, strength
varying vec4 vFlame;
#include <fog_pars_vertex>
void main() {
  vFlame = aFlame;
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;
const FRAG = /* glsl */`
uniform float uTime;
varying vec4 vFlame;
#include <fog_pars_fragment>
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y); }
void main() {
  float x = vFlame.x, y = vFlame.y, k = vFlame.w;
  if (y < -0.5) { // the pool: fuel alight on the ground, ragged at the rim, hot spots that crawl, a glow on the ground about it
    vec2 p = vec2(x, (y + 2.0) * 2.0 - 1.0);
    float r = length(p) + (noise(p * 2.6 + vFlame.z) - 0.5) * 0.45;
    float pool = (1.0 - smoothstep(0.34, 0.62, r)) * k;
    float hot = noise(p * 5.0 + vec2(vFlame.z, -uTime * 0.9)) * 0.65 + noise(p * 11.0 + vec2(uTime * 1.3, vFlame.z)) * 0.35;
    vec3 fuel = mix(vec3(0.75, 0.16, 0.01), vec3(1.0, 0.62, 0.14), smoothstep(0.35, 0.75, hot)) * ${F.base.heat.toFixed(2)} * (0.35 + hot);
    float glow = (1.0 - smoothstep(0.2, 1.0, length(p))) * k * ${F.base.glow.toFixed(2)} * (0.85 + 0.3 * noise(vec2(uTime * 3.0, vFlame.z)));
    float pa = pool * ${F.base.cover.toFixed(2)};
    gl_FragColor = vec4(fuel * pa + vec3(1.0, 0.42, 0.1) * glow * glow, pa);
    if (gl_FragColor.r < 0.004) discard;
  } else {
  // the pattern climbs; the tongues lean and part as they rise
  vec2 q = vec2(x * ${F.grain[0].toFixed(2)} + vFlame.z + 0.35 * sin(uTime * 2.3 + vFlame.z + y * 3.0), y * ${F.grain[1].toFixed(2)} - uTime * ${F.climb.toFixed(2)});
  float n = noise(q) * 0.6 + noise(q * 2.3 + 5.0) * 0.4;
  // height the fire reaches at this place across the patch: tall tongues between low gaps
  float reach = (1.0 - x * x) * k * (0.25 + 1.15 * noise(vec2(x * ${F.tongues.toFixed(2)} + vFlame.z * 3.0, uTime * ${F.flicker.toFixed(2)})));
  float d = y / max(0.02, reach);
  // soft all round: the tip thins to nothing over the upper half, the sides over the outer third
  float body = 1.0 - smoothstep(0.3, 1.0, d + (n - 0.5) * 0.9);
  float a = body * body * smoothstep(0.0, 0.24, y + (n - 0.5) * 0.2) * (1.0 - smoothstep(0.55, 1.0, abs(x)));
  if (a < 0.006) discard;
  vec3 col = mix(vec3(1.0, 0.78, 0.30), vec3(1.0, 0.38, 0.04), smoothstep(0.02, 0.5, d + (n - 0.5) * 0.5));
  col = mix(col, vec3(0.70, 0.12, 0.0), smoothstep(0.5, 1.0, d)) * ${F.heat.toFixed(2)} * (0.55 + 0.9 * n);
  gl_FragColor = vec4(col * a, a * ${F.cover.toFixed(2)});
  }
  #ifdef USE_FOG
    #ifdef FOG_EXP2
      float fogFactor = 1.0 - exp(-fogDensity * fogDensity * vFogDepth * vFogDepth);
    #else
      float fogFactor = smoothstep(fogNear, fogFar, vFogDepth);
    #endif
    gl_FragColor.rgb *= 1.0 - fogFactor;
  #endif
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export class BurnFlames {
  constructor(patches) {
    const PER = Math.max(F.per + 1, F.wall.per), quads = patches * PER, g = new THREE.BufferGeometry();
    this.per = PER;
    const dyn = (a) => { a.setUsage(THREE.DynamicDrawUsage); return a; };
    this.pos = dyn(new THREE.BufferAttribute(new Float32Array(quads * 12), 3));
    this.att = dyn(new THREE.BufferAttribute(new Float32Array(quads * 16), 4));
    const idx = new Uint16Array(quads * 6);
    for (let i = 0; i < quads; i++) idx.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 1, i * 4 + 3, i * 4 + 2], i * 6);
    g.setAttribute('position', this.pos); g.setAttribute('aFlame', this.att); g.setIndex(new THREE.BufferAttribute(idx, 1));
    g.setDrawRange(0, 0);
    this.material = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, fog: true, side: THREE.DoubleSide,
      blending: THREE.NormalBlending, premultipliedAlpha: true, uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uTime: { value: 0 } } });
    this.mesh = new THREE.Mesh(g, this.material);
    this.mesh.frustumCulled = false; this.mesh.renderOrder = F.order; this.mesh.userData.noAO = true;
    this.time = 0; this.quads = 0; this.max = quads;
  }

  // list: patches { on, x, y, z, fuel, seed }; strength(patch) -> 0..1; camera for the facing
  update(dt, list, strength, camera) {
    this.time += dt > 0 ? Math.min(dt, 0.1) : 0; this.material.uniforms.uTime.value = this.time % 1000;
    const P = this.pos.array, A = this.att.array;
    let q = 0;
    if (camera) for (const b of list) {
      if (!b.on || q + this.per > this.max) continue;
      const k = strength(b);
      if (!(k > 0.02)) continue;
      const wall = b.ny < 0.6 && Math.hypot(b.nx || 0, b.nz || 0) > 0.3;
      if (!wall) {
        for (let c = 0, s = F.base.size * 0.5; c < 4; c++) { // the pool, flat on the ground
          const sx = c & 1 ? 1 : -1, sz = c >> 1 ? 1 : -1, v = q * 4 + c;
          P[v * 3] = b.x + s * sx; P[v * 3 + 1] = b.y + F.base.lift; P[v * 3 + 2] = b.z + s * sz;
          A[v * 4] = sx; A[v * 4 + 1] = -2 + (sz + 1) * 0.5; A[v * 4 + 2] = b.seed || 0; A[v * 4 + 3] = k;
        }
        q++;
      }
      // right vector: across the view and level on the ground; along the wall on a wall (the licks lie in its plane)
      let rx = camera.position.z - b.z, rz = -(camera.position.x - b.x), ox = 0, oz = 0;
      if (wall) { rx = -b.nz; rz = b.nx; ox = b.nx * F.wall.off; oz = b.nz * F.wall.off; }
      const rl = Math.hypot(rx, rz) || 1; rx /= rl; rz /= rl;
      const n = wall ? F.wall.per : F.per, spread = wall ? F.wall.spread : F.spread, tall = wall ? F.wall.height : F.height;
      for (let i = 0; i < n; i++) {
        const seed = (b.seed || 0) + i * 2.7, off = (i - (n - 1) / 2) * spread * (wall ? 2 / n : 1), depth = wall ? i * 0.004 : ((i * 0.618 + (b.seed || 0)) % 1 - 0.5) * spread;
        const lift = wall ? (((seed * 0.71) % 1) - 0.5) * 0.5 : 0; // on a wall the licks start at different heights about where the fuel struck
        const cx = b.x + ox + rx * off - rz * depth * (wall ? 0 : 1) + (wall ? b.nx * depth : 0), cz = b.z + oz + rz * off + rx * depth * (wall ? 0 : 1) + (wall ? b.nz * depth : 0);
        const w = F.width * (0.8 + 0.4 * ((seed * 0.37) % 1)), h = tall * (0.7 + 0.6 * ((seed * 0.53) % 1));
        for (let c = 0; c < 4; c++) {
          const sx = c & 1 ? 1 : -1, sy = c >> 1, v = q * 4 + c;
          P[v * 3] = cx + rx * w * 0.5 * sx; P[v * 3 + 1] = b.y + lift + h * sy; P[v * 3 + 2] = cz + rz * w * 0.5 * sx;
          A[v * 4] = sx; A[v * 4 + 1] = sy; A[v * 4 + 2] = seed; A[v * 4 + 3] = k;
        }
        q++;
      }
    }
    this.quads = q; this.mesh.visible = q > 0; this.mesh.geometry.setDrawRange(0, q * 6);
    if (q > 0) this.pos.needsUpdate = this.att.needsUpdate = true;
  }
}
