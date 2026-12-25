import { CONE } from './config_contacts.js';
// World prefabs shared by the map builders. Colliders are axis-aligned boxes; visuals are batched per material.
import { stairFlight } from './stair_motion.js';
import * as THREE from 'three';
import { drumLid, cableReel } from './pier_hardware.js';
import { boxGeo, planeGeo, cylGeo, place } from './geo.js';
import { CONT_COLORS } from './props_container.js';
import { hasProp, placeProp } from './assets_props.js';
import { lampPost as lampPostModel } from './props_industrial.js';
import { registryOf, twinMaterial } from './destruct_registry.js';
import { crateKind } from './destruct_heavy.js';

export { CONT, container } from './props_container.js';
const COLORS = CONT_COLORS;

// ------------------------------------------------------------------ wooden crate
export function crate(b, M, x, z, s = 1, o = {}) {
  const y0 = o.y || 0, h = o.h || s, ry = o.ry || 0, t = 0.09, e = 0.02;
  const geos = [];
  geos.push(place(boxGeo(s - 0.05, h - 0.05, s - 0.05, 0.004), 0, h / 2, 0));
  // A diagonal brace on the two broad faces and a mid rail on the other two (every map; the Pier also marks the
  // broad faces for its shipping stencil and bindings). Each stays with the breakable crate's geometry.
  if (M.crateBoard) { const uv = geos[0].attributes.uv; for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) + 16); }
  for (const sz of [-1, 1]) {
    const run = s * .79, rise = h * .74;
    const brace = boxGeo(Math.hypot(run,rise), .082, .037, .006, 0, 0, 0, true);
    brace.rotateZ(Math.atan2(rise,run) * sz);
    geos.push(brace.translate(0, h * .5, sz * (s * .5 - .012)));
  }
  for (const sx of [-1, 1]) geos.push(place(boxGeo(.034, .08, s - 2 * t + .02, .005), sx * (s * .5 - .012), h * .5, 0));
  const c = s / 2 - t / 2 + e;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) geos.push(place(boxGeo(t, h, t, 0.006), sx * c, h / 2, sz * c));
  for (const sz of [-1, 1]) for (const yy of [t / 2, h - t / 2]) geos.push(place(boxGeo(s - 2 * t + 2 * e, t, t, 0.006), 0, yy, sz * c));
  for (const sx of [-1, 1]) for (const yy of [t / 2, h - t / 2]) geos.push(place(boxGeo(t, t, s - 2 * t + 2 * e, 0.006), sx * c, yy, 0));
  const kind = crateKind(s, h), reg = kind ? registryOf(b) : null, wood = M.crateBoard || M.wood, mat = reg ? twinMaterial(wood) : wood; // light crates break, heavy ones to rockets (src/destruct_heavy.js)
  for (const g of geos) { if (ry) g.rotateY(ry); g.translate(x, y0, z); b.add(mat, g); }
  const half = (s / 2 + e) * (Math.abs(Math.cos(ry)) + Math.abs(Math.sin(ry)));
  const col = b.collider(x - half, y0, z - half, x + half, y0 + h, z + half, { surface: 'wood' });
  if (reg) reg.prop(kind, col, mat, geos);
}

// ------------------------------------------------------------------ steel drum
const barrelGeoCache = { v: null };
function barrelGeo() {
  if (barrelGeoCache.v) return barrelGeoCache.v;
  const pts = [[0, 0], [0.265, 0], [0.285, 0.02], [0.285, 0.27], [0.30, 0.29], [0.30, 0.31], [0.285, 0.33], [0.285, 0.56], [0.30, 0.58], [0.30, 0.60],
    [0.285, 0.62], [0.285, 0.86], [0.275, 0.88], [0.258, 0.88], [0.258, 0.855], [0, 0.855]].map((p) => new THREE.Vector2(p[0], p[1]));
  const g = new THREE.LatheGeometry(pts, 22);
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 1.8, uv.getY(i) * 0.9);
  barrelGeoCache.v = g;
  return g;
}
// Poly Haven drum models (blue / red, or an oak barrel for 'wine'), procedural drum as the fallback.
const BARREL_MODEL = { blue: 'barrel_blue', teal: 'barrel_blue', red: 'barrel_red', ochre: 'barrel_red', wine: 'wine_barrel' };
export function barrel(b, M, x, z, color = 'blue', y = 0, collide = true) {
  const rot = (x * 7.3 + z * 3.1) % 6.28;
  const key = BARREL_MODEL[color] || 'barrel_blue';
  const placed = placeProp(b, key, x, y, z, { fit: key === 'wine_barrel' ? [0.64, 0.88, 0.64] : [0.6, 0.88, 0.6], ry: rot });
  if (!placed) barrelDrum(b, M, x, y, z, rot, color);
  if (collide) b.collider(x - 0.29, y, z - 0.29, x + 0.29, y + 0.88, z + 0.29, { surface: 'metal' });
}
function barrelDrum(b, M, x, y, z, rot, color) {
  const c = Array.isArray(color) ? color : (COLORS[color] || COLORS.ochre);
  const g = barrelGeo().clone();
  g.rotateY(rot);
  g.translate(x, y, z);
  const paint = M.paint(c[0], c[1], c[2]);
  b.add(paint, g);
  if (M.crateBoard) drumLid(b,M,x,y,z,rot,paint);
}

// ------------------------------------------------------------------ concrete jersey barrier
// Precast road barrier blocks (Poly Haven model) laid end to end over the same footprint.
export function barrier(b, M, x, z, len = 3, axis = 'x') {
  if (!b.proceduralProps && hasProp('barrier')) {
    const n = Math.max(1, Math.round(len / 1.5)), seg = len / n;
    for (let i = 0; i < n; i++) {
      const a = -len / 2 + seg * (i + 0.5), flip = ((i + Math.round(x * 3 + z * 7)) & 1) * Math.PI;
      placeProp(b, 'barrier', axis === 'x' ? x + a : x, 0, axis === 'x' ? z : z + a, { fit: [seg - 0.04, 0.81, 0.54], ry: (axis === 'x' ? 0 : Math.PI / 2) + flip });
    }
  } else barrierCast(b, M, x, z, len, axis);
  if (axis === 'x') b.collider(x - len / 2, 0, z - 0.25, x + len / 2, 0.81, z + 0.25, { surface: 'concrete' });
  else b.collider(x - 0.25, 0, z - len / 2, x + 0.25, 0.81, z + len / 2, { surface: 'concrete' });
}
function barrierCast(b, M, x, z, len, axis) {
  const shape = new THREE.Shape();
  const pts = [[-0.3, 0], [0.3, 0], [0.3, 0.07], [0.14, 0.32], [0.09, 0.81], [-0.09, 0.81], [-0.14, 0.32], [-0.3, 0.07]];
  shape.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) shape.lineTo(pts[i][0], pts[i][1]);
  const g = new THREE.ExtrudeGeometry(shape, { depth: len, bevelEnabled: false, steps: 1 });
  g.translate(0, 0, -len / 2);
  if (axis === 'x') g.rotateY(Math.PI / 2);
  g.translate(x, 0, z);
  b.add(M.wall, g);
}

// ------------------------------------------------------------------ interlocking concrete block
export function block(b, M, x, z, axis = 'x', y = 0) {
  const w = axis === 'x' ? 1.6 : 0.8, d = axis === 'x' ? 0.8 : 1.6;
  b.box(M.wall, x, y + 0.4, z, w, 0.8, d, { c: 0.045, surface: 'concrete' });
  for (const s of [-0.4, 0.4]) {
    const px = axis === 'x' ? x + s : x, pz = axis === 'x' ? z : z + s;
    b.box(M.wall, px, y + 0.84, pz, 0.3, 0.08, 0.3, { c: 0.03, collide: false });
  }
}

// ------------------------------------------------------------------ pallet
export function pallet(b, M, x, z, y = 0, ry = 0) {
  const geos = [];
  for (const zz of [-0.45, 0, 0.45]) geos.push(place(boxGeo(1.2, 0.1, 0.1, 0.004), 0, 0.05, zz));
  for (let i = 0; i < 7; i++) geos.push(place(boxGeo(0.1, 0.022, 1.0, 0.003), -0.55 + i * (1.1 / 6), 0.111, 0));
  for (const xx of [-0.5, 0, 0.5]) geos.push(place(boxGeo(0.1, 0.022, 1.0, 0.003), xx, 0.011, 0));
  const reg = registryOf(b), wood = M.crateBoard || M.wood, mat = reg ? twinMaterial(wood) : wood; // a pallet can break
  for (const g of geos) { if (ry) g.rotateY(ry); g.translate(x, y, z); b.add(mat, g); }
  const c = Math.abs(Math.cos(ry)), s = Math.abs(Math.sin(ry));
  const hx = 0.6 * c + 0.5 * s, hz = 0.6 * s + 0.5 * c;
  const col = b.collider(x - hx, y, z - hz, x + hx, y + 0.144, z + hz, { surface: 'wood' });
  if (reg) reg.prop('pallet', col, mat, geos);
}

// ------------------------------------------------------------------ tyre stack
export function tyres(b, M, x, z, n = 3) {
  const reg = registryOf(b), geos = reg ? reg.capture(() => tyreParts(b, M, x, z, n)) : (tyreParts(b, M, x, z, n), []);
  const col = b.collider(x - 0.34, 0, z - 0.34, x + 0.34, n * 0.21, z + 0.34, { surface: 'rubber' });
  if (reg) reg.light('tyreStack', col, geos); // can be knocked over (src/destruct.js)
}
function tyreParts(b, M, x, z, n) {
  for (let i = 0; i < n; i++) {
    const ox = x + (i % 2) * 0.02, oz = z - (i % 2) * 0.02;
    if (placeProp(b, 'tyre', ox, i * 0.21, oz, { pre: [Math.PI / 2, 0, 0], fit: [0.66, 0.21, 0.66], ry: i * 1.3 + x })) continue;
    const g = new THREE.TorusGeometry(0.24, 0.105, 10, 22);
    g.rotateX(Math.PI / 2);
    g.rotateY(i * 1.3);
    g.translate(x + (i % 2) * 0.02, 0.105 + i * 0.21, z - (i % 2) * 0.02);
    b.add(M.rubber, g);
  }
}

// ------------------------------------------------------------------ traffic cone
export function cone(b, M, x, z) {
  const reg = registryOf(b);
  if (b.cones && b.cones.length < CONE.cap) {
    const idx = b.cones.length;
    b.cones.push([x, z]);
    if (reg) reg.cone(idx, x, z);
    return;
  }
  // a moulded road cone: a square base with cut corners on four feet and a raised collar, a tapered body with a
  // rounded top and the reflective sleeve let into it
  const draw = () => {
    const N = 16, base = new THREE.CylinderGeometry(0.178, 0.196, 0.028, 8, 1); base.rotateY(Math.PI / 8);
    b.add(M.cone, base.translate(x, 0.022, z));
    for (const [dx, dz] of [[0.11, 0.11], [-0.11, 0.11], [0.11, -0.11], [-0.11, -0.11]]) b.add(M.cone, place(boxGeo(0.05, 0.012, 0.05, 0.003), x + dx, 0.006, z + dz));
    b.add(M.cone, place(cylGeo(0.128, 0.15, 0.03, N), x, 0.05, z));                 // collar
    b.add(M.cone, place(cylGeo(0.088, 0.127, 0.19, N), x, 0.16, z));                // body under the sleeve
    b.add(M.coneWhite, place(cylGeo(0.062, 0.088, 0.12, N), x, 0.315, z));           // sleeve
    b.add(M.cone, place(cylGeo(0.034, 0.062, 0.125, N), x, 0.4375, z));             // above it
    b.add(M.cone, place(cylGeo(0.02, 0.034, 0.018, N), x, 0.509, z));               // rounded top
  };
  if (reg) reg.decor('cone', reg.capture(draw)); else draw();
}

// ------------------------------------------------------------------ cable reel
export function reel(b, M, x, z, axis = 'x') {
  if (M.crateBoard) cableReel(b,M,x,z,axis);
  const geos = [];
  for (const s of [-1, 1]) geos.push(place(cylGeo(0.62, 0.62, 0.06, 26), 0, 0.62, s * 0.28, 0, Math.PI / 2));
  geos.push(place(cylGeo(0.3, 0.3, 0.5, 20), 0, 0.62, 0, 0, Math.PI / 2));
  for (const g of geos) { if (axis === 'z') g.rotateY(Math.PI / 2); g.translate(x, 0, z); b.add(M.wood, g); }
  if (axis === 'x') b.collider(x - 0.31, 0, z - 0.6, x + 0.31, 1.24, z + 0.6, { surface: 'wood' });
  else b.collider(x - 0.6, 0, z - 0.31, x + 0.6, 1.24, z + 0.31, { surface: 'wood' });
}

// ------------------------------------------------------------------ steel catwalk with railings
export function catwalk(b, M, x0, z0, x1, z1, y, o = {}) {
  const alongX = Math.abs(x1 - x0) > Math.abs(z1 - z0);
  const len = alongX ? Math.abs(x1 - x0) : Math.abs(z1 - z0);
  const width = o.width || 1.6;
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  b.box(M.tread, cx, y - 0.03, cz, alongX ? len : width, 0.06, alongX ? width : len, { surface: 'metal' });
  for (const s of [-1, 1]) {
    const off = s * (width / 2 - 0.03);
    if (alongX) b.box(M.steel, cx, y - 0.14, cz + off, len, 0.16, 0.06, { collide: false });
    else b.box(M.steel, cx + off, y - 0.14, cz, 0.06, 0.16, len, { collide: false });
  }
  const nCross = Math.max(2, Math.round(len / 2));
  for (let i = 0; i <= nCross; i++) {
    const a = (i / nCross - 0.5) * (len - 0.1);
    if (alongX) b.box(M.steel, cx + a, y - 0.12, cz, 0.06, 0.12, width - 0.12, { collide: false });
    else b.box(M.steel, cx, y - 0.12, cz + a, width - 0.12, 0.12, 0.06, { collide: false });
  }
  if (o.posts !== false) {
    const nP = Math.max(1, Math.round(len / 5));
    for (let i = 0; i <= nP; i++) {
      const a = (i / nP - 0.5) * (len - 0.3);
      for (const s of [-1, 1]) {
        const off = s * (width / 2 - 0.1);
        const px = alongX ? cx + a : cx + off, pz = alongX ? cz + off : cz + a;
        b.box(M.steel, px, (y - 0.06) / 2, pz, 0.12, y - 0.06, 0.12, { surface: 'metal', c: 0.008 });
        b.box(M.steel, px, 0.01, pz, 0.3, 0.02, 0.3, { collide: false });
      }
    }
  }
  for (const side of (o.rails || ['-', '+'])) {
    const s = side === '-' ? -1 : 1, off = s * (width / 2 - 0.03);
    for (const [hh, th] of [[1.05, 0.05], [0.55, 0.04]]) {
      if (alongX) b.box(M.rail, cx, y + hh, cz + off, len, th, th, { collide: false });
      else b.box(M.rail, cx + off, y + hh, cz, th, th, len, { collide: false });
    }
    if (alongX) b.box(M.rail, cx, y + 0.06, cz + off, len, 0.12, 0.012, { collide: false });
    else b.box(M.rail, cx + off, y + 0.06, cz, 0.012, 0.12, len, { collide: false });
    const nR = Math.max(1, Math.round(len / 1.4));
    for (let i = 0; i <= nR; i++) {
      const a = (i / nR - 0.5) * len;
      const px = alongX ? cx + a : cx + off, pz = alongX ? cz + off : cz + a;
      b.box(M.rail, px, y + 0.525, pz, 0.04, 1.05, 0.04, { collide: false });
    }
    if (alongX) b.collider(cx - len / 2, y, cz + off - 0.04, cx + len / 2, y + 1.1, cz + off + 0.04, { bulletPass: true, surface: 'metal' });
    else b.collider(cx + off - 0.04, y, cz - len / 2, cx + off + 0.04, y + 1.1, cz + len / 2, { bulletPass: true, surface: 'metal' });
  }
}

// ------------------------------------------------------------------ open steel stairs (treads only collide)
export function stairs(b, M, x, z, y0, y1, dir, o = {}) {
  const width = o.width || 1.4, rise = 0.2, run = 0.28;
  const n = Math.round((y1 - y0) / rise), total = n * run, H = n * rise;
  const dx = dir[1] === 'x' ? (dir[0] === '+' ? 1 : -1) : 0;
  const dz = dir[1] === 'z' ? (dir[0] === '+' ? 1 : -1) : 0;
  const stair = stairFlight(x, z, y0, dx, dz, width, n, run, rise);
  for (let i = 0; i < n; i++) {
    const along = (i + 0.5) * run, top = y0 + (i + 1) * rise;
    b.box(M.tread, x + dx * along, top - 0.02, z + dz * along, dx ? run + 0.03 : width, 0.04, dz ? run + 0.03 : width, { surface: 'metal', stair });
  }
  const len = Math.hypot(total, H), ang = Math.atan2(H, total);
  for (const side of [-1, 1]) {
    const off = side * (width / 2 + 0.03);
    const mx = x + dx * total / 2, mz = z + dz * total / 2;
    const put = (g, yy) => {
      if (dx) g.rotateZ(ang * dx); else { g.rotateY(Math.PI / 2); g.rotateX(-ang * dz); }
      g.translate(mx + (dz ? off : 0), yy, mz + (dx ? off : 0));
      return g;
    };
    b.add(M.steel, put(boxGeo(len + 0.35, 0.24, 0.05, 0.005), y0 + H / 2 - 0.1));
    b.add(M.rail, put(boxGeo(len + 0.2, 0.05, 0.05, 0.005), y0 + H / 2 + 1.0));
    b.add(M.rail, put(boxGeo(len + 0.2, 0.04, 0.04, 0.005), y0 + H / 2 + 0.5));
    for (let i = 0; i <= n; i += 3) {
      const along = i * run, yy = y0 + i * rise;
      b.box(M.rail, x + dx * along + (dz ? off : 0), yy + 0.5, z + dz * along + (dx ? off : 0), 0.04, 1.0, 0.04, { collide: false });
    }
    const ax = x + (dz ? off : 0), az = z + (dx ? off : 0);
    const bx = ax + dx * total, bz = az + dz * total;
    b.collider(Math.min(ax, bx) - (dx ? 0 : 0.04), y0, Math.min(az, bz) - (dz ? 0 : 0.04), Math.max(ax, bx) + (dx ? 0 : 0.04), y1 + 1.1, Math.max(az, bz) + (dz ? 0 : 0.04), { bulletPass: true, surface: 'metal' });
  }
}

// ------------------------------------------------------------------ lamp post
export function lampPost(b, M, x, z, h = 9, ry = 0, y = 0) {
  lampPostModel(b, M, x, z, h, ry, y);
  b.collider(x - 0.12, y, z - 0.12, x + 0.12, y + h, z + 0.12, { surface: 'metal' });
}
// ------------------------------------------------------------------ painted ground marking
export function groundLine(b, mat, x, z, len, width, ry = 0) {
  const g = planeGeo(len, width);
  g.rotateY(ry);
  g.translate(x, 0.006, z);
  b.add(mat, g);
}

// ================================================================== arena bounds
// The shared 64 x 44 m play area Harbour Pier is laid out in.
export const ARENA = { minX: -32, maxX: 32, minZ: -22, maxZ: 22 };
