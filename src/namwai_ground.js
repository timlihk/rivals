// Mesh and colliders of the Nam Wai ground: continuous vertex-coloured heightfield, mapped roads
// and footpaths (all wound upward with shader hooks intact so rain wetness and street-lamp pools
// work properly), and the sunken concrete drainage channel (nullah) with sloped banks, shallow
// bottom stream, north culvert headwall with trash screen, two footbridges and access steps.
import { stairFlight } from './stair_motion.js';
import * as THREE from 'three';
import { tint } from './material_tint.js';
import { samplePolyline, distToPolyline } from './namwai_geo.js';
import { NW_GAME as G, KIND } from './namwai_config.js';
import { nwConc, nwGround, nwLane, nwRoad, nwWater } from './namwai_mats.js';

const UP = [0, 1, 0];
const COL = {
  [KIND.earth]: [0.54, 0.70, 0.34],
  [KIND.yard]: [0.76, 0.67, 0.50],
  [KIND.lane]: [0.84, 0.82, 0.75],
  [KIND.road]: [0.52, 0.50, 0.46],
  [KIND.water]: [0.46, 0.50, 0.42],
};

class Mesh {
  constructor() { this.pos = []; this.nor = []; this.uv = []; this.col = []; this.idx = []; }
  get empty() { return this.idx.length === 0; }
  v(x, y, z, nx, ny, nz, rgb, u, v) {
    const i = this.pos.length / 3;
    this.pos.push(x, y, z); this.nor.push(nx, ny, nz);
    this.uv.push(u !== undefined ? u : x, v !== undefined ? v : -z);
    if (rgb) this.col.push(rgb[0], rgb[1], rgb[2]);
    return i;
  }
  tri(a, b, c) { this.idx.push(a, b, c); }
  quad(A, B, C, D) { this.tri(A, B, C); this.tri(A, C, D); }
  // Oriented quad: computes face normal and flips winding if needed to match `hint`.
  face(a, b, c, d, hint = UP) {
    const ex = b[0] - a[0], ey = b[1] - a[1], ez = b[2] - a[2];
    const fx = d[0] - a[0], fy = d[1] - a[1], fz = d[2] - a[2];
    let nx = ey * fz - ez * fy, ny = ez * fx - ex * fz, nz = ex * fy - ey * fx;
    const flip = nx * hint[0] + ny * hint[1] + nz * hint[2] < 0;
    if (flip) { nx = -nx; ny = -ny; nz = -nz; }
    const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l; ny /= l; nz /= l;
    const lenU = Math.hypot(ex, ey, ez), lenV = Math.hypot(fx, fy, fz);
    const ia = this.v(a[0], a[1], a[2], nx, ny, nz, null, 0, 0);
    const ib = this.v(b[0], b[1], b[2], nx, ny, nz, null, lenU, 0);
    const ic = this.v(c[0], c[1], c[2], nx, ny, nz, null, lenU, lenV);
    const id = this.v(d[0], d[1], d[2], nx, ny, nz, null, 0, lenV);
    if (flip) this.quad(ia, id, ic, ib); else this.quad(ia, ib, ic, id);
  }
  // Axis-aligned box visual (all 6 outward faces, world metre UVs).
  box(x0, y0, z0, x1, y1, z1) {
    this.face([x0, y1, z0], [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], UP);
    this.face([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [0, -1, 0]);
    this.face([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1]);
    this.face([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [0, 0, -1]);
    this.face([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [1, 0, 0]);
    this.face([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0]);
  }
  geo() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    if (this.col.length) g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setIndex(this.idx);
    return g;
  }
}

export function groundMaterials(M) {
  return {
    earth: nwGround(),
    yard: nwGround(),
    wall: nwConc([0.60, 0.59, 0.56]),
    wetWall: nwConc([0.36, 0.38, 0.33], 1.6),
    darkConc: nwConc([0.10, 0.10, 0.11]),
    road: nwRoad(G.roadWidth),
    lane: nwLane(G.laneWidth),
    lanes: (w) => nwLane(w),
    water: (weirZ) => nwWater(0.35, 0.6, weirZ, 1),
    kerb: nwConc([0.75, 0.74, 0.70]),
    drain: nwConc([0.16, 0.16, 0.17], 1.5),
    galv: M.paint(0.60, 0.63, 0.65),
  };
}

const SURF = { [KIND.road]: 'asphalt', [KIND.lane]: 'concrete', [KIND.yard]: 'gravel', [KIND.water]: 'concrete', [KIND.earth]: 'grass' };
const FOOT = { [KIND.road]: 'asphalt', [KIND.lane]: 'flags', [KIND.yard]: 'gravel', [KIND.water]: 'water', [KIND.earth]: 'grass' };

const inNullahCell = (g, N, i, j) => {
  if (!N) return false;
  const cx = g.x0 + (i + 0.5) * g.cell, cz = g.z0 + (j + 0.5) * g.cell;
  return cx > N.x0 && cx < N.x1 && cz > N.z0 && cz < N.z1;
};

// Merged ground boxes outside the nullah opening (the nullah places its own sunken colliders).
function addBoxes(b, g, N) {
  const { x0, z0, nx, nz, cell, tops } = g, surf = g.surf || g.kind, used = new Uint8Array(nx * nz), ov = G.overlap;
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) if (inNullahCell(g, N, i, j)) used[j * nx + i] = 1;
  const key = (q) => (Math.round(tops[q] * 100) << 4) | surf[q];
  let n = 0;
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const q = j * nx + i;
    if (used[q]) continue;
    const k = key(q);
    let w = 1;
    while (i + w < nx && !used[q + w] && key(q + w) === k) w++;
    let d = 1;
    grow: while (j + d < nz) {
      for (let a = 0; a < w; a++) { const p = (j + d) * nx + i + a; if (used[p] || key(p) !== k) break grow; }
      d++;
    }
    for (let jj = 0; jj < d; jj++) for (let ii = 0; ii < w; ii++) used[(j + jj) * nx + i + ii] = 1;
    const slab = b.collider(x0 + i * cell - ov, G.deep, z0 + j * cell - ov, x0 + (i + w) * cell + ov, tops[q], z0 + (j + d) * cell + ov, { surface: SURF[surf[q]] || 'grass', foot: FOOT[surf[q]] || '' });
    if (surf[q] === KIND.earth || surf[q] === KIND.yard) slab.impactField = g;
    // Actors walk quantised steps. A projectile must reach a film on the rendered
    // slope even at the low end of one of those steps.
    let bed = slab.maxY;
    for (let jv=j; jv<=j+d; jv++) for (let iv=i; iv<=i+w; iv++)
      bed = Math.min(bed, g.corners[jv*g.cxn+iv]);
    if (bed < slab.maxY) slab.parts = [{ ...slab, maxY:bed }];
    n++;
  }
  return n;
}

function cornerColour(g, i, j) {
  let r = 0, gg = 0, b = 0, n = 0;
  for (const [di, dj] of [[-1, -1], [0, -1], [-1, 0], [0, 0]]) {
    const ii = i + di, jj = j + dj;
    if (ii < 0 || jj < 0 || ii >= g.nx || jj >= g.nz) continue;
    const k = g.kind[jj * g.nx + ii];
    const c = COL[k === KIND.water ? KIND.earth : k] || COL[KIND.earth];
    r += c[0]; gg += c[1]; b += c[2]; n++;
  }
  return [r / n, gg / n, b / n];
}

function addField(b, mat, g, N) {
  const { x0, z0, nx, nz, cell, corners, cxn } = g, mesh = new Mesh();
  const yAt = (i, j) => corners[j * cxn + i];
  const ids = new Int32Array(cxn * (nz + 1));
  for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
    const i0 = Math.max(0, i - 1), i1 = Math.min(nx, i + 1), j0 = Math.max(0, j - 1), j1 = Math.min(nz, j + 1);
    const sx = (yAt(i1, j) - yAt(i0, j)) / ((i1 - i0) * cell), sz = (yAt(i, j1) - yAt(i, j0)) / ((j1 - j0) * cell);
    const l = Math.hypot(sx, 1, sz);
    ids[j * cxn + i] = mesh.v(x0 + i * cell, yAt(i, j), z0 + j * cell, -sx / l, 1 / l, -sz / l, cornerColour(g, i, j));
  }
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    if (inNullahCell(g, N, i, j)) continue;
    const a = ids[j * cxn + i], c = ids[(j + 1) * cxn + i], d = ids[(j + 1) * cxn + i + 1], e = ids[j * cxn + i + 1];
    mesh.quad(a, c, d, e);
  }
  b.add(mat, mesh.geo());
}

// A ribbon following a polyline, always wound upward (+Y normal). UV: metres across from the centre
// line and metres along it, which is what the path and road surfaces are drawn in.
function ribbon(mesh, pts, heightAt, side, width, lift) {
  const S = samplePolyline(pts, 2);
  if (S.length < 2) return;
  const band = (s, extra) => {
    const nx = s.dz, nz = -s.dx, o = side + extra;
    const x = s.x + nx * o, z = s.z + nz * o;
    return [x, heightAt(x, z) + lift, z];
  };
  let prev = null, along = 0;
  for (const s of S) {
    const a = band(s, -width / 2), c = band(s, width / 2);
    if (prev) {
      const [a0, c0, s0] = prev, a1 = along + Math.hypot(s.x - s0.x, s.z - s0.z);
      const ia = mesh.v(a0[0], a0[1], a0[2], 0, 1, 0, null, -width / 2, along), ib = mesh.v(a[0], a[1], a[2], 0, 1, 0, null, -width / 2, a1);
      const ic = mesh.v(c[0], c[1], c[2], 0, 1, 0, null, width / 2, a1), id = mesh.v(c0[0], c0[1], c0[2], 0, 1, 0, null, width / 2, along);
      mesh.quad(ia, ib, ic, id);
      along = a1;
    }
    prev = [a, c, s];
  }
}

// One side of a road (sign +1 / -1): kerb top, inner/outer kerb risers, and drain channel, all outward-wound.
// Breaks cleanly where the kerb line crosses another road's carriageway (T-junctions).
const KERB_JUNCTION_PAD = 0.05;
function addSide(meshK, meshD, S, heightAt, sign, half, otherRoads) {
  const sideOf = (s, o, lift) => {
    const x = s.x + s.dz * o, z = s.z - s.dx * o;
    return [x, heightAt(x, z) + lift, z];
  };
  let prev = null;
  for (const s of S) {
    const o0 = sign * (half - 0.02), o1 = sign * (half + G.kerbW);
    const kerb = [sideOf(s, o0, G.kerbH), sideOf(s, o1, G.kerbH)];
    const kmx = (kerb[0][0] + kerb[1][0]) * 0.5, kmz = (kerb[0][2] + kerb[1][2]) * 0.5;
    if (otherRoads.some((oR) => distToPolyline(oR.pts, kmx, kmz) < oR.width / 2 + KERB_JUNCTION_PAD)) {
      prev = null;
      continue;
    }
    const foot = [sideOf(s, o0, G.roadLift), sideOf(s, o1, 0)];
    const d0 = sign * (half - G.drainW - 0.08), d1 = sign * (half - 0.08);
    const drain = [sideOf(s, d0, G.roadLift - G.drainDrop), sideOf(s, d1, G.roadLift - G.drainDrop)];
    const outN = [s.dz * sign, 0, -s.dx * sign], inN = [-outN[0], 0, -outN[2]];
    if (prev) {
      meshK.face(prev.kerb[0], kerb[0], kerb[1], prev.kerb[1], UP);
      meshK.face(prev.foot[0], prev.kerb[0], kerb[0], foot[0], inN);
      meshK.face(prev.kerb[1], prev.foot[1], foot[1], kerb[1], outN);
      meshD.face(prev.drain[0], drain[0], drain[1], prev.drain[1], UP);
    }
    prev = { kerb, foot, drain };
  }
}

function addRoadEdges(meshK, meshD, r, heightAt, allRoads) {
  const half = r.width / 2, S = samplePolyline(r.pts, 1.0);
  const others = allRoads.filter((o) => o !== r);
  addSide(meshK, meshD, S, heightAt, 1, half, others);
  addSide(meshK, meshD, S, heightAt, -1, half, others);
}

// Sunken concrete drainage channel (nullah): sloped concrete banks, mossy wet waterline, recessed
// low-flow trough, shallow stream at bottom, north culvert headwall with trash-screen bars, south
// inlet wall, two walkable footbridges, and east-bank concrete access steps.
function addNullah(b, mat, g, N) {
  const conc = new Mesh(), wet = new Mesh(), dark = new Mesh(), water = new Mesh(), metal = new Mesh();
  const mid = (N.x0 + N.x1) / 2, bH = N.bed / 2, sH = N.stream / 2, cop = N.coping;
  const xl0 = N.x0, xl1 = N.x0 + cop, xl2 = mid - bH, xl3 = mid - sH;
  const xr0 = N.x1, xr1 = N.x1 - cop, xr2 = mid + bH, xr3 = mid + sH;
  const bedYAt = (z) => Math.max(0.14, (g.heightAt(xl0, z) + g.heightAt(xr0, z)) / 2 - N.depth);
  const zs = [];
  for (let z = N.z0; z <= N.z1 + 1e-6; z += g.cell) zs.push(Math.min(N.z1, z));

  let cols = 0;
  for (let k = 0; k + 1 < zs.length; k++) {
    const za = zs[k], zb = zs[k + 1];
    const yLa = g.heightAt(xl0, za), yLb = g.heightAt(xl0, zb), yRa = g.heightAt(xr0, za), yRb = g.heightAt(xr0, zb);
    const ba = bedYAt(za), bb = bedYAt(zb), ta = ba - N.trough, tb = bb - N.trough;
    const cLa = yLa + 0.10, cLb = yLb + 0.10, cRa = yRa + 0.10, cRb = yRb + 0.10;
    // Left bank: outer lip, coping top, upper sloped wall, lower wet waterline wall, flat concrete apron
    const splitL = 0.65;
    const xLma = xl1 + (xl2 - xl1) * splitL, yLma = cLa + (ba - cLa) * splitL;
    const xLmb = xl1 + (xl2 - xl1) * splitL, yLmb = cLb + (bb - cLb) * splitL;
    conc.face([xl0, yLa, za], [xl0, cLa, za], [xl0, cLb, zb], [xl0, yLb, zb], [-1, 0, 0]);
    conc.face([xl0, cLa, za], [xl0, cLb, zb], [xl1, cLb, zb], [xl1, cLa, za], UP);
    conc.face([xl1, cLa, za], [xl1, cLb, zb], [xLmb, yLmb, zb], [xLma, yLma, za], [1, 0.7, 0]);
    wet.face([xLma, yLma, za], [xLmb, yLmb, zb], [xl2, bb, zb], [xl2, ba, za], [1, 0.7, 0]);
    wet.face([xl2, ba, za], [xl2, bb, zb], [xl3, bb, zb], [xl3, ba, za], UP);
    // Low-flow central trough + shallow water sheet
    wet.face([xl3, ba, za], [xl3, bb, zb], [xl3, tb, zb], [xl3, ta, za], [1, 0, 0]);
    wet.face([xl3, ta, za], [xl3, tb, zb], [xr3, tb, zb], [xr3, ta, za], UP);
    wet.face([xr3, ta, za], [xr3, tb, zb], [xr3, bb, zb], [xr3, ba, za], [-1, 0, 0]);
    // Shallow stream in the trough, below the concrete apron, not a sheet lying on it.
    const wyA = ta + (za >= N.weir ? N.pool : N.run), wyB = tb + (za >= N.weir ? N.pool : N.run);
    water.face([xl3 + 0.06, wyA, za], [xl3 + 0.06, wyB, zb], [xr3 - 0.06, wyB, zb], [xr3 - 0.06, wyA, za], UP);
    // Right bank: apron, lower wet wall, upper sloped wall, coping top, outer lip
    const xRma = xr1 + (xr2 - xr1) * splitL, yRma = cRa + (ba - cRa) * splitL;
    const xRmb = xr1 + (xr2 - xr1) * splitL, yRmb = cRb + (bb - cRb) * splitL;
    wet.face([xr3, ba, za], [xr3, bb, zb], [xr2, bb, zb], [xr2, ba, za], UP);
    wet.face([xr2, ba, za], [xr2, bb, zb], [xRmb, yRmb, zb], [xRma, yRma, za], [-1, 0.7, 0]);
    conc.face([xRma, yRma, za], [xRmb, yRmb, zb], [xr1, cRb, zb], [xr1, cRa, za], [-1, 0.7, 0]);
    conc.face([xr1, cRa, za], [xr1, cRb, zb], [xr0, cRb, zb], [xr0, cRa, za], UP);
    conc.face([xr0, yRa, za], [xr0, yRb, zb], [xr0, cRb, zb], [xr0, cRa, za], [1, 0, 0]);

    // Walkable concrete bed collider (solid down to G.deep so boxFree(-0.3) is always false)
    const bedTop = Math.max(0.12, Math.floor(((ba + bb) / 2) / G.quant) * G.quant);
    const bed = b.collider(xl0-G.overlap,G.deep,za-G.overlap,xr0+G.overlap,bedTop,zb+G.overlap,{ surface:'concrete' });
    bed.parts = [{ ...bed, maxX:xl3 }, { ...bed, minX:xl3, maxX:xr3, minZ:za, maxZ:zb, maxY:Math.min(ta,tb) }, { ...bed, minX:xr3 }];
    cols++;
  }

  // North culvert headwall (z = z0, replaces the old dark cylinder blob) with recessed portal + trash grille
  const yN = Math.max(g.heightAt(xl0, N.z0), g.heightAt(xr0, N.z0)), bN = bedYAt(N.z0);
  const hwTop = yN + 0.28, hwZ0 = N.z0 - 0.15, hwZ1 = N.z0 + 0.35;
  conc.box(xl0, bN - 0.2, hwZ0, xr0, hwTop, hwZ1);
  conc.box(xl0 - 0.1, hwTop, hwZ0 - 0.06, xr0 + 0.1, hwTop + 0.09, hwZ1 + 0.06);
  const pW = 1.15, pH = Math.min(0.76, hwTop - bN - 0.22);
  dark.face([mid - pW, bN - 0.08, hwZ1 + 0.02], [mid + pW, bN - 0.08, hwZ1 + 0.02], [mid + pW, bN + pH, hwZ1 + 0.02], [mid - pW, bN + pH, hwZ1 + 0.02], [0, 0, 1]);
  for (let i = -3; i <= 3; i++) {
    const gx = mid + i * 0.32;
    metal.box(gx - 0.02, bN - 0.06, hwZ1 + 0.02, gx + 0.02, bN + pH, hwZ1 + 0.06);
  }
  metal.box(mid - pW, bN + pH * 0.52, hwZ1 + 0.02, mid + pW, bN + pH * 0.52 + 0.04, hwZ1 + 0.06);
  b.collider(xl0, bN - 0.2, hwZ0, xr0, hwTop + 0.09, hwZ1, { surface: 'concrete' });
  cols++;

  // South inlet headwall (z = z1) closing cleanly against the southern perimeter
  const yS = Math.max(g.heightAt(xl0, N.z1), g.heightAt(xr0, N.z1)), bS = bedYAt(N.z1);
  conc.box(xl0, bS - 0.2, N.z1 - 0.35, xr0, yS + 0.24, N.z1 + 0.15);
  dark.face([mid - pW, bS - 0.08, N.z1 - 0.37], [mid + pW, bS - 0.08, N.z1 - 0.37], [mid + pW, bS + 0.72, N.z1 - 0.37], [mid - pW, bS + 0.72, N.z1 - 0.37], [0, 0, -1]);
  b.collider(xl0, bS - 0.2, N.z1 - 0.35, xr0, yS + 0.24, N.z1 + 0.15, { surface: 'concrete' });
  cols++;

  // Two walkable village footbridges + connecting bank aprons
  const halfB = N.bridgeW / 2;
  for (const bz of N.bridges) {
    const yL = g.heightAt(xl0 - 0.5, bz), yR = g.heightAt(xr0 + 0.5, bz), yDeck = Math.max(yL, yR) + 0.05;
    const bx0 = xl0 - 0.7, bx1 = xr0 + 0.7, bz0 = bz - halfB, bz1 = bz + halfB;
    conc.box(bx0, yDeck - 0.22, bz0, bx1, yDeck, bz1);
    // Low side kerbs on north and south edges of deck
    conc.box(bx0, yDeck, bz0, bx1, yDeck + 0.14, bz0 + 0.16);
    conc.box(bx0, yDeck, bz1 - 0.16, bx1, yDeck + 0.14, bz1);
    // Short concrete bridge piers down to the concrete invert
    const yBed = bedYAt(bz);
    wet.box(xl2 - 0.35, yBed - 0.1, bz0 + 0.25, xl2 + 0.15, yDeck - 0.22, bz1 - 0.25);
    wet.box(xr2 - 0.15, yBed - 0.1, bz0 + 0.25, xr2 + 0.35, yDeck - 0.22, bz1 - 0.25);
    // Concrete path aprons leading east and west onto the bridge
    for (const [ax0, ax1] of [[bx0 - 3.0, bx0], [bx1, bx1 + 3.0]]) {
      const ya = g.heightAt(ax0, bz) + 0.04, yb = g.heightAt(ax1, bz) + 0.04;
      conc.face([ax0, ya, bz0 + 0.15], [ax0, ya, bz1 - 0.15], [ax1, yb, bz1 - 0.15], [ax1, yb, bz0 + 0.15], UP);
    }
    b.collider(bx0 - 0.1, yDeck - 0.22, bz0, bx1 + 0.1, yDeck, bz1, { surface: 'concrete' });
    cols++;
  }

  // East-bank concrete maintenance access steps (so anyone inside the nullah walks straight out)
  if (N.stairZ) {
    const [sz0, sz1] = N.stairZ, zm = (sz0 + sz1) / 2;
    const yTop = g.heightAt(xr0 + 0.3, zm), yBed = bedYAt(zm), nSteps = 4;
    const spanX = xr0 - xr2, stepW = spanX / nSteps, stepH = (yTop - yBed) / nSteps;
    const stair = stairFlight(xr2, zm, yBed, 1, 0, sz1-sz0, nSteps, stepW, stepH);
    for (let s = 0; s < nSteps; s++) {
      const sx0 = xr2 + s * stepW, sx1 = sx0 + stepW + 0.06, sy = yBed + (s + 1) * stepH;
      conc.box(sx0, yBed - 0.1, sz0, sx1, sy, sz1);
      b.collider(sx0, G.deep, sz0, sx1, sy, sz1, { surface: 'concrete', stair });
      cols++;
    }
  }

  const stream = mat.water(N.weir);
  stream.userData.waterDepth = z => z >= N.weir ? N.pool : N.run;
  for (const [mesh, m] of [[conc, mat.wall], [wet, mat.wetWall], [dark, mat.darkConc], [water, stream], [metal, mat.galv]]) {
    if (!mesh.empty) b.add(m, mesh.geo());
  }
  return cols;
}

// L: the layout of src/namwai_layout.js. Adds the ground and nullah to WorldBuilder b. -> { colliders }
export function buildGroundMesh(b, M, L) {
  const g = L.ground, N = L.nullah, mat = groundMaterials(M);
  addField(b, mat.earth, g, N);
  let colliders = addBoxes(b, g, N);
  const road = new Mesh(), lanes = new Map(), kerb = new Mesh(), drain = new Mesh();
  const allRoads = L.routes.filter((r) => r.kind === KIND.road);
  for (const r of L.routes) {
    const isRoad = r.kind === KIND.road, inset = isRoad ? G.drainW + 0.12 : 0;
    if (!isRoad && !lanes.has(r.width)) lanes.set(r.width, new Mesh());
    ribbon(isRoad ? road : lanes.get(r.width), r.pts, g.heightAt, 0, Math.max(0.6, r.width - inset * 2), G.roadLift);
    if (isRoad) addRoadEdges(kerb, drain, r, g.heightAt, allRoads);
  }
  for (const [mesh, m] of [[road, mat.road], [kerb, mat.kerb], [drain, mat.drain], ...[...lanes].map(([w, mesh]) => [mesh, mat.lanes(w)])]) {
    if (!mesh.empty) b.add(m, mesh.geo());
  }
  if (N) colliders += addNullah(b, mat, g, N);
  return { colliders };
}
