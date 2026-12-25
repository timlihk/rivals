// The flame-thrower's stream as one continuous jet of burning liquid: a ribbon through the fuel in flight.
// Every tick of the weapon lays a node at the nozzle; a node flies on the aim it was fired along, slowed by the
// air and pulled down a little, until it meets a wall or the ground or burns out. The ribbon joins the nozzle
// and the live nodes, so the stream bends like a hose when the aim sweeps and flies on when the trigger is let
// go. Where fuel lands it reports the place (src/fx_burn.js lights the ground there).
// One draw, no texture; pooled, nothing allocated while firing.
import * as THREE from 'three';
import { FLAME_JET as J } from './fx_look.js';

const VERT = /* glsl */`
attribute vec4 aRib; // across (-1..1), share of the life flown, metres along the stream, seed
attribute float aFade;
varying vec4 vRib; varying float vFade;
#include <fog_pars_vertex>
void main() {
  vRib = aRib; vFade = aFade;
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;

const FRAG = /* glsl */`
uniform float uTime; uniform float uHeat;
varying vec4 vRib; varying float vFade;
#include <fog_pars_fragment>
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y); }
void main() {
  float u = vRib.x, t = clamp(vRib.y, 0.0, 1.0);
  // the fuel moves down the stream: the pattern travels with it, and breaks up more the further it has flown
  vec2 q = vec2(vRib.z * ${J.grain.toFixed(2)} - uTime * ${J.scroll.toFixed(2)}, u * 1.3 + vRib.w);
  float n = noise(q) * 0.62 + noise(q * 2.7 + 7.0) * 0.38;
  // flames lick off the upper side (u > 0 is the side turned to the sky); the underside stays a firmer line
  float rag = mix(${J.rag[0].toFixed(2)}, ${J.rag[1].toFixed(2)}, t) * (u > 0.0 ? 1.0 + ${J.lick.toFixed(2)} * t : 1.0);
  float edge = 1.0 - abs(u) - rag * n;
  float body = smoothstep(0.0, 0.26, edge);
  float core = smoothstep(0.25, 0.80, edge - 0.5 * t * n + 0.3 * (1.0 - t));
  float a = body * vFade;
  if (a < 0.004) discard;
  // pale yellow where the fuel is thick, orange at the ragged edge, redder as it burns out
  vec3 hot = vec3(1.0, 0.74, 0.30), mid = vec3(1.0, 0.46, 0.09), cool = vec3(0.9, 0.22, 0.03);
  vec3 col = mix(mix(cool, mid, clamp(n * 1.4 + 0.5 - t, 0.0, 1.0)), hot, core) * uHeat * mix(1.0, 0.6, t);
  gl_FragColor = vec4(col * a, a * ${J.cover.toFixed(2)});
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

const _hit = {}, _t = new THREE.Vector3(), _s = new THREE.Vector3(), _c = new THREE.Vector3(), _a = new THREE.Vector3(), _b = new THREE.Vector3();
const newNode = () => ({ drop: 0, ox: 0, oy: 0, oz: 0, dx: 0, dy: 0, dz: 1, age: 0, end: 0, seed: 0, land: false, nx: 0, ny: 1, nz: 0 });

// Metres flown after `age` s at `speed` under the air drag of the stream.
export const jetReach = (age, speed) => (speed / J.drag) * (1 - Math.exp(-J.drag * age));
// Seconds to fly `len` m, or Infinity when the stream never gets that far.
export function jetTime(len, speed) {
  const k = len * J.drag / speed;
  return k < 0.999 ? -Math.log(1 - k) / J.drag : Infinity;
}
// Where a node is at `age` (written into out).
export function jetPoint(n, age, speed, out) {
  const r = jetReach(age, speed);
  return out.set(n.ox + n.dx * r, n.oy + n.dy * r - 0.5 * J.gravity * age * age, n.oz + n.dz * r);
}

export class FlameJets {
  constructor(fx) {
    this.fx = fx; this.time = 0;
    this.jets = Array.from({ length: J.pool }, () => ({ on: false, n: 0, quiet: 9, speed: 18, hx: 0, hy: 0, hz: 0, nodes: Array.from({ length: J.nodes }, newNode) }));
    const pts = J.pool * (J.nodes + 1), g = new THREE.BufferGeometry();
    const dyn = (a) => { a.setUsage(THREE.DynamicDrawUsage); return a; };
    this.pos = dyn(new THREE.BufferAttribute(new Float32Array(pts * 6), 3));
    this.rib = dyn(new THREE.BufferAttribute(new Float32Array(pts * 8), 4));
    this.fade = dyn(new THREE.BufferAttribute(new Float32Array(pts * 2), 1));
    this.index = dyn(new THREE.BufferAttribute(new Uint16Array(pts * 6), 1));
    g.setAttribute('position', this.pos); g.setAttribute('aRib', this.rib); g.setAttribute('aFade', this.fade); g.setIndex(this.index);
    g.setDrawRange(0, 0);
    this.material = new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, fog: true, side: THREE.DoubleSide,
      blending: THREE.NormalBlending, premultipliedAlpha: true,
      uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uTime: { value: 0 }, uHeat: { value: J.heat } },
    });
    this.mesh = new THREE.Mesh(g, this.material);
    this.mesh.frustumCulled = false; this.mesh.renderOrder = J.order; this.mesh.userData.noAO = true;
    this.onLand = null; // (point, normal, node) when fuel reaches a surface
  }

  _jet(muzzle) {
    let free = null, old = null;
    for (const j of this.jets) {
      if (j.on && j.quiet < J.join && (j.hx - muzzle.x) ** 2 + (j.hy - muzzle.y) ** 2 + (j.hz - muzzle.z) ** 2 < J.near * J.near) return j;
      if (!j.on) free = free || j; else if (!old || j.quiet > old.quiet) old = j;
    }
    const j = free || old;
    j.on = true; j.n = 0;
    return j;
  }

  // One tick of the weapon: fuel leaves the nozzle along dir; len is the clear distance along the aim.
  feed(muzzle, dir, speed, len, physics) {
    if (!Number.isFinite(muzzle.x + muzzle.y + muzzle.z + dir.x + dir.y + dir.z)) return;
    const j = this._jet(muzzle), N = j.nodes;
    // newest first: shift the others down (the oldest falls off the end of a full list)
    const last = N[N.length - 1];
    for (let i = N.length - 1; i > 0; i--) N[i] = N[i - 1];
    const n = N[0] = last;
    if (j.n < N.length) j.n++;
    n.ox = muzzle.x; n.oy = muzzle.y; n.oz = muzzle.z; n.dx = dir.x; n.dy = dir.y; n.dz = dir.z;
    n.age = 0; n.seed = Math.random() * 17; n.land = false; n.drop = 0; n.end = J.life;
    const wall = jetTime(len, speed);
    if (wall < n.end) { n.end = wall; n.land = true; n.nx = -dir.x; n.ny = -dir.y; n.nz = -dir.z; }
    // the droop can bring it to the ground before that: three probes down the arc
    if (physics?.raycast) {
      jetPoint(n, 0, speed, _a);
      for (let k = 1; k <= 3; k++) {
        const t1 = n.end * k / 3; jetPoint(n, t1, speed, _b);
        _t.subVectors(_b, _a); const d = _t.length();
        if (d > 1e-3 && physics.raycast(_a.x, _a.y, _a.z, _t.x / d, _t.y / d, _t.z / d, d, _hit)) {
          n.end = n.end * (k - 1) / 3 + (n.end / 3) * (_hit.t / d); n.land = true;
          n.nx = _hit.nx || 0; n.ny = _hit.ny || 0; n.nz = _hit.nz || 0;
          break;
        }
        _a.copy(_b);
      }
    }
    if (!n.land && physics?.raycast) {
      jetPoint(n, n.end, speed, _a);
      if (physics.raycast(_a.x, _a.y, _a.z, 0, -1, 0, J.rain, _hit)) { n.land = true; n.drop = _hit.t; n.nx = 0; n.ny = 1; n.nz = 0; }
    }
    j.speed = speed; j.quiet = 0; j.hx = muzzle.x; j.hy = muzzle.y; j.hz = muzzle.z;
  }

  // The nozzle moved (the local player's view turns every frame, the weapon ticks less often).
  follow(muzzle) {
    for (const j of this.jets) {
      if (j.on && j.quiet < J.join && (j.hx - muzzle.x) ** 2 + (j.hy - muzzle.y) ** 2 + (j.hz - muzzle.z) ** 2 < J.near * J.near) { j.hx = muzzle.x; j.hy = muzzle.y; j.hz = muzzle.z; return; }
    }
  }

  get live() { let n = 0; for (const j of this.jets) if (j.on) n += j.n; return n; }

  update(dt, camera) {
    const step = dt > 0 ? Math.min(dt, 0.1) : 0;
    this.time += step; this.material.uniforms.uTime.value = this.time % 1000;
    const P = this.pos.array, R = this.rib.array, F = this.fade.array, I = this.index.array;
    let v = 0, ix = 0, any = false;
    for (const j of this.jets) {
      if (!j.on) continue;
      j.quiet += step;
      // age the fuel; what has landed or burnt out leaves from the far end
      for (let i = 0; i < j.n; i++) j.nodes[i].age += step;
      while (j.n > 0 && j.nodes[j.n - 1].age >= j.nodes[j.n - 1].end) {
        const n = j.nodes[--j.n];
        if (n.land && this.onLand) { jetPoint(n, n.end, j.speed, _c); _c.y -= n.drop; if (n.drop > 0) { _c.x += (Math.random() - 0.5) * 2 * J.splash; _c.z += (Math.random() - 0.5) * 2 * J.splash; } this.onLand(_c, n); }
      }
      if (j.n === 0) { if (j.quiet > J.join) j.on = false; continue; }
      if (!camera) continue;
      any = true;
      const head = j.quiet < J.join, count = j.n + (head ? 1 : 0), first = v;
      let along = 0;
      for (let k = 0; k < count; k++) {
        const n = head ? (k === 0 ? null : j.nodes[k - 1]) : j.nodes[k];
        if (n) jetPoint(n, Math.min(n.age, n.end), j.speed, _c); else _c.set(j.hx, j.hy, j.hz);
        // tangent from the neighbours on either side
        const pn = k + 1 < count ? (head ? j.nodes[k] : j.nodes[k + 1]) : null;
        if (pn) { jetPoint(pn, Math.min(pn.age, pn.end), j.speed, _b); _t.subVectors(_b, _c); }
        const seg = pn ? _t.length() : 0;
        if (!(_t.lengthSq() > 1e-8)) _t.set(0, 0, 1);
        _s.subVectors(_c, camera.position).cross(_t);
        if (_s.lengthSq() < 1e-10) _s.set(0, 1, 0);
        if (_s.y < 0) _s.negate(); // +1 across is always the upper edge
        const age = n ? n.age : 0, t = Math.min(1, age / J.life);
        const w = (J.width[0] + (J.width[1] - J.width[0]) * Math.pow(t, J.widen)) * 0.5;
        _s.normalize().multiplyScalar(w);
        // the far end thins out as it burns up; fuel about to land stays whole
        const endFade = n && !(n.land && !n.drop) ? 1 - Math.max(0, (n.age / n.end - J.fadeFrom) / (1 - J.fadeFrom)) : 1;
        const tail = !head && k === 0 ? 0 : 1; // the cut end of a stream that has been let go
        for (let sgn = -1; sgn <= 1; sgn += 2) {
          P[v * 3] = _c.x + _s.x * sgn; P[v * 3 + 1] = _c.y + _s.y * sgn; P[v * 3 + 2] = _c.z + _s.z * sgn;
          R[v * 4] = sgn; R[v * 4 + 1] = t; R[v * 4 + 2] = along; R[v * 4 + 3] = n ? n.seed * 0.02 : 0;
          F[v] = Math.max(0, endFade) * tail;
          v++;
        }
        along += seg;
      }
      for (let k = 0; k < count - 1; k++) {
        const a = first + k * 2;
        I[ix++] = a; I[ix++] = a + 1; I[ix++] = a + 2; I[ix++] = a + 1; I[ix++] = a + 3; I[ix++] = a + 2;
      }
    }
    this.mesh.visible = any && ix > 0;
    this.mesh.geometry.setDrawRange(0, ix);
    if (ix > 0) this.pos.needsUpdate = this.rib.needsUpdate = this.fade.needsUpdate = this.index.needsUpdate = true;
  }

  clear() { for (const j of this.jets) { j.on = false; j.n = 0; j.quiet = 9; } this.mesh.visible = false; this.mesh.geometry.setDrawRange(0, 0); }
}
