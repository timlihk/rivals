// Street surfaces of the Hong Kong Central map: paving everywhere, asphalt for every OSM road (ribbons of
// the mapped width, world-space UVs so overlaps are seamless), the play area's carriageways laid exactly
// between the kerbs (tram tracks included), raised granite kerbs and the solid ground collider.
import * as THREE from 'three';
import { planeGeo, place, boxGeo } from './geo.js';
import { hkData } from './hk_data.js';
import { HK_BOUNDS, HK_STREET, HK_MARK } from './hk_config.js';
import { hkFoot } from './step_ground.js';
import { litPavement } from './hk_light.js';
import { hkTint as tint } from './hk_geo.js';

const S = HK_STREET;
const ROAD_Y = 0.004, FAR = 420;

// Flat ribbon along a polyline, `w` wide, at height y (quads per segment, metre UVs from world x / z).
export function ribbon(pts, w, y = ROAD_Y) {
  const pos = [], uv = [], idx = [];
  for (let i = 1; i < pts.length; i++) {
    const [ax, az] = pts[i - 1], [bx, bz] = pts[i], L = Math.hypot(bx - ax, bz - az);
    if (L < 0.05) continue;
    const ex = (bx - ax) / L * 0.6, ez = (bz - az) / L * 0.6; // overlap the joins a little
    const nx = -(bz - az) / L * w / 2, nz = (bx - ax) / L * w / 2, base = pos.length / 3;
    for (const [x, z] of [[ax - ex + nx, az - ez + nz], [ax - ex - nx, az - ez - nz], [bx + ex - nx, bz + ez - nz], [bx + ex + nx, bz + ez + nz]]) { pos.push(x, y, z); uv.push(x, -z); }
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  for (let i = 0, n = g.attributes.normal; i < n.count; i++) n.setXYZ(i, 0, 1, 0);
  return g;
}

const rect = (mat, b, x0, z0, x1, z1, y = ROAD_Y) => b.add(mat, place(planeGeo(x1 - x0, z1 - z0, (x0 + x1) / 2, (z0 + z1) / 2), (x0 + x1) / 2, y, (z0 + z1) / 2));

export function streetMaterials(M) {
  return {
    asphalt: litPavement(M.asphalt),
    paving: litPavement(tint(M.floor, 1.0, 0.985, 0.96)),
    kerb: tint(M.kerbStone || M.stone, 0.72, 0.72, 0.7),
    square: tint(M.stone, 0.92, 0.88, 0.82),
  };
}

// The paving sheet with the carriageways cut out of it. One sheet under everything put the asphalt 4 mm above a
// coplanar surface, which the depth buffer (near plane 0.07 m) cannot separate beyond some 15 m: on foot that is a
// far strip seen edge on, from the drone it was the whole road changing to paving and back from frame to frame.
// Cells of the grid through every hole edge, [x0, z0, x1, z1], minus those inside a hole; a hole is the carriageway
// drawn in by `lap`, so that the asphalt still overlaps the paving's edge and no gap can open between the two.
export function pavingCells(far, holes, lap = 0.02) {
  const cut = holes.map(([x0, z0, x1, z1]) => [Math.max(-far, x0 + lap), Math.max(-far, z0 + lap), Math.min(far, x1 - lap), Math.min(far, z1 - lap)]).filter((h) => h[2] > h[0] && h[3] > h[1]);
  const marks = (lo, hi) => [...new Set([-far, far, ...cut.flatMap((h) => [h[lo], h[hi]])])].sort((p, q) => p - q);
  const xs = marks(0, 2), zs = marks(1, 3), cells = [];
  for (let i = 1; i < xs.length; i++) for (let j = 1; j < zs.length; j++) {
    const cx = (xs[i - 1] + xs[i]) / 2, cz = (zs[j - 1] + zs[j]) / 2;
    if (!cut.some((h) => cx > h[0] && cx < h[2] && cz > h[1] && cz < h[3])) cells.push([xs[i - 1], zs[j - 1], xs[i], zs[j]]);
  }
  return cells;
}

// The play area's carriageways and the Chater Road band beyond the north edge: [x0, z0, x1, z1, y]
export const CARRIAGEWAYS = [
  [-FAR / 3, S.dvrc.northKerb, FAR / 3, S.dvrc.southKerb, ROAD_Y],              // Des Voeux Road Central, kerb to kerb, past the edges
  [S.iceHouse.westKerb, -FAR / 3, S.iceHouse.eastKerb, S.dvrc.northKerb, ROAD_Y], // Ice House Street
  [-FAR / 3, -FAR / 3 + 40, FAR / 3, S.chater.southKerb, 0.002],                // Chater Road
];

export function buildStreets(b, M, P) {
  const B = HK_BOUNDS;
  for (const [x0, z0, x1, z1] of pavingCells(FAR, CARRIAGEWAYS)) rect(P.paving, b, x0, z0, x1, z1, 0);
  b.collider(-FAR, -8, -FAR, FAR, 0, FAR, { surface: 'concrete', footAt: hkFoot });
  // data roads away from the play area (the play area's own carriageways are laid below)
  const inside = (x, z) => x > B.minX - 1 && x < B.maxX + 1 && z > B.minZ - 1 && z < B.maxZ + 1;
  for (const r of hkData().roads) {
    if (r.bridge || r.layer > 0) continue;
    const segs = [];
    let cur = null;
    for (let i = 1; i < r.pts.length; i++) {
      const p = r.pts[i - 1], q = r.pts[i];
      if (inside((p[0] + q[0]) / 2, (p[1] + q[1]) / 2)) { cur = null; continue; }
      if (!cur) { cur = [p]; segs.push(cur); }
      cur.push(q);
    }
    for (const s of segs) b.add(P.asphalt, ribbon(s, r.width));
  }
  // Des Voeux Road Central (kerb to kerb) and Ice House Street inside the play area, past the edges
  for (const [x0, z0, x1, z1, y] of CARRIAGEWAYS) rect(P.asphalt, b, x0, z0, x1, z1, y);
  kerbs(b, P, M.hkCentral);
}

// Granite kerbs: a 0.3 m strip, 0.14 m high, along each carriageway edge, broken at the junction.
function kerbs(b, P, rich) {
  const h = S.kerbH, t = 0.3, B = HK_BOUNDS, d = S.dvrc, ih = S.iceHouse;
  const run = (x0, z0, x1, z1, o = { surface: 'stone', c: 0.02 }) => b.box(P.kerb, (x0 + x1) / 2, h / 2, (z0 + z1) / 2, Math.max(t, x1 - x0), h, Math.max(t, z1 - z0), o);
  // Central: the kerb is drawn dropped at the mapped crossing (two taper stones and a flush length); the
  // collider stays the one straight box it always was, so nothing about walking or cover changes.
  const dropped = (x0, z0, x1) => {
    const [c0, c1] = HK_MARK.zebraX, a = c0 - 1.1, e = c1 + 1.1, zc = z0 + t / 2;
    run(x0, z0, a, z0 + t, { collide: false, c: 0.02 }); run(e, z0, x1, z0 + t, { collide: false, c: 0.02 });
    b.add(P.kerb, place(boxGeo(c1 - c0 + 1, 0.03, t), (c0 + c1) / 2, 0.015, zc));
    for (const [p, q] of [[a, c0 - 0.5], [e, c1 + 0.5]]) { // taper stone: full height at p, flush at q
      const g = boxGeo(Math.abs(q - p), h, t), v = g.attributes.position, m = (p + q) / 2;
      for (let i = 0; i < v.count; i++) if (v.getY(i) > 0 && (v.getX(i) > 0) === (q > p)) v.setY(i, 0.03 - h / 2);
      b.add(P.kerb, place(g, m, h / 2, zc));
    }
    b.collider(x0, 0, z0, x1, h, z0 + t, { surface: 'stone' });
  };
  if (rich) { dropped(ih.eastKerb, d.northKerb - t, B.maxX + 6); dropped(B.minX - 6, d.southKerb, B.maxX + 6); } else {
  run(ih.eastKerb, d.northKerb - t, B.maxX + 6, d.northKerb);           // north side of Des Voeux Rd
  run(B.minX - 6, d.southKerb, B.maxX + 6, d.southKerb + t);           // south side
  }
  run(ih.eastKerb, S.chater.southKerb + 0.6, ih.eastKerb + t, d.northKerb - t); // east side of Ice House St
  run(ih.westKerb - t, S.chater.southKerb + 0.6, ih.westKerb, d.northKerb - 3); // west side (Alexandra House)
  run(B.minX - 6, S.chater.southKerb, B.maxX + 6, S.chater.southKerb + t);      // Chater Road kerb (north edge)
}
