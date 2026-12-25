// Shader hook shared by every gun material: object-space triplanar detail (grain, scratches, wear blotches,
// stipple), per-vertex gun data (edge wear, finish pattern id, baked AO; weapon_kit.js), machined finish
// patterns in surface coordinates (knurling, checkering, stipple panels, serrations, ribs), material
// finishes (brushed steel streaks along the bore, wood with grain running down the stock, bead-blasted
// speckle), analytic polymer texture & mould parting lines with distance-folded roughness AA, oil smears /
// dull prints, recess grime & dust, weather-driven rain beads & animated side runs (uGearWet / uWxTime),
// and baked AO applied to indirect and half-strength direct light.
import { contactShadows } from './viewmodel_shadow_filter.js';
import { droplets, pierDamp } from './pier_outfit.js';
import { uGearWet } from './viewmodel_wet.js';
import { WX_UNIFORMS } from './weather_surface.js';
import * as THREE from 'three';

const srgb = (r, g, b) => new THREE.Color().setRGB(r, g, b, THREE.SRGBColorSpace);

// Runtime toggle (?weaponfx=0 or window.__weaponFx.value = 0) for zero-recompile device profiling.
const fxDisabled = typeof globalThis.location?.search === 'string'
  && /(?:[?&])weaponfx=0(?:&|$)/.test(globalThis.location.search);
export const uWeaponFx = { value: fxDisabled ? 0 : 1 };
if (typeof globalThis === 'object') globalThis.__weaponFx = uWeaponFx;

const VS_DECL = '#include <common>\nattribute vec3 gd;\nattribute vec2 puv;\nvarying vec3 vGD;\nvarying vec2 vPuv;\nvarying vec3 vOP;\nvarying vec3 vON;';
const VS = '#include <begin_vertex>\nvGD = gd; vPuv = puv; vOP = position; vON = normal;';

// Rain on the gun. Cells per metre of the two bead layers and of the rivulet columns / rows; GUN_BEAD_RISE turns a
// bead's radius (m) into the height unit the normal perturbation uses (x 0.00052 m: a cap about 0.4 radius tall).
export const GUN_RAIN = Object.freeze({ beadA: 60, beadB: 125, runCols: 45, runRows: 14, rise: 0.4 / 0.00052, beadRough: 0.09, beadDark: 0.28 });
const gf = (v) => v.toFixed(3);
const RAIN_GLSL = `
#define GUN_BEAD_A ${gf(GUN_RAIN.beadA)}
#define GUN_BEAD_B ${gf(GUN_RAIN.beadB)}
#define GUN_RUN_COLS ${gf(GUN_RAIN.runCols)}
#define GUN_RUN_ROWS ${gf(GUN_RAIN.runRows)}
#define GUN_BEAD_RISE ${gf(GUN_RAIN.rise)}
float gunHash21(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
float gunGrit(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  float n = i.x + i.y * 57.0 + i.z * 113.0;
  return fract(sin(n + dot(f, vec3(12.9898, 78.233, 37.719))) * 43758.5453);
}
// One layer of beads on a jittered grid of 1 / scale metre cells. A bead is a spherical cap whose height follows
// its radius (so its slope, and with it the highlight, is the same at every size). Beads that would cover less
// than about 1.3 pixels of radius are dropped: below that size a bead cannot read as water, only as a spark.
float gunDropLayer(vec2 uv, float scale, float wet, float thresh, float rMin, float rMax, out float dome) {
  vec2 id = floor(uv), f = fract(uv);
  vec3 h = fract(vec3(gunHash21(id), gunHash21(id + 17.3), gunHash21(id + 43.7)));
  float r = mix(rMin, rMax, h.z * h.z) * (0.55 + 0.45 * wet);
  // a bead arrives when the wetness passes its own level, so they come in one by one as the gun gets wet
  float present = step(thresh, h.x) * smoothstep(0.0, 0.12, wet - 0.75 * (h.x - thresh) / (1.0 - thresh));
  vec2 d = (f - (0.25 + 0.5 * h.yz)) * vec2(1.0, 0.9);
  float dist = length(d) / max(r, 1e-4);
  float px = r / max(length(fwidth(uv)), 1e-5);
  float filt = smoothstep(1.3, 2.6, px);
  float mask = (1.0 - smoothstep(0.82, 1.0, dist)) * present * filt;
  dome = sqrt(max(0.0, 1.0 - min(dist * dist, 1.0))) * mask * (r / scale) * GUN_BEAD_RISE;
  return mask;
}
void gunRainSurface(vec3 op, vec3 on, float wet, float t, float ao, out float film, out float beadH, out float dropMask, out float runMask) {
  film = 0.0; beadH = 0.0; dropMask = 0.0; runMask = 0.0;
  if (wet <= 0.01) return;
  float up = smoothstep(-0.22, 0.62, on.y);
  float side = (1.0 - smoothstep(0.35, 0.82, abs(on.y))) * smoothstep(0.18, 0.72, abs(on.x) + abs(on.z));
  float expose = mix(0.28, 1.0, ao);
  float w = wet * expose;
  // Large beads (2 to 4 mm) and small ones (1 to 2 mm) on upward and oblique faces
  vec2 uv1 = vec2(op.z + 0.33 * op.x, op.x * 0.84 - op.y * 0.41) * GUN_BEAD_A;
  vec2 uv2 = vec2(op.z * 0.91 - op.x * 0.48, op.y * 0.52 + op.x * 0.77) * GUN_BEAD_B;
  float d1 = 0.0, d2 = 0.0;
  float m1 = gunDropLayer(uv1, GUN_BEAD_A, w, 0.50, 0.11, 0.23, d1);
  float m2 = gunDropLayer(uv2, GUN_BEAD_B, w, 0.45, 0.11, 0.21, d2) * (1.0 - m1);
  float topK = 0.14 + 0.86 * up;
  dropMask = clamp(max(m1, m2) * topK, 0.0, 1.0);
  beadH = (d1 + d2 * (1.0 - m1)) * topK;
  // Slow rivulets down the side walls: a rounded head with a thin film trailing above it
  float runActive = smoothstep(0.16, 0.52, w) * side;
  if (runActive > 0.01) {
    vec2 rp = vec2((op.z + op.x * 0.79) * GUN_RUN_COLS, op.y * GUN_RUN_ROWS);
    float colId = floor(rp.x);
    float colH = gunHash21(vec2(colId, 9.1));
    float colPresent = step(0.58, colH);
    float speed = 0.10 + 0.14 * fract(colH * 13.7);
    float drift = fract(rp.y + t * speed + colH * 7.3);
    float wiggle = 0.12 * sin(op.y * 95.0 + colH * 19.0);
    float cx = fract(rp.x) - 0.5 + wiggle;
    float head = exp(-((drift - 0.14) * (drift - 0.14)) / 0.006);
    float tail = smoothstep(0.90, 0.14, drift) * step(0.14, drift);
    float rw = 0.055 + 0.075 * head;
    float rf = abs(cx) / rw;
    float runFilt = smoothstep(1.0, 2.2, rw / max(fwidth(rp.x), 1e-5));
    float streak = (1.0 - smoothstep(0.55, 1.0, rf)) * (tail * 0.45 + head) * colPresent * runActive * runFilt;
    runMask = clamp(streak, 0.0, 1.0);
    beadH += sqrt(max(0.0, 1.0 - min(rf * rf, 1.0))) * runMask * (rw / GUN_RUN_COLS) * GUN_BEAD_RISE * (0.35 + 0.65 * head);
  }
  film = w * (0.30 + 0.70 * up);
}`;

// Surface tuning (2026-12-25 photo review): what the eye reads on a real gun is a change of
// gloss; printed into the colour the same marks read as camouflage, and studs or pebbles a millimetre and more
// across make a moulded stock look knitted.
export const GUN_SURFACE = Object.freeze({
  edgeLo: 300, edgeHi: 1100,     // curvature (1/m) where edge wear starts and is full: radii under about 3 mm
  studPerM: 2300, studRise: 0.15, // moulded polymer texture: cells per metre, height share
  pebblePerM: 1100, pebbleRise: 0.07, pebbleTone: 0.03, // cast / painted housings
  scratchWear: 0.45,             // share of the scratch map that shows as bare metal
  blotchTone: 0.10, grimeTone: 0.30, oilTone: 0.28, // how much smudges, grime and oil darken the colour
  blastRise: 0.10,               // height share of the bead-blast speckle
  woodRings: 150, woodRingTone: 0.30,
});
const GS = GUN_SURFACE;
const SURFACE_GLSL = `
#define GUN_EDGE_LO ${gf(GS.edgeLo)}
#define GUN_EDGE_HI ${gf(GS.edgeHi)}
#define GUN_STUD_PER_M ${gf(GS.studPerM)}
#define GUN_STUD_RISE ${gf(GS.studRise)}
#define GUN_PEBBLE_PER_M ${gf(GS.pebblePerM)}
#define GUN_PEBBLE_RISE ${gf(GS.pebbleRise)}
#define GUN_PEBBLE_TONE ${gf(GS.pebbleTone)}
#define GUN_SCRATCH_WEAR ${gf(GS.scratchWear)}
#define GUN_BLOTCH_TONE ${gf(GS.blotchTone)}
#define GUN_GRIME_TONE ${gf(GS.grimeTone)}
#define GUN_OIL_TONE ${gf(GS.oilTone)}
#define GUN_BLAST_RISE ${gf(GS.blastRise)}
#define GUN_WOOD_RINGS ${gf(GS.woodRings)}
#define GUN_WOOD_RING_TONE ${gf(GS.woodRingTone)}
`;

const FS_DECL = `#include <common>
${SURFACE_GLSL}uniform sampler2D uDetail; uniform sampler2D uSmudge; uniform float uTri; uniform vec3 uWearCol; uniform float uWearK;
uniform float uScratch; uniform float uGrain; uniform float uBump; uniform float uWearMetal; uniform float uEdge; uniform float uGrime;
uniform float uMachine; uniform float uFinish; uniform vec3 uFinCol; uniform float uSmear; uniform float uAOk; uniform vec3 uDustCol;
uniform float uPoly; uniform float uCast; uniform float uGearWet; uniform float uWxTime; uniform float uWeaponFx;
varying vec3 vGD; varying vec2 vPuv; varying vec3 vOP; varying vec3 vON;
vec4 gunDet; vec4 gunSm; float gunWear; float gunH; float gunFine; float gunTexel; float gunAO; float gunPat; float gunPatK; float gunDust; float gunGrime;
float gunStudVis; float gunPartLine; float gunGritV; float gunFilm; float gunBeadH; float gunDropMask; float gunRunMask;
float gunOil; float gunBrushV; float gunPeb; float gunPebVis;
float gunTri(float x) { return abs(fract(x) - 0.5) * 2.0; }
vec3 gunPerturb(vec3 sp, vec3 sn, vec2 dh, float fd) {
  vec3 sx = dFdx(sp), sy = dFdy(sp); vec3 r1 = cross(sy, sn), r2 = cross(sn, sx);
  float det = dot(sx, r1) * fd;
  if (abs(det) <= 1e-12) return sn;
  vec3 gr = sign(det) * (dh.x * r1 + dh.y * r2);
  return normalize(abs(det) * sn - gr);
}
// finish pattern height (0 groove .. 1 top) at surface coordinates p (metres); k = anti-alias fade
float gunPattern(float id, vec2 p, out float k) {
  float pitch = id < 1.5 ? 0.0011 : id < 2.5 ? 0.0016 : id < 3.5 ? 0.001 : id < 4.5 ? 0.0013 : 0.0028;
  vec2 a = p / pitch;
  k = 1.0 - smoothstep(0.25, 0.65, length(fwidth(a)));
  if (id < 1.5) return min(gunTri(a.x + a.y), gunTri(a.x - a.y));
  if (id < 2.5) return smoothstep(0.08, 0.4, min(gunTri(a.x + a.y), gunTri(a.x - a.y)));
  if (id < 3.5) return texture2D(uDetail, p * 23.0).a * 0.8 + texture2D(uDetail, p * 41.0 + 0.4).a * 0.4;
  if (id < 4.5) return smoothstep(0.1, 0.45, gunTri(a.y));
  return smoothstep(0.15, 0.5, gunTri(a.y));
}
${RAIN_GLSL}`;

const FS_MAP = `#include <map_fragment>
vec3 gunN = normalize(vON);
#ifdef GUN_TABLET
vec3 gan = abs(gunN);
vec2 gPlane = gan.x >= gan.y && gan.x >= gan.z ? vOP.zy : (gan.y >= gan.z ? vOP.xz + 0.31 : vOP.xy + 0.67);
gunDet = texture2D(uDetail, gPlane * uTri);
#else
vec3 bw = gunN*gunN; bw *= bw; bw /= (bw.x + bw.y + bw.z + 1e-5);
gunDet = texture2D(uDetail, vOP.zy * uTri) * bw.x + texture2D(uDetail, vOP.xz * uTri + 0.31) * bw.y + texture2D(uDetail, vOP.xy * uTri + 0.67) * bw.z;
#endif
gunSm = texture2D(uSmudge,vec2(vOP.z+.67*vOP.x,vOP.y-.81*vOP.x)*4.0);
gunTexel = length(fwidth(vOP)) * uTri * 256.0;
gunFine = 1.0 - smoothstep(0.55, 2.2, gunTexel);
float gunCurv = length(fwidth(gunN)) / max(length(fwidth(vOP)), 1e-6);
gunAO = mix(1.0, vGD.z, uAOk);
// Coherent wear mask: the low-frequency oil/oxide smudge breaks the edge wear into worn zones and keeps
// the fine blotch/speckle octaves out of chamfer strips, so edges wear as clean metal instead of crackle.
float gunChip = smoothstep(0.40, 0.78, gunSm.r * 0.86 + gunDet.b * 0.14);
float gunEdge = smoothstep(GUN_EDGE_LO, GUN_EDGE_HI, gunCurv) * gunChip * uEdge * smoothstep(0.28, 0.72, gunAO);
float gunId = floor(vGD.y + 0.5);
float gunHas = step(0.5, gunId);
gunPat=1.; gunPatK=0.;
if(gunHas>.5) gunPat=gunPattern(gunId,vPuv,gunPatK);
gunH = 0.0;
gunStudVis = 1.0; gunPartLine = 0.0; gunGritV = 0.5;
gunFilm = 0.0; gunBeadH = 0.0; gunDropMask = 0.0; gunRunMask = 0.0; gunBrushV = 0.5; gunPeb = 0.5; gunPebVis = 0.0;
float gunBevelWear = vGD.x * (0.10 + 0.62 * gunChip);
gunWear = clamp(gunBevelWear + gunEdge * 1.00 + gunDet.g * uScratch * GUN_SCRATCH_WEAR * (0.35 + 0.65 * gunFine)
  + gunHas * step(gunId, 2.5) * smoothstep(0.75, 1.0, gunPat) * gunPatK * 0.6, 0.0, 1.0) * uWearK;
gunGrime = (1.0 - clamp(vGD.x + gunEdge, 0.0, 1.0)) * smoothstep(0.40, 0.85, 1.0 - gunDet.b * 0.7 + (1.0 - gunAO) * 0.45) * uGrime;
gunDust = clamp(smoothstep(0.18, 0.72, 1.0 - gunAO) * (0.60 + gunSm.g * 0.95) * (0.55 + 0.45 * max(0.0, gunN.y)) + gunHas * (1.0 - gunPat) * gunPatK * 0.35, 0.0, 1.0) * uGrime;
if (uWeaponFx > 0.5) {
  gunGritV = mix(gunDet.r, gunSm.a, 0.55);
  if (uPoly > 0.01) {
    vec2 studP = vec2(vOP.z + 0.57 * vOP.x, vOP.y + 0.43 * vOP.x) * GUN_STUD_PER_M;
    gunStudVis = 1.0 - smoothstep(0.32, 0.95, length(fwidth(studP)));
    vec2 scId = floor(studP), scF = fract(studP);
    vec2 scJ = vec2(gunHash21(scId), gunHash21(scId + 29.1)) - 0.5;
    float stud = max(0.0, 1.0 - length(scF - 0.5 - scJ * 0.28) * 2.15) * gunStudVis * uPoly;
    gunH += (stud - 0.22 * gunStudVis * uPoly) * GUN_STUD_RISE;
  }
  if (uCast > 0.01) {
    // Coarse moulded pebble grain readable at arm's length (high tier); the fine studs above keep the
    // close-up. It fades toward a roughness fold on tablet where the extra procedural work is skipped.
#ifndef GUN_TABLET
    vec2 pebP = vec2(vOP.z + 0.41 * vOP.x, vOP.y - 0.37 * vOP.x) * GUN_PEBBLE_PER_M;
    gunPebVis = 1.0 - smoothstep(0.45, 1.35, length(fwidth(pebP)));
    vec2 pbId = floor(pebP), pbF = fract(pebP);
    vec2 pbJ = vec2(gunHash21(pbId), gunHash21(pbId + 31.7)) - 0.5;
    float pebD = length(pbF - 0.5 - pbJ * 0.30) * 2.0;
    float peb = 1.0 - smoothstep(0.35, 1.0, pebD);
    gunPeb = mix(0.5, peb * peb * (3.0 - 2.0 * peb), gunPebVis);
    gunH += (gunPeb - 0.42) * GUN_PEBBLE_RISE * uCast;
#endif
    float fwX = max(fwidth(vOP.x), 1e-5);
    gunPartLine = (1.0 - smoothstep(0.00035, 0.00115 + fwX * 1.4, abs(vOP.x)))
      * smoothstep(0.18, 0.65, abs(gunN.y) + abs(gunN.z) * 0.45) * uCast;
    gunH += gunPartLine * 0.30;
  }
  float gunWet = clamp(uGearWet * 2.6, 0.0, 1.0);
  gunRainSurface(vOP, gunN, gunWet, uWxTime, gunAO, gunFilm, gunBeadH, gunDropMask, gunRunMask);
}
#if defined(GUN_BRUSHED)
  float br = texture2D(uSmudge, vec2(vOP.z * 0.25, (vOP.y + vOP.x) * 9.0)).b;
  gunBrushV = br;
  diffuseColor.rgb *= 0.86 + br * 0.28;
  gunH += (br - 0.5) * 0.16 * gunFine;
#elif defined(GUN_WOOD)
  // Walnut: growth rings run down the stock as long, soft streaks of uneven width (two warps, one slow and one
  // quick), over broad darker figure; pores are fine dashes along the grain. Low contrast: a finished stock is
  // read by its sheen and its figure, not by drawn lines.
  float warp = texture2D(uDetail, vec2(vOP.z * 0.9, (vOP.y + vOP.x * 0.6) * 1.6)).b;
  float warp2 = texture2D(uSmudge, vec2(vOP.z * 2.3 + 0.37, (vOP.y * 0.8 - vOP.x * 0.5) * 5.0)).g;
  float ringX = (vOP.y * 0.9 + vOP.x * 0.35) * GUN_WOOD_RINGS + warp * 7.0 + warp2 * 2.2 + vOP.z * 3.0;
  float ring = fract(ringX);
  float ringW = 0.30 + 0.45 * gunHash21(vec2(floor(ringX), 3.7));
  float late = smoothstep(0.0, 0.5 * ringW, ring) * (1.0 - smoothstep(ringW * 0.6, ringW, ring));
  float pores = texture2D(uDetail, vec2(vOP.z * 0.6, (vOP.y * 0.7 + vOP.x) * 60.0)).r;
  float fig = texture2D(uDetail, vec2(vOP.z * 0.5 + 0.2, (vOP.y + vOP.x) * 6.0)).b;
  float fig2 = texture2D(uSmudge, vec2(vOP.z * 0.35 + 0.6, (vOP.y - vOP.x * 0.7) * 2.2)).r;
  float woodVis = 1.0 - smoothstep(1.2, 4.5, gunTexel);
  float wk = clamp(late * GUN_WOOD_RING_TONE * woodVis + (pores - 0.5) * 0.30 * gunFine + (fig - 0.42) * 0.55 + (fig2 - 0.45) * 0.50, 0.0, 1.0);
  diffuseColor.rgb = mix(diffuseColor.rgb, uFinCol, wk);
  diffuseColor.rgb *= 0.90 + 0.22 * fig2;
  gunH += ((pores - 0.5) * 0.42 * gunFine - late * 0.05 * woodVis);
#elif defined(GUN_BLASTED)
  // bead-blasted metal is a satin sheen: the speckle map is a millimetre a texel at arm's length, so as a
  // height it drew a weave across sight mounts and receivers
  diffuseColor.rgb *= 0.97 + gunSm.a * 0.06;
  gunH += (gunSm.a - 0.5) * GUN_BLAST_RISE * gunFine + (gunGritV - 0.5) * 0.10 * gunFine * step(0.5, uWeaponFx);
#endif
gunOil = smoothstep(0.20, 0.64, gunSm.r) * uSmear;
diffuseColor.rgb *= (1.0 + (gunDet.r - 0.5) * uGrain * gunFine)
  * (1.0 + (gunSm.r - 0.40) * GUN_BLOTCH_TONE * (1.0 - 0.6 * gunWear)) * (1.0 - gunGrime * GUN_GRIME_TONE);
diffuseColor.rgb *= mix(1.0, 0.80, gunOil * GUN_OIL_TONE);
diffuseColor.rgb *= mix(1.0, mix(0.8, 0.5 + 0.5 * gunPat, gunPatK), gunHas);
diffuseColor.rgb = mix(diffuseColor.rgb, uWearCol, gunWear);
diffuseColor.rgb = mix(diffuseColor.rgb, uDustCol, gunDust * 0.45);
if (uWeaponFx > 0.5) {
  if (uCast > 0.01) {
    diffuseColor.rgb *= 1.0 + (gunPeb - 0.42) * GUN_PEBBLE_TONE * uCast;
    diffuseColor.rgb *= 1.0 - gunPartLine * 0.24;
  }
  float porous = 1.0 - 0.55 * uWearMetal;
  diffuseColor.rgb *= 1.0 - gunFilm * 0.22 * porous;
  diffuseColor.rgb *= 1.0 - ${gf(GUN_RAIN.beadDark)} * clamp(gunDropMask + gunRunMask, 0.0, 1.0);
}`;

const FS_ROUGH = `#include <roughnessmap_fragment>
float gunSmear = gunOil;
roughnessFactor = roughnessFactor * (1.0 + (gunDet.r - 0.5) * uGrain * 1.25 * gunFine) - gunWear * (0.18 + 0.34 * uWearMetal) + (1.0 - uWearMetal) * gunDet.g * uScratch * 0.12 + gunGrime * 0.24 + gunDust * 0.32;
roughnessFactor = mix(roughnessFactor, roughnessFactor < 0.42 ? roughnessFactor + 0.14 : roughnessFactor * 0.68, gunSmear);
roughnessFactor += (gunDet.b - 0.5) * (0.15 + 0.12 * uSmear) + (gunSm.r - 0.40) * 0.22;
#if defined(GUN_BRUSHED)
roughnessFactor += (gunBrushV - 0.5) * 0.18;
#endif
roughnessFactor += gunHas * (1.0 - gunPat) * 0.16 * gunPatK;
if (uWeaponFx > 0.5) {
  roughnessFactor += (gunGritV - 0.5) * 0.08 * gunFine;
  roughnessFactor = mix(roughnessFactor, roughnessFactor * 0.86, gunPartLine);
  if (uCast > 0.01) roughnessFactor += (gunPeb - 0.42) * 0.18 * gunPebVis * uCast;
  // Distance roughness folding (specular AA): unresolved polymer studs & phosphate grit resolve into matte roughness.
  float foldVar = (1.0 - gunStudVis) * 0.075 * uPoly + (1.0 - gunPebVis) * 0.045 * uCast + (1.0 - gunFine) * 0.032 * (0.4 + 0.6 * uGrain);
  roughnessFactor = sqrt(clamp(roughnessFactor * roughnessFactor + foldVar, 0.01, 0.96));
  float wetFilmR = mix(roughnessFactor, roughnessFactor * 0.54 + 0.07, gunFilm * 0.72);
  roughnessFactor = mix(wetFilmR, ${gf(GUN_RAIN.beadRough)}, clamp(gunDropMask * 0.94 + gunRunMask * 0.82, 0.0, 1.0));
}
roughnessFactor = clamp(roughnessFactor, 0.05, 0.98);`;

const FS_METAL = `#include <metalnessmap_fragment>
metalnessFactor = mix(metalnessFactor, 1.0, gunWear * uWearMetal) * clamp(1.0 - gunDust * 0.75 - gunGrime * 0.35, 0.0, 1.0);`;

const FS_NORMAL = `#include <normal_fragment_maps>
{ float gunMach = uMachine * sin(vOP.z * 2600.0 + gunDet.r * 2.0) * (1.0 - smoothstep(0.3, 1.2, gunTexel * 4.0));
  float gh = ((gunDet.a + gunDet.g * 0.35) * uBump * gunFine + gunMach * 0.25 + gunH) * 0.00065 + gunHas * gunPat * gunPatK * 0.00045;
  if (uWeaponFx > 0.5) {
    gh += gunBeadH * 0.00052;
  } else if (pierDamp > .01) {
    vec2 uv=vec2(vOP.z+.31*vOP.x,vOP.y+vOP.x*.74)*215.;
    float up=smoothstep(-0.15,0.55,gunN.y);
    float bead=pierBead(uv)*pierDamp*(1.-smoothstep(.3,1.4,length(fwidth(uv))));
    float bK=bead*(0.22+0.78*up);
    float sealed=1.-smoothstep(.44,.68,roughness);
    diffuseColor.rgb*=mix(.97,.87,sealed);
    diffuseColor.rgb+=uWearCol*gunWear*.045;
    roughnessFactor=mix(roughnessFactor,0.21,bK*(0.16+0.36*sealed)+0.05*sealed);
    gh += bK * 0.00011;
  }
  normal = gunPerturb(-vViewPosition, normal, vec2(dFdx(gh), dFdy(gh)), faceDirection); }`;

const FS_AO = `#include <aomap_fragment>
{ reflectedLight.indirectDiffuse *= gunAO;
  reflectedLight.indirectSpecular *= gunAO * gunAO;
  #if defined( USE_CLEARCOAT )
  clearcoatSpecularIndirect *= gunAO;
  #endif
  float gad = mix(1.0, gunAO, 0.5);
  reflectedLight.directDiffuse *= gad; reflectedLight.directSpecular *= gad; }`;

// o: { wearCol, wear, scratch, grain, bump, wearMetal, tri, edge, grime, machine, finish (0 plain, 1 brushed,
//      2 wood, 3 bead-blasted), finCol (wood late-grain colour, sRGB), smear, ao, dustCol, poly }
// The hook's uniforms on the material (userData.gun), for code that shares the detail textures. Not enumerable:
// Material.clone copies userData through JSON, and the textures in it would be serialised (each image drawn
// into a canvas and encoded) on every clone, 4 ms a material; the copy held no textures anyway.
export function setGunUniforms(mat, u) {
  Object.defineProperty(mat.userData, 'gun', { value: u, enumerable: false, writable: true, configurable: true });
}

export function gunHook(mat, tex, o) {
  // Authored atlases already bake the pattern, wear and occlusion. Reuse the roughness
  // finish in object space, keep the authored ORM map, and add weather-driven rain beads/runs.
  if (o.atlas) {
    mat.onBeforeCompile = shader => {
      shader.uniforms.uSmudge = { value: tex.smudge };
      shader.uniforms.uSmear = { value: o.smear };
      shader.uniforms.uGearWet = uGearWet;
      shader.uniforms.uWxTime = WX_UNIFORMS.wxTime;
      shader.uniforms.uWeaponFx = uWeaponFx;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vGunLocal;\nvarying vec3 vGunN;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGunLocal = position;\nvGunN = normal;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>\nvarying vec3 vGunLocal; varying vec3 vGunN;\nuniform sampler2D uSmudge; uniform float uSmear, uGearWet, uWxTime, uWeaponFx;\nfloat aFilm, aBeadH, aDropMask, aRunMask;\n${RAIN_GLSL}`)
        .replace('#include <map_fragment>', `#include <map_fragment>
          // Preserve painted markings while lifting the reflectance of near-black finishes.
          diffuseColor.rgb += vec3(0.018, 0.019, 0.020) * (1.0 - smoothstep(0.0, 0.12, max(max(diffuseColor.r, diffuseColor.g), diffuseColor.b)));
          aFilm = 0.0; aBeadH = 0.0; aDropMask = 0.0; aRunMask = 0.0;
          if (uWeaponFx > 0.5) {
            gunRainSurface(vGunLocal, normalize(vGunN), clamp(uGearWet * 2.6, 0.0, 1.0), uWxTime, 0.85, aFilm, aBeadH, aDropMask, aRunMask);
            diffuseColor.rgb *= (1.0 - aFilm * 0.14) * (1.0 - ${gf(GUN_RAIN.beadDark)} * clamp(aDropMask + aRunMask, 0.0, 1.0));
          }`)
        .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
          float smear = smoothstep(0.4, 0.85, texture2D(uSmudge, vGunLocal.zy * 3.7 + vGunLocal.x * vec2(1.3, 2.1)).r) * uSmear;
          roughnessFactor = mix(roughnessFactor, roughnessFactor < 0.42 ? roughnessFactor + 0.2 : roughnessFactor * 0.6, smear);
          if (uWeaponFx > 0.5) {
            float aWetR = mix(roughnessFactor, roughnessFactor * 0.58 + 0.07, aFilm * 0.65);
            roughnessFactor = mix(aWetR, ${gf(GUN_RAIN.beadRough)}, clamp(aDropMask * 0.92 + aRunMask * 0.8, 0.0, 1.0));
          }`)
        .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
          // Tighten the reflection only on curved metallic bevels of the authored ORM atlas.
          #if defined(USE_METALNESSMAP) && !defined(FLAT_SHADED)
          float bend = length(fwidth(normalize(vNormal))) / max(length(fwidth(vViewPosition)), 0.0001);
          roughnessFactor = mix(roughnessFactor, 0.22, smoothstep(85.0, 560.0, bend) * metalnessFactor * 0.68);
          #endif
        `)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
          if (uWeaponFx > 0.5 && aBeadH > 0.001) {
            float ah = aBeadH * 0.00050;
            vec3 sp = -vViewPosition, sx = dFdx(sp), sy = dFdy(sp), r1 = cross(sy, normal), r2 = cross(normal, sx);
            float det = dot(sx, r1) * faceDirection;
            if (abs(det) > 1e-12) {
              vec3 gr = sign(det) * (dFdx(ah) * r1 + dFdy(ah) * r2);
              normal = normalize(abs(det) * normal - gr);
            }
          }`);
    };
    mat.customProgramCacheKey = () => 'gun-atlas';
    return mat;
  }
  // Very dark sRGB swatches decode below 0.5% linear reflectance. Leave wood,
  // bright bare metals and painted markings alone; lift only the dark substrate.
  if (Math.max(mat.color.r, mat.color.g, mat.color.b) < 0.02) {
    mat.color.addScalar(o.wearMetal === 0 ? 0.009 : 0.019);
  }
  const u = {
    uDetail: { value: tex.detail }, uSmudge: { value: tex.smudge }, uTri: { value: o.tri || 9 },
    uWearCol: { value: srgb(...(o.wearCol || [0.6, 0.6, 0.6])) }, uWearK: { value: o.wear ?? 0.8 },
    uScratch: { value: o.scratch ?? 0.25 }, uGrain: { value: o.grain ?? 0.25 }, uBump: { value: o.bump ?? 0 },
    uWearMetal: { value: o.wearMetal ?? 1 }, uEdge: { value: o.edge ?? 0.8 }, uGrime: { value: o.grime ?? 0.5 },
    uMachine: { value: o.machine ?? 0 }, uFinish: { value: o.finish ?? 0 }, uFinCol: { value: srgb(...(o.finCol || [0, 0, 0])) },
    uSmear: { value: o.smear ?? 0.5 }, uAOk: { value: o.ao ?? 1 }, uDustCol: { value: srgb(...(o.dustCol || [0.42, 0.39, 0.34])) },
    uPoly: { value: o.poly ?? 0 }, uCast: { value: o.cast ?? (o.poly ?? 0) },
  };
  const finish = ['', 'GUN_BRUSHED', 'GUN_WOOD', 'GUN_BLASTED'][o.finish || 0];
  const tablet = globalThis.__game?.qualityLevel === 'tablet';
  const flags = (finish ? '#define '+finish+'\n' : '') + (tablet ? '#define GUN_TABLET\n' : '');
  if (tablet) {
    // A single roughness lobe carries the varnish on mobile.
    if (mat.clearcoat) {
      mat.roughness += (mat.clearcoatRoughness-mat.roughness)*mat.clearcoat;
      mat.clearcoat = 0;
    }
  }
  setGunUniforms(mat, u);
  mat.onBeforeCompile = (shader) => {
    contactShadows(shader);
    Object.assign(shader.uniforms, u, { pierDamp, uGearWet, uWxTime: WX_UNIFORMS.wxTime, uWeaponFx });
    shader.vertexShader = shader.vertexShader.replace('#include <common>', VS_DECL).replace('#include <begin_vertex>', VS);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', flags + FS_DECL + droplets)
      .replace('#include <map_fragment>', FS_MAP)
      .replace('#include <roughnessmap_fragment>', FS_ROUGH)
      .replace('#include <metalnessmap_fragment>', FS_METAL)
      .replace('#include <normal_fragment_maps>', FS_NORMAL)
      .replace('#include <aomap_fragment>', FS_AO);
  };
  mat.customProgramCacheKey = () => 'gun-hd-' + (finish || 'plain') + (tablet ? '-tablet' : '') + (mat.map ? '-map' : '');
  return mat;
}
