// Old Town's sandbag walls (round 4). The shared builder stacks bevelled boxes, which in the low sun read as a pile
// of yellow bricks. Here each bag is a filled sack: a flattened cushion that sags over the bag below, laid in a
// running bond with a little yaw and droop, in dull hessian. The collider is the shared builder's, to the number.
import * as THREE from 'three';
import { makeRng } from './textures.js';
import { geoRich } from './town_geo.js';

export const TOWN_BAG = Object.freeze({ len: 0.56, row: 0.15, t: 0.62, h: 1.05, square: 0.42, tone: 0x8a8068 });

// One sack centred on the origin, lx long, ly high, lz deep: a sphere squared off (exponent `square`) so it has a
// flat top and bottom and rounded ends, with its seam ends pinched.
export function sackGeo(lx, ly, lz, rich = true) {
  const g = new THREE.SphereGeometry(0.5, rich ? 10 : 8, rich ? 6 : 4), p = g.attributes.position, e = TOWN_BAG.square;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) * 2, y = p.getY(i) * 2, z = p.getZ(i) * 2;
    const sx = Math.sign(x) * Math.pow(Math.abs(x), e), sy = Math.sign(y) * Math.pow(Math.abs(y), e * 0.7), sz = Math.sign(z) * Math.pow(Math.abs(z), e);
    const pinch = 1 - 0.45 * Math.pow(Math.abs(sx), 5); // the sewn ends are thinner than the belly
    p.setXYZ(i, sx * lx / 2, sy * ly / 2 * pinch, sz * lz / 2 * (0.9 + 0.1 * pinch));
  }
  g.computeVertexNormals();
  return g;
}

export function townSandbags(b, M, x, z, len, axis = 'x') {
  const B = TOWN_BAG, rows = Math.max(1, Math.round(B.h / B.row)), rnd = makeRng(Math.round(Math.abs(x * 13 + z * 7)) + 5);
  const mat = M.surface('plaster', B.tone), rich = geoRich(), rh = B.h / rows;
  for (let r = 0; r < rows; r++) {
    const off = (r % 2) * B.len / 2, n = Math.floor((len - off) / B.len);
    for (let i = 0; i < n; i++) {
      const a = -len / 2 + off + B.len * (i + 0.5), y = r * rh + rh / 2;
      const g = sackGeo(B.len * (1.0 + rnd() * 0.08), rh * 1.32, B.t * (0.84 + rnd() * 0.1), rich);
      g.rotateZ((rnd() - 0.5) * 0.06); g.rotateY((rnd() - 0.5) * 0.14);
      if (axis === 'x') g.translate(x + a, y, z); else { g.rotateY(Math.PI / 2); g.translate(x, y, z + a); }
      b.add(mat, g);
    }
  }
  if (axis === 'x') b.collider(x - len / 2, 0, z - B.t / 2, x + len / 2, B.h, z + B.t / 2, { surface: 'sand' });
  else b.collider(x - B.t / 2, 0, z - len / 2, x + B.t / 2, B.h, z + len / 2, { surface: 'sand' });
}
