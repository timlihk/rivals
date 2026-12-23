// GEO-town: repairs and services in Old Town's street surfaces. Tarmac patches where the setts were dug up and
// filled (irregular, a few millimetres proud, one with a trench strip running to the pavement), and square cast-iron
// inspection covers in the pavements. Placed by hand on one half and point-mirrored through the fountain like the
// rest of the map; and a flush gutter of dressed stone along every kerb. Flush pieces in the plaster, ashlar and
// iron batches; nothing collides.
import * as THREE from 'three';
import { boxGeo, place } from './geo.js';
import { makeRng } from './textures.js';
import { isKerb } from './town_geo_foot.js';
import { GEO_GUTTER } from './config_town_geo.js';

// [x, z, length, width, yaw] on the m = 1 half; carriageway patches and pavement covers.
const PATCHES = [[-14.6, -2.2, 1.5, 1.1, -0.2], [-25.3, 17.5, 1.9, 1.2, 1.5], [-24.2, -26, 1.2, 0.9, 1.7], [-51, -2.8, 1.8, 1.6, 0.3]];
const TRENCH = [[-45.6, 3.4, 4.6, 0.42, 1.5708]];
const COVERS = [[-33.2, 6.4], [-19.2, -6.6], [-30.3, 21.5], [-19.7, -24.2], [-50.3, 6.5]];

// An irregular patch outline: a rounded quadrilateral with ragged edges, l x w, laid flat.
function patchGeo(rnd, l, w) {
  const s = new THREE.Shape(), n = 14;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2, c = Math.cos(a), sn = Math.sin(a);
    const sq = Math.pow(Math.abs(c), 0.35) * Math.sign(c), sz = Math.pow(Math.abs(sn), 0.35) * Math.sign(sn);
    const j = 0.86 + rnd() * 0.22, x = sq * l / 2 * j, y = sz * w / 2 * j;
    if (i) s.lineTo(x, y); else s.moveTo(x, y);
  }
  s.closePath();
  return new THREE.ShapeGeometry(s, 1).rotateX(-Math.PI / 2);
}

function cover(b, M, x, z, ry) {
  b.add(M.iron, place(boxGeo(0.7, 0.016, 0.7), x, 0.008, z, ry));
  b.add(M.iron, place(boxGeo(0.58, 0.02, 0.58), x, 0.012, z, ry));
  for (let k = -2; k <= 2; k++) b.add(M.iron, place(boxGeo(0.5, 0.008, 0.035), x, 0.024, z + k * 0.1, ry));
}

// Gutters: a flush strip of dressed stone on the carriageway side of every kerb run. The carriageways are the main
// street (centre line z = 0) and the two lanes (centre lines x = +-25).
export function gutterRuns(colliders, G = GEO_GUTTER) {
  const out = [];
  for (const c of colliders) {
    if (!isKerb(c)) continue;
    const lx = c.maxX - c.minX, lz = c.maxZ - c.minZ;
    if (lx >= lz) {
      const s = (c.minZ + c.maxZ) / 2 > 0 ? -1 : 1, edge = s < 0 ? c.minZ : c.maxZ;
      out.push({ x: (c.minX + c.maxX) / 2, z: edge + s * G.w / 2, l: lx, w: G.w });
    } else {
      const cx = (c.minX + c.maxX) / 2, lane = cx > 0 ? 25 : -25, s = lane > cx ? 1 : -1, edge = s < 0 ? c.minX : c.maxX;
      out.push({ x: edge + s * G.w / 2, z: (c.minZ + c.maxZ) / 2, l: G.w, w: lz });
    }
  }
  return out;
}

export function streetPatches(b, M, rich) {
  for (const g of gutterRuns(b.colliders)) b.add(M.stone, place(boxGeo(g.l, 0.008, g.w), g.x, GEO_GUTTER.y, g.z));
  if (!rich) return 0;
  const rnd = makeRng(4417), tar = [M.surface('plaster', 0x6f6a63), M.surface('plaster', 0x847e75)];
  let n = 0;
  for (const m of [1, -1]) {
    for (const [x, z, l, w, ry] of PATCHES) {
      b.add(tar[n % 2], place(patchGeo(rnd, l, w), x * m, 0.007, z * m, ry));
      n++;
    }
    for (const [x, z, l, w, ry] of TRENCH) b.add(tar[0], place(boxGeo(l, 0.01, w), x * m, 0.005, z * m, ry));
    for (const [x, z] of COVERS) cover(b, M, x * m, z * m, 0);
  }
  return n;
}
