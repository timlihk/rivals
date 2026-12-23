// Ground detail of the Headland Park terraces (desktop tiers only, src/oceanpark_detail.js):
// anti-slip nosings on every stair tread and tactile warning strips at the head and foot of each flight, weep
// holes and expansion joints on the retaining walls between terraces, cast
// iron manhole and utility covers and gully grates on the paved terraces, set where the clearance test allows
// and seeded per cell so they never repeat in a grid. All of it lies within a few millimetres of the surface.
import * as THREE from 'three';
import { FACE } from './oceanpark_detail.js';
import { oceanparkGround, stairBoxes } from './oceanpark_ground.js';
import { opSpots } from './oceanpark_spots.js';
import { OP_GROUND as G } from './oceanpark_config.js';
import { OP_GROUND_DETAIL as K } from './oceanpark_geo_config.js';

const hash = (a, b) => { const s = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return s - Math.floor(s); };

// Nosing strip on the front edge of each tread and tactile strips at both ends of stair s where the landing is
// paved (paved(x, z) true; the default paves everything).
export function stairEdges(D, P, s, paved = () => true) {
  const half = s.w / 2 - K.nosingInset;
  for (const r of stairBoxes(s)) {
    const front = s.dir > 0 ? (s.alongX ? r.x0 : r.z0) + K.nosing / 2 : (s.alongX ? r.x1 : r.z1) - K.nosing / 2;
    const lip = front - s.dir * (K.nosing / 2 + 0.003), out = s.alongX ? (s.dir > 0 ? FACE.nx : FACE.px) : (s.dir > 0 ? FACE.nz : FACE.pz);
    if (s.alongX) {
      D.box(P.dark, front, r.y1 + 0.003, s.c, K.nosing, 0.008, half * 2, 0, FACE.py);
      D.box(P.dark, lip, r.y1 - K.lip / 2, s.c, 0.008, K.lip, half * 2, 0, out);
    } else {
      D.box(P.dark, s.c, r.y1 + 0.003, front, half * 2, 0.008, K.nosing, 0, FACE.py);
      D.box(P.dark, s.c, r.y1 - K.lip / 2, lip, half * 2, K.lip, 0.008, 0, out);
    }
  }
  const head = s.edge + s.dir * (K.tactile / 2 + 0.3), foot = s.edge - s.dir * (s.run + K.tactile / 2 + 0.3);
  for (const [at, y] of [[head, s.yLo + G.step], [foot, s.yLo]]) {
    if (!(s.alongX ? paved(at, s.c) : paved(s.c, at))) continue;
    if (s.alongX) D.box(P.yellow, at, y + 0.004, s.c, K.tactile, 0.008, s.w, 0, FACE.py);
    else D.box(P.yellow, s.c, y + 0.004, at, s.w, 0.008, K.tactile, 0, FACE.py);
  }
}

// A flat disc lying on the ground (a round cover seen from above only).
const disc = (r, x, y, z) => new THREE.CircleGeometry(r, K.discSegments).rotateX(-Math.PI / 2).translate(x, y, z);

function cover(D, P, x, y, z, i) {
  const kind = Math.floor(hash(i, 3) * 3), ry = (hash(x, z) - 0.5) * 0.08;
  if (kind === 0) {
    D.add(P.kerb, disc(K.manhole + 0.07, x, y + 0.006, z));
    D.add(P.drain, disc(K.manhole, x, y + 0.012, z));
  } else if (kind === 1) {
    D.box(P.kerb, x, y + 0.004, z, 0.74, 0.012, 0.74, ry, FACE.py);
    D.box(P.drain, x, y + 0.009, z, 0.6, 0.016, 0.6, ry, FACE.py);
  } else {
    D.box(P.kerb, x, y + 0.004, z, 0.56, 0.012, 0.38, ry, FACE.py);
    D.box(P.dark, x, y + 0.009, z, 0.44, 0.016, 0.26, ry, FACE.py);
  }
}

// Weep holes in rows and expansion joints on every retaining wall face between two terraces: cell q drops by
// more than a riser to its neighbour (di, dj); the face stands on the cell edge facing the neighbour.
function retainingFace(D, P, g, i, j, di, dj, y, yl) {
  const x0 = g.x0 + i * g.cx, z0 = g.z0 + j * g.cz, alongX = dj !== 0, len = alongX ? g.cx : g.cz;
  const at = di > 0 ? x0 + g.cx : di < 0 ? x0 : dj > 0 ? z0 + g.cz : z0, out = (di || dj) * 0.006;
  const face = alongX ? (dj > 0 ? FACE.pz : FACE.nz) : (di > 0 ? FACE.px : FACE.nx);
  const put = (u, py, w, h) => {
    if (alongX) D.box(P.dark, x0 + u, py, at + out, w, h, 0.012, 0, face);
    else D.box(P.dark, at + out, py, z0 + u, 0.012, h, w, 0, face);
  };
  for (const row of K.weepRows) {
    if (yl + row > y - 0.4) continue;
    for (let u = K.weepStep / 2 + (row > 1 ? K.weepStep / 2 : 0); u < len - 0.3; u += K.weepStep) put(u, yl + row, K.weep, K.weep);
  }
  for (let u = K.jointStep; u < len - 0.5; u += K.jointStep) put(u, (y + yl) / 2, 0.02, y - yl - 0.1);
}

// Every terrace drop of more than half a level.
function retainingWalls(D, P, g) {
  const top = (i, j) => (i >= 0 && j >= 0 && i < g.nx && j < g.nz ? g.level[j * g.nx + i] : null);
  for (let j = 0; j < g.nz; j++) for (let i = 0; i < g.nx; i++) {
    const lv = top(i, j);
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const ln = top(i + di, j + dj);
      if (ln === null || ln >= lv) continue;
      retainingFace(D, P, g, i, j, di, dj, G.baseY + lv * G.step, G.baseY + ln * G.step);
    }
  }
}

// Every stair, then covers on paved cells (kinds from src/oceanpark_terrain.js: 1 lawn, 2 water).
export function groundDetail(D, P, kinds) {
  const g = oceanparkGround(), S = opSpots();
  const paved = (x, z) => { const k = kinds[g.cellOf(x, z)]; return k !== 1 && k !== 2; };
  for (const s of g.stairs) stairEdges(D, P, s, paved);
  retainingWalls(D, P, g);
  let n = 0;
  for (let j = 0; j < g.nz; j++) for (let i = 0; i < g.nx; i++) {
    const q = j * g.nx + i;
    if (kinds[q] === 1 || kinds[q] === 2 || g.closed[q] || hash(i, j) > K.coverShare) continue;
    for (let k = 0; k < 2; k++) {
      const x = g.x0 + (i + 0.15 + 0.7 * hash(q, k)) * g.cx, z = g.z0 + (j + 0.15 + 0.7 * hash(k + 5, q)) * g.cz;
      if (!S.free(x, z, 0.7) || g.cellOf(x, z) !== q) continue;
      cover(D, P, x, g.groundY(x, z), z, q * 2 + k);
      n++;
    }
  }
  return n;
}
