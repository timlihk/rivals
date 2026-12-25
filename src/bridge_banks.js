// Iron Bridge, the far banks: woods on the rolling ground either side of the river, so the horizon is a treeline
// and not a bare slope. Near trees stand on trunks; far ones are crowns only. Lumpy low-polygon
// masses merged into one mesh that every tier draws.
// Nothing here has a collider, a navigation node or a shadow to cast on the play area; placement is a fixed
// function of position, so host and guest see the same woods.
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { tint } from './material_tint.js';

export const BANK_WOODS = Object.freeze({
  near: 92, far: 420, span: 520,   // metres from the river centre line, and half the run along the river
  road: 34,                        // |z| kept clear around the approach road and the office blocks
  cell: 11,                        // one candidate tree per cell of this size
  keep: 0.62,                      // share of a wood's cells that grow a tree
  coarse: 190, mesh: 24,           // crowns beyond this are 20-triangle solids; reach of the footing probe (m)
  crown: [3.4, 6.0], height: [8, 14], lump: 0.3, foot: 0.3, lift: 0.58, stem: 0.32, root: 1.5, lean: 0.16, // crown radius and tree height (m), share the crown's outline wanders, crown centre as a share of the height (far: its foot is in the ground; near: lifted on a trunk of this radius, rooted this deep, leaning up to this many radians)
  leaf: [0.4, 0.56, 0.34],          // tint over the bank's ground material (dark leaf green)
});

const hash = (x, z, k) => { const s = Math.sin(x * 127.1 + z * 311.7 + k * 74.7) * 43758.5453; return s - Math.floor(s); };
const lerp = (a, b, t) => a + (b - a) * t;

// Where trees stand: [x, z, crown radius, height], in clumps (a slow noise) with clearings between.
export function woodSites(side, clump) {
  const W = BANK_WOODS, out = [];
  for (let ax = W.near; ax < W.far; ax += W.cell) {
    const step = W.cell * (1 + (ax - W.near) / 160); // sparser toward the horizon, where crowns overlap anyway
    for (let z = -W.span; z <= W.span; z += step) {
      const i = Math.round(ax / W.cell), j = Math.round(z / step) + (side > 0 ? 0 : 977);
      const jx = ax + (hash(i, j, 1) - 0.5) * W.cell, jz = z + (hash(i, j, 2) - 0.5) * step;
      if (Math.abs(jz) < W.road + Math.max(0, 120 - jx) * 0.1) continue;
      if (clump(jx, jz) * hash(i, j, 3) < 1 - W.keep) continue;
      out.push([side * jx, jz, lerp(W.crown[0], W.crown[1], hash(i, j, 4)) * (1 + (jx - W.near) / 400), lerp(W.height[0], W.height[1], hash(i, j, 5))]);
    }
  }
  return out;
}

// The unit crown of a detail level, corners shared so that it shades smooth (welded once: a wood has ~1000).
const units = new Map();
function unitCrown(detail) {
  if (!units.has(detail)) units.set(detail, mergeVertices(new THREE.IcosahedronGeometry(1, detail)));
  return units.get(detail);
}

// One crown: a rounded, slightly uneven icosphere on its (unseen) trunk height, its foot sunk into the ground.
function crown([x, z, r, h], y, n, detail, centre) {
  const g = unitCrown(detail).clone(), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const k = 1 - BANK_WOODS.lump / 2 + BANK_WOODS.lump * hash(Math.round(p.getX(i) * 50) + n, Math.round(p.getZ(i) * 50), Math.round(p.getY(i) * 50));
    p.setXYZ(i, p.getX(i) * k * r, p.getY(i) * k * h * 0.5, p.getZ(i) * k * r);
  }
  g.translate(x, y + h * centre, z);
  g.computeVertexNormals();
  return g;
}

// A near tree's trunk: a leaning six-sided stem from below the ground into its crown.
function trunk([x, z, r, h], y, n) {
  const W = BANK_WOODS, top = h * W.lift, g = new THREE.CylinderGeometry(W.stem * 0.6, W.stem, top + W.root, 6, 1, true);
  g.translate(0, (top - W.root) / 2, 0);
  g.rotateZ((hash(n, 3, 1) - 0.5) * W.lean); g.rotateX((hash(n, 5, 2) - 0.5) * W.lean);
  g.translate(x, y, z);
  return g;
}

// The lowest ground near a tree: the far ground is a coarse mesh that cuts the corners of the height function, so
// a crown is set on the lowest of the heights around it and never hangs over a dip.
function footing(heightAt, x, z) {
  const d = BANK_WOODS.mesh;
  let y = Infinity;
  for (const dx of [-d, 0, d]) for (const dz of [-d, 0, d]) y = Math.min(y, heightAt(Math.abs(x + dx), z + dz));
  return y;
}

// One mesh, drawn on every tier: far crowns (beyond `coarse` metres) are 20-triangle solids.
export function bankWoods(b, M, bark, heightAt, clump) {
  const W = BANK_WOODS, crowns = [], trunks = [];
  for (const side of [-1, 1]) {
    woodSites(side, clump).forEach((s, n) => {
      const y = footing(heightAt, s[0], s[1]), near = Math.abs(s[0]) <= W.coarse;
      crowns.push(crown(s, y, n, near ? 1 : 0, near ? W.lift : W.foot));
      if (near) trunks.push(trunk(s, y, n));
    });
  }
  if (crowns.length) {
    const leaf = tint(M.sand, ...W.leaf);
    leaf.userData.noShadow = true; // beyond the sun's shadow box: one mesh this wide would be drawn into it every frame
    b.add(leaf, mergeGeometries(crowns));
  }
  if (trunks.length) b.add(bark, mergeGeometries(trunks)); // the banks' own rock material: no new batch
  return crowns.length;
}
