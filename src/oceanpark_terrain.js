// Ground and backdrop of Headland Park: terraced play area with paving variety (plaza stone, coloured
// theme-park paths, seaside slate, grass), bevelled stone kerbs, storm drains, galvanized seaside railings
// along EVERY cliff edge and terrace drop (cleanly gapped for stairs), smooth-climbable stairs (<= 0.25 m
// risers, < 30 deg slope) with side handrails, closed yards, smooth headland terrain with grass/rock/soil
// blending, coastal granite cliff outcrops, animated sea water, and distant Hong Kong islands.
// Elevation: NASA / USGS SRTM 1 arc-second. Map data (c) OpenStreetMap contributors (ODbL).
import { stairLandings, wallFootStrip } from './oceanpark_edging.js';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { planeGeo, boxGeo, rodGeo, place } from './geo.js';
import { boundary } from './prefabs.js';
import { oceanparkGround, stairBoxes, elevAt, pairs } from './oceanpark_ground.js';
import { OP_GROUND as G, OP_NAV, OP_BACKDROP as B, OP_LAWN } from './oceanpark_config.js';
import { parkTrim } from './oceanpark_tier.js';
import { OP_PLAY, OP_A, OP_AREA_KINDS, OP_K, OP_C } from '../assets/maps/hk_oceanpark/oceanpark_data.js';
import { extent, pointInPoly } from './hk_data.js';
import { Noise2D } from './textures.js';
import { noCast } from './oceanpark_far.js';
import { bridgeGaps } from './oceanpark_cover.js';
import { lipGaps } from './oceanpark_cross.js';
import { coastHeight } from './oceanpark_coast.js';

const ramp = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
const hash = (a, b) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };

// Vertical quad from (ax, az) to (bx, bz) between y0 and y1, facing to the right of a -> b. Metre UVs.
export function wallQuad(ax, az, bx, bz, y0, y1) {
  const L = Math.hypot(bx - ax, bz - az);
  const g = new THREE.BufferGeometry();
  const nx = (bz - az) / L, nz = -(bx - ax) / L;
  g.setAttribute('position', new THREE.Float32BufferAttribute([ax, y0, az, bx, y0, bz, bx, y1, bz, ax, y1, az], 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute([nx, 0, nz, nx, 0, nz, nx, 0, nz, nx, 0, nz], 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute([0, y0, L, y0, L, y1, 0, y1], 2));
  g.setIndex([0, 2, 1, 0, 3, 2]);
  return g;
}

export const navCap = (b, x0, z0, x1, z1, y) => b.collider(x0, y + 0.05, z0, x1, y + OP_NAV.capH, z1, { bulletPass: true });

// Surface kind per terrace cell: 0 plaza stone, 1 grass, 2 water, 3 coloured terracotta path, 4 seaside slate.
function surfaceKinds(g) {
  const kind = new Uint8Array(g.nx * g.nz);
  // Default park zoning: upper terraces get warm terracotta walkway, southern/east main promenade gets plaza stone,
  // coastal overlook & lagoon surround gets seaside slate
  for (let j = 0; j < g.nz; j++) for (let i = 0; i < g.nx; i++) {
    const q = j * g.nx + i;
    if (j <= 3 && i <= 11) kind[q] = 3;
    else if (i >= 9 && i <= 13 && j >= 4 && j <= 7) kind[q] = 4;
    else if (j === 9 && i >= 2 && i <= 13) kind[q] = 4;
    else kind[q] = 0;
  }
  const paint = (pts, k) => {
    const e = extent(pts);
    for (let j = Math.max(0, Math.floor((e.z0 - g.z0) / g.cz)); j <= Math.min(g.nz - 1, Math.floor((e.z1 - g.z0) / g.cz)); j++)
      for (let i = Math.max(0, Math.floor((e.x0 - g.x0) / g.cx)); i <= Math.min(g.nx - 1, Math.floor((e.x1 - g.x0) / g.cx)); i++)
        if (pointInPoly(pts, g.x0 + (i + 0.5) * g.cx, g.z0 + (j + 0.5) * g.cz)) kind[j * g.nx + i] = k;
  };
  const K = OP_AREA_KINDS;
  for (const pass of [0, 1, 2]) for (const a of OP_A) {
    const n = K[a[0]];
    const k = n === 'water' || n === 'pool' ? 2 : n === 'wood' || n === 'scrub' || n === 'grass' || n === 'garden' || n === 'flowerbed' ? 1 : n === 'plaza' || n === 'pedestrian' ? 0 : -1;
    if (k === pass) paint(pairs(a, 1), k);
  }
  return kind;
}

// Ground height where a point of the play area is lawn (a grass terrace cell that is not a closed yard), else
// null: the turf mask's source (src/turf.js, bound by src/oceanpark_runtime.js).
let lawnKinds = null;
export function parkLawnAt(x, z) {
  const g = oceanparkGround();
  if (!g.inPlay(x, z)) return null;
  if (!lawnKinds) lawnKinds = surfaceKinds(g);
  const i = Math.floor((x - g.x0) / g.cx), j = Math.floor((z - g.z0) / g.cz);
  if (i < 0 || j < 0 || i >= g.nx || j >= g.nz) return null;
  const q = j * g.nx + i;
  return lawnKinds[q] === 1 && !g.closed[q] ? G.baseY + g.level[q] * G.step : null;
}

// Subtract open intervals `cuts` ([[a, b], ...]) from [s0, s1] -> remaining railing segments.
function subtractGaps(s0, s1, cuts) {
  let segs = [[s0, s1]];
  for (const [c0, c1] of cuts) {
    const next = [];
    for (const [a, b] of segs) {
      if (c1 <= a || c0 >= b) next.push([a, b]);
      else { if (c0 > a + 0.35) next.push([a, c0]); if (c1 < b - 0.35) next.push([c1, b]); }
    }
    segs = next;
  }
  return segs;
}

// Seaside safety railing: low stone kerb + galvanized steel top/mid/bottom rails, posts & balusters.
// `axis`: 'x' (runs along x at z = at) or 'z' (runs along z at x = at). Collides (bulletPass: true) if `col`.
function seasideRail(b, P, axis, at, a0, a1, y, col = true, kerbH = G.kerbH) {
  const len = a1 - a0;
  if (len < 0.45) return;
  const h = G.railH, mid = (a0 + a1) / 2;
  const put = (mat, a, yy, la, hh, th) => (axis === 'x'
    ? b.box(mat, a, y + yy, at, la, hh, th, { collide: false })
    : b.box(mat, at, y + yy, a, th, hh, la, { collide: false }));
  if (kerbH > 0.04) put(P.kerb, mid, kerbH / 2, len + 0.08, kerbH, 0.26);
  // Top handrail (casts) + mid rail + bottom rail (3.6 cm: no shadow pass)
  const thin = noCast(P.galv);
  put(P.galv, mid, h, len, 0.055, 0.065);
  put(thin, mid, kerbH + (h - kerbH) * 0.52, len, 0.036, 0.036);
  put(thin, mid, kerbH + 0.12, len, 0.036, 0.036);
  // Main posts every ~2.2 m
  const n = Math.max(1, Math.round(len / 2.2));
  for (let i = 0; i <= n; i++) put(thin, a0 + len * i / n, kerbH + (h - kerbH) / 2, 0.065, h - kerbH, 0.065);
  // Slim vertical balusters every ~0.55 m (crisp railing silhouette, lean triangle budget for iPad tablet)
  const bars = Math.max(1, Math.round(len / 0.55)), barMat = thin;
  const bh = h - kerbH - 0.14;
  for (let i = 1; i < bars; i++) {
    const a = a0 + len * i / bars;
    if (axis === 'x') b.add(barMat, place(boxGeo(0.02, bh, 0.02), a, y + kerbH + 0.12 + bh / 2, at));
    else b.add(barMat, place(boxGeo(0.02, bh, 0.02), at, y + kerbH + 0.12 + bh / 2, a));
  }
  if (col) {
    if (axis === 'x') b.collider(a0, y, at - 0.12, a1, y + h, at + 0.12, { bulletPass: true, surface: 'metal' });
    else b.collider(at - 0.12, y, a0, at + 0.12, y + h, a1, { bulletPass: true, surface: 'metal' });
  }
}

// Adds the terraces, paving variety, kerbs, drains, cliff/terrace railings, smooth stairs, and closed yards.
export function buildTerrain(b, M, P) {
  const g = oceanparkGround(), kinds = surfaceKinds(g), X = (i) => g.x0 + i * g.cx, Z = (j) => g.z0 + j * g.cz;
  const top = (q) => G.baseY + g.level[q] * G.step;
  const levelAt = (i, j) => (i >= 0 && j >= 0 && i < g.nx && j < g.nz ? top(j * g.nx + i) : null);
  const surfMat = [P.pavePlaza, P.grass, P.paveSeaside, P.pavePath, P.paveSeaside];

  // 1. Terrace box colliders (merged rectangles)
  for (const [i0, j0, i1, j1, lv] of g.rects) b.collider(X(i0), -2, Z(j0), X(i1 + 1), G.baseY + lv * G.step, Z(j1 + 1), { surface: 'concrete' });

  // Index stair openings along each cell edge so terrace railings cut clean openings for stairs
  const stairGaps = new Map();
  const addGap = (key, a, c) => { if (!stairGaps.has(key)) stairGaps.set(key, []); stairGaps.get(key).push([a, c]); };
  for (const s of g.stairs) {
    const pad = s.w / 2 + 0.35;
    if (s.alongX) {
      const iUp = s.up % g.nx, jUp = (s.up / g.nx) | 0, side = s.dir > 0 ? -1 : 1;
      addGap(`${iUp},${jUp},${side},0`, s.c - pad, s.c + pad);
    } else {
      const iUp = s.up % g.nx, jUp = (s.up / g.nx) | 0, side = s.dir > 0 ? -1 : 1;
      addGap(`${iUp},${jUp},0,${side}`, s.c - pad, s.c + pad);
    }
  }

  for (const bg of bridgeGaps()) addGap(bg.key, bg.cut[0], bg.cut[1]);
  for (const gap of lipGaps()) addGap(gap.key, gap.cut[0], gap.cut[1]);

  // Stone edging where a lawn meets a paved terrace on the same level, so the grass does not stop at a
  // ruler line against the slabs (desktop tiers only, no collision). Drops already have the coping kerb.
  const lawnEdge = (q, ii, jj, di, dj, x0, z0, x1, z1, y) => {
    const k = kinds[jj * g.nx + ii];
    if (kinds[q] !== 1 || k === 1 || k === 2 || g.closed[jj * g.nx + ii]) return;
    const [ew, eh] = OP_LAWN.edge, trim = parkTrim(P.kerb);
    if (di) b.box(trim, di > 0 ? x1 - ew / 2 : x0 + ew / 2, y + eh / 2, (z0 + z1) / 2, ew, eh, z1 - z0, { collide: false });
    else b.box(trim, (x0 + x1) / 2, y + eh / 2, dj > 0 ? z1 - ew / 2 : z0 + ew / 2, x1 - x0, eh, ew, { collide: false });
  };

  // 2. Terrace slabs, retaining walls, stone copings, storm drains, and internal drop railings
  for (let j = 0; j < g.nz; j++) for (let i = 0; i < g.nx; i++) {
    const q = j * g.nx + i, y = top(q), x0 = X(i), z0 = Z(j), x1 = X(i + 1), z1 = Z(j + 1);
    if (kinds[q] !== 2) {
      b.add(noCast(surfMat[kinds[q]]), place(planeGeo(g.cx, g.cz, (x0 + x1) / 2, (z0 + z1) / 2), (x0 + x1) / 2, y, (z0 + z1) / 2));
    }
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const ii = i + di, jj = j + dj, yl = levelAt(ii, jj);
      if (yl === y) lawnEdge(q, ii, jj, di, dj, x0, z0, x1, z1, y);
      if (yl !== null && yl >= y) continue;
      const y0 = yl === null ? y - G.edgeDrop : yl - G.wallDrop;
      // Retaining wall face
      if (di === 1) b.add(P.retain, wallQuad(x1, z0, x1, z1, y0, y));
      else if (di === -1) b.add(P.retain, wallQuad(x0, z1, x0, z0, y0, y));
      else if (dj === 1) b.add(P.retain, wallQuad(x1, z1, x0, z1, y0, y));
      else b.add(P.retain, wallQuad(x0, z0, x1, z0, y0, y));

      // Stone coping kerb along the upper lip & storm drain along the lower foot (for internal drops)
      const isX = dj !== 0;
      const at = di === 1 ? x1 - 0.14 : di === -1 ? x0 + 0.14 : dj === 1 ? z1 - 0.14 : z0 + 0.14;
      const a0 = isX ? x0 : z0, a1 = isX ? x1 : z1;
      if (yl !== null) {
        const cuts = stairGaps.get(`${i},${j},${di},${dj}`) || [];
        // Stone coping kerb
        for (const [s0, s1] of subtractGaps(a0, a1, cuts)) {
          if (isX) b.box(P.kerb, (s0 + s1) / 2, y + 0.04, at, s1 - s0, 0.08, 0.28, { collide: false });
          else b.box(P.kerb, at, y + 0.04, (s0 + s1) / 2, 0.28, 0.08, s1 - s0, { collide: false });
        }
        // Storm drain grate recessed along the foot of the retaining wall on the lower paved terrace
        const nq = jj * g.nx + ii;
        if (kinds[nq] === 1 && !g.closed[nq]) {
          // a lawn below: a mowing strip along the wall's foot (src/oceanpark_edging.js)
          const foot = di === 1 ? x1 : di === -1 ? x0 : dj === 1 ? z1 : z0;
          for (const [s0, s1] of subtractGaps(a0, a1, cuts)) wallFootStrip(b, P, isX ? 'x' : 'z', foot, di || dj, s0, s1, yl);
        }
        if (kinds[nq] !== 1 && kinds[nq] !== 2) {
          const dat = di === 1 ? x1 + 0.18 : di === -1 ? x0 - 0.18 : dj === 1 ? z1 + 0.18 : z0 - 0.18;
          for (const [s0, s1] of subtractGaps(a0 + 0.6, a1 - 0.6, cuts)) {
            if (s1 - s0 < 1.2) continue;
            if (isX) b.box(P.drain, (s0 + s1) / 2, yl + 0.015, dat, s1 - s0, 0.03, 0.24, { collide: false });
            else b.box(P.drain, dat, yl + 0.015, (s0 + s1) / 2, 0.24, 0.03, s1 - s0, { collide: false });
          }
        }
        // Seaside safety railing along internal 3.5 m terrace drops (skip solid building cells & closed yards)
        if (!g.solid[q] && !g.closed[q]) {
          for (const [s0, s1] of subtractGaps(a0 + 0.15, a1 - 0.15, cuts)) {
            seasideRail(b, P, isX ? 'x' : 'z', at, s0, s1, y, true, 0.16);
          }
        }
      }
    }
  }

  // 3. Smooth-climbable stairs (<= 0.25 m risers, < 30 deg) + concrete stringers + steel handrails
  for (const s of g.stairs) {
    const boxes = stairBoxes(s);
    for (const r of boxes) {
      b.box(P.slab, (r.x0 + r.x1) / 2, (r.y0 + r.y1) / 2, (r.z0 + r.z1) / 2, r.x1 - r.x0, r.y1 - r.y0, r.z1 - r.z0, { surface: 'concrete', c: 0.01 });
    }
    // Sloped galvanized handrails on left & right sides (visual only so players never snag on the 2.8 m width)
    const bot = s.edge - s.dir * s.run, topE = s.edge, yBot = s.yLo + 0.96, yTop = s.yLo + G.step + 0.96;
    for (const side of [-1, 1]) {
      const off = s.c + side * (s.w / 2 - 0.08);
      if (s.alongX) {
        b.add(P.galv, rodGeo(bot, yBot, off, topE, yTop, off, 0.032, 6));
        for (const t of [0, 0.5, 1]) {
          const px = bot + (topE - bot) * t, py = s.yLo + G.step * t;
          b.box(P.galv, px, py + 0.48, off, 0.05, 0.96, 0.05, { collide: false });
        }
      } else {
        b.add(P.galv, rodGeo(off, yBot, bot, off, yTop, topE, 0.032, 6));
        for (const t of [0, 0.5, 1]) {
          const pz = bot + (topE - bot) * t, py = s.yLo + G.step * t;
          b.box(P.galv, off, py + 0.48, pz, 0.05, 0.96, 0.05, { collide: false });
        }
      }
    }
  }

  stairLandings(b, P, g, kinds);

  // 4. Closed yards: neat park hoarding + nav cap
  for (let j = 0; j < g.nz; j++) for (let i = 0; i < g.nx; i++) {
    const q = j * g.nx + i;
    if (!g.closed[q]) continue;
    const y = top(q), x0 = X(i), z0 = Z(j), x1 = X(i + 1), z1 = Z(j + 1);
    navCap(b, x0, z0, x1, z1, y);
    const h = G.yardH;
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const ii = i + di, jj = j + dj;
      if (ii < 0 || jj < 0 || ii >= g.nx || jj >= g.nz || g.closed[jj * g.nx + ii]) continue;
      const yn = top(jj * g.nx + ii), y0 = Math.max(y, yn) - G.wallDrop, y1 = Math.max(y, yn) + h;
      if (di) b.box(P.hoard, di > 0 ? x1 : x0, (y0 + y1) / 2, (z0 + z1) / 2, 0.14, y1 - y0, z1 - z0, { surface: 'wood' });
      else b.box(P.hoard, (x0 + x1) / 2, (y0 + y1) / 2, dj > 0 ? z1 : z0, x1 - x0, y1 - y0, 0.14, { surface: 'wood' });
    }
  }

  // 5. Outer boundary: full-height invisible containment wall + open seaside cliff railings along every edge
  const wallTop = Math.max(g.topY, OP_NAV.maxH - 4) + 4;
  boundary(b, OP_PLAY.minX, OP_PLAY.minZ, OP_PLAY.maxX, OP_PLAY.maxZ, wallTop);
  for (let j = 0; j < g.nz; j++) for (const i of [0, g.nx - 1]) {
    const x = i === 0 ? X(0) + 0.16 : X(g.nx) - 0.16, y = top(j * g.nx + i);
    seasideRail(b, P, 'z', x, Z(j), Z(j + 1), y, false, G.kerbH);
  }
  for (let i = 0; i < g.nx; i++) for (const j of [0, g.nz - 1]) {
    const z = j === 0 ? Z(0) + 0.16 : Z(g.nz) - 0.16, y = top(j * g.nx + i);
    seasideRail(b, P, 'x', z, X(i), X(i + 1), y, false, G.kerbH);
  }
  return { ground: g, kinds, top: wallTop };
}

// Grid lines of the backdrop mesh: fine around the headland, aligned with play-area edges.
function gridLines(lo, hi, a, b, inner) {
  const out = [], n1 = Math.max(1, Math.round((a - lo) / inner)), n2 = Math.max(1, Math.round((hi - b) / inner));
  for (let k = 0; k < n1; k++) out.push(lo + (a - lo) * k / n1);
  for (let k = 0; k <= n2; k++) out.push(a + (b - a) * k / n2);
  for (let k = 1; k <= n1; k++) out.push(b + (hi - b) * k / n1);
  return out;
}

// Faceted displaced granite boulder / cliff crag for coastal rock outcrops (merged into one mesh).
function makeRockCrag(rx, ry, rz, seed) {
  const g = new THREE.IcosahedronGeometry(1, 1);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i), vy = pos.getY(i), vz = pos.getZ(i);
    const n = 0.72 + 0.45 * hash(vx * 3.7 + seed, vz * 4.3 + vy * 2.1);
    pos.setXYZ(i, vx * rx * n, vy * ry * (vy < 0 ? 0.65 : n), vz * rz * n);
  }
  g.computeVertexNormals();
  return g;
}

// Coastal granite rock outcrops along the mapped cliffs (OP_K), coastline (OP_C), and headland drop-offs.
function buildCliffRocks(b, P, hgt, sea) {
  const parts = [], g = oceanparkGround();
  const addCrag = (x, z, r, seed) => {
    if (g.inPlay(x, z)) return;
    const y = hgt(x, z);
    if (y < sea - 3) return;
    const crag = makeRockCrag(r, r * (0.65 + 0.35 * hash(seed, 3)), r * (0.75 + 0.4 * hash(seed, 7)), seed);
    crag.rotateY(hash(seed, 11) * Math.PI * 2);
    crag.translate(x, y - r * 0.25, z);
    parts.push(crag);
  };
  let k = 0;
  // Along mapped OSM cliffs (OP_K)
  for (const line of OP_K) {
    const pts = pairs(line, 0);
    for (let i = 1; i < pts.length; i++) {
      const [ax, az] = pts[i - 1], [bx, bz] = pts[i], L = Math.hypot(bx - ax, bz - az), steps = Math.max(1, Math.floor(L / 18));
      for (let s = 0; s < steps; s++) {
        const u = (s + 0.5) / steps, x = ax + (bx - ax) * u, z = az + (bz - az) * u;
        if (Math.hypot(x, z) < 420) addCrag(x, z, 5 + hash(k, 1) * 6, k++);
      }
    }
  }
  // Steep headland cliff faces just below the southern/western/eastern terraces
  for (let i = 0; i < B.rockCount; i++) {
    const ang = hash(i, 17) * Math.PI * 2, dist = 120 + hash(i, 23) * 340;
    const x = Math.cos(ang) * dist * 1.15, z = -25 + Math.sin(ang) * dist;
    if (g.inPlay(x, z)) continue;
    const y = hgt(x, z), dx = hgt(x + 8, z) - hgt(x - 8, z), dz = hgt(x, z + 8) - hgt(x, z - 8);
    const slope = Math.hypot(dx, dz) / 16;
    if (slope > 0.32 || (y > sea + 1 && y < sea + 24)) {
      addCrag(x, z, 4.5 + hash(i, 31) * 7.5, 500 + i);
    }
  }
  // Along nearby coastline points (OP_C)
  for (const coast of OP_C) {
    const pts = pairs(coast, 0);
    for (let i = 0; i < pts.length; i += 3) {
      const [x, z] = pts[i];
      if (Math.hypot(x, z) > 130 && Math.hypot(x, z) < 520) addCrag(x, z, 6 + hash(i, 41) * 8, 900 + k++);
    }
  }
  if (parts.length) b.add(P.rock, mergeGeometries(parts, false));
}

// Distant southern Hong Kong island silhouettes rising out of the sea (1 merged vertex-coloured mesh): each
// island is several seeded peaks joined by saddles, ridged noise along the crests, a steep cliff band at the
// waterline, and green / scrub / bare-rock tones by slope so the shapes read through the haze.
function islandShape(seed) {
  const n = 3 + (seed % 3), peaks = [];
  for (let k = 0; k < n; k++) {
    peaks.push([(hash(seed, k) - 0.5) * 1.1, (hash(k, seed) - 0.5) * 0.7, 0.45 + 0.55 * hash(seed + k, 7), 0.28 + 0.22 * hash(7, seed + k)]);
  }
  peaks[0][2] = 1; // the main summit
  return peaks;
}

function buildDistantIslands(b, P, sea) {
  const parts = [], noise = new Noise2D(47);
  for (const [ix, iz, rx, rz, peakH, rot, seed] of B.islands) {
    const segU = 30, segV = 18, pos = [], col = [], idx = [], peaks = islandShape(seed);
    const ca = Math.cos(rot), sa = Math.sin(rot);
    const hAt = (u, v) => {
      let dome = 0;
      for (const [px, pz, ph, pr] of peaks) {
        const d = Math.hypot((u - px) / (pr * 2.2), (v - pz) / (pr * 1.8));
        dome = Math.max(dome, ph * Math.max(0, 1 - d * d));
      }
      const edge = Math.max(0, 1 - Math.pow(Math.max(Math.abs(u), Math.abs(v) * 1.1), 6)); // closes the outline
      const ridge = 1 - Math.abs(noise.get(u * 2.6 + seed * 4.3, v * 2.6 + seed * 2.1, 64) * 2 - 1);
      return peakH * Math.pow(dome * edge, 1.15) * (0.72 + 0.4 * ridge);
    };
    for (let j = 0; j <= segV; j++) for (let i = 0; i <= segU; i++) {
      const u = (i / segU) * 2 - 1, v = (j / segV) * 2 - 1, raw = hAt(u, v);
      const h = raw + 16 * (1 - Math.exp(-1.2 * raw)) - 9; // steep at the waterline, easing into the slopes (no crease)
      const lx = u * rx, lz = v * rz, wx = ix + lx * ca - lz * sa, wz = iz + lx * sa + lz * ca;
      pos.push(wx, sea + h, wz);
      const du = (hAt(u + 0.04, v) - hAt(u - 0.04, v)) / (0.08 * rx), dv = (hAt(u, v + 0.04) - hAt(u, v - 0.04)) / (0.08 * rz);
      const steep = ramp(0.35, 0.9, Math.hypot(du, dv)), shore = ramp(16, 2, h), scrub = ramp(0.35, 0.7, noise.get(u * 5 + seed, v * 5, 64));
      let r = 0.07 + 0.05 * scrub, gr = 0.15 + 0.04 * scrub, bl = 0.08;
      r = r * (1 - steep) + 0.24 * steep; gr = gr * (1 - steep) + 0.23 * steep; bl = bl * (1 - steep) + 0.21 * steep;
      r = r * (1 - shore) + 0.2 * shore; gr = gr * (1 - shore) + 0.19 * shore; bl = bl * (1 - shore) + 0.17 * shore;
      col.push(r, gr, bl);
    }
    const stride = segU + 1;
    for (let j = 0; j < segV; j++) for (let i = 0; i < segU; i++) {
      const a = j * stride + i, b2 = a + 1, c = a + stride + 1, d = a + stride;
      idx.push(a, d, c, a, c, b2);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    parts.push(geo);
  }
  if (parts.length) b.add(P.island, mergeGeometries(parts, false));
}

// Headland terrain beyond play area, granite cliff outcrops, distant islands, and animated sea plane.
export function buildBackdrop(b, M, P) {
  const g = oceanparkGround(), sea = g.yOfElev(0) + 0.4, R = B.R;
  const xs = gridLines(-R, R, OP_PLAY.minX, OP_PLAY.maxX, B.inner), zs = gridLines(-R, R, OP_PLAY.minZ, OP_PLAY.maxZ, B.inner);
  const nx = xs.length, nz = zs.length;
  const inside = (x, z) => x >= OP_PLAY.minX && x <= OP_PLAY.maxX && z >= OP_PLAY.minZ && z <= OP_PLAY.maxZ;
  const terraceAt = (x, z) => {
    const ex = Math.min(OP_PLAY.maxX - 0.01, Math.max(OP_PLAY.minX + 0.01, x)), ez = Math.min(OP_PLAY.maxZ - 0.01, Math.max(OP_PLAY.minZ + 0.01, z));
    let y = G.baseY + g.level[g.cellOf(ex, ez)] * G.step;
    if (Math.abs(ex - x) < 1e-6) y = Math.min(y, G.baseY + g.level[g.cellOf(ex + (x < 0 ? 0.02 : -0.02), ez)] * G.step);
    if (Math.abs(ez - z) < 1e-6) y = Math.min(y, G.baseY + g.level[g.cellOf(ex, ez + (z < 0 ? 0.02 : -0.02))] * G.step);
    return y;
  };
  const distOut = (x, z) => Math.hypot(Math.max(0, x - OP_PLAY.maxX, OP_PLAY.minX - x), Math.max(0, z - OP_PLAY.maxZ, OP_PLAY.minZ - z));
  const vh = (x, z) => {
    const d = distOut(x, z), dem = coastHeight(g.yOfElev(elevAt(x, z)), x, z, sea); // under the sea past the coastline
    if (d > B.blend) return dem;
    const t = Math.min(1, d / B.blend), k = t * t * (3 - 2 * t);
    return terraceAt(x, z) * (1 - k) + dem * k;
  };
  const cell = (arr, v) => { let lo = 0, hi = arr.length - 2; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (arr[m] <= v) lo = m; else hi = m - 1; } return lo; };
  const hgt = (x, z) => {
    if (x <= xs[0] || x >= xs[nx - 1] || z <= zs[0] || z >= zs[nz - 1]) return vh(x, z);
    const i = cell(xs, x), j = cell(zs, z);
    const u = (x - xs[i]) / (xs[i + 1] - xs[i]), v = (z - zs[j]) / (zs[j + 1] - zs[j]);
    const ha = vh(xs[i], zs[j]), hb = vh(xs[i + 1], zs[j]), hc = vh(xs[i + 1], zs[j + 1]), hd = vh(xs[i], zs[j + 1]);
    return v >= u ? ha + (hc - hd) * u + (hd - ha) * v : ha + (hb - ha) * u + (hc - hb) * v;
  };
  const pos = [], nor = [], uv = [], col = [], idx = [];
  const vid = new Int32Array(nx * nz).fill(-1);
  const noise = new Noise2D(B.seed);
  // Rich grass / woodland / dry-soil / granite-cliff vertex colour blending
  const vert = (i, j) => {
    const k = j * nx + i;
    if (vid[k] < 0) {
      const x = xs[i], z = zs[j], e = 6, y = vh(x, z);
      const dx = vh(x + e, z) - vh(x - e, z), dz = vh(x, z + e) - vh(x, z - e), L = Math.hypot(dx, 2 * e, dz);
      const ny = (2 * e) / L;
      vid[k] = pos.length / 3;
      pos.push(x, y, z); nor.push(-dx / L, ny, -dz / L); uv.push(x * 0.25, z * 0.25);
      const n1 = noise.get(x / B.patch, z / B.patch, 256), n2 = noise.get(x / 19 + 4.2, z / 19 - 2.1, 256);
      const scrub = ramp(0.38, 0.68, n1), soil = ramp(0.62, 0.82, n2) * ramp(0.78, 0.94, ny);
      const rock = ramp(0.92, 0.74, ny), shore = ramp(14, 1.5, y - sea), grain = 0.88 + 0.24 * n2;
      // Base sunlit HK hillside grass -> dark woodland scrub -> warm laterite soil -> weathered granite -> wet coastal rock
      let r = 0.30, gr = 0.44, bl = 0.19;
      r = r * (1 - scrub) + 0.16 * scrub; gr = gr * (1 - scrub) + 0.28 * scrub; bl = bl * (1 - scrub) + 0.12 * scrub;
      r = r * (1 - soil) + 0.48 * soil; gr = gr * (1 - soil) + 0.38 * soil; bl = bl * (1 - soil) + 0.24 * soil;
      r = r * (1 - rock) + 0.50 * rock; gr = gr * (1 - rock) + 0.48 * rock; bl = bl * (1 - rock) + 0.44 * rock;
      r = r * (1 - shore) + 0.34 * shore; gr = gr * (1 - shore) + 0.32 * shore; bl = bl * (1 - shore) + 0.30 * shore;
      col.push(r * grain, gr * grain, bl * grain);
    }
    return vid[k];
  };
  for (let j = 0; j + 1 < nz; j++) for (let i = 0; i + 1 < nx; i++) {
    const mx = (xs[i] + xs[i + 1]) / 2, mz = (zs[j] + zs[j + 1]) / 2;
    if (inside(mx, mz)) continue;
    const a = vert(i, j), b2 = vert(i + 1, j), c = vert(i + 1, j + 1), d = vert(i, j + 1);
    idx.push(a, d, c, a, c, b2);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx);
  b.add(P.hill, geo);
  buildCliffRocks(b, P, hgt, sea);
  buildDistantIslands(b, P, sea);
  b.add(P.sea, place(planeGeo(B.seaSize, B.seaSize, 0, 0), 0, sea, 0));
  return { sea, xs, zs, hgt };
}
