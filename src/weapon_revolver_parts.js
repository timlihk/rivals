// Revolver sub-assemblies: the fluted six-shot cylinder (machined outer surface with stop notches,
// chamfered front, loaded chambers, cartridge rims and primers at the rear, ejector star and rod; it turns
// about its own axis = the group origin) and the wood target grip (oval loft with palm swell, finger
// grooves, checkered side panels, grip screw and escutcheon).
import * as THREE from 'three';
import { add, compact, finish, lathe, rbox, section } from './weapon_geo.js';
import { FIN, hd, R } from './weapon_kit.js';
import { cylRadius, cylStations, lerpTable, ovalPoint } from './weapon_side_math.js';
import { circlePath, faceGeo, gridGeo, screw } from './weapon_side_parts.js';

export const CYL = {
  R: 0.0215, len: 0.042, n: 6, chamber: 0.0135, bore: 0.0049, fluteW: 0.0066, fluteD: 0.0031, fluteZ: [-0.0085, 0.0045],
  chamfer: 0.0024, rearChamfer: 0.0006, notch: { z: [0.0095, 0.0152], w: 0.068, d: 0.0011, lead: 0.24 },
};
const chamberAt = (k) => { const a = Math.PI / 2 + (k * Math.PI * 2) / CYL.n; return [Math.cos(a) * CYL.chamber, Math.sin(a) * CYL.chamber]; };

function shell(c, M) {
  const P = hd() ? CYL : { ...CYL, notch: null };
  const nt = hd() ? R(192) : 36, zs = hd() ? cylStations(P, 0.0012) : [-0.021, -0.0202, -0.0188, -0.0135, -0.0085, 0.0045, 0.0095, 0.0204, 0.021];
  const rows = zs.map((z) => Array.from({ length: nt }, (_, i) => {
    const th = (i / nt) * Math.PI * 2, r = cylRadius(th, z, P);
    return [Math.cos(th) * r, Math.sin(th) * r, z];
  }));
  add(c, gridGeo(rows, true, false, 'z', 0.85), M.stainless);
}

function faces(c, M) {
  const h = CYL.len / 2, seg = hd() ? 48 : 6;
  const front = circlePath(0, 0, CYL.R - CYL.chamfer + 0.00004, THREE.Shape);
  const rear = circlePath(0, 0, CYL.R - CYL.rearChamfer + 0.00004, THREE.Shape);
  for (let k = 0; k < CYL.n; k++) {
    const [x, y] = chamberAt(k);
    front.holes.push(circlePath(x, y, CYL.bore)); rear.holes.push(circlePath(x, y, CYL.bore));
  }
  front.holes.push(circlePath(0, 0, 0.0036));
  add(c, faceGeo(front, -h, true, seg), M.stainless);
  add(c, faceGeo(rear, h, false, seg), M.stainless);
}

// loaded chambers: jacketed hollow-points just inside the front, rims + primers proud of the rear face
function rounds(c, M) {
  const h = CYL.len / 2, s = hd() ? 20 : 8, b = CYL.bore;
  for (let k = 0; k < CYL.n; k++) {
    const [x, y] = chamberAt(k);
    if (hd()) add(c, lathe([[b, -h + 0.0032], [b, -h]], s), M.stainless, x, y, 0); // chamber wall (faces in)
    add(c, lathe([[0.0011, -h + 0.0016], [0.0021, -h + 0.0017], [0.0036, -h + 0.0024], [b - 0.0001, -h + 0.0036]], s), M.copper, x, y, 0);
    if (!hd()) { add(c, lathe([[0.0057, h], [0.0057, h + 0.0011], [0, h + 0.0011]], s), M.brass, x, y, 0); continue; }
    add(c, lathe([[b, h - 0.001], [0.0057, h], [0.0057, h + 0.0011], [0.0052, h + 0.00135], [0.0024, h + 0.00135]], s), M.brass, x, y, 0);
    add(c, lathe([[0.0024, h + 0.00125], [0.00235, h + 0.0015], [0, h + 0.00142]], 14), M.stainless, x, y, 0);
  }
  if (hd()) for (let k = 0; k < CYL.n; k++) { const [x, y] = chamberAt(k); add(c, lathe([[0, -h + 0.0016], [0.0011, -h + 0.00165]], 10), M.black, x, y, 0); }
}

// ejector star (scalloped round each chamber), centre pin, front bushing and the ejector rod stub
function ejector(c, M) {
  const h = CYL.len / 2, star = new THREE.Shape(), n = hd() ? 96 : 18;
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI * 2;
    let r = 0.0099;
    for (let k = 0; k < CYL.n; k++) {
      const d = a - (Math.PI / 2 + (k * Math.PI * 2) / CYL.n), s = CYL.chamber * Math.sin(d), rc = 0.0059;
      if (Math.abs(s) < rc && Math.cos(d) > 0) r = Math.min(r, CYL.chamber * Math.cos(d) - Math.sqrt(rc * rc - s * s));
    }
    if (i) star.lineTo(Math.cos(a) * r, Math.sin(a) * r); else star.moveTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  add(c, section(star, h - 0.0003, h + 0.0008, 0.00025), M.stainless);
  add(c, lathe([[0.0019, h + 0.0007], [0.0016, h + 0.0012], [0, h + 0.0013]], R(14)), M.stainless);
  add(c, lathe([[0.0028, -h - 0.009], [0.0028, -h - 0.0012], [0.0036, -h - 0.0010], [0.0045, -h - 0.0004], [0.0045, -h + 0.0002]], R(20)), M.stainless);
}

export function buildCylinder(M, pos) {
  const c = new THREE.Group();
  shell(c, M);
  faces(c, M);
  rounds(c, M);
  ejector(c, M);
  c.position.copy(pos);
  return compact(c);
}

// ------------------------------------------------------------------ grip
// Spine from the top (under the frame) to the butt; f = forward (toward the muzzle) normal to the spine.
const G = { p0: [0.0525, -0.02], p1: [0.086, -0.124], top: -0.0105 };
// the wood's top edge butts against the frame along this line (trigger guard -> under the hammer)
const frameLine = (z) => -0.0435 + (z - 0.034) * 1.15;
const W = [[0, 0.0135], [0.12, 0.0158], [0.42, 0.0173], [0.78, 0.0168], [1, 0.0158]];
const BACK = [[0, 0.0145], [0.16, 0.0188], [0.45, 0.0214], [0.8, 0.0212], [1, 0.0204]];
const FRONT = [[0, 0.016], [0.12, 0.0178], [0.3, 0.0206], [1, 0.0198]];

function frontDepth(t) {
  const base = lerpTable(FRONT, t);
  return t > 0.3 && t < 0.9 ? base - 0.0027 * 0.5 * (1 - Math.cos((2 * Math.PI * (t - 0.3)) / 0.2)) : base;
}

function gripFrame() {
  const dz = G.p1[0] - G.p0[0], dy = G.p1[1] - G.p0[1], L = Math.hypot(dz, dy);
  const d = [dz / L, dy / L], f = [-Math.abs(d[1]), -Math.abs(d[0])]; // forward and slightly down
  return { L, d, f };
}

// one ring of the grip at spine distance s (m), scaled by k (dome rows at the ends)
function gripRing(s, t, k, n, F) {
  const cz = G.p0[0] + F.d[0] * s, cy = G.p0[1] + F.d[1] * s;
  const a = lerpTable(W, t) * k, fr = frontDepth(t) * k, bk = lerpTable(BACK, t) * k;
  return Array.from({ length: n }, (_, i) => {
    const [x, w] = ovalPoint((i / n) * Math.PI * 2, a, fr, bk, 2.5), z = cz + F.f[0] * w;
    return [x, Math.min(cy + F.f[1] * w, frameLine(z)), z];
  });
}

function gripRows(n) {
  const F = gripFrame(), rows = [], ns = hd() ? 40 : 9;
  for (const s of hd() ? [G.top, G.top * 0.75, G.top * 0.5, G.top * 0.25] : [G.top, G.top * 0.5]) rows.push(gripRing(s, 0, 1, n, F));
  for (let i = 0; i <= ns; i++) rows.push(gripRing((F.L * i) / ns, i / ns, 1, n, F));
  for (let i = 1, nb = hd() ? 4 : 2; i <= nb; i++) { const u = i / nb; rows.push(gripRing(F.L + 0.0075 * Math.sin((u * Math.PI) / 2), 1, Math.cos((u * Math.PI) / 2) ** 0.8, n, F)); }
  return { rows, ns, F };
}

// rows r0..r1 and points i0..i1 (inclusive, wrapping) of a closed grid as an open grid
const sub = (rows, r0, r1, i0, i1) => rows.slice(r0, r1 + 1).map((row) => {
  const n = row.length, out = [];
  for (let i = i0; i <= i1; i++) out.push(row[((i % n) + n) % n]);
  return out;
});

// The grip is its own mesh, built with the spine along object z and turned into place, so the wood's grain
// (which the shader runs along object z) runs down the grip.
export function buildGrip(parent, M, metal) {
  const n = hd() ? 56 : 16, { rows, ns, F } = gripRows(n), q = n / 4, half = Math.round(n * 0.1), top = hd() ? 4 : 2;
  const r0 = top + Math.round(ns * 0.14), r1 = top + Math.round(ns * 0.86), flip = true, g = new THREE.Group();
  add(g, gridGeo(rows.slice(0, r0 + 1), true, flip), M.wood);
  add(g, gridGeo(rows.slice(r1), true, flip), M.wood);
  add(g, gridGeo(sub(rows, r0, r1, half, 2 * q - half), false, flip), M.wood); // front strap + finger grooves
  add(g, gridGeo(sub(rows, r0, r1, 2 * q + half, 4 * q - half), false, flip), M.wood); // backstrap
  for (const c of [0, 2 * q]) add(g, finish(gridGeo(sub(rows, r0, r1, c - half, c + half), false, flip), FIN.checker, 'p'), M.wood);
  compact(g);
  const wood = g.children[0], quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, F.d[1], F.d[0]));
  wood.geometry.applyQuaternion(quat.clone().invert());
  wood.quaternion.copy(quat);
  wood.userData.keep = true;
  parent.add(wood);
  // exposed stainless steel backstrap spine + grip screw (left) and escutcheon nut (right)
  const midZ = G.p0[0] + F.d[0] * F.L * 0.45 - F.f[0] * 0.019, midY = G.p0[1] + F.d[1] * F.L * 0.45 - F.f[1] * 0.019;
  add(metal, rbox(0.0062, 0.0055, F.L * 0.88, 0.0018), M.stainless, 0, midY, midZ, -Math.atan2(F.d[1], F.d[0]), 0, 0);
  const s = F.L * 0.5, cz = G.p0[0] + F.d[0] * s, cy = G.p0[1] + F.d[1] * s, a = lerpTable(W, 0.5);
  if (hd()) {
    screw(metal, M, M.stainless, -1, -a + 0.0004, cy, cz, 0.0034, 1.1);
    add(metal, lathe([[0.0046, -0.0004], [0.0046, 0.0002], [0.0038, 0.0005], [0, 0.0005]], R(20)).rotateY(Math.PI / 2), M.stainless, a - 0.0003, cy, cz);
  }
}

// grip point for the shooting hand (on the grip's centre line, t along the spine) and the spine direction
export function gripPose(t) {
  const F = gripFrame(), s = F.L * t;
  return { at: [0, G.p0[1] + F.d[1] * s, G.p0[0] + F.d[0] * s], axis: [0, F.d[1], F.d[0]] };
}
