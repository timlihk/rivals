// Edges of the Nam Wai play area: rural village field fence, low embankment wall, natural coastal
// tree & shrub line along the north shore (no construction hoarding), hillside retaining walls with
// chain-link & dense shrubs/bamboo on the west/east/south sides, and rural metal swing-bar lane
// gates where roads leave the play area. All visual geometry sits in the 2 m band beyond bounds;
// the invisible boundary wall stops players cleanly inside.
import { boundary } from './prefabs.js';
import { propMaterials } from './hk_props.js';
import { NW_BOUNDS as B, NW_GAME as G } from './namwai_config.js';
import { rng } from './namwai_geo.js';
import { nearHouse } from './namwai_layout.js';
import { Batcher, sphere, tube } from './namwai_backdrop.js';
import { ED } from './namwai_backdrop_tune.js';
import { floraOf } from './namwai_flora.js';

const SIDES = [
  { name: 'n', axis: 'x', at: B.minZ, out: -1, a0: B.minX, a1: B.maxX, shore: true },
  { name: 's', axis: 'x', at: B.maxZ, out: 1, a0: B.minX, a1: B.maxX, shore: false },
  { name: 'w', axis: 'z', at: B.minX, out: -1, a0: B.minZ, a1: B.maxZ, shore: false },
  { name: 'e', axis: 'z', at: B.maxX, out: 1, a0: B.minZ, a1: B.maxZ, shore: false, bamboo: true },
];
const P = (s, a, o) => (s.axis === 'x' ? [a, s.at + s.out * o] : [s.at + s.out * o, a]);
const slab = (t, s, a0, a1, o0, o1, y0, y1) => {
  const [xa, za] = P(s, a0, o0), [xb, zb] = P(s, a1, o1);
  t.box((xa + xb) / 2, (za + zb) / 2, Math.abs(xb - xa), Math.abs(zb - za), y0, y1);
};

const complement = (a0, a1, gaps) => {
  const out = [];
  let from = a0;
  for (const [g0, g1] of gaps.slice().sort((p, q) => p[0] - q[0])) {
    if (g0 > from) out.push([from, Math.min(g0, a1)]);
    from = Math.max(from, g1);
  }
  if (from < a1) out.push([from, a1]);
  return out.filter(([s0, s1]) => s1 - s0 > 0.2);
};

function routeGaps(L) {
  const out = { n: [], s: [], w: [], e: [] };
  for (const r of L.routes) {
    const half = (r.width || G.pathWidth) / 2 + ED.gap;
    for (let i = 1; i < r.pts.length; i++) {
      const [ax, az] = r.pts[i - 1], [bx, bz] = r.pts[i];
      for (const s of SIDES) {
        const p = s.axis === 'x' ? [ax, az] : [az, ax], q = s.axis === 'x' ? [bx, bz] : [bz, bx];
        if (s.out * (p[1] - s.at) < 0 === s.out * (q[1] - s.at) < 0) continue;
        const along = p[0] + (q[0] - p[0]) * (s.at - p[1]) / (q[1] - p[1]);
        if (along < s.a0 - ED.wall || along > s.a1 + ED.wall) continue;
        const shift = ED.wall * Math.abs((q[0] - p[0]) / (q[1] - p[1]));
        out[s.name].push([along - half - shift, along + half + shift]);
      }
    }
  }
  return out;
}

function wire(t, s, o, a0, y0, a1, y1) {
  const dx = a1 - a0, dy = y1 - y0, l = Math.hypot(dx, dy) || 1, px = (-dy / l) * ED.chain.wire / 2, py = (dx / l) * ED.chain.wire / 2;
  const Q = (a, y) => { const [x, z] = P(s, a, o); return [x, y, z]; };
  t.face([Q(a0 + px, y0 + py), Q(a1 + px, y1 + py), Q(a1 - px, y1 - py), Q(a0 - px, y0 - py)], s.axis === 'x' ? [0, 0, -s.out] : [-s.out, 0, 0]);
}

function fence(t, s, a0, a1, y0, h, post, end, mesh) {
  const o = ED.wall;
  if (post) slab(t, s, a0 - 0.04, a0 + 0.04, o - 0.04, o + 0.04, y0, y0 + h);
  if (end) slab(t, s, a1 - 0.04, a1 + 0.04, o - 0.04, o + 0.04, y0, y0 + h);
  slab(t, s, a0, a1, o - 0.028, o + 0.028, y0 + h - 0.05, y0 + h);
  if (!mesh) {
    slab(t, s, a0, a1, o - 0.022, o + 0.022, y0 + h * 0.52 - 0.02, y0 + h * 0.52 + 0.02);
    return;
  }
  const n = Math.max(1, Math.round((a1 - a0) / ED.chain.cell)), ca = (a1 - a0) / n;
  for (let i = 0; i < n; i++) {
    wire(t, s, o, a0 + i * ca, y0, a0 + (i + 1) * ca, y0 + h - 0.05);
    wire(t, s, o, a0 + i * ca, y0 + h - 0.05, a0 + (i + 1) * ca, y0);
  }
}

// Low stone/concrete village embankment + field fence on north shore; retaining wall + chain-link on hillside.
function wallRun(s, s0, s1, c) {
  const o = s.shore ? { wall: 0.48, rail: 0.85, t: 0.26 } : ED.hill;
  const n = Math.max(1, Math.round((s1 - s0) / ED.seg)), len = (s1 - s0) / n;
  for (let i = 0; i < n; i++) {
    const a0 = s0 + i * len, a1 = a0 + len;
    const y = Math.max(c.H(...P(s, a0, ED.wall)), c.H(...P(s, (a0 + a1) / 2, ED.wall)), c.H(...P(s, a1, ED.wall)));
    slab(c.conc, s, a0, a1, ED.wall - o.t / 2, ED.wall + o.t / 2, y - ED.foot, y + o.wall);
    fence(c.galv, s, a0, a1, y + o.wall, s.shore ? o.rail : o.fence, i % 2 === 0, i === n - 1, !s.shore);
  }
}

// Natural, varied coastal tree & shrub line behind the north embankment (no mechanical lollipop row);
// shrubs & bamboo along the hillside edges.
function plant(s, s0, s1, c) {
  const rnd = c.rnd;
  if (s.shore) {
    for (const [tx, h, r0] of [[-84, 3.8, 4.6], [-60, 4.0, 4.4], [-14, 4.2, 4.8], [24, 3.9, 4.4], [68, 4.0, 4.6]]) {
      if (tx >= s0 && tx <= s1 && c.clear(tx, s.at + s.out * 2.1, 2.2)) {
        const tz = s.at + s.out * 2.1;
        c.flora.tree('broad', tx, c.H(tx, tz), tz, tx * 4.1 + tz, h, r0, 0.22);
      }
    }
    let a = s0 + 1.5 + rnd() * 3.0;
    while (a < s1 - 1.0) {
      const off = ED.plant + 0.3 + rnd() * 1.6;
      const [x, z] = P(s, a, off), y = c.H(x, z);
      if (c.clear(x, z, 2.2)) {
        if (rnd() < 0.70) {
          const h = 2.6 + rnd() * 1.5, r0 = 2.8 + rnd() * 1.3;
          c.flora.tree('broad', x, y, z, x * 3.1 + z, h, r0, 0.15 + rnd() * 0.06);
        } else {
          // Coastal shrub / bush cluster along the embankment
          for (let k = 0; k < 2; k++) {
            const r = 0.65 + rnd() * 0.55, rot = rnd() * 6.28;
            const sx = x + (rnd() - 0.5) * 1.1, sz = z + (rnd() - 0.5) * 0.7;
            c.leaf.put(c.blob, r, r * 0.72, r, rot, sx, c.H(sx, sz) + r * 0.38, sz);
          }
        }
      }
      a += 4.2 + rnd() * 5.2;
    }
    return;
  }
  for (let a = s0 + ED.shrub.step / 2; a < s1; a += ED.shrub.step) {
    const [x, z] = P(s, a + (rnd() - 0.5) * 0.6, ED.plant + (rnd() - 0.5) * 0.3);
    if (!c.clear(x, z, ED.shrub.r[1])) continue;
    const r = ED.shrub.r[0] + rnd() * (ED.shrub.r[1] - ED.shrub.r[0]);
    c.leaf.put(c.blob, r, r * 0.8, r, rnd() * 6.28, x, c.H(x, z) + r * 0.4, z);
  }
  if (!s.bamboo) return;
  for (let a = s0 + ED.bamboo.step / 2; a < s1; a += ED.bamboo.step) {
    const [x, z] = P(s, a, ED.plant);
    if (!c.clear(x, z, 1.5)) continue;
    for (let k = 0; k < ED.bamboo.n; k++) {
      const h = ED.bamboo.h[0] + rnd() * (ED.bamboo.h[1] - ED.bamboo.h[0]), ox = (rnd() - 0.5) * 1.4, oz = (rnd() - 0.5) * 0.6;
      const bx = x + ox, bz = z + oz, cy = c.H(bx, bz);
      c.culm.put(c.culmGeo, 1, h + 0.2, 1, 0, bx, cy + (h - 0.2) / 2, bz);
      const r = ED.bamboo.r * (0.7 + rnd() * 0.5);
      c.leaf.put(c.blob, r, r * 0.5, r, rnd() * 6.28, bx, cy + h - r * 0.2, bz);
    }
  }
}

// Rural village / country-park tubular swing-bar gate & bollards across road exits (replaces the
// construction site hoarding and plastic red-white barriers so the village perimeter belongs).
function ruralGate(s, g0, g1, c) {
  const o = ED.wall, y = c.H(...P(s, (g0 + g1) / 2, o)), span = g1 - g0;
  // Concrete abutment posts at both ends of the gate
  for (const a of [g0 + 0.15, g1 - 0.15]) {
    slab(c.conc, s, a - 0.14, a + 0.14, o - 0.14, o + 0.14, y - ED.foot, y + 1.18);
  }
  // Tubular galvanised/white vehicle swing barrier arm (open sightline to fields and bay beyond)
  slab(c.white, s, g0 + 0.25, g1 - 0.25, o - 0.04, o + 0.04, y + 0.88, y + 0.98);
  slab(c.galv, s, g0 + 0.25, g1 - 0.25, o - 0.03, o + 0.03, y + 0.42, y + 0.48);
  // Subtle red reflector bands on the white barrier bar
  const bands = Math.max(2, Math.floor(span / 2.2));
  for (let i = 0; i < bands; i++) {
    const a = g0 + 0.6 + ((span - 1.2) * (i + 0.5)) / bands;
    slab(c.red, s, a - 0.16, a + 0.16, o - 0.045, o + 0.045, y + 0.88, y + 0.98);
  }
  // Vertical struts & flanking timber/metal bollards
  const n = Math.max(2, Math.round(span / 1.8));
  for (let i = 1; i < n; i++) {
    const a = g0 + (span * i) / n;
    slab(c.galv, s, a - 0.025, a + 0.025, o - 0.025, o + 0.025, y + 0.44, y + 0.92);
  }
  // Low flanking shrubs beside the abutments
  for (const a of [g0 - 0.4, g1 + 0.4]) {
    const [x, z] = P(s, a, ED.plant);
    if (c.clear(x, z, 0.9)) c.leaf.put(c.blob, 0.85, 0.65, 0.85, 0.7, x, c.H(x, z) + 0.4, z);
  }
}

export function buildEdges(b, M, L) {
  boundary(b, B.minX, B.minZ, B.maxX, B.maxZ, G.wallH);
  const R = propMaterials(M), W = new Batcher(b), gaps = routeGaps(L);
  const culmGeo = tube(0.03, 0.045, 4), fr = rng(ED.seed + 2), broad = floraOf(L).crowns('broad', fr, 1, 1.7);
  const c = {
    flora: floraOf(L), H: L.surfaceY || ((x, z) => L.ground.heightAt(x, z)), rnd: rng(ED.seed),
    clear: (x, z, r) => !L.backdrop.some((h) => nearHouse(h, x, z, r)),
    conc: W.get(R.conc), galv: W.get(R.galv), red: W.get(R.red), white: W.get(R.white), dark: W.get(R.dark),
    wood: W.get(M.wood || R.galv),
    leaf: floraOf(L).crowns('shrub', rng(ED.seed + 1), 1, 1.7), bark: floraOf(L).trunks(0.17),
    culm: { put(proto, sx, sy, sz, ry, x, y, z) { if (proto === culmGeo) floraOf(L).cane(x, y - sy / 2, z, sy, fr); else broad.put(proto, sx, sy, sz, ry, x, y, z); } },
    blob: sphere(4, 3), crown: sphere(7, 4), culmGeo, trunk: tube(0.14, 0.2, 5),
  };
  for (const s of SIDES) {
    for (const [s0, s1] of complement(s.a0 - ED.wall, s.a1 + ED.wall, gaps[s.name])) { wallRun(s, s0, s1, c); plant(s, s0, s1, c); }
    for (const [g0, g1] of gaps[s.name]) ruralGate(s, g0, g1, c);
  }
  W.flush();
  return { colliders: 4 };
}
