// COMBAT KNIFE: a 7" clip-point fighting knife. Coated blade with a flat-ground primary bevel (two planes
// meeting at a bright honed micro-bevel), unsharpened ricasso with a plunge line, coated swedge (false
// edge) on the clip, fuller along the flat; blued steel double crossguard with forward-swept quillons;
// stacked leather-washer handle (oval, swelling, ring grooves) between steel / fibre spacers; blued
// steel pommel cap with a peened tang nut.
import * as THREE from 'three';
import { add, compact, lathe, section, side } from './weapon_geo.js';
import { hd, R } from './weapon_kit.js';
import { lerpTable, ovalPoint, smooth } from './weapon_side_math.js';
import { gridGeo, setWear } from './weapon_side_parts.js';

const Z0 = -0.036, LEN = 0.182, TIP_Y = 0.0005, YC = -0.0025; // blade root, length, tip height, handle axis
const CLIP = 0.66, SPINE = 0.0125, EDGE = -0.0175;
const THICK = [[0, 0.0052], [0.6, 0.0042], [0.9, 0.0022], [1, 0]];

// blade cross-section (+x side, spine -> edge) at u = 0 (guard) .. 1 (tip)
function bladeSection(u, rows) {
  const w = Math.max(0, (u - CLIP) / (1 - CLIP)), w2 = Math.max(0, (u - 0.55) / 0.45);
  let jimp = 0;
  if (hd() && u >= 0.036 && u <= 0.136) {
    const ph = ((u - 0.036) / 0.1) * 6, f = ph - Math.floor(ph);
    if (f > 0.25 && f < 0.75) jimp = 0.0011 * Math.sin(((f - 0.25) / 0.5) * Math.PI);
  }
  const choil = u > 0.042 && u < 0.072 ? 0.0022 * Math.sin(((u - 0.042) / 0.03) * Math.PI) : 0;
  const yS = SPINE - (SPINE - TIP_Y) * w ** 0.78 - jimp, yE = EDGE + (TIP_Y - EDGE) * w2 ** 2.2 + choil, t = lerpTable(THICK, u) / 2;
  const p = smooth(0.045, 0.1, u), q = smooth(CLIP, CLIP + 0.07, u);
  const swH = Math.max(0.0003, Math.min(0.0054 * q, 0.36 * (yS - yE)));
  const yB = yE + Math.min(0.0145 * p, 0.62 * (yS - yE)), ySw = yS - swH;
  const eh = Math.min(0.00035, t), hE = 0.0032 * p * Math.min(1, (yS - yE) / 0.01);
  const pts = [[0, yS], [t - 0.00035 + (0.00035 - t + 0.00035) * q, yS - 0.00015 * q]];
  for (let k = 0; k <= rows; k++) {
    const y = ySw + ((yB - ySw) * k) / rows;
    pts.push([t - fuller(u, y), y]);
  }
  pts.push([t + (eh - t) * p, yE + hE], [0, yE]);
  return pts.map(([x, y]) => [Math.max(0, x), y]);
}

// fuller: deeply machined rounded groove along the flat, ends rounded off
function fuller(u, y) {
  const c = 0.0052, hw = 0.0029, d = 0.00135;
  const a = Math.abs(y - c) / hw;
  if (a >= 1 || u < 0.08 || u > 0.6) return 0;
  return d * Math.cos((a * Math.PI) / 2) ** 2 * smooth(0.08, 0.13, u) * (1 - smooth(0.53, 0.6, u));
}

function bladeStations() {
  const n = hd() ? R(76) : 12, s = new Set();
  for (let i = 0; i <= n; i++) s.add(+(1 - (1 - i / n) ** 1.25).toFixed(5));
  for (const u of hd() ? [-0.03, 0.042, 0.045, 0.057, 0.06, 0.072, 0.075, 0.09, 0.1, 0.08, 0.13, 0.53, 0.6, CLIP, CLIP + 0.035, CLIP + 0.07] : [-0.03, 0.045, 0.1, CLIP, CLIP + 0.07]) s.add(u);
  if (hd()) for (let k = 0; k < 6; k++) for (const d of [0, 0.0042, 0.0083, 0.0125]) s.add(+(0.036 + (k * 0.1) / 6 + d).toFixed(5));
  return [...s].sort((a, b) => a - b);
}

function blade(g, M) {
  const rows = hd() ? 10 : 2, us = bladeStations();
  const secs = us.map((u) => bladeSection(u, rows).map(([x, y]) => [x, y, Z0 - u * LEN]));
  const nP = secs[0].length;
  // strips: spine / clip flat, swedge or spine chamfer, flat + fuller, primary bevel, honed edge
  // [first point, last point, material, coating wear]: bevel & swedge catch bright steel sheen
  const strips = [[0, 1, M.park, 0.6], [1, 2, M.park, 0.9], [2, 2 + rows, M.park, 0.05], [2 + rows, 3 + rows, M.park, 0.5], [3 + rows, nP - 1, M.stainless, 0]];
  for (const sx of [1, -1]) for (const [a, b, mat, w] of strips) {
    const part = secs.map((sec) => sec.slice(a, b + 1).map(([x, y, z]) => [x * sx, y, z]));
    add(g, setWear(gridGeo(part, false, sx < 0), w), mat);
  }
}

function guard(g, M) {
  add(g, side([
    [-0.0355, 0.0245, 0.0022], [-0.0298, 0.0248, 0.0022], [-0.0303, 0.007, 0.006], [-0.0303, -0.013, 0.006], [-0.0332, -0.0345, 0.0026],
    [-0.0392, -0.0348, 0.0026], [-0.0364, -0.013, 0.006], [-0.0358, 0.005, 0.006],
  ], 0.0124, 0.0032, 3), M.blued);
  // centre bolster collar round the blade root
  add(g, side([[-0.0384, 0.0146, 0.0025], [-0.0296, 0.015, 0.0025], [-0.0294, -0.0196, 0.0025], [-0.0386, -0.02, 0.0025]], 0.0152, 0.0028, 3), M.blued);
}

// oval ring band from z0 to z1 (spacers), half-width a, half-height b
function spacer(g, mat, z0, z1, a, b) {
  const lip = (z1-z0)*.20;
  const geo = lathe([[.94,z0],[1,z0+lip],[1,z1-lip],[.94,z1]], R(32));
  geo.scale(a, b, 1);
  add(g, geo, mat, 0, YC, 0);
}

const HW = [[0, 0.0104], [0.5, 0.0119], [1, 0.0111]], HH = [[0, 0.0128], [0.14, 0.0134], [0.52, 0.0153], [0.85, 0.0147], [1, 0.014]];
const H0 = -0.0262, H1 = 0.0838, WASHER = 0.0061;
const jit = (i, k) => { const s = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453; return s - Math.floor(s) - 0.5; };

// stacked leather washers: deeper ring grooves, hairline seams between washers, each washer slightly off
function handleRadius(z) {
  const h = (z - H0) / (H1 - H0), i = Math.floor((z - H0) / WASHER), f = (z - H0) / WASHER - i;
  let k = 1;
  for (let r = 0; r < 7; r++) { const d = Math.abs(h - (0.115 + r * 0.128)) / 0.017; if (d < 1) k -= (0.115 * Math.cos((d * Math.PI) / 2) ** 2); }
  const seam = Math.min(f, 1 - f) * WASHER;
  if (seam < 0.0005) k -= 0.026 * (1 - seam / 0.0005);
  return { a: lerpTable(HW, h) * k * (1 + jit(i, 1) * 0.02), b: lerpTable(HH, h) * k * (1 + jit(i, 2) * 0.02), dx: jit(i, 3) * 0.00025, dy: jit(i, 4) * 0.00025 };
}

function handle(g, M) {
  const n = hd() ? R(48) : 16, zs = new Set();
  for (let z = H0; z <= H1 + 1e-9; z += hd() ? 0.0016 : 0.0225) zs.add(+z.toFixed(5));
  if (hd()) for (let z = H0 + WASHER; z < H1; z += WASHER) for (const d of [-0.0005, -0.00015, 0.00015, 0.0005]) zs.add(+(z + d).toFixed(5));
  zs.add(H1);
  const rows = [...zs].sort((a, b) => a - b).map((z) => {
    const r = hd() ? handleRadius(z) : { a: lerpTable(HW, (z - H0) / (H1 - H0)), b: lerpTable(HH, (z - H0) / (H1 - H0)), dx: 0, dy: 0 };
    return Array.from({ length: n }, (_, i) => { const [x, y] = ovalPoint((i / n) * Math.PI * 2, r.a, r.b, r.b, 2.2); return [x + r.dx, YC + y + r.dy, z]; });
  });
  add(g, gridGeo(rows, true, false, null, 0), M.leather);
  // spacer stacks: steel / red fibre / black fibre at both ends
  const stack = [[M.blued, 0.0019, 1.03], [M.redShell, 0.001, 1.0], [M.black, 0.001, 1.0], [M.redShell, 0.001, 1.0]];
  if (!hd()) { spacer(g, M.blued, -0.0305, H0, 0.0105, 0.0129); spacer(g, M.blued, H1, H1 + 0.0038, 0.0112, 0.0141); return H1 + 0.0038; }
  let z = -0.0315;
  for (const [mat, t, k] of stack) { spacer(g, mat, z, z + t, 0.0105 * k, 0.0129 * k); z += t; }
  z = H1;
  for (const [mat, t, k] of [...stack].reverse()) { spacer(g, mat, z, z + t, 0.0112 * k, 0.0141 * k); z += t; }
  return z;
}

function pommel(g, M, z0) {
  const n = hd() ? R(48) : 16, pts = hd() ? [[0, 1.02], [0.003, 1.04], [0.0085, 0.99], [0.0122, 0.86], [0.0142, 0.62], [0.0149, 0.3], [0.015, 0]] : [[0, 1.02], [0.0085, 0.99], [0.0142, 0.62], [0.015, 0]];
  const rows = pts.map(([dz, s]) => Array.from({ length: n }, (_, i) => {
    const [x, y] = ovalPoint((i / n) * Math.PI * 2, 0.0112 * s, 0.0142 * s, 0.0142 * s, 2.2);
    return [x, YC + y, z0 + dz];
  }));
  add(g, gridGeo(rows, true, false, null, 0.6), M.blued);
  if (hd()) {
    const hex = new THREE.Shape();
    for (let i = 0; i <= 6; i++) { const a = (i / 6) * Math.PI * 2 + Math.PI / 6, r = 0.0043; if (i) hex.lineTo(Math.cos(a) * r, Math.sin(a) * r); else hex.moveTo(Math.cos(a) * r, Math.sin(a) * r); }
    const nut = section(hex, z0 + 0.0138, z0 + 0.0172, 0.0004);
    nut.translate(0, YC, 0);
    add(g, nut, M.stainless);
    add(g, lathe([[0.0024, z0 + 0.017], [0.0022, z0 + 0.0182], [0.0012, z0 + 0.0188], [0, z0 + 0.019]], 16), M.stainless, 0, YC, 0);
  }
}

export function buildKnife(M) {
  const g = new THREE.Group();
  blade(g, M);
  guard(g, M);
  pommel(g, M, handle(g, M));
  compact(g);
  return {
    group: g, muzzle: new THREE.Vector3(0, 0, -0.2), sightY: 0.1, parts: {},
    grip: { r: 'fist' },
    hands: { r: [0, YC, 0.035, 0.18, -0.36, 0.34, 0, 0, 1, -0.7, -0.7, 0] },
    hip: [0.15, -0.13, -0.32], hipRot: [0.28, 0.4, -0.2], adsZ: -0.3, kick: 0,
  };
}
