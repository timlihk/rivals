// Night sky for the overcast veil (src/weather_sky.js): stars spread evenly over the sphere with a real
// brightness distribution and colour, scintillation that grows toward the horizon, a faint Milky Way, the
// moon (disc, phase, seas, glow) where the preset's moonlight comes from, airglow and the map's light
// pollution, and night clouds that hide the stars and catch the city glow and the moon at their edges.
// Settings: NIGHT_SKY in src/config_night.js. Pure helpers (starFlux, moonFrame, ...) are tested.
import * as THREE from 'three';
import { NIGHT_SKY } from './config_night.js';

const S = NIGHT_SKY.stars, MW = NIGHT_SKY.milkyWay, MOON = NIGHT_SKY.moon, AG = NIGHT_SKY.airglow, CL = NIGHT_SKY.clouds;
const f = (v) => (Number.isInteger(v) ? v.toFixed(1) : String(v));

// ---------------------------------------------------------------- pure helpers (mirrored in the shader)
// Equal-angle cube map: direction -> { face, u, v } with u, v in [0, 1).
export function cubeCell(d) {
  const ax = Math.abs(d[0]), ay = Math.abs(d[1]), az = Math.abs(d[2]);
  let face, a, b, m;
  if (ax >= ay && ax >= az) { face = d[0] > 0 ? 0 : 1; a = d[2]; b = d[1]; m = ax; }
  else if (ay >= az) { face = d[1] > 0 ? 2 : 3; a = d[0]; b = d[2]; m = ay; }
  else { face = d[2] > 0 ? 4 : 5; a = d[0]; b = d[1]; m = az; }
  const w = (x) => (Math.atan(x / m) * 4 / Math.PI) * 0.5 + 0.5;
  return { face, u: Math.min(w(a), 1 - 1e-9), v: Math.min(w(b), 1 - 1e-9) };
}
// Star flux from a uniform random number in (0, 1]: N(> F) ~ F^-slope, faintest candidate = 1.
export const starFlux = (r, slope = S.slope) => Math.pow(Math.max(r, 1e-6), -1 / slope);
// Expected number of stars brighter than `limit` among `n` candidates.
export const starsAbove = (limit, n, slope = S.slope) => n * Math.pow(Math.max(1, limit), -slope);
// Moon tangent frame (x right, y up on the sky) and the direction the sunlight comes from in it.
export function moonFrame(dir, phase = MOON.phase) {
  const m = new THREE.Vector3(...dir).normalize();
  const up = Math.abs(m.y) > 0.98 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(0, 1, 0);
  const x = new THREE.Vector3().crossVectors(up, m).normalize().negate();
  const y = new THREE.Vector3().crossVectors(m, x).normalize().negate();
  // the sun is below the horizon at night: the lit limb faces down and a little sideways
  const s = Math.sin(phase), lit = new THREE.Vector3(0.45 * s, -0.89 * s, Math.cos(phase)).normalize();
  return { m, x, y, lit };
}
// The shader's star of a cell (same hash, same placement), for tests and tools: { dir, flux } or null (no star).
const fr = (x) => x - Math.floor(x);
export function hash3(x, y, z) {
  let p = [fr(x * 0.1031), fr(y * 0.1030), fr(z * 0.0973)];
  const k = p[0] * (p[1] + 33.33) + p[1] * (p[0] + 33.33) + p[2] * (p[2] + 33.33);
  p = p.map((v) => v + k);
  return [fr((p[0] + p[1]) * p[2]), fr((p[0] + p[0]) * p[1]), fr((p[1] + p[0]) * p[0])];
}
const FACES = [
  [[1, 0, 0], [0, 0, 1], [0, 1, 0]], [[-1, 0, 0], [0, 0, 1], [0, 1, 0]],
  [[0, 1, 0], [1, 0, 0], [0, 0, 1]], [[0, -1, 0], [1, 0, 0], [0, 0, 1]],
  [[0, 0, 1], [1, 0, 0], [0, 1, 0]], [[0, 0, -1], [1, 0, 0], [0, 1, 0]],
];
export function starAt(face, cx, cy, cells = S.cells) {
  const h = hash3(cx, cy, face * 167 + 11);
  const t = [cx + 0.2 + 0.6 * h[0], cy + 0.2 + 0.6 * h[1]].map((c) => Math.tan((c / cells * 2 - 1) * Math.PI / 4));
  // cells near a face's edge cover less sky: a star is kept with the cell's solid angle (relative to the centre)
  const h2 = hash3(cy, cx, face * 53 + 7), w = (1 + t[0] ** 2) * (1 + t[1] ** 2) * Math.pow(1 + t[0] ** 2 + t[1] ** 2, -1.5);
  if (h2[0] > w) return null;
  const [n, a, b] = FACES[face];
  const d = [0, 1, 2].map((i) => n[i] + t[0] * a[i] + t[1] * b[i]);
  const l = Math.hypot(...d);
  return { dir: d.map((v) => v / l), flux: starFlux(h[2]) };
}
// Fraction of the disc that is lit for a sun-earth-moon angle.
export const litFraction = (phase) => (1 + Math.cos(phase)) / 2;
// The map's light pollution settings (defaults filled in).
export const pollutionFor = (mapKey) => ({ ...NIGHT_SKY.maps._default, ...(NIGHT_SKY.maps[mapKey] || {}) });

// ---------------------------------------------------------------- GLSL
export const NIGHT_DECL = `
uniform float uNight, uNightEnv, uCheap, uPolTop, uStarLim, uStarGain, uMwK, uPolK, uPolHide, uPolW, uPolPow, uMoonR, uLevel;
uniform vec3 uMoonDir, uMoonX, uMoonY, uMoonLit, uMoonCol, uPolCol, uPolDir, uMwPole, uMwCentre;
float nsH1(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
vec3 nsH3(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }
float nsN3(vec3 p) { vec3 i = floor(p), q = fract(p); q = q * q * (3.0 - 2.0 * q);
  return mix(mix(mix(nsH1(i), nsH1(i + vec3(1, 0, 0)), q.x), mix(nsH1(i + vec3(0, 1, 0)), nsH1(i + vec3(1, 1, 0)), q.x), q.y),
             mix(mix(nsH1(i + vec3(0, 0, 1)), nsH1(i + vec3(1, 0, 1)), q.x), mix(nsH1(i + vec3(0, 1, 1)), nsH1(i + vec3(1, 1, 1)), q.x), q.y), q.z); }
vec3 nsTemp(float t) { // 0 = hot blue-white .. 1 = cool orange
  return mix(mix(vec3(0.78, 0.86, 1.0), vec3(1.0, 0.98, 0.95), smoothstep(0.0, 0.45, t)), vec3(1.0, 0.76, 0.52), smoothstep(0.55, 1.0, t)); }
// One candidate star of cell c on cube face (n, a, b); returns its light at direction d.
vec3 nsStar(vec2 c, float face, vec3 n, vec3 a, vec3 b, vec3 d, float px, float lim, float tw, float time) {
  if (c.x < 0.0 || c.y < 0.0 || c.x >= ${f(S.cells)} || c.y >= ${f(S.cells)}) return vec3(0.0);
  vec3 h = nsH3(vec3(c, face * 167.0 + 11.0));
  vec2 t = tan(((c + 0.2 + 0.6 * h.xy) / ${f(S.cells)} * 2.0 - 1.0) * 0.78539816);
  vec3 h2 = nsH3(vec3(c.yx, face * 53.0 + 7.0));
  vec2 t2 = t * t;
  if (h2.x > (1.0 + t2.x) * (1.0 + t2.y) * pow(1.0 + t2.x + t2.y, -1.5)) return vec3(0.0); // equal density per solid angle
  vec3 sd = normalize(n + t.x * a + t.y * b);
  float F = pow(max(h.z, 1e-6), ${f(-1 / S.slope)});
  if (F < lim) return vec3(0.0);
  float s = pow((F - lim) / lim, ${f(S.compress)}) * uStarGain;
  s *= 1.0 + tw * sin(time * ${f(S.twinkleHz[0])} * (0.7 + h2.x) + h2.y * 6.283) * sin(time * ${f(S.twinkleHz[1])} * (0.6 + h2.z) + h2.x * 6.283);
  float sig = px * (${f(S.sigma)} + ${f(S.sigmaBright)} * log(F / lim + 1.0) * 0.4343);
  vec3 dd = d - sd;
  float g = exp(-dot(dd, dd) / (2.0 * sig * sig));
  return nsTemp(mix(0.42, h2.z, ${f(S.colour)})) * min(s, ${f(S.maxLevel)}) * g;
}
vec3 nsStars(vec3 d, float px, float lim, float tw, float time) {
  vec3 ad = abs(d), n, a, b; float face, m;
  if (ad.x >= ad.y && ad.x >= ad.z) { face = d.x > 0.0 ? 0.0 : 1.0; n = vec3(sign(d.x), 0, 0); a = vec3(0, 0, 1); b = vec3(0, 1, 0); m = ad.x; }
  else if (ad.y >= ad.z) { face = d.y > 0.0 ? 2.0 : 3.0; n = vec3(0, sign(d.y), 0); a = vec3(1, 0, 0); b = vec3(0, 0, 1); m = ad.y; }
  else { face = d.z > 0.0 ? 4.0 : 5.0; n = vec3(0, 0, sign(d.z)); a = vec3(1, 0, 0); b = vec3(0, 1, 0); m = ad.z; }
  vec2 g = (atan(vec2(dot(d, a), dot(d, b)) / m) * 1.2732395 * 0.5 + 0.5) * ${f(S.cells)};
  vec2 c0 = floor(g);
  vec3 col = nsStar(c0, face, n, a, b, d, px, lim, tw, time);
  if (uCheap < 0.5) {
    vec2 o = sign(fract(g) - 0.5);
    col += nsStar(c0 + vec2(o.x, 0.0), face, n, a, b, d, px, lim, tw, time);
    col += nsStar(c0 + vec2(0.0, o.y), face, n, a, b, d, px, lim, tw, time);
    col += nsStar(c0 + o, face, n, a, b, d, px, lim, tw, time);
  }
  return col;
}
// Milky Way: a glowing band round the galactic plane with mottled star clouds and dark dust lanes.
float nsMilky(vec3 d, out float band) {
  float b = asin(clamp(dot(d, uMwPole), -1.0, 1.0));
  band = exp(-b * b / ${f(MW.width * MW.width)});
  if (band < 0.01) return 0.0;
  float core = 1.0 + ${f(MW.core)} * exp(-(1.0 - dot(d, uMwCentre)) * 3.0);
  float cloud = nsN3(d * 5.0);
  float dust = 0.0;
  if (uCheap < 0.5) {
    cloud = cloud * 0.6 + nsN3(d * 11.0 + 3.1) * 0.4;
    dust = smoothstep(0.45, 0.75, nsN3(d * 17.0 - 1.7) * 0.6 + nsN3(d * 36.0) * 0.4) * exp(-b * b / ${f((MW.width * 0.4) ** 2)});
  }
  return band * core * (0.45 + 0.9 * cloud) * (1.0 - ${f(MW.dust)} * dust);
}
`;

// Called in the veil's main() after `col`, `a`, `k`, `n` (cloud noise) are set and `d` is the view ray.
export const NIGHT_MAIN = `
  if (uNight > 0.0) {
    float el = max(d.y, 0.0);
    vec3 dh = normalize(vec3(d.x, 0.0, d.z) + vec3(1e-5, 0.0, 0.0));
    float px = max(length(fwidth(d)) * ${f(S.pxScale)}, 1e-6); // fwidth sums both screen axes
    // light pollution: a warm dome over the city, strongest at the horizon toward it
    float polDir = mix(1.0, pow(max(0.5 + 0.5 * dot(dh, uPolDir), 0.0), uPolPow) * 1.6, uPolW);
    float pol = uPolK * polDir * ((1.0 - uPolTop) * exp(-el / 0.1) + uPolTop * exp(-el / 0.6));
    float ag = (el - ${f(AG.height)}) / ${f(AG.width)};
    float air = ${f(AG.level)} * exp(-ag * ag); // (pow of a negative base is undefined in GLSL)
    // moon
    float mc = dot(d, uMoonDir);
    float th = sqrt(max(2.0 - 2.0 * mc, 0.0));
    float glow = ${f(MOON.halo[0])} * exp(-th / ${f(MOON.haloWidth[0])}) + ${f(MOON.halo[1])} * exp(-th / ${f(MOON.haloWidth[1])});
    vec3 moon = vec3(0.0);
    float mr = uMoonR * (uNightEnv > 0.5 ? ${f(MOON.envRadius)} : 1.0);
    if (th < mr * 1.6 && mc > 0.0) {
      vec2 q = vec2(dot(d, uMoonX), dot(d, uMoonY)) / mr;
      float r2 = dot(q, q);
      vec3 nm = vec3(q, sqrt(max(1.0 - r2, 0.0)));
      float lit = smoothstep(-0.06, 0.08, dot(nm, uMoonLit));
      float sea = smoothstep(0.42, 0.7, nsN3(vec3(q * 2.2 + 4.0, 1.3)) * 0.7 + nsN3(vec3(q * 5.0, 7.7)) * 0.3);
      float shade = (1.0 - ${f(MOON.maria)} * sea) * mix(0.82, 1.0, nm.z);
      float edge = 1.0 - smoothstep(1.0 - px / mr, 1.0 + px / mr, sqrt(r2));
      float env = uNightEnv > 0.5 ? 1.0 / ${f(MOON.envRadius * MOON.envRadius)} : 1.0;
      moon = uMoonCol * shade * mix(${f(MOON.earthshine)}, 1.0, lit) * edge * ${f(MOON.level)} * env;
    }
    // what lies beyond the clouds: stars, Milky Way, moon disc
    float hz = smoothstep(${f(S.horizonFade[0])}, ${f(S.horizonFade[1])}, d.y);
    float band;
    float mw = uMwK * nsMilky(d, band) * hz;
    vec3 far = moon + vec3(${MW.colour.map(f).join(', ')}) * mw * ${f(MW.level)};
    if (uNightEnv < 0.5 && d.y > 0.0) {
      float lim = uStarLim * (1.0 + uPolHide * pol / max(uPolK, 1e-3) * 0.5 + ${f(MOON.starHide)} * glow / ${f(MOON.halo[0])}) * (1.0 - ${f(S.milkyBoost)} * band * uMwK);
      float airm = 1.0 / (d.y + 0.03);
      float tw = mix(${f(S.twinkle[0])}, ${f(S.twinkle[1])}, pow(max(1.0 - el, 0.0), 4.0));
      far += nsStars(d, px, lim, tw, uTime) * exp(-${f(S.extinction)} * (airm - 1.0) * 0.4) * hz;
    }
    // night clouds: dark bodies over the stars, lit from below by the city and at their edges by the moon
    float cov = uClouds > 0.0 ? smoothstep(${f(CL.cover[0])}, ${f(CL.cover[1])}, n) * min(1.0, uClouds * 2.5) * smoothstep(-0.02, 0.2, d.y) : 0.0;
    vec3 sky = col + uLevel * (uPolCol * pol + vec3(${AG.colour.map(f).join(', ')}) * air);
    vec3 cloud = col * ${f(CL.dark)} + uLevel * (uPolCol * pol * ${f(CL.pollution)} + uMoonCol * glow * ${f(CL.silver)} * 4.0 * (1.0 - cov));
    col = mix(sky + uLevel * far, cloud, cov) + uLevel * uMoonCol * glow * (1.0 - 0.5 * cov);
  }
`;

// Uniforms shared by the visible veil and the image-based light bake (same objects in both).
export function nightUniforms() {
  return {
    uNight: { value: 0 }, uCheap: { value: 0 }, uStarLim: { value: S.limit }, uStarGain: { value: S.gain },
    uMwK: { value: 0 }, uPolK: { value: 0 }, uPolTop: { value: 0.25 }, uPolHide: { value: 0 }, uPolW: { value: 0 }, uPolPow: { value: 2 },
    uMoonR: { value: MOON.radius }, uLevel: { value: 1 },
    uMoonDir: { value: new THREE.Vector3(0, 1, 0) }, uMoonX: { value: new THREE.Vector3(1, 0, 0) },
    uMoonY: { value: new THREE.Vector3(0, 0, 1) }, uMoonLit: { value: new THREE.Vector3(0, 0, 1) },
    uMoonCol: { value: new THREE.Color(...MOON.colour) }, uPolCol: { value: new THREE.Color() },
    uPolDir: { value: new THREE.Vector3(0, 0, -1) },
    uMwPole: { value: new THREE.Vector3(...MW.pole).normalize() }, uMwCentre: { value: new THREE.Vector3(...MW.centre).normalize() },
  };
}

// Point the night uniforms at a map: moonDir = the preset's light direction (the shadows' moon),
// level = 1 / exposure so the settings are display levels; tier = graphics preset.
export function configureNight(u, on, mapKey, moonDir, level, tier) {
  u.uNight.value = on ? 1 : 0;
  if (!on) return;
  const P = pollutionFor(mapKey), fr = moonFrame(moonDir);
  u.uCheap.value = NIGHT_SKY.cheapTiers.includes(tier) ? 1 : 0;
  u.uStarLim.value = S.limit;
  u.uMwK.value = P.mw;
  u.uPolK.value = P.k; u.uPolTop.value = P.top; u.uPolHide.value = P.hide;
  u.uPolW.value = P.dir ? 1 : 0; u.uPolPow.value = P.spread;
  if (P.dir) u.uPolDir.value.set(P.dir[0], 0, P.dir[1]).normalize();
  u.uPolCol.value.setRGB(...P.colour);
  u.uMoonDir.value.copy(fr.m); u.uMoonX.value.copy(fr.x); u.uMoonY.value.copy(fr.y); u.uMoonLit.value.copy(fr.lit);
  u.uLevel.value = level;
}
