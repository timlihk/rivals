// What people have fixed to the houses of Old Town: wrought-iron balconies with plants, sagging striped
// awnings, door leaves folded back inside with their ironmongery and a worn threshold, glazed casements
// standing open in the windows, rafter tails under the eaves, treads and a handrail on the stairs, pots.
// Everything here is drawn only: no collider is added or changed (the balcony's deck and rail colliders are
// the original ones from src/props_street.js, taken through a builder that drops that function's drawing).
import * as THREE from 'three';
import { boxGeo, cylGeo, rodGeo, place } from './geo.js';
import { balcony } from './props_street.js';
import { facade, wallFace, turnProfile } from './town_shapes.js';
import { stripedCloth } from './town_market.js';
import { lightDecor, registryOf } from './destruct_registry.js';

const BALCONY = { w: 2.0, d: 0.95, rail: 1.0, pitch: 0.118 };
const hashOf = (n) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };

function fittings(M) {
  if (!Object.hasOwn(M, 'dressing')) M.dressing = {
    pot: M.surface('plaster', 0xb87858), soil: M.surface('plaster', 0x665342), leaf: M.paint(0.32, 0.41, 0.19), leafDark: M.paint(0.19, 0.25, 0.095),
    bloom: [M.paint(0.55, 0.16, 0.12), M.paint(0.76, 0.48, 0.14)], stain: M.surface('plaster', 0x665342),
    door: [M.surface('joinery', 0x819080), M.surface('joinery', 0x967466), M.surface('joinery', 0x758a91), M.surface('timber', 0x90735f)],
    board: M.surface('timber', 0xe7dac6), worn: M.surface('timber', 0xf3ead8),
  };
  return M.dressing;
}

// A terracotta pot with soil and a plant, standing at (x, y, z). kind 0: geranium (blooms), 1: a clipped
// shrub, 2: trailing ivy. Rain and watering have left runs under it when `drip` (a wall face helper) is given.
export const pot = lightDecor('pot', function pot(b, M, x, y, z, seed, size = 1) {
  const A = fittings(M), r = 0.15 * size, h = 0.26 * size, kind = Math.floor(hashOf(seed) * 3);
  b.add(A.pot, place(turnProfile([[r * 0.62, 0], [r * 0.66, 0.012], [r * 0.92, h * 0.82], [r * 1.04, h * 0.84], [r * 1.04, h], [r * 0.9, h], [r * 0.86, h * 0.9]], 10), x, y, z));
  b.add(A.soil, place(cylGeo(r * 0.87, r * 0.87, 0.012, 10), x, y + h * 0.9, z));
  const n = kind === 1 ? 9 : 12;
  for (let k = 0; k < n; k++) {
    const a = k * 2.4 + seed, rr = r * (kind === 2 ? 1.1 : 0.75) * Math.sqrt((k + 0.5) / n) * 1.3, up = kind === 2 ? -0.1 * (k % 4) * size : (0.1 + 0.2 * hashOf(seed + k)) * size * (kind === 1 ? 1.5 : 1);
    const blob = new THREE.IcosahedronGeometry((0.07 + 0.04 * hashOf(seed + k * 3)) * size, 0).scale(1, kind === 1 ? 1.25 : 0.8, 1).rotateY(a);
    b.add(k % 3 ? A.leaf : A.leafDark, place(blob, x + Math.cos(a) * rr, y + h + up, z + Math.sin(a) * rr));
    if (kind === 0 && k % 3 === 0) b.add(A.bloom[seed % 2], place(new THREE.IcosahedronGeometry(0.035 * size, 0), x + Math.cos(a) * rr * 1.1, y + h + up + 0.08 * size, z + Math.sin(a) * rr * 1.1));
  }
});

export function townBalcony(b, M, side, face, a, yFloor, seed = 0) {
  const keep = { box: (mat, x, y, z, w, h, d, o = {}) => (o.collide === false ? null : b.box(mat, x, y, z, w, h, d, o)), add() {}, collider: (...c) => b.collider(...c) };
  balcony(keep, M, side, face, a, yFloor, M.iron);
  const F = wallFace(b, side, face, a), A = fittings(M), { w: W, d: D, rail: R } = BALCONY;
  // a moulded nosing round the slab, two scrolled corbels under it
  F.box(M.dressed, 0, yFloor - 0.025, D + 0.012, W + 0.07, 0.06, 0.05);
  for (const s of [-1, 1]) {
    F.box(M.dressed, s * (W / 2 + 0.012), yFloor - 0.025, D / 2, 0.05, 0.06, D);
    const u = s * (W / 2 - 0.24);
    F.box(M.dressed, u, yFloor - 0.24, 0.36, 0.17, 0.16, 0.72);
    F.box(M.dressed, u, yFloor - 0.42, 0.24, 0.15, 0.2, 0.48);
    F.box(M.dressed, u, yFloor - 0.62, 0.13, 0.13, 0.2, 0.26);
    F.add(M.dressed, cylGeo(0.085, 0.085, 0.15, 8).rotateZ(Math.PI / 2), u, yFloor - 0.33, 0.6);
  }
  // railing: flat top and bottom rails, pot-bellied bars, a scroll panel in the middle, ball finials
  const k = D - 0.035, y0 = yFloor + 0.09, y1 = yFloor + R;
  const run = (u0, k0, u1, k1, n, skip) => {
    for (const y of [y0, y1]) F.add(M.iron, boxAlong(F, [u0, y, k0], [u1, y, k1], y === y1 ? 0.05 : 0.03, 0.022));
    for (let i = 1; i < n; i++) {
      if (skip && skip(i / n)) continue;
      const t = i / n, u = u0 + (u1 - u0) * t, kk = k0 + (k1 - k0) * t, out = Math.abs(u1 - u0) > 0.1 ? [0, 0.055] : [0.055 * Math.sign(u0), 0];
      F.rod(M.iron, [u, y0, kk], [u + out[0], y0 + 0.24, kk + out[1]], 0.008);
      F.rod(M.iron, [u + out[0], y0 + 0.24, kk + out[1]], [u, y0 + 0.52, kk], 0.008);
      F.rod(M.iron, [u, y0 + 0.52, kk], [u, y1, kk], 0.008);
    }
  };
  const nf = Math.round(W / BALCONY.pitch);
  run(-W / 2 + 0.03, k, W / 2 - 0.03, k, nf, (t) => Math.abs(t - 0.5) < 0.09);
  for (const s of [-1, 1]) {
    run(s * (W / 2 - 0.03), 0.04, s * (W / 2 - 0.03), k, Math.round(D / BALCONY.pitch));
    F.rod(M.iron, [s * (W / 2 - 0.03), yFloor, k], [s * (W / 2 - 0.03), y1 + 0.05, k], 0.015);
    F.add(M.bronze, new THREE.SphereGeometry(0.03, 7, 5), s * (W / 2 - 0.03), y1 + 0.08, k);
    // the scroll panel: two C-scrolls back to back
    const pts = [];
    for (let i = 0; i <= 14; i++) { const t = i / 14, ang = t * 4.6, rad = 0.15 * (1 - 0.75 * t); pts.push(new THREE.Vector3(...F.point(s * (0.16 - rad * Math.cos(ang)), y0 + 0.2 + 0.3 * t + rad * Math.sin(ang) * 0.9, k))); }
    b.add(M.iron, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 18, 0.009, 4, false));
  }
  F.rod(M.iron, [0, y0, k], [0, y1, k], 0.01);
  // plants: pots inside the rail, a trough hung outside it with its runs down the slab
  const [px, , pz] = F.point(-W / 2 + 0.3, 0, D - 0.26);
  pot(b, M, px, yFloor, pz, seed * 7 + 1, 1.1);
  if (seed % 2 === 0) { const [qx, , qz] = F.point(W / 2 - 0.34, 0, 0.3); pot(b, M, qx, yFloor, qz, seed * 5 + 2, 0.85); }
  const tu = (seed % 3 - 1) * 0.35;
  const reg = registryOf(b), trough = () => {
    F.box(A.pot, tu, y1 - 0.26, k + 0.11, 0.62, 0.15, 0.17);
    F.box(A.soil, tu, y1 - 0.18, k + 0.11, 0.57, 0.012, 0.13);
    for (let i = 0; i < 9; i++) {
      const u = tu + (i - 4) * 0.065, drop = 0.06 + 0.3 * hashOf(seed + i * 1.7);
      F.add(i % 2 ? A.leaf : A.leafDark, new THREE.IcosahedronGeometry(0.06 + 0.02 * (i % 3), 0), u, y1 - 0.13 - (i % 3 === 0 ? drop : 0), k + 0.13 + 0.04 * (i % 2));
      if (i % 2 === 0) F.add(A.bloom[seed % 2], new THREE.IcosahedronGeometry(0.035, 0), u + 0.02, y1 - 0.07, k + 0.19);
    }
  };
  if (reg) reg.decor('pot', reg.capture(trough)); else trough();
  for (let i = 0; i < 9; i++) {
    const u = tu + (i - 4) * 0.065, drop = 0.06 + 0.3 * hashOf(seed + i * 1.7);
    if (i % 2) F.box(A.stain, u, yFloor - 0.08 - drop * 0.4, D + 0.0385, 0.018 + 0.02 * hashOf(seed + i), 0.1 + drop * 0.8, 0.003);
  }
}
// a flat bar between two points of a wall face helper (cross-section w x h)
function boxAlong(F, a, e, h, w) {
  const len = Math.hypot(e[0] - a[0], e[2] - a[2]), g = boxGeo(len, h, w);
  if (Math.abs(e[2] - a[2]) > Math.abs(e[0] - a[0])) g.rotateY(Math.PI / 2);
  return g.translate((a[0] + e[0]) / 2, a[1], (a[2] + e[2]) / 2);
}

// Canvas awning over a door: cloth sagging between two iron arms, bleached and striped, a scalloped valance.
export function townAwning(b, M, side, face, a, color) {
  const F = wallFace(b, side, face, a), W = 2.3, D = 1.15, y = 2.98, drop = 0.42;
  const mat = stripedCloth(color[2] > color[0] ? 0x596c70 : 0x94533e);
  const sheet = (nu, nv, at) => {
    const g = new THREE.PlaneGeometry(1, 1, nu, nv), p = g.attributes.position, uv = g.attributes.uv;
    for (let i = 0; i < p.count; i++) { const u = uv.getX(i), v = uv.getY(i), q = at(u, v); p.setXYZ(i, ...F.point(q[0], q[1], q[2])); uv.setXY(i, u * W, v * D); }
    g.computeVertexNormals();
    b.add(mat, g);
  };
  const top = (u, v) => y - drop * v - 0.075 * Math.sin(Math.PI * u) * Math.sin(Math.PI * Math.min(1, v * 1.15)) - 0.012 * Math.cos(u * 31) * v;
  sheet(14, 5, (u, v) => [(u - 0.5) * W, top(u, v), 0.05 + v * D]);
  sheet(28, 2, (u, v) => [(u - 0.5) * W, top(u, 1) - v * (0.15 + 0.05 * Math.abs(Math.sin(u * Math.PI * 9))), 0.05 + D + 0.012 * v * Math.sin(u * 40)]);
  for (const s of [-1, 1]) {
    const u = s * (W / 2 - 0.02);
    F.rod(M.iron, [u, y - 0.01, 0.04], [u, y - drop - 0.01, D + 0.05], 0.013);
    F.rod(M.iron, [u, y - 0.75, 0.03], [u, y - drop - 0.01, D + 0.05], 0.011);
    F.box(M.iron, u, y - 0.4, 0.02, 0.05, 0.86, 0.03);
  }
  F.rod(M.iron, [-W / 2, y - drop - 0.01, D + 0.05], [W / 2, y - drop - 0.01, D + 0.05], 0.012);
}

// Door: a worn stone threshold, and the leaves of a boarded double door folded back against the wall inside
// wherever the wall beside the doorway is clear. op: the door opening; ops: all openings of this wall run;
// a0, a1: the run's ends; t: wall thickness.
export function doorSet(b, M, side, face, op, ops, a0, a1, t, seed) {
  const F = wallFace(b, side, face, op.c), A = fittings(M), leaf = op.w / 2 - 0.02, h = op.h - 0.03, paint = A.door[seed % A.door.length];
  F.add(M.dressed, boxGeo(op.w - 0.01, 0.03, t + 0.16, 0.012), 0, 0.016, -t / 2);
  for (const s of [-1, 1]) {
    const edge = op.c + s * op.w / 2;
    let clear = s > 0 ? a1 - t - edge : edge - a0 - t;
    for (const o of ops) if (o !== op && (o.c - op.c) * s > 0) clear = Math.min(clear, Math.abs(o.c - op.c) - o.w / 2 - op.w / 2);
    if (clear > 0.75 && (seed + (s > 0 ? 1 : 0)) % 2 === 0) {
      // a pot hung by the door in an iron ring, and what years of watering have left on the wall under it
      const pu = s * (op.w / 2 + 0.5), [px, , pz] = F.point(pu, 0, 0.17), py = 1.62 + 0.2 * hashOf(seed + s);
      pot(b, M, px, py, pz, seed * 3 + s, 0.85);
      F.add(M.iron, new THREE.TorusGeometry(0.125, 0.008, 4, 10).rotateX(Math.PI / 2), pu, py + 0.15, 0.17);
      F.box(M.iron, pu, py + 0.15, 0.03, 0.02, 0.02, 0.06);
      for (const [du, w, len] of [[-0.03, 0.035, 0.7], [0.04, 0.02, 0.42], [0.0, 0.07, 0.16]]) F.box(A.stain, pu + du, py - len / 2 + 0.02, 0.0035, w, len, 0.003);
    }
    if (clear < leaf + 0.1) continue;
    const u = s * (op.w / 2 + 0.05 + leaf / 2), k = -t - 0.03;
    F.box(paint, u, h / 2 + 0.02, k, leaf, h, 0.045);
    for (const [py, ph] of [[0.5, 0.62], [1.33, 0.78], [2.0, 0.36]]) {
      F.box(paint, u, py, k - 0.027, leaf - 0.2, ph, 0.012);
      F.box(M.darkWood, u, py, k - 0.031, leaf - 0.3, ph - 0.1, 0.008);
    }
    for (const hy of [0.32, 1.2, 2.05]) F.box(M.iron, u - s * (leaf / 2 - 0.16), hy, k - 0.03, 0.3, 0.035, 0.008);
    F.add(M.bronze, new THREE.TorusGeometry(0.045, 0.008, 4, 10), u + s * (leaf / 2 - 0.09), 1.08, k - 0.04);
    F.box(M.iron, u + s * (leaf / 2 - 0.09), 1.14, k - 0.03, 0.05, 0.05, 0.012);
    F.box(M.iron, u + s * (leaf / 2 - 0.06), 0.12, k - 0.03, 0.03, 0.2, 0.012);
  }
}

// Glazed casements standing open into the room (drawn only; the opening stays an opening).
export function casements(b, M, side, face, op, y0, t, seed, glass) {
  const F = wallFace(b, side, face, op.c), A = fittings(M), paint = A.door[(seed + 1) % 3], w = op.w / 2 - 0.015, h = op.h - 0.02, y = y0 + op.y + op.h / 2;
  for (const s of [-1, 1]) {
    if (hashOf(seed * 3 + s) < 0.18) continue;
    const [hx, , hz] = F.point(s * (op.w / 2 - 0.012), 0, -t + 0.035);
    const L = facade(b, hx, hz, F.angle + Math.PI / 2 + s * (0.1 + 0.5 * hashOf(seed + s * 5)));
    for (const e of [0.022, w - 0.022]) L.box(paint, e, y, 0, 0.044, h, 0.034);
    for (const e of [-1, 0, 1]) L.box(paint, w / 2, y + e * (h / 2 - 0.022), 0, w - 0.08, e ? 0.044 : 0.026, 0.03);
    L.add(glass, boxGeo(w - 0.08, h - 0.08, 0.005), w / 2, y, 0);
    L.box(M.bronze, w - 0.03, y - 0.1, -s * 0.024, 0.02, 0.1, 0.016);
  }
}

// Rafter tails under an eave that runs along x at height h: z = the wall face, out = +1 / -1.
export function rafterTails(b, M, x0, x1, h, z, out) {
  const n = Math.max(2, Math.round((x1 - x0) / 0.58));
  for (let i = 0; i <= n; i++) b.add(M.darkWood, boxGeo(0.07, 0.1, 0.4).rotateX(-out * 0.22).translate(x0 + ((x1 - x0) * i) / n, h - 0.13, z + out * 0.17));
  b.add(M.darkWood, boxGeo(x1 - x0, 0.022, 0.36).translate((x0 + x1) / 2, h - 0.065, z + out * 0.19));
}

// Stair finish over the solid steps: timber treads with a rounded nosing, worn pale down the middle, a
// skirting along the wall and an iron handrail on brackets. wall: +1 / -1, the side (in x) the wall is on.
export function stairDress(b, M, x, z, s, width, n, run, rise, wall) {
  const A = fittings(M);
  for (let i = 0; i < n; i++) {
    const cz = z + s * (i * run + run / 2 - 0.012), top = (i + 1) * rise;
    b.add(A.board, boxGeo(width - 0.01, 0.034, run + 0.026, 0.012).translate(x, top - 0.011, cz));
    b.add(A.worn, boxGeo(width * 0.42, 0.006, run * 0.8).translate(x - wall * 0.08, top + 0.0075, cz));
    b.add(M.darkWood, boxGeo(width - 0.02, 0.012, 0.012).translate(x, top - 0.036, cz - s * (run / 2 + 0.005)));
  }
  const len = n * run, ang = Math.atan2(n * rise, len), L = Math.hypot(len, n * rise), wx = x + wall * (width / 2 - 0.012);
  const along = (g, y) => g.rotateX(-s * ang).translate(0, y + n * rise / 2, z + s * len / 2);
  b.add(M.darkWood, along(boxGeo(0.022, 0.2, L), 0.16).translate(wx, 0, 0));
  b.add(M.iron, along(cylGeo(0.017, 0.017, L * 0.94, 6).rotateX(Math.PI / 2), 0.98).translate(wx - wall * 0.06, 0, 0));
  for (const f of [0.08, 0.36, 0.64, 0.92]) b.add(M.iron, rodGeo(wx, f * n * rise + 0.9, z + s * f * len, wx - wall * 0.06, f * n * rise + 0.98, z + s * f * len, 0.008, 4));
  // the open side: a closed string over a boarded spandrel, so the flight reads as joinery and not as a block
  const xo = x - wall * (width / 2 + 0.014), H = n * rise, z1 = z + s * len, g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([xo, 0, z, xo, 0, z1, xo, H - 0.1, z1], 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute([-wall, 0, 0, -wall, 0, 0, -wall, 0, 0], 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 0, len, H, len], 2));
  g.setIndex(s * wall > 0 ? [0, 1, 2] : [0, 2, 1]);
  b.add(A.board, g);
  b.add(M.darkWood, along(boxGeo(0.03, 0.3, L + 0.1), 0.02).translate(xo - wall * 0.006, 0, 0));
  for (let k = 1; k < 5; k++) { const f = k / 5; b.add(M.darkWood, boxGeo(0.012, f * H - 0.12, 0.05).translate(xo - wall * 0.004, (f * H - 0.12) / 2, z + s * f * len)); }
}
