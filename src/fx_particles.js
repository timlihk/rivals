// Batched billboard particles: every smoke puff, dust cloud, spark and flash sprite of the effects in two
// instanced draws (normal and additive blending) instead of one THREE.Sprite (one draw call) each.
// Textures come from one atlas (src/fx_atlas.js). Particles with `stretch` are drawn as streaks along their
// velocity on screen (sparks, droplets, jets). Normal-blended particles take the scene's ambient level
// (uAmb, from the fog colour) so smoke does not glow at night; additive ones fade into fog instead.
// Preallocated: spawning and updating allocate nothing.
import * as THREE from 'three';
import { ATLAS, TILE } from './fx_atlas.js';
import { PARTICLES, SHOT_PRESENT } from './config_gunfeel.js';
import { BLAST } from './config_combat.js';
import { UX_UNIFORMS } from './gi_ultra.js';

const SOFT = PARTICLES.soft, NEAR = PARTICLES.near, LIGHT = PARTICLES.light;
const DUMMY_DEPTH = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1);
DUMMY_DEPTH.needsUpdate = true;

function softTierOn(q) {
  const t = SOFT.tiers;
  if (q === 'low' || q === 'tablet' || q === 'medium' || q === 'high' || q === 'ultra') return !!t[q];
  return !!t.tablet;
}

const VERT = /* glsl */`
attribute vec3 iPos;
attribute vec3 iVel;
attribute vec4 iCol;
attribute vec4 iMisc; // size, rotation, stretch, tile
attribute vec2 iLight; // sky openness (high 4 bits) and direct sun (low 4 bits), fire warmth (normalized Uint8)
uniform vec2 uTiles;
uniform vec3 uSun;
uniform float uSunPower;
uniform float uViewH; // drawing-buffer height; 0 leaves sizes in metres (tests, no renderer yet)
uniform vec3 uSpark;  // min px, max px, max streak px, for sparks that opt in with a negative stretch
uniform mat4 uToPrevClip;
uniform vec4 uSoft;   // sizeFactor, minRange, maxRange, bias
varying vec2 vUv;
varying vec4 vCol;
varying vec2 vLight; varying float vSun;
varying vec2 vLocal;
varying vec3 vViewSun;
varying float vTile;
varying vec4 vPrevClip;
varying float vSoftInv;
#include <fog_pars_vertex>
void main() {
  vec4 mvPosition = modelViewMatrix * vec4(iPos, 1.0);
  vec2 c = position.xy;
  float size = iMisc.x;
  float stretch = iMisc.z;
  float clampSpark = stretch < 0.0 ? 1.0 : 0.0;
  stretch = abs(stretch);
  vec2 o;
  if (clampSpark > 0.5 && uViewH > 1.0) {
    float depth = max(-mvPosition.z, 0.25);
    float pxPerM = projectionMatrix[1][1] * (uViewH * 0.5) / depth;
    float px = size * pxPerM;
    float cpx = px < uSpark.x ? uSpark.x : (px > uSpark.y ? uSpark.y : px);
    size = cpx / max(pxPerM, 1.0e-4);
  }
  if (stretch > 0.0) {
    vec2 d = (modelViewMatrix * vec4(iVel, 0.0)).xy;
    float l = length(d);
    d = l > 1e-4 ? d / l : vec2(0.0, 1.0);
    float extra = stretch * l;
    if (clampSpark > 0.5 && uViewH > 1.0) {
      float depth = max(-mvPosition.z, 0.25);
      float pxPerM = projectionMatrix[1][1] * (uViewH * 0.5) / depth;
      float capM = uSpark.z / max(pxPerM, 1.0e-4);
      if (extra > capM) extra = capM;
    }
    o = d * c.y * (size + extra) + vec2(d.y, -d.x) * c.x * size; // streak: stretch s of motion
  } else {
    float s = sin(iMisc.y), k = cos(iMisc.y);
    o = vec2(k * c.x - s * c.y, s * c.x + k * c.y) * size;
  }
  if (iMisc.w == ${TILE.ripple}.0)
    mvPosition = modelViewMatrix * vec4(iPos + vec3(o.x,0.0,-o.y),1.0);
  else mvPosition.xy += o;
  gl_Position = projectionMatrix * mvPosition;
  vPrevClip = uToPrevClip * mvPosition;
  float t = iMisc.w;
  float softTile = step(t, 2.5) + step(7.5, t) * step(t, 11.5);
  float softRange = clamp(size * uSoft.x, uSoft.y, uSoft.z);
  vSoftInv = (softTile > 0.5 && size >= ${SOFT.minSize.toFixed(3)}) ? (1.0 / softRange) : 0.0;
  vLocal = (stretch > 0.0) ? vec2(c.x, c.y * 0.35) : c;
  vTile = t;
  vec3 sv = (viewMatrix * vec4(uSun, 0.0)).xyz;
  vViewSun = dot(sv, sv) > 1e-6 ? normalize(sv) : vec3(0.0, 0.0, 1.0);
  vec2 cell = vec2(mod(t, uTiles.x), floor(t / uTiles.x));
  vUv = (vec2(cell.x, uTiles.y - 1.0 - cell.y) + uv) / uTiles;
  vCol = iCol;
  float lightBits = floor(iLight.x * 255.0 + 0.5);
  float sky = floor(lightBits / 16.0) / 15.0;
  vSun = mod(lightBits, 16.0) / 15.0;
  vLight = vec2(sky, iLight.y);
  // A big puff right at the eye is a flat sheet over the whole screen, and the most expensive thing the effects
  // draw: it thins out as it closes on the camera and is not drawn at all once it has gone clear.
  if (softTile > 0.5 && size > ${NEAR.minSize.toFixed(2)}) {
    float nearK = smoothstep(size * ${NEAR.from.toFixed(2)}, size * ${NEAR.to.toFixed(2)}, -mvPosition.z);
    vCol.a *= nearK;
    if (nearK <= 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  }
  if (t == 8.0 || t == 9.0 || t == 11.0) {
    float forward = max(0.0, dot(normalize(iPos-cameraPosition),uSun));
    float sunK = uSunPower * vSun;
    vCol.rgb *= 1.0 + vec3(.52,.43,.29)*(forward*forward*forward*sunK);
  }
  #include <fog_vertex>
}`;

const FRAG = /* glsl */`
uniform sampler2D uMap;
uniform sampler2D uDepthTex;
uniform float uDepthMode;
uniform vec4 uSoft;
uniform vec3 uAmb;
uniform float uAdd;
uniform float uSunPower;
varying vec2 vUv;
varying vec4 vCol;
varying vec2 vLight; varying float vSun;
varying vec2 vLocal;
varying vec3 vViewSun;
varying float vTile;
varying vec4 vPrevClip;
varying float vSoftInv;
#include <fog_pars_fragment>
void main() {
  vec4 t = texture2D(uMap, vUv);
  vec3 rgb = vCol.rgb * t.rgb;
  float a = vCol.a * t.a;
  if (a < 0.003) discard;
  if (uDepthMode > 0.5 && vSoftInv > 0.0 && vPrevClip.w > 0.01) {
    vec2 prevUv = vPrevClip.xy / vPrevClip.w * 0.5 + 0.5;
    if (prevUv.x > 0.0 && prevUv.x < 1.0 && prevUv.y > 0.0 && prevUv.y < 1.0) {
      vec4 zTap = texture2D(uDepthTex, prevUv);
      float sceneZ = uDepthMode < 1.5 ? zTap.r : zTap.b;
      if (sceneZ > 0.001 && sceneZ < 50000.0) {
        float dz = sceneZ - vPrevClip.w;
        float soft = smoothstep(0.0, 1.0, (dz + uSoft.w) * vSoftInv);
        a *= soft;
        if (a < 0.003) discard;
      }
    }
  }
  if (uAdd < 0.5) {
    // sky light by how open the place is; out of the sun (a shadow test where it was made) a puff keeps only
    // that, so dust kicked up in a building's shadow is as dark as the ground it came from
    float sunLit = clamp(vSun, 0.0, 1.0) * min(1.0, uSunPower);
    vec3 amb = uAmb * mix(0.62, 1.0, vLight.x) * mix(${LIGHT.shade.toFixed(2)}, 1.0, mix(1.0, vSun, min(1.0, uSunPower)));
    rgb *= amb;
    // Billowing tiles get a soft sphere normal: the sun-lit side of a puff is brighter and warmer
    // than the side turned away, and the contrast flattens under cover (openness -> 0). This is
    // what keeps smoke and dust from reading as a flat camera-facing card.
    float smoke = step(vTile, 1.5) + step(7.5, vTile) * step(vTile, 9.5) + step(10.5, vTile) * step(vTile, 11.5);
    if (smoke > 0.5) {
      vec2 q = vLocal * 2.0;
      float r2 = min(1.0, dot(q, q));
      vec3 n = vec3(q, sqrt(max(0.0, 1.0 - r2)));
      float ndl = dot(n, vViewSun);
      float sunK = clamp(vSun, 0.0, 1.0) * uSunPower;
      float wrap = mix(0.55, smoothstep(-0.65, 0.9, ndl), sunK);
      rgb *= mix(0.72, 1.0, wrap);
      rgb += rgb * vec3(1.35, 1.02, 0.72) * (smoothstep(-0.5, 0.95, ndl) * sunK * 0.75);
    }
    if (vLight.y > 0.002) rgb += t.rgb * vec3(1.15, 0.48, 0.14) * vLight.y;
  }
  gl_FragColor = vec4(rgb, a);
  #ifdef USE_FOG
    #ifdef FOG_EXP2
      float fogFactor = 1.0 - exp(-fogDensity * fogDensity * vFogDepth * vFogDepth);
    #else
      float fogFactor = smoothstep(fogNear, fogFar, vFogDepth);
    #endif
    if (uAdd > 0.5) gl_FragColor.a *= 1.0 - fogFactor;
    else gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, fogFactor);
  #endif
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const NO_FLOOR = -1e9;
const MAX_STEP = 0.1;   // s, the largest dt one update may advance (a backgrounded tab reports seconds)
const MAX_LIFE = 20;    // s, longer than any recipe: keeps the fade maths sane
// A number from a spawn request, or the default when it is NaN, infinite or absurd (a NaN position would
// poison the whole instance buffer of the batch, and with it every particle on screen)
const num = (v, d) => (v > -1e7 && v < 1e7 ? v : d);

function newPart() {
  return { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 0, max: 1, size0: 0, size1: 0, alpha: 1, gravity: 0, drag: 0,
    rot: 0, rotVel: 0, fadeIn: 0, floor: NO_FLOOR, r: 1, g: 1, b: 1, tile: 0, stretch: 0, frames: 0, shown: 0, wind: 0,
    bornDraw: null, lastDraw: null, age: 0, fresh: false, open: 1, warm: 0, warmDur: 0.15, hold: 0 };
}

class Batch {
  constructor(atlas, cap, additive, ambient) {
    this.cap = cap; this.limit = cap; this.n = 0;
    this.victim = 0;   // round-robin index of the particle a full pool overwrites (see take)
    this.parts = [];
    for (let i = 0; i < cap; i++) this.parts.push(newPart());
    const g = new THREE.InstancedBufferGeometry();
    const q = new THREE.PlaneGeometry(1, 1);
    g.index = q.index; g.attributes.position = q.attributes.position; g.attributes.uv = q.attributes.uv;
    const mk = (n) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(cap * n), n); a.setUsage(THREE.DynamicDrawUsage); return a; };
    this.aPos = mk(3); this.aVel = mk(3); this.aCol = mk(4); this.aMisc = mk(4);
    this.aLight = new THREE.InstancedBufferAttribute(new Uint8Array(cap * 2), 2, true);
    this.aLight.setUsage(THREE.DynamicDrawUsage);
    this.attrs = [this.aPos, this.aVel, this.aCol, this.aMisc, this.aLight];
    g.setAttribute('iPos', this.aPos); g.setAttribute('iVel', this.aVel); g.setAttribute('iCol', this.aCol); g.setAttribute('iMisc', this.aMisc); g.setAttribute('iLight', this.aLight);
    g.instanceCount = 1; // one invisible instance keeps the program compiled from the first frame on
    this.geo = g;
    const mat = new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, fog: true,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
        uMap: { value: null }, uTiles: { value: new THREE.Vector2(ATLAS.cols, ATLAS.rows) },
        uAmb: { value: new THREE.Color(1, 1, 1) }, uAdd: { value: additive ? 1 : 0 },
        uSun: { value:new THREE.Vector3() }, uSunPower: { value: 1 }, uViewH: { value: 0 }, uSpark: { value: new THREE.Vector3(4, 11, 28) },
        uDepthTex: { value: DUMMY_DEPTH }, uDepthMode: { value: 0 },
        uToPrevClip: { value: new THREE.Matrix4() },
        uSoft: { value: new THREE.Vector4(SOFT.sizeFactor, SOFT.minRange, SOFT.maxRange, SOFT.bias) },
      }]),
    });
    mat.uniforms.uMap.value = atlas;
    mat.uniforms.uAmb.value = ambient; // shared colour, set by the owner each frame
    this.mesh = new THREE.Mesh(g, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2; // after other transparent surfaces (water, windows)
    this.mesh.userData.noAO = true;
  }

  take() {
    if (this.n < this.limit) return this.parts[this.n++];
    // Full: overwrite the oldest live particle. update() compacts the live ones to the front in spawn
    // order, so a rotating victim index walks the pool from the oldest to the newest in O(1) - the scan
    // for the shortest life this used to do ran once per spawned sprite and cost more than the update.
    let v = this.victim;
    if (v >= this.n) v = 0;
    this.victim = v + 1;
    return this.parts[v];
  }

  update(dt, wx, wz, drawn = null) {
    // a lost frame (hidden tab, context restore) may report seconds; NaN / negative must not reach a particle
    if (!(dt > 0)) dt = 0; else if (dt > MAX_STEP) dt = MAX_STEP;
    const P = this.parts;
    let w = 0;
    const pos = this.aPos.array, vel = this.aVel.array, col = this.aCol.array, misc = this.aMisc.array, light = this.aLight.array;
    for (let i = 0; i < this.n; i++) {
      const p = P[i];
      if (p.frames > 0) {
        if (p.fresh) {
          p.fresh = false;
        } else {
          p.age += dt;
          if (drawn !== null && p.lastDraw !== null) {
            if (drawn !== p.lastDraw) { p.shown++; p.lastDraw = drawn; }
          } else {
            p.shown++;
          }
          if (p.shown >= p.frames || (p.shown > 0 && p.age >= SHOT_PRESENT.maxVisible) || p.age >= SHOT_PRESENT.maxHold) {
            p.life = 0;
          } else {
            p.life = Math.max(1e-4, p.max - p.age);
          }
        }
      } else if (p.life > 0 && p.max <= SHOT_PRESENT.maxHold && drawn !== null && p.bornDraw !== null) {
        if (p.fresh) {
          p.fresh = false;
        } else {
          p.age += dt;
          if (drawn === p.bornDraw) {
            if (p.age >= SHOT_PRESENT.maxHold) p.life = 0;
          } else {
            p.life = p.age >= SHOT_PRESENT.maxVisible ? 0 : p.max - p.age;
          }
        }
      } else {
        p.life -= dt;
        p.fresh = false;
      }
      if (!(p.life > 0)) continue;
      const t = p.max > 0 ? 1 - p.life / p.max : 1;
      p.vy -= p.gravity * dt;
      const dr = Math.max(0, 1 - p.drag * dt);
      p.vx *= dr; p.vy *= dr; p.vz *= dr;
      p.x += (p.vx + wx * p.wind) * dt; p.y += p.vy * dt; p.z += (p.vz + wz * p.wind) * dt;
      if (p.y < p.floor) { p.y = p.floor; p.vy *= -0.3; p.vx *= 0.6; p.vz *= 0.6; }
      p.rot += p.rotVel * dt;
      // hold: the share of the life a puff keeps its density before it starts to thin (smoke that hangs)
      const u = p.hold > 0 ? (t <= p.hold ? 0 : (t - p.hold) / (1 - p.hold)) : t;
      let a = p.alpha * (1 - u) * (1 - u * 0.5);
      if (p.fadeIn > 0) a *= Math.min(1, (t * p.max) / p.fadeIn);
      const sz = p.size0 + (p.size1 - p.size0) * (1 - (1 - t) * (1 - t));
      // compact live particles to the front of the pool and the buffers
      if (w !== i) { P[i] = P[w]; P[w] = p; }
      const j2 = w * 2, j3 = w * 3, j4 = w * 4;
      pos[j3] = p.x; pos[j3 + 1] = p.y; pos[j3 + 2] = p.z;
      vel[j3] = p.vx; vel[j3 + 1] = p.vy; vel[j3 + 2] = p.vz;
      col[j4] = p.r; col[j4 + 1] = p.hot ? p.g*(1-t)*(1-t) : p.g; col[j4 + 2] = p.hot ? p.b*(1-t)**4 : p.b; col[j4 + 3] = a;
      misc[j4] = sz; misc[j4 + 1] = p.rot; misc[j4 + 2] = p.stretch; misc[j4 + 3] = p.tile;
      let wAmt = 0;
      if (p.warm > 0 && p.warmDur > 0) {
        const elapsed = p.max - p.life;
        if (elapsed >= 0 && elapsed < p.warmDur) {
          const wf = 1 - elapsed / p.warmDur;
          wAmt = p.warm * wf * wf;
        }
      }
      light[j2] = Math.round(p.open * 15) * 16 + Math.round(p.sun * 15);
      light[j2 + 1] = Math.round(Math.min(1, wAmt) * 255);
      w++;
    }
    this.n = w;
    if (w === 0) { col[3] = 0; misc[0] = 0; light[0] = 255; light[1] = 0; } // the placeholder instance stays invisible
    const cnt = Math.max(1, w);
    for (let i = 0; i < this.attrs.length; i++) {
      const a = this.attrs[i];
      const range = a._liveRange || (a._liveRange = { start: 0, count: 0 });
      range.start = 0; range.count = cnt * a.itemSize;
      const ranges = a.updateRanges;
      ranges[0] = range; ranges.length = 1;
      a.needsUpdate = true;
    }
    this.geo.instanceCount = cnt;
  }

  clear() { this.n = 0; }
}

export class Particles {
  constructor(atlas, cap, game = null) {
    this.game = game;
    this.ambient = new THREE.Color(1, 1, 1);
    this.normal = new Batch(atlas, cap, false, this.ambient);
    this.add = new Batch(atlas, Math.ceil(cap * 0.6), true, this.ambient);
    this.wind = new THREE.Vector2(0, 0);
    this.defaultOpen = 1;
    this.sunAt = null; // (pos) -> 0..1 direct sun there (src/fx_sun.js), set by the owner
    this.sun = this.normal.mesh.material.uniforms.uSun.value;
    this.add.mesh.material.uniforms.uSun.value = this.sun;
    this._depthState = {
      lastFrame: -1, source: 'none', ready: false, w: 0, h: 0, map: null,
      curVP: new THREE.Matrix4(), prevVP: new THREE.Matrix4(), toPrevClip: new THREE.Matrix4(),
      tex: DUMMY_DEPTH, mode: 0,
    };
    const bind = (batch) => (renderer, _scene, camera) => this._bindDepth(batch, renderer, camera);
    this.normal.mesh.onBeforeRender = bind(this.normal);
    this.add.mesh.onBeforeRender = bind(this.add);
  }

  // Bind the existing scene depth texture for depth-softened billboards (no new render targets or passes).
  // Planar mirror cameras and tiers without a resolved depth texture (low, ?air=0) keep crisp hard edges.
  _bindDepth(batch, renderer, camera) {
    const u = batch.mesh.material.uniforms;
    const g = this.game;
    if (!g || !camera || camera !== g.camera || !softTierOn(g.qualityLevel)) {
      u.uDepthMode.value = 0;
      u.uDepthTex.value = DUMMY_DEPTH;
      return;
    }
    const st = this._depthState;
    const frameId = renderer?.info?.render?.frame;
    const isNewFrame = frameId === undefined || frameId !== st.lastFrame;
    if (isNewFrame) {
      if (frameId !== undefined) st.lastFrame = frameId;
      const post = g.post;
      if (post?.ultra?.on && UX_UNIFORMS.uxOn.value > 0.5 && UX_UNIFORMS.uxSS.value) {
        st.source = 'ultra';
        st.ready = true;
        st.tex = UX_UNIFORMS.uxSS.value;
        st.mode = 2;
        st.prevVP.copy(UX_UNIFORMS.uxPrevVP.value);
      } else if (post && !post.ultra?.on && post.air?.active && post.air.z?.texture) {
        const z = post.air.z, map = g.mapKey || null;
        if (st.source !== 'air' || st.w !== z.width || st.h !== z.height || st.map !== map) {
          st.source = 'air'; st.w = z.width; st.h = z.height; st.map = map;
          st.ready = false;
        } else {
          st.prevVP.copy(st.curVP);
          st.ready = true;
        }
        st.curVP.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
        st.tex = st.ready ? z.texture : DUMMY_DEPTH;
        st.mode = st.ready ? 1 : 0;
      } else {
        st.source = 'none'; st.ready = false; st.tex = DUMMY_DEPTH; st.mode = 0;
      }
      if (st.mode > 0) st.toPrevClip.multiplyMatrices(st.prevVP, camera.matrixWorld);
    }
    u.uDepthTex.value = st.tex;
    u.uDepthMode.value = st.mode;
    if (st.mode > 0) u.uToPrevClip.value.copy(st.toPrevClip);
  }

  setSunPower(v) {
    const s = Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 1;
    this.normal.mesh.material.uniforms.uSunPower.value = s;
    this.add.mesh.material.uniforms.uSunPower.value = s;
  }

  // live particles allowed per blend mode (quality preset); the pools stay allocated at their full size
  setLimit(n) {
    this.normal.limit = Math.min(this.normal.cap, n);
    this.add.limit = Math.min(this.add.cap, Math.ceil(n * 0.6));
  }

  // Screen-pixel clamp for sparks that spawn with a negative stretch. viewH 0 turns it off.
  setClamp(minPx, maxPx, streakPx, viewH) {
    const h = viewH > 1 ? viewH : 0;
    const batches = [this.normal, this.add];
    for (let i = 0; i < batches.length; i++) {
      const u = batches[i].mesh.material.uniforms;
      u.uViewH.value = h;
      u.uSpark.value.set(minPx, maxPx, streakPx);
    }
  }

  get meshes() { return [this.normal.mesh, this.add.mesh]; }
  get live() { return this.normal.n + this.add.n; }

  // o: { pos, vel?, life, size0, size1?, color, alpha?, additive?, gravity?, drag?, rot?, rotVel?, fadeIn?,
  //      floor?, tile, stretch? (streak along velocity: s of motion added to the length), frames? (die after n updates), wind? (0..1 drift),
  //      hold? (0..0.9: share of the life at full density before the fade) }
  spawn(o) {
    const p = (o.additive ? this.add : this.normal).take();
    const pos = o.pos, vel = o.vel;
    p.x = num(pos.x, 0); p.y = num(pos.y, 0); p.z = num(pos.z, 0);
    if (vel) { p.vx = num(vel.x, 0); p.vy = num(vel.y, 0); p.vz = num(vel.z, 0); } else { p.vx = 0; p.vy = 0; p.vz = 0; }
    const life = num(o.life, 0);
    p.life = p.max = life > MAX_LIFE ? MAX_LIFE : life; // a negative / NaN life is a stillborn particle
    p.size0 = num(o.size0, 0); p.size1 = num(o.size1 === undefined ? o.size0 : o.size1, 0);
    p.alpha = num(o.alpha === undefined ? 1 : o.alpha, 1);
    p.gravity = num(o.gravity, 0); p.drag = num(o.drag, 0);
    p.rot = o.rot === undefined ? Math.random() * 6.28 : num(o.rot, 0);
    p.rotVel = num(o.rotVel, 0); p.fadeIn = num(o.fadeIn, 0);
    p.floor = o.floor === undefined ? NO_FLOOR : num(o.floor, NO_FLOOR);
    p.hot = !!o.hot;
    p.r = num(o.color.r, 1); p.g = num(o.color.g, 1); p.b = num(o.color.b, 1);
    p.tile = num(o.tile, 0); p.stretch = num(o.stretch, 0); p.frames = num(o.frames, 0); p.shown = 0; p.wind = num(o.wind, 0);
    const open = o.open === undefined ? this.defaultOpen : num(o.open, 1);
    p.open = open < 0 ? 0 : (open > 1 ? 1 : open);
    const sun = o.sun === undefined ? (this.sunAt ? this.sunAt(o.pos, p.size1) : 1) : num(o.sun, 1);
    p.sun = sun < 0 ? 0 : (sun > 1 ? 1 : sun);
    const warm = num(o.warm, 0);
    p.warm = warm < 0 ? 0 : (warm > 1 ? 1 : warm);
    const wDur = o.warmDur === undefined ? 0.15 : num(o.warmDur, 0.15);
    p.warmDur = wDur > 0 ? wDur : 0.15;
    const hold = num(o.hold, 0);
    p.hold = hold > 0 ? Math.min(0.9, hold) : 0;
    const d = this._drawn();
    p.bornDraw = d; p.lastDraw = d; p.age = 0; p.fresh = true;
    return p;
  }

  _drawn() {
    const d = this.game?.drawn;
    return Number.isFinite(d) ? d : null;
  }

  update(dt) {
    // the wind comes from the weather preset; a NaN there must not be turned into a NaN position
    if (!(this.wind.x > -1e4 && this.wind.x < 1e4)) this.wind.x = 0;
    if (!(this.wind.y > -1e4 && this.wind.y < 1e4)) this.wind.y = 0;
    const d = this._drawn();
    this.normal.update(dt, this.wind.x, this.wind.y, d);
    this.add.update(dt, this.wind.x, this.wind.y, d);
    if (this.normal.n === 0) this.normal.victim = 0;
    if (this.add.n === 0) this.add.victim = 0;
  }

  blast(pos, radius, scale = 1, physics = null) {
    if (!pos || !(radius > 0)) return;
    const r = radius * BLAST.smokeRadiusMul, oy = pos.y + BLAST.originLift;
    const B = this.normal, P = B.parts;
    for (let i = 0; i < B.n; i++) {
      const p = P[i];
      if (!(p.life > 0) || p.tile === TILE.ripple || p.tile === TILE.drop) continue;
      const dx = p.x - pos.x, dy = p.y - pos.y, dz = p.z - pos.z;
      const d = Math.hypot(dx, dy, dz);
      if (d >= r) continue;
      if (physics && !physics.los(pos.x, oy, pos.z, p.x, p.y, p.z)) continue;
      const f = (1 - d / r) * scale;
      const hl = Math.hypot(dx, dz) || 1;
      p.vx += (dx / hl) * BLAST.smokeSpeed * f;
      p.vy += BLAST.smokeLift * f;
      p.vz += (dz / hl) * BLAST.smokeSpeed * f;
    }
  }

  clear() { this.normal.clear(); this.add.clear(); this.update(0); }
}
