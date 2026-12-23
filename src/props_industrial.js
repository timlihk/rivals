// Visual-only industrial set pieces: street lamp, rail-mounted gantry crane and pitched-roof warehouses.
// None of these add colliders; callers keep the gameplay boxes they always had.
import * as THREE from 'three';
import { boxGeo, cylGeo, place, beamGeo, rodGeo } from './geo.js';
import { placeProp, hasProp } from './assets_props.js';
import { container } from './props_container.js';
import { registryOf } from './destruct_registry.js';

const turn = (g, ry, x, y, z) => { if (ry) g.rotateY(ry); g.translate(x, y, z); return g; };

// ------------------------------------------------------------------ street lamp (galvanised pole, curved arm, cobra head)
export function lampPost(b, M, x, z, h = 9, ry = 0, y = 0) {
  const pole = M.paint(0.52, 0.54, 0.55);
  b.add(M.wall, place(cylGeo(0.24, 0.27, 0.16, 12), x, y + 0.08, z));
  b.add(pole, place(boxGeo(0.34, 0.035, 0.34, 0.006), x, y + 0.175, z));
  b.add(pole, place(cylGeo(0.065, 0.115, h - 0.5, 10), x, y + 0.19 + (h - 0.5) / 2, z));
  // arm: quarter bend of radius R from the pole top, then a straight run to the luminaire
  const R = 0.55, top = h - 0.31 - R, pts = [];
  for (let i = 0; i <= 5; i++) { const a = (i / 5) * Math.PI / 2; pts.push([R - R * Math.cos(a), top + R * Math.sin(a)]); }
  pts.push([1.25, top + R + 0.06]);
  for (let i = 0; i + 1 < pts.length; i++) b.add(pole, turn(rodGeo(pts[i][0], pts[i][1], 0, pts[i + 1][0], pts[i + 1][1], 0, 0.045, 8), ry, x, y, z));
  const hy = top + R + 0.02;
  b.add(pole, turn(place(boxGeo(0.78, 0.13, 0.34, 0.05), 1.45, hy, 0), ry, x, y, z));
  b.add(pole, turn(place(boxGeo(0.3, 0.09, 0.22, 0.03), 1.0, hy + 0.01, 0), ry, x, y, z));
  const reg = registryOf(b), drawLens = () => b.add(M.lampOff, turn(place(boxGeo(0.6, 0.03, 0.26, 0.01), 1.48, hy - 0.07, 0), ry, x, y, z));
  if (reg) reg.decor('lampFit', reg.capture(drawLens)); else drawLens();
}

// ------------------------------------------------------------------ rail-mounted gantry crane (east of the yard)
function craneLegs(b, M, cx, cz, yel, sill = 1.0, flush = false) {
  const L = [cx - 5, cx + 5], Z = [cz - 14, cz + 14];
  for (const z of Z) {
    for (const x of L) b.box(yel, x, 12.3, z, 0.9, 23.4, 0.9, { collide: false, c: 0.04 });
    b.box(yel, cx, sill, z, 12.4, 0.9, 1.3, { collide: false, c: 0.04 }); // sill beam
    b.box(yel, cx, 24.4, z, 12.4, 1.1, 1.1, { collide: false, c: 0.04 }); // portal beam
    b.add(yel, beamGeo(cx - 4.6, 2.2, z, cx + 4.6, 23.6, z, 0.36, 0.36, 0.02)); // X bracing
    b.add(yel, beamGeo(cx + 4.6, 2.2, z, cx - 4.6, 23.6, z, 0.36, 0.36, 0.02));
    for (const x of L) for (const s of [-0.9, 0.9]) {
      const w = cylGeo(0.42, 0.42, 0.34, 16); w.rotateX(Math.PI / 2); w.translate(x + s, 0.42, z); b.add(M.steel, w);
    }
    // crane rail: standing 16 cm proud by default; `flush` lays it in the slab (top 1.5 cm up) where
    // people walk across it
    if (flush) b.box(M.steel, cx + 18, 0.0075, z, 60, 0.015, 0.22, { collide: false });
    else b.box(M.steel, cx + 18, 0.08, z, 60, 0.16, 0.3, { collide: false });
  }
  for (const x of L) b.box(yel, x, 12.6, cz, 0.7, 0.7, 28, { collide: false, c: 0.03 }); // mid ties
  // power cable reel on the outside of one leg (1.15 m radius clears adjacent container stacks on Port)
  const reel = cylGeo(1.15, 1.15, 0.35, 24); reel.rotateZ(Math.PI / 2); reel.translate(cx + 5.8, 3.0, cz - 14); b.add(M.steel, reel);
  const hub = cylGeo(0.45, 0.45, 0.6, 16); hub.rotateZ(Math.PI / 2); hub.translate(cx + 5.8, 3.0, cz - 14); b.add(yel, hub);
}

function craneGirders(b, M, cx, cz, yel) {
  for (const x of [cx - 1.3, cx + 1.3]) {
    b.box(yel, x, 25.6, cz, 0.9, 1.5, 46, { collide: false, c: 0.04 });
    b.box(M.steel, x, 26.42, cz, 0.12, 0.14, 46, { collide: false }); // trolley rail
    b.box(M.rail, x + Math.sign(x - cx) * 0.62, 27.4, cz, 0.05, 0.05, 46, { collide: false }); // walkway handrail
  }
  for (let z = -22; z <= 22; z += 2.2) for (const x of [cx - 1.92, cx + 1.92]) b.box(M.rail, x, 26.9, cz + z, 0.04, 1.0, 0.04, { collide: false });
  for (let z = -21; z <= 21; z += 6) b.box(yel, cx, 25.0, cz + z, 2.6, 0.3, 0.3, { collide: false });
  b.box(M.paint(0.82, 0.82, 0.8), cx, 28.0, cz - 20.5, 4.4, 3.2, 4.6, { collide: false, c: 0.05 }); // machinery house
}

function craneTrolley(b, M, cx, cz, yel) {
  const tz = cz + 6, ty = 26.5;
  b.box(yel, cx, ty + 0.35, tz, 3.6, 0.7, 3.4, { collide: false, c: 0.04 });
  const drum = cylGeo(0.55, 0.55, 2.58, 20); drum.rotateZ(Math.PI / 2); drum.translate(cx, ty + 1.3, tz - 0.6); b.add(M.steel, drum);
  const axle = cylGeo(0.14, 0.14, 2.85, 12); axle.rotateZ(Math.PI / 2); axle.translate(cx, ty + 1.3, tz - 0.6); b.add(M.steel, axle);
  for (const s of [-1, 1]) b.box(yel, cx + s * 1.35, ty + 1.2, tz - 0.6, 0.2, 1.3, 1.3, { collide: false, c: 0.02 });
  b.box(M.paint(0.82, 0.82, 0.8), cx, ty + 1.45, tz + 0.9, 3.0, 1.6, 1.4, { collide: false, c: 0.04 }); // hoist motor house
  b.box(yel, cx - 2.5, ty - 2.1, tz + 0.4, 1.7, 2.0, 1.9, { collide: false, c: 0.05 }); // operator cab
  b.box(M.glass, cx - 2.5, ty - 2.2, tz + 1.36, 1.5, 1.2, 0.04, { collide: false });
  b.box(yel, cx - 1.8, ty - 0.6, tz + 0.4, 0.3, 1.2, 0.3, { collide: false });
  // hoist ropes down to the headblock, spreader and a box in the twistlocks
  const sy = 14.6;
  for (const sx of [-1.1, 1.1]) for (const sz of [-0.4, 0.4]) b.add(M.steel, rodGeo(cx + sx * 0.5, ty, tz + sz, cx + sx, sy + 0.7, tz + sz, 0.025, 6));
  b.box(yel, cx, sy + 0.48, tz, 2.6, 0.68, 1.2, { collide: false, c: 0.03 });
  b.box(yel, cx, sy, tz, 6.06, 0.4, 2.3, { collide: false, c: 0.03 });
  container(b, M, cx, tz, { len: 6.06, axis: 'x', color: 'blue', y: sy - 0.2 - 2.59, seed: 7, collide: false, far: true });
}

// o.sill: height of the sill beams between the legs (raise it where people walk under the crane).
export function gantryCrane(b, M, cx = 49, cz = 0, o = {}) {
  const yel = M.paint(0.72, 0.42, 0.08);
  craneLegs(b, M, cx, cz, yel, o.sill, o.flushRail);
  craneGirders(b, M, cx, cz, yel);
  craneTrolley(b, M, cx, cz, yel);
}

// ------------------------------------------------------------------ warehouse / shed with a pitched roof
// Local frame: width w along x (ridge direction), depth d along z, front wall (doors) at +z.
// The whole building is turned by ry (multiples of PI/2) and placed at (cx, cz).
function gable(w, d, h, rise, t) {
  const s = new THREE.Shape();
  s.moveTo(-d / 2, h); s.lineTo(d / 2, h); s.lineTo(0, h + rise); s.lineTo(-d / 2, h);
  const g = new THREE.ExtrudeGeometry(s, { depth: t, bevelEnabled: false });
  g.translate(0, 0, -t / 2);
  g.rotateY(Math.PI / 2);
  return g;
}

function shedShell(add, M, w, d, h, rise, wallMat, roofMat) {
  const t = 0.3;
  add(wallMat, place(boxGeo(w, h, t, 0, 0, h / 2, 0), 0, h / 2, d / 2 - t / 2));
  add(wallMat, place(boxGeo(w, h, t, 0, 0, h / 2, 0), 0, h / 2, -d / 2 + t / 2));
  for (const s of [-1, 1]) {
    add(wallMat, place(boxGeo(t, h, d - 2 * t, 0, 0, h / 2, 0), s * (w / 2 - t / 2), h / 2, 0));
    add(wallMat, place(gable(w, d - 0.02, h, rise, t), s * (w / 2 - t / 2), 0, 0));
  }
  const half = d / 2 + 0.5, slope = Math.atan2(rise, d / 2), run = Math.hypot(half, rise * half / (d / 2));
  const eaveY = h - 0.5 * rise / (d / 2), pipeMat = M.paint(0.42, 0.44, 0.45);
  for (const s of [-1, 1]) {
    const g = boxGeo(w + 0.8, 0.14, run, 0.01);
    g.translate(0, 0, s * run / 2);
    g.rotateX(s * slope);
    g.translate(0, h + rise + 0.07, 0);
    add(roofMat, g);
    add(pipeMat, place(boxGeo(w + 0.8, 0.16, 0.18, 0.02), 0, eaveY - 0.04, s * (d / 2 + 0.44))); // gutter under eave
    for (const sx of [-1, 1]) {
      const px = sx * (w / 2 - 0.08);
      add(pipeMat, place(cylGeo(0.07, 0.07, eaveY, 8), px, eaveY / 2, s * (d / 2 + 0.06))); // downspout on wall
      add(pipeMat, place(boxGeo(0.14, 0.14, 0.44, 0.01), px, eaveY - 0.06, s * (d / 2 + 0.25))); // swan-neck elbow to gutter
    }
  }
  add(M.steel, place(boxGeo(w + 0.8, 0.2, 0.5, 0.03), 0, h + rise + 0.12, 0)); // ridge cap
  add(M.wall, place(boxGeo(w + 0.1, 0.7, d + 0.1, 0.02), 0, 0.35, 0)); // concrete plinth
}

function shedFront(add, M, w, d, h, doors) {
  const z = d / 2 + 0.02, frame = M.paint(0.2, 0.22, 0.24);
  for (let x = -w / 2 + 6; x < w / 2 - 1; x += 6) {
    if (doors.some((dr) => Math.abs(x - dr.x) < dr.w / 2 + 0.4)) continue;
    add(frame, place(boxGeo(0.35, h - 0.7, 0.18, 0.02), x, (h + 0.7) / 2, z + 0.06)); // steel columns
  }
  for (let x = -w / 2 + 2; x < w / 2 - 2; x += 4) {
    if (doors.some((dr) => Math.abs(x - dr.x) < dr.w / 2 + 2)) continue;
    add(M.glass, place(boxGeo(2.6, 0.9, 0.06, 0.01), x, h - 1.6, z));
    add(frame, place(boxGeo(2.8, 0.1, 0.1, 0.01), x, h - 2.1, z + 0.03));
  }
  for (const dr of doors) shedDoor(add, M, dr, z, frame);
}

function shedDoor(add, M, dr, z, frame) {
  add(frame, place(boxGeo(dr.w + 0.6, 0.5, 0.3, 0.03), dr.x, dr.h + 0.25, z + 0.1)); // roller box
  for (const s of [-1, 1]) add(frame, place(boxGeo(0.25, dr.h, 0.22, 0.02), dr.x + s * (dr.w / 2 + 0.12), dr.h / 2, z + 0.06));
  add(M.paint(0.8, 0.6, 0.08), place(boxGeo(dr.w + 0.6, 0.14, 0.32, 0.01), dr.x, dr.h + 0.57, z + 0.1));
  const n = Math.max(1, Math.round(dr.w / 2.6)), pw = dr.w / n;
  if (!hasProp('shutter')) { add(M.paint(0.16, 0.18, 0.2), place(boxGeo(dr.w, dr.h, 0.1, 0), dr.x, dr.h / 2, z)); return; }
  for (let i = 0; i < n; i++) {
    const key = (i + Math.round(dr.x)) % 3 === 1 && hasProp('shutter_graffiti') ? 'shutter_graffiti' : 'shutter';
    add(null, { prop: key, x: dr.x - dr.w / 2 + pw * (i + 0.5), z: z - 0.2, fit: [pw + 0.02, dr.h, 0.3] });
  }
}

// o: { color: [r,g,b], roof: [r,g,b], rise, doors: [{ x, w, h }], ry }
export function shed(b, M, cx, cz, w, d, h, o = {}) {
  const c = o.color || [0.61, 0.63, 0.66], rc = o.roof || [c[0] * 0.7, c[1] * 0.7, c[2] * 0.72];
  const wallMat = M.corr(c[0], c[1], c[2]), roofMat = M.corr(rc[0], rc[1], rc[2]);
  const ry = o.ry || 0, rise = o.rise ?? d * 0.12;
  const add = (mat, g) => {
    if (g.prop) {
      const p = new THREE.Vector3(g.x, 0, g.z).applyAxisAngle(new THREE.Vector3(0, 1, 0), ry);
      placeProp(b, g.prop, cx + p.x, 0, cz + p.z, { fit: g.fit, ry });
      return;
    }
    b.add(mat, turn(g, ry, cx, 0, cz));
  };
  shedShell(add, M, w, d, h, rise, wallMat, roofMat);
  shedFront(add, M, w, d, h, o.doors || []);
}
