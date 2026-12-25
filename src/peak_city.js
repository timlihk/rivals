// The city below The Peak (far builder: drawn only, no shadows, no colliders): Central's towers on the
// waterfront land between the foot of the slope and the shore, the Mid-Levels residential towers standing
// in the woods of the north face, Kowloon as a dense low city across the harbour with its own shore, and
// the layered ridges behind it (and the islands to the south) that the haze dissolves. Every building is a
// generic invented block: no names, no logos, no landmark copies.
import * as THREE from 'three';
import { FacadeBatch } from './hk_facade.js';
import { peakHillY, shoreZ } from './peak_hill.js';
import { fbm, rng, hash2 } from './peak_noise.js';
import { PEAK_HILL as H, PEAK_CITY as C } from './peak_hill_config.js';
import { buildHarbour, PLAIN } from './peak_harbour.js';

// Curtain-wall tints (navy, teal, bronze, black, silver-blue, green, pale mirror, gold, slate), wall finishes
// of the office blocks, and the paint of the residential towers (white, buff, pink, blue-grey, cream, grey,
// ochre, pale green, salmon): a city of many owners, not one grey.
const GLASS = [[0.05, 0.09, 0.17], [0.04, 0.13, 0.13], [0.17, 0.11, 0.06], [0.03, 0.035, 0.045], [0.2, 0.25, 0.31], [0.05, 0.14, 0.1],
  [0.28, 0.34, 0.4], [0.24, 0.18, 0.09], [0.1, 0.12, 0.2], [0.07, 0.1, 0.12], [0.13, 0.19, 0.26]];
const WALLS = [[0.5, 0.48, 0.45], [0.46, 0.39, 0.3], [0.27, 0.27, 0.27], [0.42, 0.3, 0.25], [0.18, 0.19, 0.21], [0.38, 0.42, 0.44], [0.52, 0.49, 0.4], [0.33, 0.31, 0.28]];
const PALE = [[0.56, 0.54, 0.5], [0.5, 0.44, 0.36], [0.46, 0.35, 0.31], [0.36, 0.41, 0.45], [0.6, 0.58, 0.52], [0.3, 0.3, 0.29], [0.46, 0.38, 0.27],
  [0.38, 0.44, 0.38], [0.54, 0.44, 0.38], [0.24, 0.25, 0.26], [0.44, 0.42, 0.4]];
const FLOOR = [4.0, 3.8, 2.9, 3.6];

const rect = (x, z, w, d) => [[x - w / 2, z - d / 2], [x + w / 2, z - d / 2], [x + w / 2, z + d / 2], [x - w / 2, z + d / 2]];
function octagon(x, z, w, d, c) {
  const a = w / 2, b = d / 2, k = Math.min(a, b) * c;
  return [[x - a + k, z - b], [x + a - k, z - b], [x + a, z - b + k], [x + a, z + b - k], [x + a - k, z + b], [x - a + k, z + b], [x - a, z + b - k], [x - a, z - b + k]];
}
function cross(x, z, arm, t) {
  const a = arm / 2, h = t / 2;
  return [[x - h, z - a], [x + h, z - a], [x + h, z - h], [x + a, z - h], [x + a, z + h], [x + h, z + h], [x + h, z + a],
    [x - h, z + a], [x - h, z + h], [x - a, z + h], [x - a, z - h], [x - h, z - h]];
}
const round = (x, z, r, n = 14) => Array.from({ length: n }, (_, i) => [x + r * Math.cos((i / n) * 2 * Math.PI), z + r * Math.sin((i / n) * 2 * Math.PI)]);
const scale = (pts, x, z, k) => pts.map(([px, pz]) => [x + (px - x) * k, z + (pz - z) * k]);

// A tower: shaft with optional setbacks, plant room and mast. style 0 curtain, 1 ribbon, 2 residential, 3 stone.
function tower(fb, pts, x, z, y0, h, style, col, seed, o = {}) {
  const s = [style, seed % 97, FLOOR[style], y0];
  const tiers = o.tiers || 1;
  let yb = y0, shape = pts;
  for (let t = 0; t < tiers; t++) {
    const top = t === tiers - 1 ? y0 + h : y0 + h * (0.55 + 0.2 * t);
    fb.prism(shape, yb, top, col, s);
    yb = top; shape = scale(shape, x, z, 0.88); // (round 7: 0.78 gave wedding-cake towers of another city and age)
  }
  // crown: a stepped top of four short shrinking tiers, or a tall lantern storey in a second tone
  if (o.crown === 'step') for (let t = 0; t < 2; t++) { shape = scale(shape, x, z, 0.84); fb.prism(shape, yb, yb + h * 0.035, col, s); yb += h * 0.035; }
  if (o.crown === 'lantern') { fb.prism(scale(shape, x, z, 0.9), yb, yb + h * 0.07, [0.4, 0.42, 0.44], [0, (seed + 7) % 97, 5, yb]); yb += h * 0.07; }
  if (o.plant !== false) fb.prism(scale(shape, x, z, 0.62), yb, yb + 5 + (seed % 5), [0.3, 0.3, 0.29], [PLAIN, seed % 97, 3, yb]);
  if (o.mast) fb.prism(rect(x, z, 1.6, 1.6), yb, yb + o.mast, [0.5, 0.5, 0.5], [PLAIN, 1, 3, yb]);
}

function centralHeight(x, r) {
  const core = x > C.core.x0 && x < C.core.x1;
  if (core) return 110 + 200 * Math.pow(r, 1.6);
  const ax = Math.abs(x);
  if (x < C.core.x0) return ax < 1000 ? 55 + 95 * r : 40 + 60 * r;
  return ax < 1100 ? 70 + 130 * Math.pow(r, 1.3) : 45 + 70 * r;
}

function buildCentral(fb) {
  const R = rng(41), K = C.central;
  for (let x = K.x0; x < K.x1; x += 62) {
    const shore = shoreZ(x) - 6;
    for (let z = K.z0 + 41 * 0.5; z < K.z1; z += 41) {
      if (z < shore + 14) continue;
      const base = Math.min(peakHillY(x, z), peakHillY(x + 20, z + 15)) - 2;
      if (base > H.landY + 40) continue;
      const n = R() < 0.35 ? 2 : 1;
      for (let k = 0; k < n; k++) {
        const bx = x + (n === 2 ? (k ? 13 : -13) : (R() - 0.5) * 8), bz = z + (R() - 0.5) * 6;
        const w = n === 2 ? 20 + R() * 8 : 28 + R() * 22, d = 20 + R() * 12;
        const h = centralHeight(bx, R()) * (n === 2 ? 0.8 : 1) * (bz < shore + 90 ? 0.6 : 1);
        const core = bx > C.core.x0 && bx < C.core.x1;
        const style = core ? (R() < 0.75 ? 0 : R() < 0.6 ? 1 : 3) : (R() < 0.4 ? 2 : R() < 0.5 ? 1 : 0);
        const col = style === 0 ? GLASS[Math.floor(R() * GLASS.length)] : WALLS[Math.floor(R() * WALLS.length)];
        const shape = R() < 0.18 ? octagon(bx, bz, w, d, 0.35) : rect(bx, bz, w, d);
        const seed = Math.floor(R() * 1e6);
        tower(fb, shape, bx, bz, base, h, style, col, seed, { tiers: h > 200 ? 2 : 1, mast: h > 220 && seed % 5 === 0 ? 18 + (seed % 14) : 0 });
      }
    }
  }
  // the towers that give the skyline its peaks, each a different generic form (none copies a real building):
  // [x, z, width, height, form, glass tint, crown]
  for (const [x, z, w, h, form, g, crown, mast] of [
    [-250, -1300, 52, 292, 'rect', 0, 'step', 0], [330, -1180, 42, 232, 'round', 5, null, 0],
    [-60, -1140, 40, 240, 'rect', 3, 'lantern', 0], [330, -1340, 48, 296, 'oct', 2, 'step', 40], [-470, -1350, 44, 236, 'round', 8, 'lantern', 0],
    [560, -1310, 40, 222, 'rect', 7, 'step', 0], [120, -1390, 38, 206, 'slab', 4, null, 0], [-150, -1360, 44, 284, 'slab', 1, 'lantern', 0],
    [440, -1200, 36, 248, 'rect', 9, null, 30], [-360, -1190, 38, 212, 'oct', 4, 'step', 0], [640, -1230, 42, 232, 'round', 0, 'lantern', 0],
    [-700, -1300, 40, 198, 'slab', 6, null, 0], [-900, -1330, 44, 226, 'rect', 2, 'step', 0],
  ]) {
    const shape = form === 'oct' ? octagon(x, z, w, w, 0.42) : form === 'round' ? round(x, z, w * 0.55) : form === 'slab' ? rect(x, z, w * 1.5, w * 0.6) : rect(x, z, w, w * 0.85);
    tower(fb, shape, x, z, H.landY, h, 0, GLASS[g], Math.round(Math.abs(x) * 7 + 3), { tiers: form === 'round' || form === 'slab' ? 1 : 2, mast: mast * 0.5, crown, plant: !crown });
  }
}

// The shapes a Hong Kong skyline is known by, as plain invented forms (no logo, no lettering, no copy of a
// facade): a very tall tapering shaft with a crown of fins by the waterfront, a tower of triangular prisms
// stepping up to twin masts, a three-sided tower under a pyramid and a tall mast, a round shaft, a slab on
// stilts, and a low hall with stepped curved roofs on the water. Heights in metres above the waterfront land.
const tri = (x, z, a, q) => [[[-a, -a], [a, -a], [a, a]], [[a, -a], [a, a], [-a, a]], [[a, a], [-a, a], [-a, -a]], [[-a, a], [-a, -a], [a, -a]]][q].map(([u, v]) => [x + u, z + v]);
function landmarks(fb) {
  const y0 = H.landY, steel = [0.42, 0.44, 0.46];
  // 1. the tall tapering shaft
  { const x = -120, z = -1392, h = 412, col = GLASS[6], s = [0, 11, 4.2, y0];
    let shape = octagon(x, z, 54, 54, 0.3), yb = y0;
    for (const [f, k] of [[0.34, 0.95], [0.6, 0.94], [0.82, 0.93], [0.95, 0.9]]) { fb.prism(shape, yb, y0 + h * f, col, s); yb = y0 + h * f; shape = scale(shape, x, z, k); }
    for (let i = 0; i < 8; i++) { const a = (i / 8) * 6.283 + 0.39, r = 15; fb.prism(rect(x + Math.cos(a) * r, z + Math.sin(a) * r, 3.4, 3.4), yb, yb + h * 0.07, steel, [PLAIN, 1, 3, yb]); } }
  // 2. the tower of triangular prisms with twin masts
  { const x = 205, z = -1215, a = 26, h = 305, col = GLASS[4], s = [0, 23, 4, y0];
    [0.52, 0.66, 0.8, 1].forEach((f, q) => fb.prism(tri(x + (q % 2 ? a : -a) / 2, z + (q > 1 ? a : -a) / 2, a / 2, q), y0, y0 + h * f, col, s));
    for (const d of [-7, 7]) fb.prism(rect(x + d, z + d, 1.5, 1.5), y0 + h * 0.8, y0 + h + 52, steel, [PLAIN, 1, 3, y0]); }
  // 3. the three-sided tower under a pyramid and a mast (east, toward the convention hall)
  { const x = 760, z = -1318, h = 300, col = GLASS[7], s = [0, 31, 4, y0];
    let shape = round(x, z, 27, 3), yb = y0 + h;
    fb.prism(shape, y0, yb, col, s);
    for (let i = 0; i < 5; i++) { shape = scale(shape, x, z, 0.72); fb.prism(shape, yb, yb + 9, [0.5, 0.46, 0.3], [PLAIN, 2, 3, yb]); yb += 9; }
    fb.prism(rect(x, z, 1.8, 1.8), yb, yb + 58, steel, [PLAIN, 1, 3, yb]); }
  // 4. the round shaft, 5. the slab on stilts
  fb.prism(round(-420, -1240, 22, 18), y0, y0 + 178, [0.5, 0.49, 0.46], [3, 41, 3.4, y0]);
  for (const d of [-22, 22]) fb.prism(rect(40 + d, -1250, 9, 30), y0, y0 + 176, [0.3, 0.31, 0.33], [PLAIN, 3, 3, y0]);
  fb.prism(rect(40, -1250, 52, 34), y0 + 14, y0 + 172, GLASS[10], [0, 43, 4.4, y0]);
  // 6. the hall on the water: three stepped roofs, pale metal
  { const x = 880, z0 = shoreZ(880) - 60;
    fb.prism(rect(x, z0 + 20, 240, 150), H.harbourY - 2, y0 + 1, [0.3, 0.3, 0.29], [PLAIN, 19, 3, y0], [0.36, 0.35, 0.33]);
    [[220, 130, 22], [170, 96, 34], [110, 60, 44]].forEach(([w, d, top], i) => fb.prism(octagon(x, z0 + 20 - i * 12, w, d, 0.5), y0 + 1 + (i ? [22, 34][i - 1] : 0), y0 + top, [0.56, 0.58, 0.6], [1, 51 + i, 5, y0], [0.66, 0.68, 0.7])); }
}

function buildMidLevels(fb) {
  const R = rng(77), K = C.midLevels, placed = [];
  for (let tries = 0; tries < K.count * 8 && placed.length < K.count; tries++) {
    const x = K.x0 + R() * (K.x1 - K.x0), z = K.z1 - Math.pow(R(), 0.8) * (K.z1 - K.z0);
    if (Math.abs(x) < 420 && z > -580) continue;            // canopy in front of the lookout
    if (Math.abs(x - H.gorgeX) < 45 && z > -760) continue;   // the tram line
    if (fbm(x / 230, z / 230, 2) < 0.53) continue;          // clusters along the contour roads, woods between
    if (placed.some(([px, pz]) => Math.hypot(px - x, pz - z) < 34)) continue;
    placed.push([x, z]);
    const arm = 24 + R() * 10, t = 10 + R() * 4;
    const base = Math.min(peakHillY(x - arm / 2, z), peakHillY(x + arm / 2, z), peakHillY(x, z - arm / 2), peakHillY(x, z + arm / 2)) - 3;
    const h = 60 + Math.pow(R(), 1.4) * 105;
    const col = PALE[Math.floor(R() * PALE.length)];
    const shape = R() < 0.6 ? cross(x, z, arm, t) : rect(x, z, arm, t * 1.6);
    fb.prism(rect(x, z, arm + 10, arm + 8), base - 4, base + 10, [0.36, 0.35, 0.33], [1, placed.length, 3.6, base]);
    tower(fb, shape, x, z, base + 10, h, 2, col, Math.floor(R() * 1e6), { plant: true });
  }
}

function kowloonShore(x) { return C.kowloon.shoreZ - 40 * Math.sin(x * 0.0017 + 1) - 25 * Math.sin(x * 0.0049); }

function buildKowloon(fb) {
  const R = rng(91), K = C.kowloon;
  for (let x = K.x0; x < K.x1; x += 46) {
    const shore = kowloonShore(x);
    for (let z = shore - 30; z > K.z1; z -= 44) {
      if (R() < 0.12) continue;
      const bx = x + (R() - 0.5) * 16, bz = z + (R() - 0.5) * 14;
      const tall = R() < 0.03 + 0.16 * Math.max(0, fbm(x / 520, z / 300, 2) - 0.52) * 4;
      const h = tall ? 110 + R() * 110 : 18 + Math.pow(R(), 1.5) * 60;
      const w = 18 + R() * 22, d = 16 + R() * 18, style = tall ? (R() < 0.5 ? 0 : 1) : (R() < 0.7 ? 2 : 1);
      const col = style === 0 ? GLASS[Math.floor(R() * GLASS.length)] : PALE[Math.floor(R() * PALE.length)];
      tower(fb, rect(bx, bz, w, d), bx, bz, H.landY, h, style, col, Math.floor(R() * 1e6), { plant: tall || R() < 0.3 });
    }
  }
  tower(fb, octagon(-700, -2810, 62, 62, 0.3), -700, -2810, H.landY, 470, 0, GLASS[0], 911, { tiers: 2, mast: 0, crown: 'step', plant: false });
  tower(fb, rect(780, -2800, 44, 38), 780, -2800, H.landY, 230, 0, GLASS[2], 433, { tiers: 2 });
  for (const [x, z, h, g, form] of [[-1250, -2840, 250, 6, 'round'], [-420, -2790, 190, 3, 'slab'], [240, -2830, 270, 8, 'rect'], [1350, -2860, 210, 1, 'oct'], [1900, -2900, 180, 4, 'rect']]) {
    const shape = form === 'oct' ? octagon(x, z, 44, 44, 0.4) : form === 'round' ? round(x, z, 24) : form === 'slab' ? rect(x, z, 64, 26) : rect(x, z, 42, 36);
    tower(fb, shape, x, z, H.landY, h, 0, GLASS[g], Math.round(Math.abs(x) + h), { tiers: 1, crown: form === 'rect' ? 'lantern' : null });
  }
}

// Flat land of Kowloon (drawn with the hillside's canopy material as street blocks: aLand = 1).
function kowloonLand() {
  const pos = [], nor = [], col = [], land = [], idx = [], K = C.kowloon;
  const n = Math.round((K.x1 - K.x0 + 1200) / 40);
  for (let i = 0; i <= n; i++) {
    const x = K.x0 - 600 + i * 40;
    for (const [z, y] of [[kowloonShore(x), H.harbourY - 6], [kowloonShore(x) - 8, H.landY], [-4300, H.landY]]) {
      pos.push(x, y, z); nor.push(0, 1, 0); col.push(0.08, 0.1, 0.05); land.push(1);
    }
    if (i < n) {
      const a = i * 3;
      for (let r = 0; r < 2; r++) idx.push(a + r, a + 3 + r, a + r + 1, a + r + 1, a + 3 + r, a + 4 + r);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('aLand', new THREE.Float32BufferAttribute(land, 1));
  g.setIndex(idx);
  return g;
}

// Layered ridges: each a strip of hills whose crest line wanders; the haze sets them apart.
function ridges(list, dir) {
  const pos = [], col = [], land = [], idx = [];
  for (const r of list) {
    const nx = Math.round((r.x1 - r.x0) / 110), rows = [-1, -0.55, 0, 0.5, 1];
    const base = pos.length / 3;
    for (let i = 0; i <= nx; i++) {
      const x = r.x0 + (i * (r.x1 - r.x0)) / nx;
      const crest = r.h + r.amp * (fbm(x / 1400 + r.seed, r.seed, 4) - 0.5) * 2.4 + r.amp * 0.5 * (hash2(i, r.seed) - 0.5) * 0.3;
      const end = Math.min(1, Math.min(x - r.x0, r.x1 - x) / 1800);
      for (const t of rows) {
        const prof = Math.max(0, 1 - Math.abs(t) * (t < 0 ? 1.1 : 0.9));
        const y = H.harbourY - 10 + (crest * Math.pow(prof, 1.4) + 10) * Math.sqrt(end);
        pos.push(x, y, r.z + dir * t * 700 + dir * (fbm(x / 900, r.seed + 3, 2) - 0.5) * 300);
        const v = 0.7 + 0.5 * fbm(x / 500, t + r.seed, 2);
        col.push(0.06 * v, 0.1 * v, 0.045 * v); land.push(0);
      }
      if (i < nx) {
        const a = base + i * rows.length, m = rows.length;
        for (let k = 0; k + 1 < m; k++) {
          if (dir > 0) idx.push(a + k, a + k + 1, a + m + k, a + k + 1, a + m + k + 1, a + m + k);
          else idx.push(a + k, a + m + k, a + k + 1, a + k + 1, a + m + k, a + m + k + 1);
        }
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('aLand', new THREE.Float32BufferAttribute(land, 1));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

const SOUTH = [
  { z: 2300, h: 230, amp: 90, x0: -3200, x1: 400, seed: 23 },
  { z: 2900, h: 180, amp: 80, x0: 600, x1: 4200, seed: 29 },
  { z: 4300, h: 330, amp: 140, x0: -6000, x1: 2500, seed: 31 },
];

export function buildCity(far, P) {
  const fb = new FacadeBatch();
  buildCentral(fb);
  landmarks(fb);
  buildMidLevels(fb);
  buildKowloon(fb);
  buildHarbour(fb, kowloonShore);
  far.add(P.cityFacade, fb.build());
  far.add(P.hill, kowloonLand());
  far.add(P.hill, ridges(C.ridges, -1));
  far.add(P.hill, ridges(SOUTH, 1));
}
