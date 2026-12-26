// What a Hong Kong masonry retaining wall carries besides its stone: PVC weep pipes standing out
// of the face, a projecting string course under the parapet, an open drain along the foot, ferns in the damp
// joints, and on the Lugard Walk toe walls the roots of the trees on the rock crest hanging down over the cope.
// Drawn only; every piece stays within a few centimetres of the wall face, so nothing reads as cover and no
// collider changes.
import { cylGeo, place, rodGeo } from './geo.js';
import { noCast } from './peak_far.js';
import { hash2 } from './peak_noise.js';
import { peakTrunkBark } from './peak_foliage.js';
import { PEAK_GEO as G } from './config_peak_geo.js';
import { PEAK_LEVELS as L } from './peak_config.js';
import { signFace } from './peak_signs.js';

const NO = { collide: false };
const lite = () => ['tablet', 'low'].includes(globalThis.__game?.qualityLevel);

// Masonry faces: x runs, the face plane z with its outward normal n (+1 faces +z), foot y0 and top y1, and what
// each already has (the Lugard toe walls have their own cope and gutter, src/peak_terrain.js rockCutRidge).
export const RETAIN_FACES = Object.freeze([
  // (x -54..-26 and 26..76 of the z = 26 wall are behind the netted batters: src/peak_terrain.js)
  { z: 26.225, n: 1, y0: L.upperRoadY, y1: L.midTerraceY, course: true, drain: true, roots: 0,
    runs: [[-19.5, -6.2], [6.2, 19.5], [82.5, 104]] },
  { z: 12.225, n: 1, y0: L.midTerraceY, y1: L.plazaY, course: true, drain: true, roots: 0,
    runs: [[-56, -24.5], [-19.5, -6.2], [6.2, 19.5], [64.2, 77.5], [82.5, 104]] },
  { z: -56.0, n: -1, y0: L.plazaY, y1: L.plazaY + 1.8, course: false, drain: false, roots: 1,
    runs: [[-88, -56], [-56, -24], [-18, -8], [8, 18], [24, 48], [62, 84]] },
]);

// Foot of the two netted batters in front of the z = 26 wall (they end at z = 29.2 on the road).
export const BATTER_FEET = Object.freeze([{ z: 29.2, n: 1, y0: L.upperRoadY, runs: [[-54, -26], [26, 76]] }]);

// Pipe positions along one run: every G.weepStep with a hashed jitter, kept 0.6 m from each end.
export function weepPoints(x0, x1, seed = 0) {
  const out = [];
  for (let x = x0 + 0.9, k = 0; x <= x1 - 0.6; x += G.weepStep, k++) {
    const j = (hash2(x * 1.3 + seed, k * 7.1) - 0.5) * 2 * G.weepJitter;
    out.push(Math.min(x1 - 0.6, Math.max(x0 + 0.6, x + j)));
  }
  return out;
}

function weepPipes(b, P, face) {
  const pipe = noCast(P.dark), geo = cylGeo(G.weepR, G.weepR, G.weepOut + 0.04, 7); // capped: an open tube drawn from one side showed as a black half-moon
  for (const [x0, x1] of face.runs) {
    for (const x of weepPoints(x0, x1, face.z)) {
      // two rows, the lower one about 0.5 m above the foot (where the water stands behind the wall)
      for (const h of [0.55, 1.95]) {
        if (h > face.y1 - face.y0 - 0.8) continue;
        const y = face.y0 + h + (hash2(x, h) - 0.5) * 0.12;
        b.add(pipe, place(geo.clone(), x, y, face.z + face.n * (G.weepOut - 0.04) / 2, 0, Math.PI / 2, 0));
      }
    }
  }
}

// String course at the top of the wall, under the set-back parapet.
function course(b, P, face) {
  const band = noCast(P.paveBand);
  for (const [x0, x1] of face.runs) b.box(band, (x0 + x1) / 2, face.y1 - G.courseH / 2, face.z + face.n * G.courseOut / 2, x1 - x0, G.courseH, G.courseOut, NO);
}

// Open drain along the foot: a grated slot between two concrete edges, flush with the floor.
function footDrain(b, P, face) {
  const grate = P.ironGrate, edge = noCast(P.kerb), dz = face.z + face.n * (0.02 + G.drainW / 2);
  for (const [x0, x1] of face.runs) {
    const w = x1 - x0 - 0.1, cx = (x0 + x1) / 2;
    b.box(grate, cx, face.y0 + 0.004, dz, w, 0.008, G.drainW - 0.12, NO);
    for (const s of [-1, 1]) b.box(edge, cx, face.y0 + 0.006, dz + s * (G.drainW / 2 - 0.03), w, 0.012, 0.06, NO);
  }
}

// One root: a strand that wanders down the face from the cope, thinning as it goes, with a side root.
function rootStrand(b, mat, x, top, face, len, r0, seed) {
  let px = x, py = top, pr = r0;
  const steps = Math.max(3, Math.round(len / 0.35));
  for (let i = 0; i < steps; i++) {
    const nx = px + (hash2(seed, i) - 0.5) * 0.36, ny = py - len / steps, nr = Math.max(0.01, pr * 0.84);
    b.add(mat, rodGeo(px, py, face.z + face.n * pr * 0.7, nx, ny, face.z + face.n * nr * 0.7, (pr + nr) / 2, 5));
    if (i === 1 && len > 0.9) rootStrand(b, mat, nx, ny, face, len * 0.5, nr * 0.75, seed + 17);
    px = nx; py = ny; pr = nr;
  }
}

// A cluster of roots coming over the cope from the crest behind: a woody knot over the edge, then strands.
function rootCluster(b, P, face, x, k) {
  const mat = peakTrunkBark(), n = 5 + Math.floor(hash2(k, 9) * 5), h = face.y1 - face.y0, top = face.y1 + 0.06;
  b.add(mat, rodGeo(x - 0.5, top + 0.05, face.z - face.n * 0.5, x + 0.35, top, face.z + face.n * 0.06, 0.08, 6));
  for (let i = 0; i < n; i++) {
    const len = h * (0.45 + 0.6 * hash2(k * 11 + i, 5));
    rootStrand(b, mat, x + (i - n / 2) * 0.14 + (hash2(i, k) - 0.5) * 0.1, top, face, len, 0.045 + 0.038 * hash2(i, k) ** 2, k * 31 + i);
  }
}

function roots(b, P, face, count) {
  const runs = face.runs.filter(([a, c]) => c - a > 8);
  for (let k = 0; k < count; k++) {
    const [x0, x1] = runs[k % runs.length];
    rootCluster(b, P, face, x0 + 2 + hash2(k * 3.7, face.z) * (x1 - x0 - 4), k);
  }
}

// Ferns and grass in the joints along the foot, where the weep water keeps it damp.
function footTufts(flora, face) {
  for (const [x0, x1] of face.runs) {
    for (let x = x0 + 1.4, k = 0; x < x1 - 1; x += 3.4 + hash2(x, k) * 3, k++) {
      flora.add('tuft', x, face.y0, face.z + face.n * 0.12, 0.5 + 0.4 * hash2(k, x), k);
    }
  }
}

// The SE road landing (src/peak_terrain.js: x 62..84, z 54..62, y 0..4) showed its paving on its vertical faces
// to the lower road: a masonry skin 3 cm in front of them, clear of the stair that lands on its west face.
// [x0, z0, x1, z1] each, the skin's footprint.
export const SKINS = Object.freeze([[62, 62.0, 84, 62.03], [61.97, 54, 62, 55.9], [61.97, 60.1, 62, 62.03]]);

function skins(b, P) {
  for (const [x0, z0, x1, z1] of SKINS) b.box(P.masonry, (x0 + x1) / 2, L.hairpinY / 2 - 0.01, (z0 + z1) / 2, x1 - x0, L.hairpinY - 0.02, z1 - z0, NO);
}

// Slope registration plates (round 7): one small plate on every wall run and batter foot longer than
// G.plateMinRun, at eye height near its west end. Returns [x, y, z, facing] of each (tested).
export function slopePlates() {
  const out = [];
  for (const face of RETAIN_FACES) for (const [x0, x1] of face.runs) {
    if (x1 - x0 < G.plateMinRun || face.y1 - face.y0 < 2.5) continue;
    out.push([x0 + 1.3, face.y0 + 1.55, face.z + face.n * 0.012, face.n]);
  }
  return out;
}

function plates(b, M) {
  for (const [x, y, z, n] of slopePlates()) signFace(b, M, 'slope', x, y, z, G.plateW, G.plateW / 2, n > 0 ? 0 : Math.PI);
}

export function dressRetainingWalls(b, P, flora, M) {
  const few = lite();
  skins(b, P);
  if (M) plates(b, M);
  for (const foot of BATTER_FEET) footDrain(b, P, foot);
  for (const face of RETAIN_FACES) {
    if (face.course) course(b, P, face);
    if (face.drain) footDrain(b, P, face);
    if (!few) weepPipes(b, P, face);
    if (face.roots) roots(b, P, face, few ? G.rootClustersLite : G.rootClusters);
    if (flora && !few && face.drain) footTufts(flora, face);
  }
}
