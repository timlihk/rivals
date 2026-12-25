// Explosion fireballs played from a photographic flipbook sheet (assets/fx/blast.webp, built by tools/fx-sheet.py:
// flame rolling into black smoke), plus the shock front: a skirt of dust racing over the ground and a thin
// pressure shell in the air. One instanced draw, one program, one texture. Flame is emissive and smoke takes the
// scene's light, so output is premultiplied: a pixel can add light and cover at the same time.
// Preallocated: a blast changes numbers only. The sheet also holds the smoke stills of the particle atlas.
import * as THREE from 'three';
import { FIREBALL as F } from './fx_look.js';
import { PARTICLES } from './config_gunfeel.js';
import { embeddedBlob } from './asset_embed.js';
import { decodePhoto } from './asset_image.js';

const LIGHT = PARTICLES.light;

export const KIND = Object.freeze({ bookA: 0, bookB: 1, skirt: 2, shell: 3 });
export const SHEET = Object.freeze({ cols: 8, rows: 6, frames: 20, smoke: [40, 41], width: 2048, height: 1536, file: 'fx/blast.webp' });

const VERT = /* glsl */`
attribute vec4 iPos;   // centre, size (m)
attribute vec4 iPlay;  // kind, frame, rotation, mirror (-1 / 1)
attribute vec4 iTone;  // dust colour, opacity
attribute vec3 iHeat;  // flame gain, local openness, floor height (m)
uniform mat4 uToPrevClip;
varying vec2 vUvA; varying vec2 vUvB; varying float vMix; varying vec2 vLocal;
varying float vKind; varying vec4 vTone; varying vec2 vHeat; varying vec4 vPrevClip; varying float vSoft; varying float vSpin; varying float vRise; varying float vNear; varying float vSunF;
#include <fog_pars_vertex>
vec2 cellUv(float cell, vec2 q) {
  return (vec2(mod(cell, ${SHEET.cols}.0), ${SHEET.rows - 1}.0 - floor(cell / ${SHEET.cols}.0)) + q) / vec2(${SHEET.cols}.0, ${SHEET.rows}.0);
}
void main() {
  float s = sin(iPlay.z), k = cos(iPlay.z);
  vec2 o = vec2(k * position.x - s * position.y, s * position.x + k * position.y) * iPos.w;
  vec4 mvPosition;
  if (iPlay.x == ${KIND.skirt}.0) mvPosition = modelViewMatrix * vec4(iPos.xyz + vec3(o.x, 0.0, -o.y), 1.0);
  else { mvPosition = modelViewMatrix * vec4(iPos.xyz, 1.0); mvPosition.xy += o; }
  gl_Position = projectionMatrix * mvPosition;
  vPrevClip = uToPrevClip * mvPosition;
  vec2 q = vec2(iPlay.w < 0.0 ? 1.0 - uv.x : uv.x, uv.y) * 0.98 + 0.01;
  float book = min(iPlay.x, 1.0) * ${SHEET.frames}.0, at = floor(iPlay.y);
  vUvA = cellUv(book + at, q);
  vUvB = cellUv(book + min(at + 1.0, ${SHEET.frames - 1}.0), q);
  vMix = iPlay.y - at;
  vLocal = position.xy * 2.0; vKind = iPlay.x; vTone = iTone; vHeat = vec2(iHeat.x, mod(iHeat.y, 2.0)); vSunF = step(1.5, iHeat.y); vSpin = iPlay.z;
  vSoft = iPlay.x < 1.5 ? 1.0 / clamp(iPos.w * ${F.softShare.toFixed(3)}, 0.2, ${F.softMax.toFixed(2)}) : 0.0;
  // height over the floor in fade bands: an upright card must not end in a straight line on the ground
  vNear = iPlay.x < 1.5 ? smoothstep(iPos.w * 0.12, iPos.w * 0.40, -mvPosition.z) : 1.0;
  if (vNear <= 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  vRise = (dot(viewMatrix[1].xyz, mvPosition.xyz - viewMatrix[3].xyz) - iHeat.z) / max(0.05, iPos.w * ${F.floorShare.toFixed(3)});
  #include <fog_vertex>
}`;

const FRAG = /* glsl */`
uniform sampler2D uMap; uniform sampler2D uDepthTex; uniform float uDepthMode;
uniform vec3 uAmb; uniform float uSunPower;
varying vec2 vUvA; varying vec2 vUvB; varying float vMix; varying vec2 vLocal;
varying float vKind; varying vec4 vTone; varying vec2 vHeat; varying vec4 vPrevClip; varying float vSoft; varying float vSpin; varying float vRise; varying float vNear; varying float vSunF;
#include <fog_pars_fragment>
void main() {
  vec4 t = mix(texture2D(uMap, vUvA), texture2D(uMap, vUvB), vMix);
  vec3 glow = vec3(0.0), body; float a;
  float sunP = min(1.0, uSunPower);
  vec3 light = uAmb * mix(0.62, 1.0, vHeat.y) * mix(${LIGHT.shade.toFixed(2)}, 1.0, mix(1.0, vSunF, sunP));
  if (vKind < 1.5) {
    a = t.a * vTone.a * vNear;
    a *= smoothstep(0.0, 1.0, vRise + 0.7 * (t.g - 0.35));
    if (a < 0.004) discard;
    float flame = max(smoothstep(0.03, 0.30, t.r - t.b), smoothstep(0.30, 0.75, t.b));
    body = (t.rgb * ${F.smokeGain.toFixed(2)} + vTone.rgb * ${F.smokeTint.toFixed(3)}) * light * (1.0 + 0.35 * uSunPower * vSunF * (0.5 + 0.5 * vLocal.y)) * (1.0 - flame);
    glow = t.rgb * flame * vHeat.x;
    if (uDepthMode > 0.5 && vPrevClip.w > 0.01) {
      vec2 p = vPrevClip.xy / vPrevClip.w * 0.5 + 0.5;
      if (p.x > 0.0 && p.x < 1.0 && p.y > 0.0 && p.y < 1.0) {
        vec4 z = texture2D(uDepthTex, p);
        float sceneZ = uDepthMode < 1.5 ? z.r : z.b;
        if (sceneZ > 0.001 && sceneZ < 50000.0) a *= smoothstep(0.0, 1.0, (sceneZ - vPrevClip.w + 0.02) * vSoft);
      }
    }
  } else {
    float r = length(vLocal);
    if (r > 1.0) discard;
    float an = atan(vLocal.y, vLocal.x) + vSpin;
    if (vKind < 2.5) { // ragged lip of dust, thinning towards the middle
      float rag = 0.55 + 0.25 * sin(an * 9.0 + 3.0 * sin(an * 4.0)) + 0.20 * sin(an * 23.0 + r * 9.0);
      a = vTone.a * rag * smoothstep(0.25, 0.86, r) * (1.0 - smoothstep(0.86 + 0.08 * rag, 1.0, r));
      body = vTone.rgb * light;
    } else { // compressed air: a bright hairline rim, nearly clear inside
      a = 0.0; body = vec3(0.0);
      glow = light * vTone.a * pow(r, 14.0) * (1.0 - smoothstep(0.93, 1.0, r));
    }
  }
  gl_FragColor = vec4(body * a + glow * (vKind < 1.5 ? a : 1.0), a);
  #ifdef USE_FOG
    #ifdef FOG_EXP2
      float fogFactor = 1.0 - exp(-fogDensity * fogDensity * vFogDepth * vFogDepth);
    #else
      float fogFactor = smoothstep(fogNear, fogFar, vFogDepth);
    #endif
    gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor * a, fogFactor);
  #endif
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const NO_FLOOR = -1e4; // a burst in mid-air
const newBall = () => ({ kind: 0, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, age: 0, life: 0, size0: 1, size1: 1, rot: 0, spin: 0, flip: 1,
  start: 0, heat: 1, alpha: 1, open: 1, sun: 1, floor: NO_FLOOR, r: 1, g: 1, b: 1, flame: 0, drag: F.drag, end: SHEET.frames - 1, cut: F.smokeFrame });
const DEFAULTS = Object.freeze({ kind: 0, size0: 1, delay: 0, rot: 0, spin: 0, flip: 1, start: 0, heat: 1, alpha: 1, open: 1, floor: NO_FLOOR, flame: 0, drag: F.drag, end: SHEET.frames - 1, cut: F.smokeFrame });
const smooth = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

// Flipbook position (0..frames-1) at share t of the life: the burst is violent, the smoke unhurried.
export const bookFrame = (t, start = 0) => Math.min(SHEET.frames - 1, start + (SHEET.frames - 1 - start) * Math.pow(Math.min(1, Math.max(0, t)), F.playPower));

// The same with the flame given its own time: a detonation burns out in a fraction of a second whatever the
// life of the smoke it leaves. Frames start..cut (F.smokeFrame: the first with no flame left) play over the
// first `flame` seconds, the rest (soot thinning out) over what is left of the life. end: the last frame reached;
// a flame-thrower gob sets an earlier cut and end, so it stays bright fire down the stream and stops short.
export function timedFrame(age, life, flame, start = 0, end = SHEET.frames - 1, at = F.smokeFrame) {
  const cut = Math.min(end, Math.max(start, at)), a = Math.max(0, age);
  if (a < flame) return start + (cut - start) * Math.pow(a / flame, F.flamePower);
  const rest = Math.max(1e-3, life - flame);
  return Math.min(end, cut + (end - cut) * Math.pow(Math.min(1, (a - flame) / rest), F.smokePower));
}

export class Fireballs {
  // particles: src/fx_particles.js, whose light, sun and scene-depth uniforms are shared (same objects)
  constructor(particles, game = null) {
    this.game = game; this.n = 0;
    this.balls = Array.from({ length: F.pool }, newBall);
    const quad = new THREE.PlaneGeometry(1, 1), geo = new THREE.InstancedBufferGeometry();
    geo.index = quad.index; geo.attributes.position = quad.attributes.position; geo.attributes.uv = quad.attributes.uv;
    const attr = (name, size) => {
      const a = new THREE.InstancedBufferAttribute(new Float32Array(F.pool * size), size);
      a.setUsage(THREE.DynamicDrawUsage); geo.setAttribute(name, a);
      return a;
    };
    this.attrs = [attr('iPos', 4), attr('iPlay', 4), attr('iTone', 4), attr('iHeat', 3)];
    this.arrays = this.attrs.map((a) => a.array);
    geo.instanceCount = 1; // one invisible instance keeps the program compiled and the sheet resident
    this.map = new THREE.Texture();
    this.map.colorSpace = THREE.SRGBColorSpace;
    this.map.generateMipmaps = true; this.map.minFilter = THREE.LinearMipmapLinearFilter;
    this.ready = false;
    const lit = particles.normal.mesh.material.uniforms;
    this.material = new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, fog: true, side: THREE.DoubleSide, forceSinglePass: true,
      blending: THREE.NormalBlending, premultipliedAlpha: true,
      uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uMap: { value: this.map }, uDepthTex: lit.uDepthTex, uDepthMode: lit.uDepthMode,
        uToPrevClip: lit.uToPrevClip, uAmb: lit.uAmb, uSunPower: lit.uSunPower },
    });
    this.mesh = new THREE.Mesh(geo, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = F.order;
    this.mesh.userData.noAO = true;
    this.mesh.onBeforeRender = (renderer, _scene, camera) => particles._bindDepth(particles.normal, renderer, camera);
  }

  // Decode the sheet off the main thread at start-up. Low and tablet tiers keep a half-size copy.
  async load(small, onReady) {
    const blob = typeof Blob === 'function' ? embeddedBlob(SHEET.file) : null;
    if (!blob) return false;
    const k = small ? 0.5 : 1;
    const { image } = await decodePhoto(blob, SHEET.width * k, SHEET.height * k, true);
    if (!image) return false;
    this.map.image = image;
    this.map.flipY = !(typeof ImageBitmap === 'function' && image instanceof ImageBitmap); // a bitmap is flipped as it decodes
    this.map.needsUpdate = true;
    this.ready = true;
    onReady?.(image, this.map.flipY);
    this.game?.renderer?.initTexture?.(this.map); // upload now, never at the first blast
    return true;
  }

  // o: { kind, pos, vel?, life, size0?, size1, delay?, rot?, spin?, flip?, start?, heat?, alpha?, open?, floor?, color,
  //      flame? (s the flame frames take; 0: the whole book eased over the life), drag?, end? (last frame), cut? }
  spawn(o) {
    const q = { ...DEFAULTS, ...o };
    if (!(q.life > 0) || !Number.isFinite(q.pos.x + q.pos.y + q.pos.z)) return null;
    if (q.kind <= KIND.bookB && !this.ready) return null;
    let b;
    if (this.n < this.balls.length) b = this.balls[this.n++];
    else { b = this.balls.reduce((old, c) => (c.age / c.life > old.age / old.life ? c : old)); }
    b.kind = q.kind; b.x = q.pos.x; b.y = q.pos.y; b.z = q.pos.z;
    b.vx = q.vel?.x || 0; b.vy = q.vel?.y || 0; b.vz = q.vel?.z || 0;
    b.age = -q.delay; b.life = q.life; b.size0 = q.size0; b.size1 = q.size1; b.rot = q.rot; b.spin = q.spin; b.flip = q.flip;
    b.start = q.start; b.heat = q.heat; b.alpha = q.alpha; b.open = q.open; b.sun = q.sun === undefined ? (this.sunAt ? this.sunAt(q.pos, q.size1) : 1) : q.sun; b.floor = q.floor ?? NO_FLOOR; b.r = q.color.r; b.g = q.color.g; b.b = q.color.b;
    b.flame = q.flame > 0 ? q.flame : 0; b.drag = q.drag >= 0 ? q.drag : F.drag; b.end = q.end; b.cut = q.cut;
    return b;
  }

  update(dt) {
    const step = dt > 0 ? Math.min(dt, 0.1) : 0, B = this.balls, [pos, play, tone, heat] = this.arrays;
    let w = 0;
    for (let i = 0; i < this.n; i++) {
      const b = B[i];
      b.age += step;
      if (b.age >= b.life) continue;
      const t = Math.max(0, b.age / b.life), slow = Math.exp(-b.drag * Math.max(0, b.age));
      if (b.age > 0) { b.x += b.vx * slow * step; b.y += b.vy * slow * step; b.z += b.vz * slow * step; }
      const book = b.kind <= KIND.bookB, grow = 1 - (1 - t) ** 3;
      if (w !== i) { B[i] = B[w]; B[w] = b; }
      const j = w * 4;
      pos[j] = b.x; pos[j + 1] = b.y; pos[j + 2] = b.z; pos[j + 3] = b.size0 + (b.size1 - b.size0) * grow;
      play[j] = b.kind; play[j + 1] = !book ? 0 : b.flame > 0 ? timedFrame(b.age, b.life, b.flame, b.start, b.end, b.cut) : bookFrame(t, b.start); play[j + 2] = b.rot + b.spin * t; play[j + 3] = b.flip;
      tone[j] = b.r; tone[j + 1] = b.g; tone[j + 2] = b.b;
      tone[j + 3] = b.age < 0 ? 0 : b.alpha * (book ? 1 - smooth(F.fadeFrom, 1, t) : (1 - t) ** 1.5);
      heat[w * 3] = b.heat; heat[w * 3 + 1] = Math.min(0.99, b.open) + (b.sun > 0.5 ? 2 : 0); heat[w * 3 + 2] = b.floor;
      w++;
    }
    const idle = w === 0 && this.n === 0 && this.settled;
    this.n = w;
    if (idle) return;
    this.settled = w === 0;
    if (w === 0) { pos[3] = 0; tone[3] = 0; }
    this.mesh.geometry.instanceCount = Math.max(1, w);
    for (const a of this.attrs) a.needsUpdate = true;
  }

  clear() { this.n = 0; this.settled = false; this.update(0); }
}
