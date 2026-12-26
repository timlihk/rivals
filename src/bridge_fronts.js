// Iron Bridge, the modelled office fronts of the desktop tiers (src/bridge_tier.js). The plain block is one box
// with a drawn window grid; here the glass really sits back behind what stands in front of it:
//   punched fronts   wall piers between the windows and spandrel bands between the floors, sills, air conditioners
//                    under some windows, balconies on the blocks of flats
//   ribbon fronts    projecting spandrel bands, a pilaster every fourth bay
//   curtain walls    mullion fins and transoms standing proud of the glass
//   ground floor     shopfronts 0.9 m back behind columns under a fascia, awnings over some, a canopy at the door
//   roof             a louvred plant screen and a row of condensers
// Every piece is written straight into one geometry (a block has about a thousand boxes) and drawn with the
// facade's own material, the piece's kind carried in its UV (src/bridge_facade.js MODE), so all the blocks stay
// one draw call. The glass boxes are a second batch that casts the blocks' shadows; the pieces cast none.
// Visual only: no colliders, nothing a player can reach.
import * as THREE from 'three';
import { boxGeo, place } from './geo.js';
import { FACADE, MODE } from './bridge_facade.js';

export const FRONTS = Object.freeze({
  shopDeep: 0.9, fascia: 0.9, column: 0.5, tenant: 3,      // shopfront set-back, fascia height, column width (m), bays per shop
  sill: [0.08, 0.12], pilaster: 0.12, fin: [0.07, 0.16], transom: [0.07, 0.05], // sill: height, projection; fin and transom: width, projection
  balcony: { reach: 1.1, slab: 0.14, wall: 1.0, t: 0.08, every: 4, span: 2, gap: 0.12 }, // one balcony of `span` bays every `every` bays
  ac: { w: 0.8, h: 0.55, d: 0.42, drop: 0.12 },
  awning: { share: 0.55, reach: 1.3, top: 3.45, drop: 0.7, valance: 0.22, inset: 0.25 },
  canopy: { reach: 1.8, y: 3.5, t: 0.16 },
  screen: { h: 1.6, t: 0.1, size: [5, 4.2] }, condenser: [1.1, 0.9, 0.8],
});

const hash = (a, b, c) => { const s = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453; return s - Math.floor(s); };
const FACES = Object.freeze([{ axis: 0, s: 1 }, { axis: 0, s: -1 }, { axis: 2, s: 1 }, { axis: 2, s: -1 }]); // outward normal: axis and sign
const NORMALS = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
// corners of each box face, as picks of (min, max) per axis, wound to face outward
const QUADS = [
  [[1, 0, 1], [1, 0, 0], [1, 1, 0], [1, 1, 1]], [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]],
  [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]], [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]],
  [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]], [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]],
];

// Collects axis-aligned boxes and loose quads of one block. u: metres along the face the piece belongs to (from
// the block's centre) plus the block's seed offset; v: height plus the piece's mode offset.
export class Pieces {
  constructor() { this.pos = []; this.nor = []; this.uv = []; this.idx = []; }
  vert(p, n, u, v) { this.pos.push(p[0], p[1], p[2]); this.nor.push(n[0], n[1], n[2]); this.uv.push(u, v); }
  // lo, hi: the box's corners (world); along: the axis u is measured on (0 = x, 2 = z); centre: the block's centre on it
  box(lo, hi, along, centre, offset, mode) {
    const c = [lo, hi], vo = mode * FACADE.modeSpan;
    for (let f = 0; f < 6; f++) {
      const i = this.pos.length / 3;
      for (const k of QUADS[f]) {
        const p = [c[k[0]][0], c[k[1]][1], c[k[2]][2]];
        this.vert(p, NORMALS[f], offset + p[along] - centre, p[1] + vo);
      }
      this.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
    }
  }
  // a loose quad a-b-c-d seen from both sides (an awning's cloth)
  quad(P, along, centre, offset, mode) {
    const vo = mode * FACADE.modeSpan, e1 = [0, 1, 2].map((k) => P[1][k] - P[0][k]), e2 = [0, 1, 2].map((k) => P[3][k] - P[0][k]);
    const n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]], l = Math.hypot(...n) || 1;
    for (const side of [1, -1]) {
      const i = this.pos.length / 3;
      for (const p of P) this.vert(p, n.map((v) => side * v / l), offset + p[along] - centre, p[1] + vo);
      if (side > 0) this.idx.push(i, i + 1, i + 2, i, i + 2, i + 3); else this.idx.push(i, i + 2, i + 1, i, i + 3, i + 2);
    }
  }
  get boxes() { return this.pos.length / 72; }
  geo() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setIndex(this.idx);
    return g;
  }
}

// One face of a volume: slab(u0, u1, y0, y1, d0, d1, mode) is a box from u0 to u1 along the face, d0 to d1 out of
// its plane (negative: behind it).
function faceOf(out, face, cx, cz, w, d, offset) {
  const along = face.axis === 0 ? 2 : 0, len = face.axis === 0 ? d : w, centre = along === 0 ? cx : cz;
  const plane = (face.axis === 0 ? cx : cz) + face.s * (face.axis === 0 ? w : d) / 2;
  const at = (u, y, dd) => { const p = [0, y, 0]; p[along] = centre + u; p[face.axis] = plane + face.s * dd; return p; };
  return {
    len, face, at, along, centre,
    slab(u0, u1, y0, y1, d0, d1, mode) {
      if (u1 - u0 < 1e-3 || y1 - y0 < 1e-3) return;
      const a = at(u0, y0, d0), c = at(u1, y1, d1);
      out.box([Math.min(a[0], c[0]), y0, Math.min(a[2], c[2])], [Math.max(a[0], c[0]), y1, Math.max(a[2], c[2])], along, centre, offset, mode);
    },
    quad(P, mode) { out.quad(P, along, centre, offset, mode); },
  };
}

// The floors of a volume between y0 and y1 (y0 at or above the ground floor's ceiling), on one face.
function upperFloors(f, T, y0, y1, bay, k) {
  const F = FACADE, R = FRONTS, h = f.len / 2, n = Math.round(f.len / bay), deep = T.deep;
  const lines = [];
  for (let yf = F.base; yf < y1 + 0.01; yf += F.floor) if (yf >= y0 - 0.01) lines.push(yf);
  const top = (yf) => Math.min(y1, yf + T.sill), under = (yf) => Math.max(y0, yf - (F.floor - T.head));
  if (T.kind === 2) {
    for (let i = 0; i <= n; i++) { const u = -h + i * bay; f.slab(Math.max(-h, u - R.fin[0] / 2), Math.min(h, u + R.fin[0] / 2), y0, y1, -deep, R.fin[1], MODE.metal); }
    for (const yf of lines) for (const y of [top(yf), under(yf)]) if (y > y0 + 0.1 && y < y1 - 0.1) f.slab(-h, h, y - R.transom[0] / 2, y + R.transom[0] / 2, -deep, R.transom[1], MODE.metal);
    return;
  }
  const proud = T.kind === 1 ? 0.06 : 0;
  for (const yf of lines) {
    f.slab(-h, h, under(yf), top(yf), -deep, proud, MODE.wall);                                       // spandrel band
    if (top(yf) < y1 - 0.2) f.slab(-h, h, top(yf) - R.sill[0], top(yf), proud, proud + R.sill[1], MODE.concrete); // sill
  }
  if (y1 - lines.at(-1) > T.head) f.slab(-h, h, lines.at(-1) + T.head, y1, -deep, proud, MODE.wall);
  if (T.kind === 1) {
    for (let i = -n / 2; i < n / 2; i++) if (((i % 4) + 4) % 4 === 0) f.slab(i * bay, (i + 1) * bay, y0, y1, -deep, R.pilaster, MODE.wall);
    for (const s of [-1, 1]) f.slab(s > 0 ? h - 0.3 : -h, s > 0 ? h : -h + 0.3, y0, y1, -deep, R.pilaster, MODE.wall);
    return;
  }
  const mx = T.mullion * bay;
  for (let i = 0; i <= n; i++) { const u = -h + i * bay; f.slab(Math.max(-h, u - mx), Math.min(h, u + mx), y0, y1, -deep, 0, MODE.wall); } // piers
  // balconies in stacks, air conditioners under the other windows
  const B = R.balcony, A = R.ac;
  for (const yf of lines) {
    if (yf + T.head > y1 || yf < F.base + F.floor - 0.01) continue; // not on the top band, not over the shops
    for (let i = 0; i < n; i++) {
      const u0 = -h + i * bay, stack = T.balcony && i % B.every < B.span && i - (i % B.every) + B.span <= n;
      if (stack) {
        if (i % B.every) continue;
        const a = u0 + B.gap, c = u0 + B.span * bay - B.gap;
        f.slab(a, c, yf - B.slab, yf, 0, B.reach, MODE.concrete);
        f.slab(a, c, yf, yf + B.wall, B.reach - B.t, B.reach, MODE.concrete);
        for (const [s0, s1] of [[a, a + B.t], [c - B.t, c]]) f.slab(s0, s1, yf, yf + B.wall, 0, B.reach - B.t, MODE.concrete);
      } else if (hash(i + k * 7, yf, f.face.axis + f.face.s) < T.ac) {
        const m = u0 + bay / 2, y = yf + T.sill - A.drop;
        f.slab(m - A.w / 2, m + A.w / 2, y - A.h, y, 0, A.d, MODE.plant);
      }
    }
  }
}

// The ground floor of a volume on one face: columns and a fascia in front of the set-back shopfront, awnings.
function groundFloor(f, bay, k, door) {
  const F = FACADE, R = FRONTS, h = f.len / 2, shop = F.base - R.fascia, A = R.awning;
  f.slab(-h, h, shop, F.base, -R.shopDeep, 0, MODE.wall);
  // shops between columns on the tenant lines of the drawn fascia (every `tenant` bays from the block's centre)
  const step = R.tenant * bay, j0 = Math.ceil(-h / step - 1e-6), j1 = Math.floor(h / step + 1e-6), edges = [-h];
  for (let j = j0; j <= j1; j++) {
    const u = j * step;
    f.slab(Math.max(-h, u - R.column / 2), Math.min(h, u + R.column / 2), 0, shop, -R.shopDeep, 0, MODE.wall);
    if (u > -h + 1e-3 && u < h - 1e-3) edges.push(u);
  }
  edges.push(h);
  for (const s of [-1, 1]) f.slab(s > 0 ? h - R.column / 2 : -h, s > 0 ? h : -h + R.column / 2, 0, shop, -R.shopDeep, 0, MODE.wall);
  const mid = Math.floor((edges.length - 1) / 2);
  for (let j = 0; j < edges.length - 1; j++) {
    const a = edges[j] + A.inset, c = edges[j + 1] - A.inset;
    if (door && j === mid) { f.slab(a, c, R.canopy.y, R.canopy.y + R.canopy.t, 0, R.canopy.reach, MODE.concrete); continue; }
    if (hash(j + k * 3, f.face.axis, f.face.s) > A.share || c - a < 1.5) continue;
    const y1 = A.top - A.drop;
    f.quad([f.at(a, y1, A.reach), f.at(c, y1, A.reach), f.at(c, A.top, 0), f.at(a, A.top, 0)], MODE.awning);
    f.quad([f.at(a, y1 - A.valance, A.reach), f.at(c, y1 - A.valance, A.reach), f.at(c, y1, A.reach), f.at(a, y1, A.reach)], MODE.awning);
  }
}

// What stands on a roof: a louvred screen round the plant and a row of condensers.
function roofPlant(out, cx, cz, w, d, y, offset, k) {
  const R = FRONTS, S = R.screen, sw = Math.min(S.size[0], w * 0.45), sd = Math.min(S.size[1], d * 0.36), ox = cx - w * 0.05, oz = cz + d * 0.3, side = k % 2 ? -1 : 1;
  const box = (x0, x1, y0, y1, z0, z1, mode) => out.box([x0, y0, z0], [x1, y1, z1], 0, cx, offset, mode);
  for (const s of [-1, 1]) { // round the lift overrun of src/bridge_skyline.js
    box(ox - sw / 2, ox + sw / 2, y, y + S.h, oz + s * sd / 2 - S.t / 2, oz + s * sd / 2 + S.t / 2, MODE.plant);
    box(ox + s * sw / 2 - S.t / 2, ox + s * sw / 2 + S.t / 2, y, y + S.h, oz - sd / 2, oz + sd / 2, MODE.plant);
  }
  const [cw, ch, cd] = R.condenser, n = Math.max(2, Math.floor(w * 0.3 / (cw + 0.4)));
  for (let i = 0; i < n; i++) { // on the side the water tank does not stand on
    const x = cx + side * w * 0.26 + (i - (n - 1) / 2) * (cw + 0.4), z = cz - d * 0.3;
    box(x - cw / 2, x + cw / 2, y + 0.15, y + 0.15 + ch, z - cd / 2, z + cd / 2, MODE.plant);
  }
}

// One volume of a block (its body, podium or crown): the glass box and the pieces on its four faces.
// ground: the volume stands on the ground and has shopfronts. -> the glass boxes (geometries, for the shadow batch)
function volume(out, frame, cx, cz, w, d, y0, y1, ground, k) {
  const F = FACADE, T = frame.traits, offset = frame.seed * F.seedSpan, glass = [];
  const glassBox = (inset, a, c) => place(boxGeo(w - 2 * inset, c - a, d - 2 * inset, 0, offset, (a + c) / 2, offset), cx, (a + c) / 2, cz);
  const from = ground ? F.base : y0;
  if (ground) glass.push(glassBox(FRONTS.shopDeep, 0, F.base));
  glass.push(glassBox(T.deep, from, y1));
  for (const face of FACES) {
    const f = faceOf(out, face, cx, cz, w, d, offset);
    upperFloors(f, T, from, y1, frame.bay, k);
    if (ground) groundFloor(f, frame.bay, k, face.axis === 2 && face.s === -Math.sign(cz));
  }
  // corner posts close the gap the set-back glass leaves at each corner
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const x = cx + sx * w / 2, z = cz + sz * d / 2, t = Math.max(T.deep, 0.3), g = ground ? FRONTS.shopDeep : t;
    if (ground) out.box([Math.min(x, x - sx * g), 0, Math.min(z, z - sz * g)], [Math.max(x, x - sx * g), F.base, Math.max(z, z - sz * g)], 0, cx, offset, MODE.wall);
    out.box([Math.min(x, x - sx * t), from, Math.min(z, z - sz * t)], [Math.max(x, x - sx * t), y1, Math.max(z, z - sz * t)], 0, cx, offset, MODE.wall);
  }
  return glass;
}

// A whole block for the desktop tiers. frame: officeFrame(); crown: [w, d, floors] of a set-back top or null;
// podium: [w, d, height] of a wider base or null. -> { glass: [geometry], pieces: geometry, boxes, roof: [y, w, d] }
export function modelledBlock(frame, x, z, { crown = null, podium = null } = {}, k = 0) {
  const F = FACADE, out = new Pieces(), offset = frame.seed * F.seedSpan, glass = [];
  let roof = [frame.bodyH, frame.bw, frame.bd];
  if (podium) {
    glass.push(...volume(out, frame, x, z, podium[0], podium[1], 0, podium[2], true, k));
    glass.push(...volume(out, frame, x, z, frame.bw, frame.bd, podium[2], frame.bodyH, false, k + 1));
  } else glass.push(...volume(out, frame, x, z, frame.bw, frame.bd, 0, frame.bodyH, true, k));
  if (crown) {
    const top = frame.bodyH + crown[2] * F.floor;
    glass.push(...volume(out, frame, x, z, crown[0], crown[1], frame.bodyH, top, false, k + 2));
    out.box([x - crown[0] / 2 - 0.1, top, z - crown[1] / 2 - 0.1], [x + crown[0] / 2 + 0.1, top + 0.8, z + crown[1] / 2 + 0.1], 0, x, offset, MODE.concrete);
    roof = [top, crown[0], crown[1]];
  }
  roofPlant(out, x, z, roof[1], roof[2], roof[0], offset, k);
  return { glass, pieces: out.geo(), boxes: out.boxes, roof };
}
