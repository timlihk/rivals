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

// The unit crown of a detail level, corners shared so that it shades smooth (welded once: a wood has ~1000):
// its positions, uvs and triangle corners as plain arrays, and each corner's lump key.
const units = new Map();
function unitCrown(detail) {
  if (!units.has(detail)) {
    const g = mergeVertices(new THREE.IcosahedronGeometry(1, detail)), p = g.attributes.position.array, keys = new Float64Array(p.length);
    for (let i = 0; i < p.length; i += 3) { keys[i] = Math.round(p[i] * 50); keys[i + 1] = Math.round(p[i + 2] * 50); keys[i + 2] = Math.round(p[i + 1] * 50); }
    units.set(detail, { pos: p, uv: g.attributes.uv.array, index: g.index.array, keys, count: p.length / 3 });
  }
  return units.get(detail);
}

// Room for every crown of a wood in one geometry. Written straight into the arrays: cloning, shaping and merging
// one small geometry per tree was a third of the map's build time.
function crownBuffers(list) {
  let verts = 0, corners = 0;
  for (const c of list) { const u = unitCrown(c.detail); verts += u.count; corners += u.index.length; }
  return { pos: new Float32Array(verts * 3), nor: new Float32Array(verts * 3), uv: new Float32Array(verts * 2), index: new Uint32Array(corners), v: 0, i: 0 };
}

// One crown: a rounded, slightly uneven icosphere on its (unseen) trunk height, its foot sunk into the ground.
// Normals are the area-weighted face normals at each shared corner (what computeVertexNormals gives).
function crown(out, [x, z, r, h], y, n, detail, centre) {
  const u = unitCrown(detail), P = out.pos, N = out.nor, o = out.v * 3, cy = y + h * centre, L = BANK_WOODS.lump;
  for (let i = 0; i < u.count * 3; i += 3) {
    const k = 1 - L / 2 + L * hash(u.keys[i] + n, u.keys[i + 1], u.keys[i + 2]);
    P[o + i] = Math.fround(Math.fround(u.pos[i] * k * r) + x); P[o + i + 1] = Math.fround(Math.fround(u.pos[i + 1] * k * h * 0.5) + cy); P[o + i + 2] = Math.fround(Math.fround(u.pos[i + 2] * k * r) + z);
  }
  for (let t = 0; t < u.index.length; t += 3) {
    const a = o + u.index[t] * 3, b = o + u.index[t + 1] * 3, c = o + u.index[t + 2] * 3;
    const ex = P[c] - P[b], ey = P[c + 1] - P[b + 1], ez = P[c + 2] - P[b + 2], fx = P[a] - P[b], fy = P[a + 1] - P[b + 1], fz = P[a + 2] - P[b + 2];
    const nx = ey * fz - ez * fy, ny = ez * fx - ex * fz, nz = ex * fy - ey * fx;
    for (const q of [a, b, c]) { N[q] += nx; N[q + 1] += ny; N[q + 2] += nz; }
    out.index[out.i + t] = out.v + u.index[t]; out.index[out.i + t + 1] = out.v + u.index[t + 1]; out.index[out.i + t + 2] = out.v + u.index[t + 2];
  }
  for (let i = o; i < o + u.count * 3; i += 3) {
    const len = Math.hypot(N[i], N[i + 1], N[i + 2]) || 1;
    N[i] /= len; N[i + 1] /= len; N[i + 2] /= len;
  }
  out.uv.set(u.uv, out.v * 2);
  out.v += u.count; out.i += u.index.length;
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
  for (const dx of [-d, 0, d]) for (const dz of [-d, 0, d]) y = Math.min(y, heightAt(Math.abs(x + dx), z + dz, Math.sign(x)));
  return y;
}

// One mesh, drawn on every tier: far crowns (beyond `coarse` metres) are 20-triangle solids.
// o.lite(site): true for a tree the desktop tiers draw as leaf cards (src/bridge_flora.js): its crown and trunk go
// to o.liteLeaf / o.liteBark, which only the other tiers draw. -> how many trees
export function bankWoods(b, M, bark, heightAt, clump, o = {}) {
  const W = BANK_WOODS, sets = [{ list: [], trunks: [] }, { list: [], trunks: [] }];
  for (const side of [-1, 1]) {
    woodSites(side, clump).forEach((s, n) => {
      const y = footing(heightAt, s[0], s[1]), near = Math.abs(s[0]) <= W.coarse, set = sets[o.lite?.(s) ? 1 : 0];
      set.list.push({ s, y, n, detail: near ? 1 : 0, centre: near ? W.lift : W.foot });
      if (near) set.trunks.push(trunk(s, y, n));
    });
  }
  const leaf = tint(M.sand, ...W.leaf);
  leaf.userData.noShadow = true; // beyond the sun's shadow box: one mesh this wide would be drawn into it every frame
  sets.forEach(({ list, trunks }, lite) => {
    if (list.length) {
      const out = crownBuffers(list), g = new THREE.BufferGeometry();
      for (const c of list) crown(out, c.s, c.y, c.n, c.detail, c.centre);
      g.setAttribute('position', new THREE.BufferAttribute(out.pos, 3));
      g.setAttribute('normal', new THREE.BufferAttribute(out.nor, 3));
      g.setAttribute('uv', new THREE.BufferAttribute(out.uv, 2));
      g.setIndex(new THREE.BufferAttribute(out.index, 1));
      b.add(lite ? o.liteLeaf(leaf) : leaf, g);
    }
    if (trunks.length) b.add(lite ? o.liteBark(bark) : bark, mergeGeometries(trunks)); // the banks' own rock material: no new batch
  });
  return sets[0].list.length + sets[1].list.length;
}
