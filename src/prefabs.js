// Prefabs for the pier and bridge maps. Colliders are axis-aligned boxes, visuals are batched.
import * as THREE from 'three';
import { mooringBase } from './pier_hardware.js';
import { castBollard } from './pier_piles.js';
import { boxGeo, planeGeo, cylGeo, place } from './geo.js';
import { placeProp } from './assets_props.js';
import { buildCar } from './props_vehicle.js';
import { wBeamRail } from './props_bridge.js';
import { SURFACE } from './config_surface.js';

export function plankDeck(b, M, w, d, x = 0, z = 0) {
  b.add(M.planks, place(planeGeo(w, d, x, z), x, 0, z));
  b.collider(x - w / 2, -8, z - d / 2, x + w / 2, 0, z + d / 2, { surface: 'wood' });
}

export function waterPlane(b, M, size = 700, y = -1.6) {
  const g = planeGeo(size, size, 0, 0);
  g.translate(0, y, 0);
  b.add(M.water, g);
}

// Invisible wall so nobody leaves the play area (bullets pass through it).
export function boundary(b, minX, minZ, maxX, maxZ, h = 6) {
  const t = 0.4;
  b.collider(minX - t, -2, minZ - t, maxX + t, h, minZ, { bulletPass: true, surface: 'wood' });
  b.collider(minX - t, -2, maxZ, maxX + t, h, maxZ + t, { bulletPass: true, surface: 'wood' });
  b.collider(minX - t, -2, minZ, minX, h, maxZ, { bulletPass: true, surface: 'wood' });
  b.collider(maxX, -2, minZ, maxX + t, h, maxZ, { bulletPass: true, surface: 'wood' });
}

export function woodRail(b, M, x0, z0, x1, z1, o = {}) {
  const h = o.h || 1.05, alongX = Math.abs(x1 - x0) > Math.abs(z1 - z0);
  const len = alongX ? Math.abs(x1 - x0) : Math.abs(z1 - z0);
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  for (const yy of [h, h * 0.55]) b.box(M.wood, cx, yy, cz, alongX ? len : 0.07, 0.09, alongX ? 0.07 : len, { collide: false, c: 0.01 });
  const n = Math.max(1, Math.round(len / 1.7));
  for (let i = 0; i <= n; i++) {
    const a = (i / n - 0.5) * len;
    b.box(M.wood, alongX ? cx + a : cx, h / 2, alongX ? cz : cz + a, 0.11, h, 0.11, { collide: false, c: 0.012 });
  }
  const t = 0.06;
  if (alongX) b.collider(cx - len / 2, 0, cz - t, cx + len / 2, h, cz + t, { bulletPass: true, surface: 'wood' });
  else b.collider(cx - t, 0, cz - len / 2, cx + t, h, cz + len / 2, { bulletPass: true, surface: 'wood' });
}

export function bollard(b, M, x, z) {
  if (M.crateBoard) { mooringBase(b, M, x, z); castBollard(b, M, x, z); } // the pier's cast pillar (src/pier_piles.js)
  else {
    b.add(M.steel, place(cylGeo(0.13, 0.16, 0.5, 14), x, 0.25, z));
    b.add(M.steel, place(cylGeo(0.2, 0.2, 0.07, 14), x, 0.53, z));
  }
  b.collider(x - 0.17, 0, z - 0.17, x + 0.17, 0.57, z + 0.17, { surface: 'metal' });
}

// Wooden shed with a door gap in the +x wall. ry must be 0 or PI/2.
export function hut(b, M, x, z, w = 3.2, d = 2.6, h = 2.3, ry = 0, roofMat = null) {
  const L = SURFACE.lightSeal, t = 0.1, dw = 0.95, seg = (d - 2 * t - dw) / 2;
  const parts = [
    [0, h / 2, -d / 2 + t / 2, w, h, t],
    [0, h / 2, d / 2 - t / 2, w, h, t],
    [-w / 2 + t / 2, h / 2, 0, t, h, d - 2 * t],
    [w / 2 - t / 2, h / 2, -(dw / 2 + seg / 2), t, h, seg],
    [w / 2 - t / 2, h / 2, dw / 2 + seg / 2, t, h, seg],
    [w / 2 - t / 2, h - 0.2, 0, t, 0.4, dw],
  ];
  const rot = Math.abs(Math.sin(ry)) > 0.5;
  const putVis = (mat, g) => { if (ry) g.rotateY(ry); g.translate(x, 0, z); b.add(mat, g); };
  for (const [px, py, pz, pw, ph, pd] of parts) {
    const g = boxGeo(pw, ph, pd, 0.012);
    g.translate(px, py, pz);
    putVis(M.wood, g);
    // Visual-only subterranean wall skirt under ground-touching segments to block low-sun shadow leaks.
    if (py - ph / 2 <= 0.01) {
      const sg = boxGeo(Math.max(0.04, pw - 2 * L.inset), L.skirt + L.overlap, Math.max(0.04, pd - 2 * L.inset), 0);
      sg.translate(px, (L.overlap - L.skirt) / 2, pz);
      sg.userData.lightSkirt = true;
      putVis(M.wood, sg);
    }
    const wx = rot ? pz : px, wz = rot ? -px : pz, cw = rot ? pd : pw, cd = rot ? pw : pd;
    // (shell: the walls of one hut, which explosives bring down together: src/struct_plan.js findShells)
    b.collider(x + wx - cw / 2, py - ph / 2, z + wz - cd / 2, x + wx + cw / 2, py + ph / 2, z + wz + cd / 2, { surface: 'wood' }).shell = `hut ${x} ${z}`;
  }
  const rMat = roofMat || M.paint(0.3, 0.34, 0.36);
  const slope = Math.tan(L.hutPitch);
  const ridgeY = h + 0.3 + (d / 4 + 0.12) * slope;
  const eaveY = h + 0.3 - (d / 4 - 0.12) * slope;
  for (const s of [-1, 1]) {
    const g = boxGeo(w + 0.5, 0.07, d / 2 + 0.4, 0.01);
    g.rotateX(s * L.hutPitch);
    g.translate(0, h + 0.3, s * (d / 4 + 0.12));
    putVis(rMat, g);
    // Solid eave filler closing the seam between the long wall top (h) and pitched roof underside.
    const eg = boxGeo(w - 2 * L.inset, L.hutEaveH, t - 2 * L.inset, 0);
    eg.translate(0, h + L.hutEaveH / 2 - L.hutGableOver, s * (d / 2 - t / 2));
    putVis(M.wood, eg);
  }
  // Solid ridge cap sealing the apex seam where the two pitched roof slabs meet.
  const rc = boxGeo(w + 0.5, L.hutRidgeH, L.hutRidgeW, 0.01);
  rc.translate(0, ridgeY - 0.02, 0);
  putVis(rMat, rc);
  // Solid triangular gable infills closing both +-x ends cleanly up to the roof rake.
  const tri = new THREE.Shape();
  tri.moveTo(-d / 2, h - L.hutGableOver);
  tri.lineTo(d / 2, h - L.hutGableOver);
  tri.lineTo(d / 2, Math.max(h, eaveY + 0.04));
  tri.lineTo(0, ridgeY + 0.02);
  tri.lineTo(-d / 2, Math.max(h, eaveY + 0.04));
  tri.closePath();
  for (const s of [-1, 1]) {
    const gg = new THREE.ExtrudeGeometry(tri, { depth: t - 2 * L.inset, bevelEnabled: false });
    gg.rotateY(Math.PI / 2);
    gg.translate(s * (w / 2 - t / 2) - (t - 2 * L.inset) / 2, 0, 0);
    putVis(M.wood, gg);
  }
}

// Small moored boat, visual only (it sits in the water outside the play area).
export function boat(b, M, x, z, ry = 0, color = [0.5, 0.2, 0.12], y = -1.5) {
  const hull = M.paint(color[0], color[1], color[2]);
  const add = (g, mat) => { if (ry) g.rotateY(ry); g.translate(x, y, z); b.add(mat, g); };
  add(place(boxGeo(4.4, 0.75, 1.7, 0.08), 0, 0.3, 0), hull);
  add(place(boxGeo(1.2, 0.7, 1.2, 0.08), 2.6, 0.36, 0), hull);
  add(place(boxGeo(1.4, 0.45, 1.3, 0.03), -0.9, 0.85, 0), M.paint(0.8, 0.8, 0.76));
  add(place(boxGeo(1.5, 0.06, 1.4, 0.01), -0.9, 1.1, 0), M.paint(0.25, 0.28, 0.3));
  add(place(boxGeo(0.08, 2.6, 0.08, 0.01), 0.9, 1.9, 0), M.wood);
  add(place(boxGeo(1.6, 0.06, 0.06, 0.01), 0.9, 2.5, 0), M.wood);
}

// Abandoned car (ry must be 0 or PI/2): a tarp-covered car model, or the built saloon.
function carBuild(b, M, x, z, ry = 0, color = [0.45, 0.08, 0.07], o = {}) {
  const rot = Math.abs(Math.sin(ry)) > 0.5;
  const covered = o.covered && !b.proceduralProps && placeProp(b, 'car_covered', x, 0, z, { fit: [1.8, 1.44, 4.36], ry: ry + Math.PI / 2 + (o.flip ? Math.PI : 0) });
  if (!covered) buildCar(b, M, x, z, ry, color, o);
  const ex = rot ? 0.92 : 2.2, ez = rot ? 2.2 : 0.92;
  b.collider(x - ex, 0, z - ez, x + ex, 1.46, z + ez, { surface: 'metal' });
}

export function guardrail(b, M, x0, z0, x1, z1, o = {}) {
  const h = o.h || 0.9, y = o.y || 0, alongX = Math.abs(x1 - x0) > Math.abs(z1 - z0);
  const len = alongX ? Math.abs(x1 - x0) : Math.abs(z1 - z0);
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  wBeamRail(b, M, cx, cz, len, alongX, o.face ?? -Math.sign(alongX ? cz : cx) ?? 1, h, y);
  const t = 0.08;
  if (alongX) b.collider(cx - len / 2, y, cz - t, cx + len / 2, y + h, cz + t, { bulletPass: true, surface: 'metal' });
  else b.collider(cx - t, y, cz - len / 2, cx + t, y + h, cz + len / 2, { bulletPass: true, surface: 'metal' });
}

// Steel arch truss running along X. Visual only.
export function truss(b, M, x0, x1, z, h = 9, mat = null) {
  const m = mat || M.paint(0.42, 0.16, 0.1);
  const len = x1 - x0, n = Math.max(4, Math.round(len / 5));
  const yAt = (t) => h * Math.sin(Math.PI * t);
  for (let i = 0; i <= n; i++) {
    const t = i / n, xa = x0 + len * t;
    b.box(m, xa, (1.2 + yAt(t)) / 2, z, 0.3, 1.2 + yAt(t), 0.3, { collide: false, c: 0.02 });
    if (i < n) {
      const t1 = (i + 1) / n, xb = x0 + len * t1, ya = 1.2 + yAt(t), yb = 1.2 + yAt(t1);
      const g = boxGeo(Math.hypot(xb - xa, yb - ya) + 0.2, 0.45, 0.45, 0.03);
      g.rotateZ(Math.atan2(yb - ya, xb - xa));
      g.translate((xa + xb) / 2, (ya + yb) / 2, z);
      b.add(m, g);
    }
  }
  b.box(m, x0 + len / 2, 1.0, z, len, 0.4, 0.4, { collide: false, c: 0.03 });
}

// Thin cable / rod between two points.
export function cable(b, M, x0, y0, z0, x1, y1, z1, r = 0.06) {
  const len = Math.hypot(x1 - x0, y1 - y0, z1 - z0);
  const g = boxGeo(r * 2, r * 2, len, 0);
  g.applyMatrix4(new THREE.Matrix4().lookAt(new THREE.Vector3(x0, y0, z0), new THREE.Vector3(x1, y1, z1), new THREE.Vector3(0, 1, 0)));
  g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  b.add(M.steel, g);
}

export function pylon(b, M, x, z, h = 26, base = -14) {
  const mat = M.paint(0.55, 0.56, 0.57);
  const H = h - base;
  for (const s of [-1, 1]) b.box(mat, x, base + H / 2, z + s * 2.4, 1.3, H, 1.3, { collide: false, c: 0.05 });
  for (const yy of [h * 0.35, h * 0.7, h - 0.5]) b.box(mat, x, yy, z, 1.0, 1.0, 6.1, { collide: false, c: 0.05 });
}

export function stoneWall(b, M, x, z, len, h, axis = 'x', o = {}) {
  const L = SURFACE.lightSeal, t = o.t || 0.9, y0 = o.y || 0;
  const w = axis === 'x' ? len : t, d = axis === 'x' ? t : len;
  b.box(M.stone, x, y0 + h / 2, z, w, h, d, { surface: 'stone', c: 0.03 });
  // Flush subterranean stone footing/plinth sealing the c:0.03 bottom chamfer groove & low-sun shadow leaks.
  const pw = w + (axis === 'x' ? 0 : 2 * L.wallPlinthOut), pd = d + (axis === 'x' ? 2 * L.wallPlinthOut : 0);
  b.box(M.stone, x, y0 + (L.wallPlinthH - L.skirt) / 2, z, pw, L.skirt + L.wallPlinthH, pd, { collide: false, lightSkirt: true });
  if (o.coping !== false) b.box(M.stone, x, y0 + h + 0.1, z, w + (axis === 'x' ? 0 : 0.2), 0.2, d + (axis === 'x' ? 0.2 : 0), { collide: false, c: 0.04 });
}

import { awningCloth } from './props_wind_fabric.js';
import { withoutMarks } from './damage_skip.js';

export function awning(b, M, x, z, w = 3.2, d = 2.4, h = 2.4, color = [0.6, 0.12, 0.1]) {
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.box(M.wood, x + sx * (w / 2 - 0.06), h / 2, z + sz * (d / 2 - 0.06), 0.09, h, 0.09, { collide: false, c: 0.01 });
  awningCloth(b, x, z, w, d, h, color);
}

// the colliders it adds never take building damage (src/damage_skip.js)
export const car = (b, ...rest) => withoutMarks(b, () => carBuild(b, ...rest));
