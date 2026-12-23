// Architectural sections in metres, oriented by their outward wall normal.
import * as THREE from 'three';
import { boxGeo, place, rodGeo } from './geo.js';

export const faceAngle = { '-z': Math.PI, '+z': 0, '+x': Math.PI / 2, '-x': -Math.PI / 2 };
export function facade(b, x, z, angle) {
  const s = Math.sin(angle),
    c = Math.cos(angle);
  const point = (u, y, k) => [x + c * u + s * k, y, z - s * u + c * k];
  const add = (mat, g, u = 0, y = 0, k = 0) => b.add(mat, place(g, ...point(u, y, k), angle));
  return {
    base: b,
    point,
    add,
    angle,
    box: (mat, u, y, k, w, h, d) => add(mat, boxGeo(w, h, d), u, y, k),
    rod: (mat, a, e, r) => b.add(mat, rodGeo(...point(...a), ...point(...e), r, r < 0.0125 ? 4 : r < 0.02 ? 5 : 7)),
  };
}
export function wallFace(b, side, face, along) {
  const xside = side[1] === 'x';
  return facade(b, xside ? face : along, xside ? along : face, faceAngle[side]);
}
export function turnProfile(points, segments = 40) {
  const g = new THREE.LatheGeometry(
    points.map(([r, y]) => new THREE.Vector2(r, y)),
    segments
  );
  const uv = g.attributes.uv,
    p = g.attributes.position;
  const r = Math.max(...points.map((pt) => pt[0]));
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * Math.PI * 2 * r, p.getY(i) + Math.hypot(p.getX(i), p.getZ(i)));
  return g;
}
export function archShape(radius, spring) {
  const s = new THREE.Shape();
  s.moveTo(-radius, 0);
  s.lineTo(radius, 0);
  s.lineTo(radius, spring);
  s.absarc(0, spring, radius, 0, Math.PI, false);
  s.closePath();
  return s;
}
export function archStones(F, M, u, y, k, r, thick, depth, n = 13) {
  for (let i = 0; i < n; i++) {
    const from = (i * Math.PI) / n + 0.007,
      to = ((i + 1) * Math.PI) / n - 0.007,
      outer = r + thick * (i === n >> 1 ? 1.2 : 1);
    const s = new THREE.Shape();
    s.absarc(0, 0, outer, from, to, false);
    s.lineTo(r * Math.cos(to), r * Math.sin(to));
    s.absarc(0, 0, r, to, from, true);
    s.closePath();
    const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false, curveSegments: 2 });
    F.add(M.dressed, g, u, y, k);
  }
}
// True pitched surface UVs with rows measured up the slope and ribs running down it.
export function roof(b, M, x, z, w, d, eaves, rise, gable = true, gableMat = M.plaster) {
  const half = d / 2,
    slope = Math.hypot(half, rise);
  for (const s of [-1, 1]) {
    // The far rows' outward slopes face away from the town and are never seen: they stay plain. Blocks past
    // the walls east and west are far enough for the coarser tile.
    const detailed = Math.abs(z) < 54 && !(Math.abs(z) >= 46 && s === Math.sign(z)),
      tiles = Math.round(w / 0.23),
      near = Math.abs(z) < 46 && Math.abs(x) < 66,
      ribs = detailed ? tiles * (near ? 4 : 2) : 1;
    const g = new THREE.PlaneGeometry(w, slope, ribs, 1);
    if (detailed) {
      const pos = g.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const phase = (i % (ribs + 1)) * (near ? 0.5 : 1) * Math.PI;
        pos.setZ(i, 0.021 + 0.031 * Math.cos(phase));
      }
      g.computeVertexNormals();
    }
    g.rotateX(-Math.PI / 2 + s * Math.atan2(rise, half));
    g.translate(x, eaves + rise / 2, z + (s * half) / 2);
    const uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w, uv.getY(i) * slope * s);
    b.add(M.roof, g);
    b.add(M.darkWood, boxGeo(w, 0.16, 0.17).translate(x, eaves - 0.02, z + s * half));
    if (detailed) {
      // Hollow barrel-tile mouths cast a scalloped shadow below the verge.
      for (let i = 0; i < tiles; i++) {
        const cap = new THREE.CylinderGeometry(0.097, 0.104, 0.38, near ? 6 : 4, 1, true, 0, Math.PI);
        cap.rotateZ(Math.PI / 2);
        cap.rotateY(Math.PI / 2);
        cap.rotateX(s * Math.atan2(rise, half));
        cap.translate(x + ((i + 0.5) * w) / tiles - w / 2, eaves + 0.02, z + s * (half - 0.055));
        b.add(M.roof, cap);
        // An ochre fired edge and a dark throat at the underside of each tile.
        const end = new THREE.RingGeometry(.081,.104,near ? 6 : 4,1,0,Math.PI);
        end.rotateY(s>0?0:Math.PI);
        end.translate(x+((i+.5)*w)/tiles-w/2,eaves+.031,z+s*(half+.115));
        b.add(M.tileEdge,end);
      }
    }
  }
  if (gable)
    for (const s of [-1, 1]) {
      const shape = new THREE.Shape();
      shape.moveTo(-half, 0);
      shape.lineTo(half, 0);
      shape.lineTo(0, rise);
      shape.closePath();
      const g = new THREE.ShapeGeometry(shape);
      g.rotateY((s * Math.PI) / 2);
      g.translate(x + s * (w / 2 - 0.09), eaves, z);
      b.add(gableMat, g);
    }
  b.add(M.roof, rodGeo(x - w / 2, eaves + rise, z, x + w / 2, eaves + rise, z, 0.115, 12));
}
