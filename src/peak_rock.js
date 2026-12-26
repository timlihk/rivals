// Blasted granite of The Peak, as displaced meshes instead of boxes and wedges:
//   craggyMass   a rock cut over a rectangular footprint: a near-vertical face at every edge, bedded and
//                jointed into blocks, rising to a rounded wooded crest (the colliders stay the caller's boxes)
//   gorgeWalls   the two walls of the tram cut down the north face, from the track bed to the hillside
// The mesh never leaves its footprint (vertices only move inward), so it cannot poke into a walkway.
import * as THREE from 'three';
import { fbm, ridged, smooth, hash2, rng } from './peak_noise.js';
import { peakHillY } from './peak_hill.js';
import { PEAK_HILL as H } from './peak_hill_config.js';

export const TRAM = Object.freeze({ z0: -26, z1: -240, y0: 15.9, slope: Math.tan((24 * Math.PI) / 180), half: 3.3 });
export const trackY = (z) => TRAM.y0 - (TRAM.z0 - z) * TRAM.slope;

function gridGeometry(nu, nv, at, want) {
  const pos = new Float32Array(nu * nv * 3), idx = [];
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) pos.set(at(i, j), (j * nu + i) * 3);
  for (let j = 0; j + 1 < nv; j++) for (let i = 0; i + 1 < nu; i++) {
    const a = j * nu + i, b = a + 1, c = a + nu + 1, d = a + nu;
    idx.push(a, c, b, a, d, c);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(nu * nv * 2), 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  const nr = g.attributes.normal.array;
  let dot = 0;
  for (let k = 0; k < nr.length; k += 3) dot += nr[k] * want[0] + nr[k + 1] * want[1] + nr[k + 2] * want[2];
  if (dot < 0) {
    for (let k = 0; k < idx.length; k += 3) { const t = idx[k + 1]; idx[k + 1] = idx[k + 2]; idx[k + 2] = t; }
    g.setIndex(idx);
    g.computeVertexNormals();
  }
  return g;
}

// Height of a blasted cut at distance d inside the footprint edge: a near-vertical face broken into strata
// (flat ledges and sharp risers, about 1.1 m apart, tilted slightly), then a flat, uneven crest.
function cutHeight(x, z, d, baseY, crestY, inner, seed) {
  const n = fbm(x / 4.5 + seed, z / 4.5, 3), r = ridged(x / 2.6 + seed, z / 2.6, 2);
  const face = 4.8 + 3.0 * n;
  const rise = smooth(0, 0.45 + 0.7 * r, d);
  let y = baseY - 0.4 + face * rise;
  // strata: terrace the face, the bands dip gently along x so they read as bedding rather than steps
  const band = 1.1, tilt = x * 0.035 + z * 0.012, h = (y - baseY + tilt) / band;
  const f = h - Math.floor(h), stepped = (Math.floor(h) + smooth(0.62, 0.92, f)) * band - tilt + baseY;
  y += (stepped - y) * 0.85 * smooth(0.1, 0.5, d) * (1 - smooth(2.2, 3.6, d));
  const top = Math.max(0, crestY - baseY - face);
  y += top * smooth(1.4, 3.2, d) + (r - 0.4) * 0.7 * smooth(0.6, 2, d) - (1 - n) * 0.5 * smooth(4, inner, d);
  // saddles and notches: the crest is not one even roof, blocks have come away along the joints
  const notch = smooth(0.5, 0.75, fbm(x / 7 + seed * 3.1, z / 7 + 7.7, 2)), slab = Math.floor(fbm(x / 3.4 - seed, z / 3.4, 2) * 4) / 4;
  // never below the top of the toe collider (base + 3.6 m): the rock must cover the invisible wall
  y = Math.max(y - (1.5 * notch + 0.6 * slab) * smooth(1.0, 2.4, d), Math.min(y, baseY + 3.95));
  return y;
}

// ---- the jointed face skin --------------------------------------------------------------------
// A blasted granite face is not a smooth ramp. It breaks along bedding planes and a set of joints into
// blocks that stand proud or sit back, so every joint is a real step in the mesh and every parting a real
// ledge; the rock material's own moss, soil and rain-streak terms then land where the stone would hold
// them. The skin is a strip round the footprint, built bed by bed and block by block, always inside the
// footprint (inset > 0) and always in front of the crest core, which keeps the old height function for
// the wooded top. The tablet and low tiers get the same structure with one quad per block.
export const SKIN = Object.freeze({
  core: 1.9,    // m the crest core stands back from the footprint edge, behind the skin
  crest: 1.0,   // m of the core's own ramp kept under the skin's shoulder
  toe: 0.12,    // m the foot of the face stands in from the edge
  rim: 0.85,    // m the top of the face stands in
  wall: 0.03,   // half width of a joint, m
  beds: 8,      // bedding planes between the foot and the rim
  fill: 1.9,    // m a block may be wide before it gets a column down its middle
  jMin: 0.9, jMax: 2.2,   // m between joints along a bed
  cap: 1.5,     // m the shoulder reaches back over the core
  tilt: 0.22,   // slope of a block face across its width or its height
  belly: 0.14,  // m the middle of a block stands proud of its top and bottom edge (0.06 until round 9: flat slabs with box ledges)
});
const liteTier = () => globalThis.__game?.qualityLevel === 'tablet' || globalThis.__game?.qualityLevel === 'low';

// Point of the footprint edge at perimeter distance u (metres, from the x0/z1 corner round the south side,
// the east side, the north side and the west side), with the inward direction. Within half a metre of a
// corner the direction swings to the diagonal, so the skin wraps the corner instead of leaving a notch.
function loopPoint(x0, x1, z0, z1, u) {
  const w = x1 - x0, d = z1 - z0, P = 2 * (w + d), s = ((u % P) + P) % P;
  const side = s < w ? 0 : s < w + d ? 1 : s < 2 * w + d ? 2 : 3;
  const start = [0, w, w + d, 2 * w + d][side], len = side % 2 ? d : w, a = s - start;
  const at = [[x0 + a, z1], [x1, z1 - a], [x1 - a, z0], [x0, z0 + a]][side];
  const n = [[0, -1], [-1, 0], [0, 1], [1, 0]][side];
  const k = 1 - smooth(0, 0.5, Math.min(a, len - a));
  const o = a <= len - a ? [[1, 0], [0, -1], [-1, 0], [0, 1]][side] : [[-1, 0], [0, 1], [1, 0], [0, -1]][side];
  const dx = n[0] + o[0] * k, dz = n[1] + o[1] * k, l = Math.hypot(dx, dz);
  return [at[0], at[1], dx / l, dz / l];
}

// Height of the crest core at (x, z): the old cut height, measured from the core's own footprint.
function coreHeight(x0, x1, z0, z1, baseY, crestY, seed, x, z) {
  const d = Math.min(x - x0, x1 - x, z - z0, z1 - z) - SKIN.core;
  return cutHeight(x, z, Math.max(0, d), baseY, crestY, Math.min(x1 - x0, z1 - z0) * 0.48, seed);
}

// The point at inset from the edge above u, kept that far from the corners as well, so that it lies
// inside the crest core (the plain edge point would still be outside it near a corner).
function insidePoint(x0, x1, z0, z1, u, inset) {
  const w = x1 - x0, d = z1 - z0, P = 2 * (w + d), s = ((u % P) + P) % P;
  const side = s < w ? 0 : s < w + d ? 1 : s < 2 * w + d ? 2 : 3;
  const start = [0, w, w + d, 2 * w + d][side], len = side % 2 ? d : w;
  const p = loopPoint(x0, x1, z0, z1, start + Math.min(len - inset, Math.max(inset, s - start)));
  return [p[0] + p[2] * inset, p[1] + p[3] * inset];
}

// Height of the rim of the face skin above perimeter distance u: the crest just behind it.
function rimHeight(x0, x1, z0, z1, baseY, crestY, seed, u) {
  const q = insidePoint(x0, x1, z0, z1, u, SKIN.core + 1.3);
  return coreHeight(x0, x1, z0, z1, baseY, crestY, seed, q[0], q[1]);
}

// The face skin of a craggyMass, as position and index arrays of one closed strip round the footprint.
function faceSkin(x0, x1, z0, z1, baseY, crestY, seed) {
  const w = x1 - x0, d = z1 - z0, P = 2 * (w + d), y0 = baseY - 0.4;
  // the tablet and low tiers keep the structure with wider joints and fewer beds
  const lite = liteTier(), fill = lite ? 99 : SKIN.fill, jMin = SKIN.jMin * (lite ? 1.7 : 1), jMax = SKIN.jMax * (lite ? 1.7 : 1);
  const N = lite ? 5 : SKIN.beds, rnd = rng(Math.round(seed * 977) + 13);
  // joints: one at every corner and one every 0.9..2.2 m between; each leans a little, by no more than
  // its own blocks are wide, so that two neighbours never cross
  const J = [0], S = [0];
  for (const len of [w, d, w, d]) {
    const u0 = J[J.length - 1];
    for (let a = 0; ;) {
      const step = jMin + rnd() * (jMax - jMin);
      a = a + step > len - jMin * 0.7 ? len : a + step;
      J.push(u0 + a); S.push(0);
      if (a === len) break;
    }
  }
  const M = J.length - 1, gap = (i) => J[i + 1] - J[i], corner = (i) => S[i] === 0;
  for (let i = 1; i < M; i++) if (!corner(i)) S[i] = (rnd() - 0.5) * Math.min(gap(i - 1), gap(i)) / (crestY - baseY);
  const cols = J.slice(0, M).map((a, i) => (J[i + 1] - a > fill ? 3 : 2));
  // which joints open a block in each bed: the corners always, the others about two times in three
  const open = [];
  for (let k = 0; k < N; k++) {
    const list = [0];
    for (let i = 1; i < M; i++) if (corner(i) || hash2(i * 3.7 + k * 11.3, seed + 5.5) < 0.58) list.push(i);
    open.push(list);
  }
  const blockStart = (k, i) => { let a = open[k][0]; for (const j of open[k]) if (j <= i) a = j; return a; };
  const blockEnd = (k, ia) => { const list = open[k], at = list.indexOf(ia); return at + 1 < list.length ? list[at + 1] : M; };
  const bedOff = (k) => (hash2(k * 9.7, seed + 1.3) - 0.5) * 0.12; // 0.22 before PHOTO-peak: every bed stood out as a shelf
  // a block stands proud or sits back by up to 18 cm; now and then one has come away and left a recess
  const blockOff = (k, ia) => (hash2(ia * 7.1 + k * 13.7, seed * 3.3 + k) - 0.5) * 0.24 +
    (hash2(ia * 5.3 + k * 3.1, seed + 9.1) < 0.09 ? 0.4 : 0);
  // beds of unequal thickness (PHOTO-peak: eight even courses read as stacked blocks), each parting wandering
  // up and down along the face
  const bedF = [0];
  for (let k = 0; k < N; k++) bedF.push(bedF[k] + 0.45 + 1.3 * hash2(k * 5.3 + 2.1, seed + 8.8) ** 1.5);
  // a parting moves by at most 0.35 of the thinner bed beside it, so two partings never cross
  const bedA = bedF.map((v, k) => (k === 0 || k === N ? 0 : 0.35 * Math.min(v - bedF[k - 1], bedF[k + 1] - v) / bedF[N]));
  const bedT = (k, u) => bedF[k] / bedF[N] + bedA[k] * Math.sin((u / P) * 6.2832 * (2 + (k % 3)) + k * 1.7 + seed);

  // Position of column c of the cell i in bed k, row r (0 foot, 1 middle, 2 top, 3..5 the shoulder over the rim).
  const vert = (i, c, k, r) => {
    const a = J[i], b = J[i + 1], f = c / (cols[i] - 1), u = a + SKIN.wall + (b - a - 2 * SKIN.wall) * f;
    const lean = S[i] + (S[i + 1] - S[i]) * f;
    const rim = rimHeight(x0, x1, z0, z1, baseY, crestY, seed, u) - 0.25 + (hash2(blockStart(N - 1, i) * 3.3 + 91, seed + 2.2) - 0.5) * 0.9;
    const H = rim - y0, tA = bedT(k, u), tB = bedT(k + 1, u), e = SKIN.wall / H;
    const t = r === 0 ? tA + (k > 0 ? e : 0) : r === 1 ? (tA + tB) / 2 : tB - (k < N - 1 ? e : 0);
    const at = (tq) => loopPoint(x0, x1, z0, z1, u + lean * (tq - 0.5) * H);
    const rimIn = SKIN.rim + 0.3 * (fbm(u / 5.5 + seed, 3.3, 2) - 0.5), capIn = SKIN.core + SKIN.cap;
    if (r > 2) {   // the shoulder: over the rim and back under the crest
      const p = at(1), yRim = y0 + H;
      // the inner loop keeps to the crest core's own rectangle, so it is buried along the straight sides
      // and at the corners alike (it would swing out past the core's corner if it followed the rim)
      const cp = insidePoint(x0, x1, z0, z1, u + lean * 0.5 * H, capIn);
      if (r === 5) return [cp[0], coreHeight(x0, x1, z0, z1, baseY, crestY, seed, cp[0], cp[1]) - 0.3, cp[1]];
      const inset = r === 3 ? rimIn + 0.22 : rimIn + 0.75, lump = 0.16 * (fbm(u / 1.3 + seed, 7.7 + r, 2) - 0.5);
      return [p[0] + p[2] * inset, (r === 3 ? yRim + 0.10 : yRim + 0.30) + lump, p[1] + p[3] * inset];
    }
    const p = at(t), y = y0 + H * t, ia = blockStart(k, i), ib = blockEnd(k, ia);
    const uS = u + lean * (t - 0.5) * H, uA = J[ia] + S[ia] * (t - 0.5) * H, uB = J[ib] + S[ib] * (t - 0.5) * H;
    const fu = Math.min(1, Math.max(0, (uS - uA) / (uB - uA))), ft = (t - tA) / (tB - tA);
    // every block is its own facet: it stands in or out, leans a little one way or the other, and is
    // rounded toward its middle, so the joints between them catch the light
    const leanU = SKIN.tilt * (hash2(ia * 4.1 + k * 7.7, seed + 4.4) - 0.5) * (2 * fu - 1) * (uB - uA);
    const leanT = SKIN.tilt * (hash2(ia * 9.3 + k * 2.9, seed + 6.6) - 0.5) * (2 * ft - 1) * H / N;
    const inset = SKIN.toe + (rimIn - SKIN.toe) * Math.pow(t, 0.85) + bedOff(k) + blockOff(k, ia) + leanU + leanT +
      0.2 * (fbm(uS / 7 + seed * 1.7, y / 4.5, 2) - 0.5) - SKIN.belly * (1 - (2 * ft - 1) ** 2);
    const q = Math.min(SKIN.core - 0.3, Math.max(0.03, inset));
    return [p[0] + p[2] * q, y, p[1] + p[3] * q];
  };

  const pos = [], idx = [];
  const grid = (rows, cols, at) => {
    const base = pos.length / 3;
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) pos.push(...at(c, r));
    for (let r = 0; r + 1 < rows; r++) for (let c = 0; c + 1 < cols; c++) {
      const a = base + r * cols + c, b = a + 1, e = a + cols + 1, dd = a + cols;
      idx.push(a, b, e, a, e, dd);
    }
  };
  for (let i = 0; i < M; i++) {
    const prev = (i + M - 1) % M;
    for (let k = 0; k < N; k++) {
      grid(k === N - 1 ? 6 : 3, cols[i], (c, r) => vert(i, c, k, r));                  // the block faces
      grid(k === N - 1 ? 6 : 3, 2, (c, r) => vert(c ? i : prev, c ? 0 : cols[prev] - 1, k, r));   // the joint step to the block before
      if (k + 1 < N) {
        grid(2, cols[i], (c, r) => vert(i, c, r ? k + 1 : k, r ? 0 : 2));                 // the parting ledge
        grid(2, 2, (c, r) => vert(c ? i : prev, c ? 0 : cols[prev] - 1, r ? k + 1 : k, r ? 0 : 2));   // where that ledge meets the joint
      }
    }
  }
  return { pos, idx };
}

function joinGeometry(parts) {
  let n = 0, m = 0;
  for (const g of parts) { n += g.pos.length / 3; m += g.idx.length; }
  const pos = new Float32Array(n * 3), uv = new Float32Array(n * 2), idx = new Array(m);
  let o = 0, q = 0;
  for (const g of parts) {
    pos.set(g.pos, o * 3);
    for (let k = 0; k < g.idx.length; k++) idx[q + k] = g.idx[k] + o;
    o += g.pos.length / 3; q += g.idx.length;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

// Surface height of craggyMass at (x, z), for planting on top and draping the lips of the cuts.
export function craggyY(x0, x1, z0, z1, baseY, crestY, seed, x, z) {
  const d = Math.min(x - x0, x1 - x, z - z0, z1 - z);
  if (d >= SKIN.core + SKIN.crest) return coreHeight(x0, x1, z0, z1, baseY, crestY, seed, x, z);
  // on the face: the rim it rises to, and a little higher further back from the edge
  const u = d === z1 - z ? x - x0 : d === x1 - x ? (x1 - x0) + (z1 - z) : d === z - z0 ? (x1 - x0) + (z1 - z0) + (x1 - x) : 2 * (x1 - x0) + (z1 - z0) + (z - z0);
  return rimHeight(x0, x1, z0, z1, baseY, crestY, seed, u) - 0.25 + 0.12 * Math.max(0, d - SKIN.rim);
}

export function craggyMass(x0, x1, z0, z1, baseY, crestY, seed = 1, step = 0.55) {
  const parts = [faceSkin(x0, x1, z0, z1, baseY, crestY, seed)];
  // the crest core: the old cut height from the core's ramp upward, the part that shows above the skin
  const c0 = SKIN.core + SKIN.crest, cx0 = x0 + c0, cx1 = x1 - c0, cz0 = z0 + c0, cz1 = z1 - c0;
  if (cx1 - cx0 > 0.8 && cz1 - cz0 > 0.8) {
    const nu = Math.max(2, Math.round((cx1 - cx0) / step) + 1), nv = Math.max(2, Math.round((cz1 - cz0) / step) + 1);
    const core = gridGeometry(nu, nv, (i, j) => {
      const x = cx0 + ((cx1 - cx0) * i) / (nu - 1), z = cz0 + ((cz1 - cz0) * j) / (nv - 1);
      return [x, coreHeight(x0, x1, z0, z1, baseY, crestY, seed, x, z), z];
    }, [0, 1, 0]);
    parts.push({ pos: Array.from(core.attributes.position.array), idx: Array.from(core.index.array) });
  }
  return joinGeometry(parts);
}

// One wall of the tram cut, side s = -1 (west) or +1 (east): a near-vertical blasted face from the track
// edge, broken into ledges and overhangs (the jitter depends on height), then a short shoulder to the rim.
function gorgeWall(s) {
  const zA = -27, zB = TRAM.z1 + 4, nz = Math.round((zA - zB) / 1.0) + 1, nt = 16;
  return gridGeometry(nt, nz, (i, j) => {
    const z = zA + ((zB - zA) * j) / (nz - 1), t = i / (nt - 1);
    // between the summit ridges the rim is their toe (x = 48 / 62); north of the overpass the hillside
    const nearK = smooth(-60, -56, z), rimW = 10.5 + (6.9 - 10.5) * nearK;
    const ty = trackY(z), rimX = H.gorgeX + s * rimW;
    const rimY = (peakHillY(rimX, z) + 0.4) * (1 - nearK) + 15.7 * nearK;
    const face = smooth(0, 0.82, t);
    let y = ty - 0.3 + (rimY - ty + 0.3) * (face * 0.92 + 0.08 * smooth(0.82, 1, t));
    const bench = Math.floor((y - ty) / 1.7) * 1.7 + ty;
    y += (bench - y) * 0.4;
    const crag = (ridged(z / 2.3 + s * 7, y / 1.6, 2) - 0.35) * 1.5 + (fbm(z / 7 + s, y / 5, 2) - 0.5) * 1.2;
    const reach = Math.min(rimW - TRAM.half - 1, 0.3 + 0.7 * t + Math.max(0, crag) * (1 - smooth(0.75, 0.9, t)));
    let x = H.gorgeX + s * (TRAM.half + 0.2 + reach);
    if (t > 0.82) x = H.gorgeX + s * (TRAM.half + 1.2 + (rimW - TRAM.half - 1.2) * smooth(0.82, 1, t));
    return [x, y, z];
  }, [-s, 0.3, 0]);
}

export function gorgeWalls() {
  return [gorgeWall(-1), gorgeWall(1)];
}

// A fallen block: a coarse sphere pulled about by a hash of its own vertices, flattened, bedded in the ground.
export function boulder(x, y, z, r, seed = 1) {
  const g = new THREE.SphereGeometry(r, 7, 5), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const vx = p.getX(i), vy = p.getY(i), vz = p.getZ(i);
    const k = 0.7 + 0.55 * hash2(vx * 31.7 + seed, vy * 27.1 + vz * 53.3);
    p.setXYZ(i, vx * k * 1.2, vy * k * 0.72, vz * k);
  }
  g.computeVertexNormals();
  g.rotateY(seed * 1.7);
  g.translate(x, y, z);
  return g;
}
