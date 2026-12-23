// Atmosphere particles: dust motes in indoor light shafts, low dust blowing along dry ground, smoke or
// steam from chimneys and funnels, wind-blown litter and leaves, and a few distant birds. Like the rain
// (src/weather_particles.js) every particle's motion lives in its vertex shader: instances carry only
// seeds (and, for smoke, the emitter they belong to), positions wrap inside a box that follows the
// camera, and the frame update writes a handful of uniforms. Nothing is allocated per frame and each
// effect is one instanced draw call, so the whole set costs a few microseconds of JavaScript.
// What is shown per map is decided by ATMOS in config_world.js; chimneys and ship funnels register
// themselves while the map is built (src/destruct_registry.js).
import * as THREE from 'three';
import { WEATHER } from './config.js';
import { quadGeometry } from './weather_particles.js';
import { ATMOS } from './config_world.js';
import { WIND_U } from './weather_wind.js';
import { airU } from './pier_air.js'; // the sun's shadow map and its matrix, shared with the per-material air march
import { WX_UNIFORMS } from './weather_surface.js';
import { tierValue, FX_TABLET } from './config_fx_tablet.js';
import { QUALITY_ORDER } from './config_render.js';

const COMMON = [
  'uniform vec4 wxWind;',            // dirX, dirZ, strength 0..1, time (src/weather_wind.js)
  'uniform sampler2D wxCover; uniform vec4 wxCoverXf;',
  'uniform vec3 uCam; uniform float uFog, uPx;',
  'float roofAt(vec2 xz) { return texture2D(wxCover, (xz - wxCoverXf.xy) * wxCoverXf.zw).r; }',
  'float hash1(float n) { return fract(sin(n) * 43758.5453); }',
  // billboards: the quad's corners are offsets in view space, never thinner than ~1 px
  'vec3 bill(vec3 p, vec2 c, float size, float dist) {',
  '  float s = max(size, dist * uPx * 1.2);',
  '  vec3 r = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]), u = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);',
  '  return p + (r * c.x + u * c.y) * s; }',
  'float edgeFade(vec3 rel, vec3 box) { return 1.0 - smoothstep(0.72, 1.0, max(abs(rel.x) / (box.x * 0.5), abs(rel.z) / (box.z * 0.5))); }',
].join('\n');

// ---------------------------------------------------------------- dust motes in light shafts
// Only where the mote is under a roof and the sun still reaches it: four steps toward the sun through
// the rain-cover height map tell whether the mote stands in a shaft of light under an opening.
const MOTE_VS = [
  COMMON,
  'uniform float uRadius, uSize, uDrift, uShelter, uSunK, uTime; uniform vec2 uOff; uniform vec3 uSunDir;',
  'attribute vec4 aSeed;',
  'varying vec2 vUv; varying float vA;',
  'void main() {',
  '  vec3 box = vec3(uRadius * 2.0, 4.0, uRadius * 2.0);',
  '  vec3 p = aSeed.xyz * box + vec3(uOff.x, 0.0, uOff.y);',
  '  p += vec3(sin(uTime * 0.31 + aSeed.x * 40.0), sin(uTime * 0.23 + aSeed.y * 31.0), cos(uTime * 0.27 + aSeed.z * 17.0)) * uDrift;',
  '  vec3 base = uCam - box * 0.5;',
  '  p = base + mod(p - base, box);',
  '  vec3 rel = p - uCam;',
  '  float roof = roofAt(p.xz), under = step(p.y + 0.25, roof);',
  // The cover grid stores rooftops, not walls. A ray can leave beneath an eave before rising
  // through its roof plane. Sample along that portion to find the sun-facing opening.
  '  float travel = min(10.0, max(0.0,roof-p.y-0.16) / max(0.12,uSunDir.y));',
  '  float lit = 0.0;',
  `  for (int k=1;k<=${ATMOS.motes.sunRays};k++) {`,
  `    vec3 q=p+uSunDir*travel*float(k)/${ATMOS.motes.sunRays.toFixed(1)};`,
  '    lit = max(lit,step(roofAt(q.xz)+0.1,q.y));',
  '  }',
  '  float dist = length(rel);',
  '  float sz = max(uSize * (0.6 + 0.8 * aSeed.w), dist * uPx * 1.2);',
  '  vA = (0.06 + 0.94 * lit) * under * uShelter * uSunK * edgeFade(rel, box) * smoothstep(0.25, 0.9, dist)',
  '     * (1.0 - smoothstep(uRadius * 0.6, uRadius, dist)) * min(1.0, uSize / sz * 2.0) * (0.5 + 0.5 * sin(uTime * (0.7 + aSeed.w) + aSeed.x * 60.0));',
  '  vUv = position.xy;',
  '  vec3 wp = bill(p, position.xy, uSize * (0.6 + 0.8 * aSeed.w), dist);',
  '  gl_Position = vA > 0.002 ? projectionMatrix * viewMatrix * vec4(wp, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);',
  '}',
].join('\n');
const MOTE_FS = [
  'uniform vec3 uColor;',
  'varying vec2 vUv; varying float vA;',
  'void main() {',
  '  float a = (1.0 - smoothstep(0.2, 1.0, length(vUv * 2.0))) * vA;',
  '  if (a < 0.003) discard;',
  '  gl_FragColor = vec4(uColor, a);',
  '}',
].join('\n');

// ---------------------------------------------------------------- low dust along the ground
// Thin streamers of dust hugging the first surface under them, drifting downwind (uOff: metres travelled,
// wrapped on the CPU so a change of wind direction never teleports them). An unlit camera-facing disc read
// as a pale blob wherever the road was in shade, so a streamer is lit like the air it stands in:
//   shade   the sun's shadow map is read at each billboard corner: dust in the truss's shadow gets sky
//           light alone, dust in a sunbeam glows, most of all when seen against the sun
//   ground  it lies on open ground only: where the cover map shows a step (barrier, vehicle, kerb) within
//           its reach it fades out, so no geometry cuts it and none of it perches on a roof or a chord
//   shape   a long low streamer (DUST.long of ATMOS.ground.size across, DUST.tall of it high), thickest
//           at the road, torn into wisps by drifting noise on the tiers that can afford a noise lookup
//           per pixel (DUST_RICH: medium and above, never the tablet, which keeps the old disc's one
//           smoothstep and a linear thinning instead)
const DUST = {
  albedo: [0.59, 0.48, 0.34], // the dust's own colour
  ambient: 0.45,              // sky light on it, as a multiple of the haze colour
  sun: 1.6,                   // sunlight on it, as a multiple of the sun colour (shade gets none of it)
  glow: 0.6,                  // further sunlight when the streamer is seen against the sun
  alpha: 1.3,                 // share of ATMOS.ground.alpha a streamer is drawn with (it is thin and torn)
  long: 2.0,                  // streamer length / its nominal size
  tall: 0.42,                 // streamer height / its nominal size
  body: 2.4,                  // falloff of the soft body across the streamer, e^(-body r^2)
  thin: [-0.3, 0.9],          // where over its height the streamer thins (bottom .. top of the quad)
  thinTo: 0.4,                // the share of its density left at the top
  reach: 1.6,                 // m, how far round a streamer the cover map is searched for a step
  step: [0.2, 0.5],           // m, a step in the ground over which it fades out completely
  near: [0.6, 2.4],           // m, distance from the eye over which it fades in
  shadowBias: 0.0006,         // sun shadow-map depth units (the air pass's bias, src/air_volume_config.js)
};
const f = (x) => Number(x).toFixed(4);
const BODY_EDGE = Math.exp(-DUST.body); // the soft body at the quad's edge: taken off so that it ends at zero there
const GROUND_VS = [
  COMMON,
  '#include <packing>',
  'uniform float uRadius, uHeight, uSize0, uSize1, uAlpha, uTime, uSunK; uniform vec2 uOff;',
  'uniform vec3 uSunDir, uAmb, uSun, uAlbedo; uniform sampler2D uSunMap; uniform mat4 uToShadow;',
  'attribute vec4 aSeed;',
  'varying vec2 vUv; varying float vA; varying vec3 vCol; varying vec3 vWisp;',
  'void main() {',
  '  vec2 box = vec2(uRadius * 2.0);',
  '  vec2 xz = aSeed.xz * box + uOff;',
  '  vec2 base = uCam.xz - box * 0.5;',
  '  xz = base + mod(xz - base, box);',
  '  float y = roofAt(xz);',
  // open ground only: the largest height difference round the streamer in the cover map
  '  float jump = 0.0;',
  '#ifdef DUST_RICH',
  '  for (int k = 0; k < 8; k++) {',
  `    float a = float(k) * ${f(Math.PI / 4)};`,
  `    jump = max(jump, abs(roofAt(xz + vec2(cos(a), sin(a)) * ${f(DUST.reach)}) - y));`,
  '  }',
  '#else',
  '  for (int k = 0; k < 4; k++) {',
  `    float a = float(k) * ${f(Math.PI / 2)};`,
  `    jump = max(jump, abs(roofAt(xz + vec2(cos(a), sin(a)) * ${f(DUST.reach)}) - y));`,
  '  }',
  '#endif',
  `  float open = 1.0 - smoothstep(${f(DUST.step[0])}, ${f(DUST.step[1])}, jump);`,
  '  float sz = mix(uSize0, uSize1, aSeed.w);',
  '  float dist0 = length(vec3(xz.x, y, xz.y) - uCam);',
  '  float drawn = max(sz, dist0 * uPx * 1.2);',
  // the streamer stands on the surface: its centre is half its drawn height up, so it fades out at the
  // road instead of sinking into it (the depth test cut a sunk one off with a straight edge: a light box)
  `  float tall = ${f(DUST.tall)} * (0.75 + 0.5 * hash1(aSeed.w * 91.7));`,
  '  vec3 p = vec3(xz.x, y + 0.5 * drawn * tall + 0.03 + aSeed.y * uHeight * 0.35 * (0.6 + 0.4 * sin(uTime * 0.4 + aSeed.x * 30.0)), xz.y);',
  '  vec3 rel = p - uCam;',
  '  float dist = length(rel);',
  `  vec3 wp = bill(p, position.xy * vec2(${f(DUST.long)}, tall), drawn, dist);`,
  // the sun's shadow map at this corner of the streamer
  '  vec3 sc = (uToShadow * vec4(wp, 1.0)).xyz;',
  '  float vis = 1.0;',
  '  if (uSunK > 0.0 && sc.x > 0.0 && sc.x < 1.0 && sc.y > 0.0 && sc.y < 1.0 && sc.z < 1.0)',
  `    vis = step(sc.z - ${f(DUST.shadowBias)}, unpackRGBAToDepth(texture2D(uSunMap, sc.xy)));`,
  `  float glow = pow(max(dot(rel / max(dist, 1e-3), uSunDir), 0.0), 4.0);`,
  `  vCol = uAlbedo * (uAmb + uSun * vis * (1.0 + ${f(DUST.glow)} * glow));`,
  `  vA = uAlpha * open * step(-500.0, y) * edgeFade(rel, vec3(box.x, 1.0, box.y)) * (1.0 - smoothstep(uRadius * 0.55, uRadius, dist)) * exp(-dist * dist * uFog * uFog) * smoothstep(${f(DUST.near[0])}, ${f(DUST.near[1])}, dist);`,
  '  vUv = position.xy;',
  '#ifdef DUST_RICH',
  // wisps: a noise offset of the streamer's own, drifting the way the wind runs across the screen
  '  vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);',
  '  vWisp = vec3(hash1(aSeed.x * 57.3 + aSeed.y * 13.1), hash1(aSeed.z * 71.9 + aSeed.w * 29.3), dot(vec3(wxWind.x, 0.0, wxWind.y), right) * uTime * 0.45);',
  '#endif',
  '  gl_Position = vA > 0.002 ? projectionMatrix * viewMatrix * vec4(wp, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);',
  '}',
].join('\n');
const PUFF_FS = [
  'varying vec2 vUv; varying float vA; varying vec3 vCol; varying vec3 vWisp;',
  'float puffHash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }',
  'float puffNoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);',
  '  return mix(mix(puffHash(i), puffHash(i + vec2(1.0, 0.0)), f.x), mix(puffHash(i + vec2(0.0, 1.0)), puffHash(i + vec2(1.0, 1.0)), f.x), f.y); }',
  'void main() {',
  '  vec2 q = vUv * 2.0;',
  '  float r = length(q);',
  '#ifdef DUST_RICH',
  // a soft body that reaches zero at the quad's edge (no outline), thickest at the road and thinning upward
  `  float a = max(exp(-r * r * ${f(DUST.body)}) - ${f(BODY_EDGE)}, 0.0) * ${f(1 / (1 - BODY_EDGE))} * mix(1.0, ${f(DUST.thinTo)}, smoothstep(${f(DUST.thin[0])}, ${f(DUST.thin[1])}, q.y));`,
  // wisps: two octaves stretched along the streamer, drifting with the wind across the screen
  '  vec2 n = q * vec2(1.1, 2.6) + vWisp.xy * 37.0;',
  '  float w = puffNoise(n + vec2(vWisp.z, 0.0)) * 0.6 + puffNoise(n * 2.3 - vec2(vWisp.z * 1.6, 0.0)) * 0.4;',
  '  a *= mix(0.2, 1.0, smoothstep(0.3, 0.7, w));',
  '#else',
  // the tablet and low: the disc's own body, one smoothstep, and a linear thinning toward the top
  `  float a = (1.0 - smoothstep(0.1, 1.0, r)) * (1.0 - ${f(1 - DUST.thinTo)} * clamp((q.y - ${f(DUST.thin[0])}) * ${f(1 / (DUST.thin[1] - DUST.thin[0]))}, 0.0, 1.0));`,
  '#endif',
  '  a *= vA;',
  '  if (a < 0.003) discard;',
  '  gl_FragColor = vec4(vCol, a);',
  '}',
].join('\n');

// ---------------------------------------------------------------- smoke and steam
// One instance per puff per emitter (aEmit = the chimney pot or funnel mouth, aSeed.x picks the puff's
// life). A puff rises, is carried off by the wind as it ages and thins out; steam (aTint = 1) is white
// and short-lived, chimney smoke darker and longer.
const SMOKE_VS = [
  COMMON,
  'uniform float uLife0, uLife1, uRise, uSize0, uSize1, uAlpha, uTime; uniform vec2 uWindV; uniform vec3 uSmokeCol, uSteamCol;',
  'attribute vec4 aSeed; attribute vec4 aEmit;',
  'varying vec2 vUv; varying float vA; varying float vTint;',
  'void main() {',
  '  float life = mix(uLife0, uLife1, aSeed.x) * mix(1.0, 0.55, aEmit.w);',
  '  float age = fract(uTime / life + aSeed.y);',
  '  float t = age * life;',
  '  vec3 p = aEmit.xyz + vec3(0.0, uRise * t * (0.7 + 0.6 * aSeed.z), 0.0) + vec3(uWindV.x, 0.0, uWindV.y) * (t * 0.35 + t * t * 0.045);',
  '  p.xz += vec2(sin(t * 1.3 + aSeed.z * 40.0), cos(t * 1.1 + aSeed.w * 40.0)) * 0.12 * t;',
  '  float dist = distance(p, uCam);',
  '  float sz = mix(uSize0, uSize1, sqrt(age)) * (0.8 + 0.4 * aSeed.w) * mix(1.0, 0.7, aEmit.w);',
  '  vA = uAlpha * smoothstep(0.0, 0.08, age) * pow(1.0 - age, 0.9) * exp(-dist * dist * uFog * uFog);',
  '  vTint = aEmit.w; vUv = position.xy;',
  '  vec3 wp = bill(p, position.xy, sz, dist);',
  '  gl_Position = vA > 0.002 ? projectionMatrix * viewMatrix * vec4(wp, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);',
  '}',
].join('\n');
const SMOKE_FS = [
  'uniform vec3 uSmokeCol, uSteamCol;',
  'varying vec2 vUv; varying float vA; varying float vTint;',
  'void main() {',
  '  float r = length(vUv * 2.0);',
  '  float a = (1.0 - smoothstep(0.15, 1.0, r)) * vA;',
  '  if (a < 0.003) discard;',
  '  gl_FragColor = vec4(mix(uSmokeCol, uSteamCol, vTint), a);',
  '}',
].join('\n');

// ---------------------------------------------------------------- litter and leaves
// Small quads tumbling along the ground with the wind: they slide, hop and spin, and stay put in calm
// air (uAlpha goes to 0 below the map's minimum wind).
const LITTER_VS = [
  COMMON,
  'uniform float uRadius, uSize0, uSize1, uAlpha, uTime; uniform vec2 uOff; uniform vec3 uColA, uColB;',
  'attribute vec4 aSeed;',
  'varying vec2 vUv; varying float vA; varying float vMix;',
  'void main() {',
  '  vec2 box = vec2(uRadius * 2.0);',
  '  vec2 xz = aSeed.xz * box + uOff;',
  '  vec2 base = uCam.xz - box * 0.5;',
  '  xz = base + mod(xz - base, box);',
  '  float y = roofAt(xz);',
  '  float sz = mix(uSize0, uSize1, aSeed.w);',
  '  float spin = uTime * (2.0 + 5.0 * aSeed.y) + aSeed.x * 50.0;',
  '  float hop = abs(sin(uTime * (1.4 + aSeed.z * 2.0) + aSeed.y * 30.0)) * 0.22;',
  '  vec3 p = vec3(xz.x, y + 0.02 + sz * 0.4 + hop, xz.y);',
  '  vec3 rel = p - uCam;',
  '  float dist = length(rel);',
  '  float c = cos(spin), s = sin(spin);',
  '  vec3 ax = normalize(vec3(wxWind.x, 0.0, wxWind.y) + vec3(0.001, 0.0, 0.0)), sd = vec3(-ax.z, 0.0, ax.x);',
  '  vec2 q = vec2(position.x * c - position.y * s, position.x * s + position.y * c) * sz;',
  '  vec3 wp = p + sd * q.x + (vec3(0.0, 1.0, 0.0) * c + ax * s) * q.y * 0.8 + vec3(0.0, 0.25 * sz * s, 0.0);',
  '  vA = uAlpha * step(-500.0, y) * edgeFade(rel, vec3(box.x, 1.0, box.y)) * (1.0 - smoothstep(uRadius * 0.6, uRadius, dist)) * exp(-dist * dist * uFog * uFog);',
  '  vUv = position.xy; vMix = aSeed.z;',
  '  gl_Position = vA > 0.002 ? projectionMatrix * viewMatrix * vec4(wp, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);',
  '}',
].join('\n');
const LITTER_FS = [
  'uniform vec3 uColA, uColB;',
  'varying vec2 vUv; varying float vA; varying float vMix;',
  'void main() {',
  '  vec2 c = abs(vUv * 2.0);',
  '  float a = (1.0 - smoothstep(0.75, 1.0, c.x)) * (1.0 - smoothstep(0.6, 1.0, c.y)) * vA;', // a torn, slightly ragged rectangle
  '  if (a < 0.01) discard;',
  '  gl_FragColor = vec4(mix(uColA, uColB, vMix) * (0.8 + 0.2 * vUv.y), a);',
  '}',
].join('\n');

// ---------------------------------------------------------------- birds
// A flock of a few birds circling high above the map centre: each is two wing triangles whose tips
// beat up and down. They fly a wide circle at their own speed and height, so they read as distant.
const BIRD_VS = [
  COMMON,
  'uniform float uTime, uSize, uR0, uR1, uH0, uH1, uSpeed0, uSpeed1; uniform vec2 uCentre;',
  'attribute vec4 aSeed;',
  'varying float vA;',
  'void main() {',
  '  float r = mix(uR0, uR1, aSeed.x), sp = mix(uSpeed0, uSpeed1, aSeed.y);',
  '  float a = uTime * sp / r + aSeed.z * 6.2832;',
  '  vec3 c = vec3(uCentre.x + cos(a) * r, mix(uH0, uH1, aSeed.w) + sin(a * 3.0 + aSeed.z * 9.0) * 1.5, uCentre.y + sin(a) * r);',
  '  c.xz += wxWind.xy * wxWind.z * (2.0 + sin(a*2.0));',
  '  vec3 fwd = vec3(-sin(a), 0.0, cos(a)), side = vec3(cos(a), 0.0, sin(a));',
  '  float flap = sin(uTime * (7.0 + 4.0 * aSeed.w) + aSeed.x * 20.0);',
  '  vec3 wp = c + fwd * position.z * uSize + side * position.x * uSize * (0.75 + 0.25 * flap) + vec3(0.0, position.y * uSize * flap * abs(position.x) * 1.6, 0.0);',
  '  float dist = distance(c, uCam);',
  '  vA = exp(-dist * dist * uFog * uFog) * smoothstep(8.0, 20.0, dist);',
  '  gl_Position = vA > 0.01 ? projectionMatrix * viewMatrix * vec4(wp, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);',
  '}',
].join('\n');
const BIRD_FS = [
  'uniform vec3 uColor;',
  'varying float vA;',
  'void main() { gl_FragColor = vec4(uColor, vA); }',
].join('\n');

// a bird: body point, two wing tips (x = +-1) and a tail notch, as two triangles per wing
function birdGeometry(count) {
  const g = new THREE.InstancedBufferGeometry();
  const P = [0, 0, 0.5, -1, 0.4, -0.1, 0, 0, -0.35, 0, 0, 0.5, 0, 0, -0.35, 1, 0.4, -0.1];
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(P), 3));
  const seeds = new Float32Array(count * 4);
  for (let i = 0; i < seeds.length; i++) seeds[i] = Math.random();
  g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 4));
  g.instanceCount = 0;
  return g;
}

function makeMesh(geo, vs, fs, uniforms, additive, defines = {}) {
  const m = new THREE.ShaderMaterial({
    uniforms, vertexShader: vs, fragmentShader: fs, transparent: true, depthWrite: false, fog: false, defines,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending, side: THREE.DoubleSide,
  });
  m.forceSinglePass = true;
  const mesh = new THREE.Mesh(geo, m);
  mesh.frustumCulled = false;
  mesh.renderOrder = 5;
  mesh.userData.noAO = true;
  mesh.visible = false;
  return mesh;
}

function advance(offset, vx, vz, dt, period) {
  // dt comes from the same frame clock as the wind: one NaN here and the ground dust and the litter of the
  // whole match are gone (the shader wraps a NaN offset into nothing visible)
  if (!(dt > 0 && dt < 60) || !(Math.abs(vx) < 1e4) || !(Math.abs(vz) < 1e4) || !(period > 0)) return;
  offset.set((offset.x + vx * dt) % period, (offset.y + vz * dt) % period);
}

export class Atmosphere {
  constructor(scene) {
    const A = ATMOS, shared = {
      wxWind: WIND_U.wxWind, wxCover: WX_UNIFORMS.wxCover, wxCoverXf: WX_UNIFORMS.wxCoverXf,
      uCam: { value: new THREE.Vector3() }, uFog: { value: 0 }, uPx: { value: 0.001 }, uTime: { value: 0 },
    };
    this.shared = shared;
    this.map = '';
    this.motes = makeMesh(quadGeometry(A.motes.count, -0.5, 0.5), MOTE_VS, MOTE_FS, {
      ...shared, uRadius: { value: A.motes.radius }, uSize: { value: A.motes.size }, uDrift: { value: A.motes.drift },
      uOff: { value: new THREE.Vector2() },
      uShelter: { value: 0 }, uSunK: { value: 1 }, uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uColor: { value: new THREE.Color(1, 1, 1) },
    }, true);
    this.ground = makeMesh(quadGeometry(A.ground.count, -0.5, 0.5), GROUND_VS, PUFF_FS, {
      ...shared, uRadius: { value: A.ground.radius }, uHeight: { value: A.ground.height }, uSize0: { value: A.ground.size[0] },
      uSize1: { value: A.ground.size[1] }, uAlpha: { value: 0 }, uOff: { value: new THREE.Vector2() },
      uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uSunK: { value: 0 },
      uSunMap: airU.pierDepth, uToShadow: airU.pierToShadow, // shared by reference: the sun's shadow map of this frame
      uAmb: { value: new THREE.Color() }, uSun: { value: new THREE.Color() }, uAlbedo: { value: new THREE.Color().fromArray(DUST.albedo) },
    }, false, { DUST_RICH: 1 });
    this.litter = makeMesh(quadGeometry(A.litter.count, -0.5, 0.5), LITTER_VS, LITTER_FS, {
      ...shared, uRadius: { value: A.litter.radius }, uSize0: { value: A.litter.size[0] }, uSize1: { value: A.litter.size[1] },
      uAlpha: { value: 0 }, uOff: { value: new THREE.Vector2() }, uColA: { value: new THREE.Color().fromArray(A.litter.colors[0]) },
      uColB: { value: new THREE.Color().fromArray(A.litter.colors[1]) },
    }, false);
    this.birds = makeMesh(birdGeometry(A.birds.flock), BIRD_VS, BIRD_FS, {
      ...shared, uSize: { value: A.birds.size }, uR0: { value: A.birds.radius[0] }, uR1: { value: A.birds.radius[1] },
      uH0: { value: A.birds.height[0] }, uH1: { value: A.birds.height[1] }, uSpeed0: { value: A.birds.speed[0] }, uSpeed1: { value: A.birds.speed[1] },
      uCentre: { value: new THREE.Vector2() }, uColor: { value: new THREE.Color(0.05, 0.05, 0.06) },
    }, false);
    // smoke: rebuilt per map from the registered emitters (one instance per puff per emitter)
    this.smokeU = {
      ...shared, uLife0: { value: A.smoke.life[0] }, uLife1: { value: A.smoke.life[1] }, uRise: { value: A.smoke.rise },
      uSize0: { value: A.smoke.size[0] }, uSize1: { value: A.smoke.size[1] }, uAlpha: { value: A.smoke.alpha },
      uWindV: { value: new THREE.Vector2() }, uSmokeCol: { value: new THREE.Color(0.52, 0.52, 0.53) }, uSteamCol: { value: new THREE.Color(0.86, 0.87, 0.88) },
    };
    this.smoke = null;
    this.emitters = 0;
    this.group = new THREE.Group();
    this.group.name = 'atmos';
    this.group.add(this.motes, this.ground, this.litter, this.birds);
    scene.add(this.group);
  }

  // emitters: [{ x, y, z, steam }] from the map's chimneys and funnels; bounds: the map's play area
  onMap(mapKey, bounds, emitters) {
    const A = ATMOS;
    this.map = mapKey || '';
    this.smokeU.uAlpha.value = A.maps[this.map]?.smokeAlpha ?? A.smoke.alpha;
    if (this.smoke) { this.group.remove(this.smoke); this.smoke.geometry.dispose(); this.smoke.material.dispose(); this.smoke = null; }
    const list = Object.hasOwn(A.maps, this.map) ? (emitters || []).slice(0, A.smoke.maxEmitters) : [];
    this.emitters = list.length;
    if (list.length) {
      const per = A.smoke.perEmitter, n = list.length * per;
      const geo = quadGeometry(n, -0.5, 0.5), emit = new Float32Array(n * 4), seeds = geo.attributes.aSeed.array;
      list.forEach((e, k) => {
        for (let i = 0; i < per; i++) {
          const o = (i * list.length + k) * 4;
          emit[o] = e.x + (Math.random() - 0.5) * 0.3; emit[o + 1] = e.y; emit[o + 2] = e.z + (Math.random() - 0.5) * 0.3; emit[o + 3] = e.steam ? 1 : 0;
          seeds[o + 1] = (i * 0.618034 + Math.random() / per) % 1; // spread the puffs evenly over the life cycle
        }
      });
      geo.setAttribute('aEmit', new THREE.InstancedBufferAttribute(emit, 4));
      this.smoke = makeMesh(geo, SMOKE_VS, SMOKE_FS, this.smokeU, false);
      this.group.add(this.smoke);
    }
    if (bounds) this.birds.material.uniforms.uCentre.value.set((bounds.minX + bounds.maxX) / 2, (bounds.minZ + bounds.maxZ) / 2);
    this.setQuality(this.q || 'high');
  }

  // counts follow the graphics preset; an effect below its minQuality is not drawn at all
  setQuality(name) {
    const A = ATMOS, q = QUALITY_ORDER.indexOf(name) < 0 ? 2 : QUALITY_ORDER.indexOf(name), ok = (k) => q >= QUALITY_ORDER.indexOf(A.minQuality[k]);
    this.q = name;
    // the atmosphere pools follow the preset; the tablet has its own multiplier (never the tier above)
    const k = Math.min(1, tierValue(WEATHER.quality, name, FX_TABLET.atmos, false));
    const outdoor = Object.hasOwn(ATMOS.maps, this.map);
    // a strict boolean: a map without interiors leaves the flag undefined, and a mesh whose visible is not
    // exactly false is drawn (the renderer's hide-and-restore pass then turns it into true)
    this.hasMotes = !!(outdoor && ATMOS.maps[this.map].motes && ok('motes'));
    this.motes.visible = this.hasMotes;
    this.motes.geometry.instanceCount = Math.round(A.motes.count * k);
    this.hasGround = A.ground.maps.includes(this.map) && ok('ground');
    this.ground.geometry.instanceCount = Math.round(A.ground.count * k);
    // the wisps' noise lookup is per pixel: medium and above only, never the tablet
    const rich = q >= QUALITY_ORDER.indexOf('medium'), defs = this.ground.material.defines;
    if (rich !== Object.hasOwn(defs, 'DUST_RICH')) {
      if (rich) defs.DUST_RICH = 1; else delete defs.DUST_RICH;
      this.ground.material.needsUpdate = true;
    }
    this.hasLitter = A.litter.maps.includes(this.map) && ok('litter');
    this.litter.geometry.instanceCount = Math.round(A.litter.count * k);
    this.birds.visible = outdoor && ok('birds') && !this.noBirds; // noBirds: the weather's night (src/weather.js)
    this.birds.geometry.instanceCount = Math.max(3, Math.round(A.birds.flock * k));
    if (this.smoke) {
      this.smoke.visible = ok('smoke');
      this.smoke.geometry.instanceCount = Math.round(this.emitters * A.smoke.perEmitter * Math.min(1, k + 0.25));
    }
  }

  // per frame. wind: m/s; wet: the preset's surface wetness; shelter: 0..1 under cover; sunDir: toward the sun;
  // sunCol / ambCol: radiance of the sun and of the sky-lit haze; fog: fog density; px: radians per pixel
  update(dt, time, cam, wind, wet, shelter, sunDir, sunCol, ambCol, fog, px) {
    const A = ATMOS, S = this.shared, w = WIND_U.wxWind.value; // direction and strength from the weather
    S.uCam.value.copy(cam); S.uFog.value = fog; S.uPx.value = px; S.uTime.value = time;
    const vx = w.x * wind, vz = w.y * wind;
    // carried distance, wrapped so the float stays small (the shader wraps it again inside its box)
    this.motes.visible = this.hasMotes && shelter > A.motes.shelterMin;
    const mu = this.motes.material.uniforms;
    advance(mu.uOff.value, w.x * 0.25 * w.z, w.y * 0.25 * w.z, dt, A.motes.radius * 2);
    mu.uShelter.value = Math.max(0, (shelter - A.motes.shelterMin) / (1 - A.motes.shelterMin));
    mu.uSunDir.value.copy(sunDir);
    mu.uSunK.value = Math.min(1, 0.25 + sunCol.r * 0.5);
    mu.uColor.value.copy(sunCol).multiplyScalar(A.motes.glow);
    const dry = 1 - Math.min(1, wet / A.ground.maxWet), gust = Math.min(1, Math.max(0, (wind - A.ground.minWind) / 3));
    const gu = this.ground.material.uniforms;
    advance(gu.uOff.value, vx, vz, dt, A.ground.radius * 2);
    this.ground.visible = this.hasGround && gust * dry > 0.01;
    gu.uAlpha.value = this.ground.visible ? A.ground.alpha * gust * dry * DUST.alpha : 0;
    gu.uAmb.value.copy(ambCol).multiplyScalar(DUST.ambient);
    gu.uSun.value.copy(sunCol).multiplyScalar(DUST.sun);
    gu.uSunDir.value.copy(sunDir);
    gu.uSunK.value = airU.pierDepth.value ? 1 : 0; // no shadow map (a map without daylight): nothing to shade with
    const lu = this.litter.material.uniforms;
    advance(lu.uOff.value, vx, vz, dt, A.litter.radius * 2);
    this.litter.visible = this.hasLitter && wind > A.litter.minWind;
    lu.uAlpha.value = this.litter.visible ? Math.min(1, Math.max(0, (wind - A.litter.minWind) / 3)) * (1 - 0.7 * Math.min(1, wet / 0.6)) : 0;
    lu.uColA.value.fromArray(A.litter.colors[0]).multiplyScalar(ambCol.r * 1.4 + 0.05);
    lu.uColB.value.fromArray(A.litter.colors[1]).multiplyScalar(ambCol.r * 1.4 + 0.05);
    const su = this.smokeU;
    su.uWindV.value.set(vx, vz);
    su.uSmokeCol.value.setRGB(0.52, 0.52, 0.53).multiplyScalar(ambCol.r * 1.6 + 0.03);
    su.uSteamCol.value.setRGB(0.86, 0.87, 0.88).multiplyScalar(ambCol.r * 1.6 + 0.03);
    this.birds.material.uniforms.uColor.value.setRGB(0.05, 0.05, 0.06).multiplyScalar(ambCol.r * 1.2 + 0.25);
  }

}
