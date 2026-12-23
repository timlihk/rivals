// Trees of the Hong Kong Central map from the OpenStreetMap tree points and tree rows: banyans (Ficus, the
// genus the data records for the big ones), other broadleaved trees, palms and conifers, each in a stone
// planter. Only the trunk collides; the canopy starts above head height. Species the data does not name are
// drawn as the district's usual broadleaved street tree.
import * as THREE from 'three';
import { withAO } from './materials.js';
import { cylGeo, place, rodGeo } from './geo.js';
import { hkData, pointInPoly, BF } from './hk_data.js';
import { HK_BOUNDS, HK_TREE } from './hk_config.js';
import { hkTint as tint } from './hk_geo.js';
import { leafCards, sprayCards } from './hk_foliage.js';
import { treePit } from './hk_plaza.js';
import { nearOf } from './hk_near.js';

const mats = new WeakMap();
export function treeMaterials(M) {
  if (!mats.has(M)) {
    const rich = M.hkCentral === true; // Central's dressed library: leaf, bark and granite fields, lumpier crowns
    const leafOf = (r, g, b, rough) => (rich ? M.leafMat(r * 0.9, g * 0.9, b * 0.85) : flat(r, g, b, rough));
    const flat = (r, g, b, rough) => withAO(new THREE.MeshStandardMaterial({ color: new THREE.Color().setRGB(r, g, b, THREE.SRGBColorSpace), roughness: rough, metalness: 0 }), 'simple');
    mats.set(M, {
      card: rich ? Object.fromEntries(Object.entries(LEAF).map(([k, c]) => [k, M.cardMat(c[0] * 1.05, c[1] * 1.0, c[2] * 0.95, false)])) : null,
      cardExtra: rich ? Object.fromEntries(Object.entries(LEAF).map(([k, c]) => [k, M.cardMat(c[0] * 1.25, c[1] * 1.2, c[2] * 1.0, true)])) : null,
      limb: rich ? extra(M.barkMat(0.19, 0.16, 0.13)) : null,
      rich, bark: rich ? M.barkMat(0.2, 0.17, 0.14) : flat(0.24, 0.2, 0.16, 0.95), soil: flat(0.2, 0.15, 0.11, 1), stone: tint(M.stone, 0.8, 0.79, 0.76),
      leaf: { banyan: leafOf(0.1, 0.2, 0.09, 0.9), broadleaved: leafOf(0.16, 0.3, 0.12, 0.9), palm: leafOf(0.2, 0.34, 0.14, 0.85), conifer: leafOf(0.08, 0.17, 0.1, 0.9), flowering: leafOf(0.36, 0.22, 0.3, 0.9), unknown: leafOf(0.14, 0.26, 0.11, 0.9) },
    });
  }
  return mats.get(M);
}

// Pushes a sphere's vertices in and out along their radius by a smooth pseudo-random amount (a leaf mass, not a ball).
export function lumpy(g, seed, amp) {
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const k = 1 + amp * (Math.sin(x * 3.1 + seed) * Math.cos(z * 2.7 + seed * 1.7) + 0.6 * Math.sin(y * 5.3 + x * 4.1 + seed * 0.3) + 0.4 * Math.sin((x + z) * 9.1 + seed));
    p.setXYZ(i, x * k, y * k, z * k);
  }
  g.computeVertexNormals();
  return g;
}

const LEAF = { banyan: [0.1, 0.2, 0.09], broadleaved: [0.16, 0.3, 0.12], palm: [0.2, 0.34, 0.14], conifer: [0.08, 0.17, 0.1], flowering: [0.36, 0.22, 0.3], unknown: [0.14, 0.26, 0.11] };
const extra = (m) => { m.userData.hkExtra = true; return m; }; // a mesh a quality tier may hide (src/hk_frame.js)
const rng = (seed, k) => { const s = Math.sin(seed * 91.3 + k * 47.7) * 43758.5453; return s - Math.floor(s); };

// The crown of a broadleaved street tree or a banyan (Central's dressed library): the stem forks at head height into
// limbs that rise and spread as a vase, each carrying a lobe of leaf sprays at its own height, with a leader above
// them, so the outline is uneven and open and the sky shows between the lobes. The sprays point out of the crown
// (src/hk_foliage.js sprayCards). Main sprays always draw; the finer second lot and the boughs are cut by tier and
// distance. o.far: a tree beyond the play area (fewer, larger sprays, no fine lot, no small wood).
function crown(b, T, x, z, kind, seed, y0, h, r, o) {
  const big = kind === 'banyan' || !!o.big, far = !!o.far, C = HK_TREE.crown;
  const n = big ? 8 : 6, R = (big ? HK_TREE.banyanR : HK_TREE.crownR) * (0.88 + 0.3 * rng(seed, 81)), rise = (big ? C.riseBanyan : C.rise) * (0.85 + 0.35 * rng(seed, 82));
  const main = T.card[kind] || T.card.unknown, fineAll = T.cardExtra[kind] || T.cardExtra.unknown, fine = nearOf(fineAll, x, z);
  const lean = [(rng(seed, 83) - 0.5) * 0.5, (rng(seed, 84) - 0.5) * 0.5], axis = [x + lean[0], y0 + h + rise * 0.5, z + lean[1]];
  const dens = far ? C.farCards : C.cards, size = far ? C.spray * 1.45 : C.spray;
  b.add(T.bark, place(cylGeo(r, r * 1.9, 0.55, 10), x, y0 + 0.27, z));                     // root flare
  if (!far) for (let i = 0; i < 5; i++) { const a = rng(seed, i + 60) * 6.283, d = r * (2.2 + rng(seed, i + 70)); b.add(T.bark, rodGeo(x, y0 + 0.5, z, x + Math.cos(a) * d, y0 + 0.03, z + Math.sin(a) * d, r * 0.3, 5)); }
  // lobes: a ring that overlaps into one broad dome, a leader above it, and a few small ones standing out of the
  // outline at their own heights (some low and hanging), so no two trees have the same edge against the sky
  const sat = far ? 2 : 4;
  for (let i = 0; i < n + 1 + sat; i++) {
    const top = i === n, out = i > n;
    const a = (i / n) * Math.PI * 2 * (out ? 1.618 : 1) + rng(seed, i) * 0.9;
    let d = top ? R * 0.12 : out ? R * (0.7 + 0.2 * rng(seed, i + 9)) : R * (0.34 + 0.34 * rng(seed, i + 9));
    const rr = R * (top ? 0.62 : out ? 0.26 + 0.12 * rng(seed, i + 3) : 0.5 + 0.2 * rng(seed, i + 3));
    if (!far) d = Math.min(d, Math.max(0, R * C.reach - rr - size * 0.45)); // in play the crown keeps inside its reach: clear of the tents beside it
    const lx = x + lean[0] + Math.cos(a) * d, lz = z + lean[1] + Math.sin(a) * d;
    const ly = y0 + h + (top ? rise * (0.78 + 0.14 * rng(seed, 85)) : out ? rise * (0.38 + 0.4 * rng(seed, i + 5)) : rise * (0.42 + 0.24 * rng(seed, i + 5)));
    const lobe = [rr, rr * (top ? 0.7 : 0.58 + 0.2 * rng(seed, i + 13)), rr];
    b.add(main, sprayCards(lx, ly, lz, lobe[0], lobe[1], lobe[2], Math.round(dens * rr * rr), seed + i * 3.7, size, { axis, droop: (big ? 0.5 : 0.16) + (out ? 0.12 : 0) }));
    if (!far) b.add(fine, sprayCards(lx, ly, lz, lobe[0] * 1.08, lobe[1] * 1.08, lobe[2] * 1.08, Math.round(dens * 0.7 * rr * rr), seed + i * 5.9 + 2, size * 0.72, { axis, shell: 0.7, droop: big ? 0.35 : 0.2 }));
    if (out && far) continue;
    const fy = y0 + h * (top ? 0.95 : 0.68 + 0.24 * rng(seed, i + 40)), ty = ly - lobe[1] * 0.25, lr = r * (top ? 0.5 : out ? 0.16 : 0.3 + 0.12 * rng(seed, i + 44));
    const seg = far ? 2 : 4;
    for (let k = 0; k < seg; k++) { // limb in short lengths, rising steeply first and then out, tapering
      const t0 = k / seg, t1 = (k + 1) / seg, run = (t) => t * t * (1.4 - 0.4 * t), up = (t) => Math.sqrt(t) * (1.25 - 0.25 * t);
      b.add(T.bark, rodGeo(x + (lx - x) * run(t0), fy + (ty - fy) * up(t0), z + (lz - z) * run(t0), x + (lx - x) * run(t1), fy + (ty - fy) * up(t1), z + (lz - z) * run(t1), lr * (1 - 0.6 * t0), 6));
    }
    if (!far && !out) for (let k = 0; k < 4; k++) { // boughs out into the leaves
      const ba = a + k * 1.6 + rng(seed, i + k), bl = rr * 0.7, by = ly + lobe[1] * 0.5 * (rng(seed, i * 4 + k) - 0.2);
      b.add(T.limb, rodGeo(lx, ty, lz, lx + Math.cos(ba) * bl, by, lz + Math.sin(ba) * bl, r * 0.1, 5));
    }
  }
  if (big && !far) for (let i = 0; i < 6; i++) { // aerial roots
    const a = rng(seed, i + 20) * Math.PI * 2, d = 0.7 + rng(seed, i + 30) * 1.2;
    b.add(T.limb, place(cylGeo(0.025, 0.04, h - 0.4, 5), x + Math.cos(a) * d, y0 + (h - 0.4) / 2 + 0.3, z + Math.sin(a) * d));
  }
}

// One tree at (x, z). kind: index in the data's tree table; seed: any stable number.
export function tree(b, T, x, z, kind, seed, planter = true, y0 = 0, o = {}) {
  const palm = kind === 'palm', big = kind === 'banyan';
  const h = palm ? 7.5 : big ? 4.4 : 3.6, r = big ? 0.5 : 0.24, th = palm ? h : h + 0.55;
  b.add(T.bark, place(cylGeo(r * 0.68, r, th, 10), x, y0 + th / 2, z));
  if (palm) {
    if (T.rich) { // fronds: a rib and a hanging row of leaflet cards each
      for (let i = 0; i < 11; i++) {
        const a = (i / 11) * Math.PI * 2 + rng(seed, i), ex = x + Math.cos(a) * 2.3, ez = z + Math.sin(a) * 2.3, ey = y0 + h - 0.5 - rng(seed, i + 3) * 0.7;
        b.add(T.bark, rodGeo(x, y0 + h - 0.1, z, (x + ex) / 2, y0 + h + 0.35, (z + ez) / 2, 0.035, 5));
        b.add(T.bark, rodGeo((x + ex) / 2, y0 + h + 0.35, (z + ez) / 2, ex, ey, ez, 0.022, 5));
        b.add(T.card.palm, leafCards((x + ex) / 2, y0 + h - 0.05, (z + ez) / 2, 1.25, 0.6, 1.25, 9, seed + i * 3.1, 0.8, { droop: 0.9, shell: 0.1 }));
      }
      b.add(T.bark, place(cylGeo(r * 1.1, r * 0.75, 0.5, 10), x, y0 + h - 0.3, z));
    } else for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2, g = new THREE.SphereGeometry(1.5, 6, 5);
      g.scale(1, 0.12, 0.28); g.rotateY(-a); g.rotateZ(-0.5);
      b.add(T.leaf.palm, place(g, x + Math.cos(a) * 1.0, y0 + h - 0.1, z + Math.sin(a) * 1.0));
    }
  } else if (T.rich) {
    crown(b, T, x, z, kind, seed, y0, h, r, o);
  } else {
    const n = big ? 7 : 5, R = big ? HK_TREE.banyanR : HK_TREE.crownR, leaf = T.leaf[kind] || T.leaf.unknown;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + rng(seed, i) * 0.9, d = i === 0 ? 0 : R * (0.5 + 0.3 * rng(seed, i + 9)), rr = R * (0.55 + 0.25 * rng(seed, i + 3));
      const g = new THREE.SphereGeometry(rr, 10, 7);
      g.scale(1, 0.6, 1);
      b.add(leaf, place(g, x + Math.cos(a) * d, y0 + h + rr * 0.55 + rng(seed, i + 5) * 0.65, z + Math.sin(a) * d));
    }
    if (big) for (let i = 0; i < 4; i++) { // aerial roots
      const a = rng(seed, i + 20) * Math.PI * 2, d = 0.7 + rng(seed, i + 30) * 0.9;
      b.add(T.bark, place(cylGeo(0.035, 0.05, h - 0.4, 5), x + Math.cos(a) * d, y0 + (h - 0.4) / 2, z + Math.sin(a) * d));
    }
  }
  if (planter) {
    const s = big ? 2.2 : 1.5;
    b.box(T.stone, x, y0 + 0.2, z, s, 0.4, s, { surface: 'stone', c: 0.03 });
    b.box(T.soil, x, y0 + 0.41, z, s - 0.3, 0.04, s - 0.3, { collide: false });
  }
  if (o.collide !== false) b.collider(x - r, y0, z - r, x + r, y0 + h, z + r, { surface: 'wood' });
}

// Every mapped tree inside the play area plus a margin (the backdrop keeps its own).
export function buildTrees(b, M) {
  const D = hkData(), T = treeMaterials(M), B = HK_BOUNDS, m = HK_TREE.margin;
  const basins = D.buildings.filter((x) => x.h < 2);
  const roofs = D.buildings.filter((x) => (x.flags & BF.roof));
  let n = 0;
  for (const p of D.points) {
    if (p.kind !== 'tree' || p.x < B.minX - m || p.x > B.maxX + m || p.z < B.minZ - m || p.z > B.maxZ + m) continue;
    let tx = p.x, tz = p.z;
    // Lift trees mapped on raised Statue Square basins onto the terrace deck; nudge clear if under a shelter roof.
    const basin = basins.find((x) => pointInPoly(x.pts, tx, tz));
    const y0 = basin ? basin.h : 0;
    if (basin && roofs.some((r) => pointInPoly(r.pts, tx, tz))) tx += 3.0;
    tree(b, T, tx, tz, p.extra, n * 7.31 + 1, true, y0);
    if (M.hkCentral) treePit(b, M, tx, tz, y0 + 0.42, p.extra === 'banyan' ? 1.85 : 1.15);
    n++;
  }
  if (T.rich) { // the planting beyond the play area (not mapped as single trees): the Chater Road row, the lawns north of it
    const taken = (x, z) => D.buildings.some((s) => s.min < 3 && pointInPoly(s.pts, x, z));
    HK_TREE.beyond.forEach(([x, z, kind], i) => { if (!taken(x, z)) tree(b, T, x, z, 'unknown', 301 + i * 5.77, false, 0, { far: true, collide: false, big: kind === 'banyan' }); /* one leaf material for the whole belt */ });
  }
  return n;
}
