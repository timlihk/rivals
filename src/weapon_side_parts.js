// Geometry helpers shared by the revolver and the knife: row grids (lofts, machined surfaces) as gun
// geometry, flat faces with holes, slotted screw heads and pins seen from the side.
import * as THREE from 'three';
import { add, cyl, lathe, normalize } from './weapon_geo.js';
import { R } from './weapon_kit.js';
import { socketHead } from './weapon_trim.js';
import { gridPositions } from './weapon_side_math.js';

// Gun geometry from rows of [x, y, z] points (see gridPositions). axis / wear: edge-wear marking.
export function gridGeo(rows, closed = false, flip = false, axis = null, wear = 0) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(gridPositions(rows, closed, flip), 3));
  return normalize(g, axis, wear);
}

// Flat face in the x-y plane at z (shape with holes), facing +z (front = false) or -z (front = true).
export function faceGeo(shape, z, towardMinusZ, segs = 24) {
  const g = new THREE.ShapeGeometry(shape, segs);
  if (towardMinusZ) g.rotateY(Math.PI);
  g.translate(0, 0, z);
  return normalize(g, null, 0);
}

// Circle path (for holes / outlines) of radius r at (x, y).
export function circlePath(x, y, r, Ctor = THREE.Path) {
  const p = new Ctor();
  p.absarc(x, y, r, 0, Math.PI * 2, false);
  return p;
}

// Recessed socket head on a side face: axis 'x', side = +1 / -1, at (x0 = face x, y, z). Socket clocking angle a.
export function screw(g, M, mat, side, x0, y, z, r = 0.0021, a = 0.6) {
  const head = socketHead(r,.0009).translate(0,0,-.00025).rotateZ(a);
  head.rotateY(side*Math.PI/2);
  add(g, head, mat, x0, y, z);
}

// Flush pin end (round, slightly domed) on a side face.
export function pin(g, mat, side, x0, y, z, r = 0.0014) {
  const head = lathe([[r, -0.0004], [r, 0], [r * 0.8, 0.0002], [0, 0.00025]], R(14));
  head.rotateY(side > 0 ? Math.PI / 2 : -Math.PI / 2);
  add(g, head, mat, x0, y, z);
}

// Cylinder along x through both sides (pins that show on both faces of a part).
export function crossPin(g, mat, w, y, z, r = 0.0014) { add(g, cyl(r, r, w, R(12), 'x'), mat, 0, y, z); }

// Swept tube (TubeGeometry) as gun geometry with light edge wear.
export function normalizeTube(g) { return normalize(g, null, 0.3); }

// Uniform edge wear (gd.x) over a whole part, e.g. a coated face that rubs off evenly.
export function setWear(g, w) { const gd = g.attributes.gd.array; for (let i = 0; i < gd.length; i += 3) gd[i] = w; return g; }
