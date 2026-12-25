// The seaside carousel of Headland Park (round 4 props pass), drawn as a fairground roundabout is built: a panelled
// centre drum under a cornice, a striped canvas top with a pale lining and a ring of shaped rounding boards with
// lamps, sweeps out to the rim, brass poles with collars, and ten little boats with a hull that has a bow, a stern,
// a gunwale and a thwart (no animals, no ride of a real park). Collision is what it was: the deck box and the
// column box. The fine pieces (panels, lamps, collars, rope) go to the park's detail writer and are desktop only.
import * as THREE from 'three';
import { cylGeo, boxGeo, rodGeo, place } from './geo.js';
import { opPaint } from './oceanpark_look.js';
import { OP_PAINT } from './oceanpark_config.js';
import { parkDetail } from './oceanpark_detail.js';

export const CAROUSEL = Object.freeze({
  wedges: 20,                       // canvas panels of the top, and rounding boards under its rim
  over: 0.65,                       // the top's overhang beyond the deck (m)
  board: { h: 0.62, dip: 0.2, lean: 0.07 },   // rounding board: height at its ends, extra at the middle, lean out
  boat: { l: 1.5, w: 0.66, h: 0.52, stations: 9, ribs: 7 },
  pole: 0.028, poleAt: 0.74,        // pole radius (m); pole circle as a share of the deck radius
  drum: { r: 0.95, panels: 10 },
});

const geo = (pos, idx, uv) => {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
};

// One boat, bow towards +z, keel line on y = 0 at its deepest. -> { hull, trim }: the painted shell (outside and
// inside) and the pale gunwale, thwart and stem post.
export function boatGeo(o = CAROUSEL.boat) {
  const { l, w, h, stations: N, ribs: M } = o, pos = [], idx = [], uv = [], tp = [], ti = [], tu = [];
  const half = (s) => (w / 2) * (0.8 + 0.2 * Math.sin(Math.min(1, s * 2.4) * Math.PI / 2)) * Math.pow(Math.max(0, 1 - Math.pow(s, 2.6)), 0.7);
  const top = (s) => h * (0.78 + 0.3 * s * s + 0.05 * (1 - s) * (1 - s));
  const keel = (s) => h * 0.45 * s * s * s;
  const ring = (s, inset) => {
    const out = [], hw = half(s) * (1 - inset), t = top(s) - inset * 0.02, k = keel(s) + inset * h * 0.5;
    for (let j = 0; j < M; j++) {
      const a = (j / (M - 1)) * Math.PI;
      out.push([hw * Math.cos(a), t - (t - k) * Math.pow(Math.sin(a), 0.75), -l / 2 + s * l]);
    }
    return out;
  };
  const shell = (inset, flip) => {
    const base = pos.length / 3;
    for (let i = 0; i < N; i++) for (const p of ring(i / (N - 1), inset)) { pos.push(...p); uv.push(p[2] + p[0] * 0.3, p[1]); }
    for (let i = 0; i + 1 < N; i++) for (let j = 0; j + 1 < M; j++) {
      const a = base + i * M + j, b = a + 1, c = a + M, d = c + 1;
      if (flip) idx.push(a, b, c, b, d, c); else idx.push(a, c, b, b, c, d);
    }
    return base;
  };
  const outer = shell(0, false), inner = shell(0.14, true);
  // transom: the stern closed between the two shells' first rings
  for (let j = 0; j + 1 < M; j++) idx.push(outer + j, outer + j + 1, inner + j, outer + j + 1, inner + j + 1, inner + j);
  // gunwale: a cap rail joining the shells' top edges on both sides, a little proud
  for (const j of [0, M - 1]) {
    const base = tp.length / 3, sgn = j ? -1 : 1;
    for (let i = 0; i < N; i++) {
      const s = i / (N - 1), a = ring(s, 0)[j], b = ring(s, 0.14)[j];
      tp.push(a[0] + sgn * 0.012, a[1] + 0.02, a[2], b[0] - sgn * 0.006, b[1] + 0.035, b[2], a[0] + sgn * 0.012, a[1] - 0.035, a[2]);
      tu.push(a[2], 0, a[2], 0.04, a[2], -0.04);
    }
    for (let i = 0; i + 1 < N; i++) {
      const a = base + i * 3, b = a + 3;
      if (j) ti.push(a, a + 1, b, a + 1, b + 1, b, a, b, a + 2, a + 2, b, b + 2); else ti.push(a, b, a + 1, a + 1, b, b + 1, a, a + 2, b, a + 2, b + 2, b);
    }
  }
  const hull = geo(pos, idx, uv), rail = geo(tp, ti, tu);
  const thwart = place(boxGeo(half(0.3) * 1.7, 0.04, 0.24, 0.008), 0, top(0.3) - 0.2, -l / 2 + 0.3 * l);
  const back = place(boxGeo(half(0.08) * 1.6, 0.26, 0.035, 0.008), 0, top(0.08) - 0.04, -l / 2 + 0.1 * l, 0, -0.18);
  const stem = place(cylGeo(0.022, 0.03, 0.26, 6), 0, top(1) + 0.08, l / 2 - 0.02);
  return { hull, trim: [rail, thwart, back, stem] };
}

// A rounding board: an upright panel `w` wide hung from y = 0, deeper at the middle (a shaped lower edge).
function boardGeo(w, B) {
  const xs = [-0.5, -0.36, -0.18, 0, 0.18, 0.36, 0.5], pos = [], uv = [], idx = [];
  for (const k of xs) {
    const drop = B.h + B.dip * Math.cos(k * Math.PI) * Math.cos(k * Math.PI);
    for (const z of [0.02, -0.02]) { pos.push(k * w, 0, z, k * w, -drop, z); uv.push(k * w, 0, k * w, -drop); }
  }
  for (let i = 0; i + 1 < xs.length; i++) {
    const a = i * 4, b = a + 4;
    idx.push(a, a + 1, b, a + 1, b + 1, b, a + 2, b + 2, a + 3, a + 3, b + 2, b + 3, a + 1, a + 3, b + 1, a + 3, b + 3, b + 1);
  }
  return geo(pos, idx, uv);
}

// The canvas top: `n` panels in two colours from the eave up to the peak, with a pale lining seen from below.
function canvasTop(b, mats, lining, x, y, z, r, h, n) {
  for (let k = 0; k < mats.length; k++) {
    const pos = [], uv = [], idx = [];
    for (let i = k; i < n; i += mats.length) {
      const a0 = (i / n) * Math.PI * 2, a1 = ((i + 1) / n) * Math.PI * 2, base = pos.length / 3;
      pos.push(x, y + h, z, x + Math.cos(a1) * r, y, z + Math.sin(a1) * r, x + Math.cos(a0) * r, y, z + Math.sin(a0) * r);
      uv.push(0, 1, 0.5, 0, -0.5, 0);
      idx.push(base, base + 1, base + 2);
    }
    b.add(mats[k], geo(pos, idx, uv));
  }
  const pos = [x, y + h - 0.12, z], uv = [0, 0], idx = [];
  for (let i = 0; i <= n; i++) { const a = (i / n) * Math.PI * 2; pos.push(x + Math.cos(a) * r, y - 0.03, z + Math.sin(a) * r); uv.push(Math.cos(a) * r, Math.sin(a) * r); }
  for (let i = 1; i <= n; i++) idx.push(0, i, i + 1);
  b.add(lining, geo(pos, idx, uv));
}

// C: OP_RIDES.carousel; y: the ground under it. Draws everything but the deck and the column, which the caller
// builds with their colliders.
export function carouselBody(b, M, P, C, y) {
  const K = CAROUSEL, D = parkDetail(b);
  const red = opPaint(M, OP_PAINT.ride, 0), blue = opPaint(M, OP_PAINT.ride, 1), gold = opPaint(M, OP_PAINT.ride, 2);
  const teal = opPaint(M, OP_PAINT.ride, 3), cream = opPaint(M, OP_PAINT.ride, 4);
  const colY = y + C.deckH, colH = C.h - C.deckH, eave = y + C.h, R = C.r + K.over;
  // deck: a painted skirt round the edge and a brass nosing
  b.add(red, place(cylGeo(C.r + 0.1, C.r + 0.1, C.deckH - 0.1, 32, true), C.x, y + C.deckH / 2 + 0.03, C.z));
  b.add(P.brass, place(cylGeo(C.r + 0.12, C.r + 0.12, 0.035, 32, true), C.x, colY + 0.035, C.z));
  // centre drum: plinth, cornice and crown; framed panels between pilasters
  b.add(gold, place(cylGeo(K.drum.r + 0.16, K.drum.r + 0.22, 0.3, 20), C.x, colY + 0.15, C.z));
  b.add(gold, place(cylGeo(K.drum.r + 0.3, K.drum.r + 0.1, 0.24, 20), C.x, eave - 0.52, C.z));
  b.add(red, place(cylGeo(K.drum.r + 0.34, K.drum.r + 0.34, 0.08, 20), C.x, eave - 0.36, C.z));
  for (let i = 0; i < K.drum.panels; i++) {
    const a = ((i + 0.5) / K.drum.panels) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), pw = (2 * Math.PI * K.drum.r) / K.drum.panels;
    const r1 = K.drum.r + 0.012, ph = colH - 1.5, py = colY + 0.5 + ph / 2;
    D.box(i % 2 ? blue : red, C.x + c * r1, py, C.z + s * r1, 0.02, ph, pw * 0.6, -a);
    for (const e of [-1, 1]) D.box(gold, C.x + c * (r1 + 0.012), py + e * (ph / 2 + 0.02), C.z + s * (r1 + 0.012), 0.022, 0.04, pw * 0.66, -a);
    D.box(P.brass, C.x + c * (r1 + 0.014), py + ph * 0.12, C.z + s * (r1 + 0.014), 0.012, ph * 0.42, pw * 0.3, -a); // a mirror
    const b0 = (i / K.drum.panels) * Math.PI * 2;
    D.box(gold, C.x + Math.cos(b0) * (K.drum.r + 0.03), colY + colH / 2 - 0.1, C.z + Math.sin(b0) * (K.drum.r + 0.03), 0.07, colH - 0.9, 0.09, -b0);
  }
  // canvas top, peak cap and finial
  canvasTop(b, [red, cream], cream, C.x, eave, C.z, R, C.roofH, K.wedges);
  b.add(gold, place(cylGeo(0.12, 0.5, 0.34, 12), C.x, eave + C.roofH - 0.08, C.z));
  b.add(P.brass, place(cylGeo(0.035, 0.07, 1.1, 8), C.x, eave + C.roofH + 0.6, C.z));
  b.add(P.brass, place(new THREE.SphereGeometry(0.13, 10, 8), C.x, eave + C.roofH + 1.18, C.z));
  // rounding boards under the rim, alternately cream and gold with a red cartouche and a row of lamps
  const bw = 2 * R * Math.sin(Math.PI / K.wedges);
  for (let i = 0; i < K.wedges; i++) {
    const a = ((i + 0.5) / K.wedges) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), rr = R * Math.cos(Math.PI / K.wedges) + 0.02;
    const g = boardGeo(bw + 0.03, K.board);
    g.rotateX(-K.board.lean); g.rotateY(Math.PI / 2 - a); g.translate(C.x + c * rr, eave + 0.02, C.z + s * rr);
    b.add(i % 2 ? gold : cream, g);
    const ox = rr + 0.035 + K.board.lean * 0.4;
    D.box(i % 2 ? red : blue, C.x + c * ox, eave - 0.36, C.z + s * ox, 0.02, 0.34, bw * 0.46, -a);
    for (const k of [-0.36, -0.18, 0, 0.18, 0.36]) {
      const drop = K.board.h + K.board.dip * Math.cos(k * Math.PI) * Math.cos(k * Math.PI) - 0.07, lx = ox + 0.02 + drop * K.board.lean;
      D.box(cream, C.x + c * lx - s * k * bw, eave - drop, C.z + s * lx + c * k * bw, 0.05, 0.05, 0.05, -a);
    }
  }
  // sweeps from the drum to the rim and the ring that carries the pole heads
  const pr = C.r * K.poleAt;
  for (let i = 0; i < C.poles; i++) {
    const a = (i / C.poles) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
    b.add(P.galv, rodGeo(C.x + c * 1.1, eave - 0.5, C.z + s * 1.1, C.x + c * (R - 0.1), eave - 0.12, C.z + s * (R - 0.1), 0.04, 5));
  }
  // poles and boats
  const paints = [blue, red, gold, teal], boat = K.boat;
  for (let i = 0; i < C.poles; i++) {
    const a = (i / C.poles) * Math.PI * 2, px = C.x + Math.cos(a) * pr, pz = C.z + Math.sin(a) * pr;
    b.add(P.brass, place(cylGeo(K.pole, K.pole, colH - 0.45, 8), px, colY + (colH - 0.45) / 2, pz));
    D.add(P.brass, place(cylGeo(0.05, 0.065, 0.07, 8), px, colY + 0.035, pz));
    D.add(P.brass, place(cylGeo(0.055, 0.045, 0.1, 8), px, eave - 0.5, pz));
    const sy = colY + 0.42 + (i % 2) * 0.4, parts = boatGeo(boat);
    b.add(paints[i % paints.length], place(parts.hull, px, sy, pz, -a));
    for (const g of parts.trim) b.add(cream, place(g, px, sy, pz, -a));
    D.add(P.brass, place(cylGeo(0.045, 0.045, 0.05, 8), px, sy + boat.h * 0.8, pz));
  }
  // a rope between the stanchions round the deck (the two gaps stay open)
  for (let i = 0; i < 16; i++) {
    if (i === 0 || i === 15 || i === 7 || i === 8) continue;
    const a0 = (i / 16) * Math.PI * 2, a1 = ((i + 1) / 16) * Math.PI * 2, rr = C.r + 0.32;
    D.add(red, rodGeo(C.x + Math.cos(a0) * rr, y + 0.98, C.z + Math.sin(a0) * rr, C.x + Math.cos(a1) * rr, y + 0.98, C.z + Math.sin(a1) * rr, 0.016, 4));
  }
}
