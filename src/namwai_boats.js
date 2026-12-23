// Moored boats in the open water: sailing yachts with tall masts, white motor cruisers, and sampans.
// The hull is lofted from sections (a fine bow, the beam carried aft, flared sides, a sheer that rises to the
// bow, a flat transom on yachts and motor boats), with a rubbing strake along the sheer and the usual fittings.
import { BD } from './namwai_backdrop_tune.js';
import { rng } from './namwai_geo.js';

const SEC = 8, RIB = 2; // sections along the hull, strips from keel to gunwale

// Half-beam (as a share of the full beam) and sheer rise (m) at u, -0.5 the stern .. 0.5 the bow.
const shape = (kind, u) => kind === 'yacht'
  ? { b: 0.48 * Math.cos((u / 0.52) * Math.PI / 2) ** 0.65 * (u < -0.2 ? 0.85 : 1), rise: 0.35 * Math.max(0, u + 0.1) ** 2 / 0.36 + 0.14 * Math.max(0, -u - 0.2) }
  : kind === 'motor'
    ? { b: u < -0.1 ? 0.42 + 0.08 * (u + 0.5) / 0.4 : 0.5 * Math.cos(((u + 0.1) / 0.6) * Math.PI / 2) ** 0.75, rise: 0.42 * Math.max(0, u + 0.1) ** 2 / 0.36 }
    : { b: Math.max(0.06, 0.5 * (1 - 4 * u * u) ** 0.6), rise: 1.3 * u * u };

// B: the backdrop's batches (get(material) -> Tris); grid: its coast distance field; m: its materials.
export function buildBoats(B, grid, m) {
  for (const [x, z, ry, kind] of BD.boats) {
    if (grid.dist(x, z) > -(BD.flat + 4)) continue; // only in open water, clear of the mangrove flat
    const { len, beam, free } = BD.boat[kind], c = Math.cos(ry), s = Math.sin(ry), w = BD.waterY;
    const motor = kind === 'motor', yacht = kind === 'yacht', decked = motor || yacht;
    const W = (lx, lz) => [x + lx * c + lz * s, z - lx * s + lz * c];
    const add = (mat, wd, d, y0, y1, lx, lz) => { const p = W(lx, lz); B.get(mat).box(p[0], p[1], wd, d, y0, y1, ry); };
    const hm = yacht ? m.hull[0] : motor ? m.hull[Math.abs(Math.round(x)) % 2] : m.hullWood;
    const hull = B.get(hm), dark = B.get(m.dark), deck = B.get(m.deck), top = w + free;
    // pt(i, k, e): section i, strip k (0 the keel .. RIB the gunwale), side e; out: how far outside the skin
    const pt = (i, k, e, out = 0, dy = 0) => {
      const u = i / SEC - 0.5, sh = shape(kind, u), f = k / RIB, p = W(u * len, e * (sh.b * beam * f ** 0.55 + out));
      return [p[0], w - 0.3 + (top + sh.rise - w + 0.3) * f ** 1.5 + dy, p[1]];
    };
    const skin = (t, a, b2, c2, d, e) => {
      const ux = b2[0] - a[0], uy = b2[1] - a[1], uz = b2[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
      let n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
      const l = Math.hypot(...n) || 1, o = W(0, e), flip = n[0] * (o[0] - x) + n[2] * (o[1] - z) < 0;
      n = n.map((v) => (flip ? -v : v) / l);
      t.quad(flip ? [a, d, c2, b2] : [a, b2, c2, d], n);
    };
    for (let i = 0; i < SEC; i++) {
      for (const e of [-1, 1]) {
        for (let k = 0; k < RIB; k++) skin(hull, pt(i, k, e), pt(i + 1, k, e), pt(i + 1, k + 1, e), pt(i, k + 1, e), e);
        skin(dark, pt(i, RIB, e, 0.03, -0.09), pt(i + 1, RIB, e, 0.03, -0.09), pt(i + 1, RIB, e, 0.03, 0.03), pt(i, RIB, e, 0.03, 0.03), e); // rubbing strake
        deck.face([pt(i, RIB, e, 0.03, 0.03), pt(i + 1, RIB, e, 0.03, 0.03), pt(i + 1, RIB, e, -0.1, 0.03), pt(i, RIB, e, -0.1, 0.03)], [0, 1, 0]); // gunwale capping
      }
      deck.face([pt(i, RIB, -1, 0, -0.14), pt(i + 1, RIB, -1, 0, -0.14), pt(i + 1, RIB, 1, 0, -0.14), pt(i, RIB, 1, 0, -0.14)], [0, 1, 0]);
    }
    for (let k = 0; k < RIB; k++) for (const i of decked ? [0] : [0, SEC]) hull.face([pt(i, k, -1), pt(i, k, 1), pt(i, k + 1, 1), pt(i, k + 1, -1)], [(i ? c : -c), 0, (i ? -s : s)]); // transom
    add(m.buoy, 0.4, 0.4, w - 0.15, w + 0.22, len / 2 + 2.4, 0.3);                        // mooring buoy
    for (const e of [-1, 1]) for (const lx of [-0.2, 0.15]) add(m.dark, 0.34, 0.1, top - 0.42, top - 0.08, lx * len, e * (beam * 0.5 + 0.04)); // tyre fenders
    if (yacht) {
      add(m.white, 2.8, beam * 0.62, top - 0.05, top + 0.58, -0.1, 0);                     // sleek white coachroof
      add(m.glass, 1.9, beam * 0.64, top + 0.16, top + 0.42, -0.1, 0);                     // tinted coachroof strip window
      add(m.white, 0.10, 0.10, top + 0.55, top + 9.2, 0.55, 0);                            // tall white aluminium sailing mast
      add(m.white, 0.06, 1.35, top + 5.2, top + 5.26, 0.55, 0);                            // mast spreaders
      add(m.white, 2.6, 0.09, top + 1.35, top + 1.48, -0.75, 0);                           // furled boom
      add(m.dark, 0.04, 0.04, top + 0.25, top + 0.82, -len * 0.45, 0);                     // stern pushpit post
    } else if (motor) {
      add(m.dark, 0.05, 0.05, top, top + 1.9, -0.9, 0);                                    // mast
      for (const lx of [-0.42, 0.36]) add(m.dark, 0.16, 0.05, top - 0.02, top + 0.07, lx * len, 0);
      add(hm, 1.5, beam * 0.74, top - 0.1, top + 0.72, -0.4, 0);                           // cabin
      add(m.glass, 0.05, beam * 0.66, top + 0.3, top + 0.66, 0.37, 0);                     // windscreen
      for (const e of [-1, 1]) add(m.glass, 0.9, 0.04, top + 0.32, top + 0.62, -0.4, e * beam * 0.37);
      add(m.deck, 1.7, beam * 0.8, top + 0.72, top + 0.78, -0.45, 0);                      // cabin roof
      add(m.dark, 0.36, 0.34, top - 0.5, top + 0.32, -len / 2 - 0.12, 0);                  // outboard
      add(m.dark, 0.2, 0.2, top + 0.32, top + 0.5, -len / 2 - 0.12, 0);
      for (const e of [-1, 1]) for (let i = Math.floor(SEC * 0.65); i < SEC; i++) {
        const a = pt(i, RIB, e, -0.08, 0.03), b2 = pt(i + 1, RIB, e, -0.08, 0.03), up = (v, h) => [v[0], v[1] + h, v[2]];
        dark.box(a[0], a[2], 0.03, 0.03, a[1], a[1] + 0.42, ry);
        skin(dark, up(a, 0.39), up(b2, 0.39), up(b2, 0.42), up(a, 0.42), e); skin(dark, up(b2, 0.39), up(a, 0.39), up(a, 0.42), up(b2, 0.42), -e);
      }
    } else {
      add(m.dark, 0.05, 0.05, top, top + 1.3, len * 0.3, 0);
      for (let k = -2; k <= 2; k++) add(m.canopy, 0.5, beam * (0.86 - 0.1 * Math.abs(k)), top - 0.05, top + 0.78 - 0.1 * Math.abs(k), k * 0.5, 0); // arched mat canopy
      for (const lx of [-0.3, 0.33]) add(m.deck, 0.16, beam * 0.8, top - 0.2, top - 0.12, lx * len, 0); // thwarts
      add(m.buoy, 0.3, 0.3, top - 0.1, top + 0.1, len * 0.36, 0.1);                        // a float and net heap forward
    }
  }
  buildMarina(B, grid, m);
}

// Packed Hebe Haven marina pontoons and distant moored fleet (0 extra draw calls/programs).
function buildMarina(B, grid, m) {
  const rnd = rng(BD.seed + 53), w = BD.waterY, white = B.get(m.white), dark = B.get(m.dark);
  const pontoon = (x0, z0, x1, z1, width = 1.8) => {
    const steps = 6;
    for (let i = 0; i <= steps; i++) {
      const f = i / steps, px = x0 + (x1 - x0) * f, pz = z0 + (z1 - z0) * f;
      if (grid.dist(px, pz) > -(BD.flat + 1.5)) continue;
      B.get(m.wall).box(px, pz, width, Math.hypot(x1 - x0, z1 - z0) / steps + 0.2, w - 0.15, w + 0.28, Math.atan2(x1 - x0, z1 - z0));
    }
  };
  pontoon(-106, -124, -76, -150);
  pontoon(-146, -158, -112, -186);
  for (let i = 0; i < 86; i++) {
    const x = -235 + rnd() * 320, z = -84 - rnd() * 155;
    if (grid.dist(x, z) > -(BD.flat + 2.5)) continue;
    const yacht = rnd() < 0.68, len = yacht ? 7.2 + rnd() * 3.0 : 5.4 + rnd() * 2.2, beam = yacht ? 2.2 + rnd() * 0.5 : 1.9 + rnd() * 0.4;
    const free = yacht ? 0.92 : 0.72, ry = -0.35 + (rnd() - 0.5) * 0.5, c = Math.cos(ry), s = Math.sin(ry);
    const W = (lx, lz) => [x + lx * c + lz * s, z - lx * s + lz * c];
    const hull = B.get(rnd() < 0.75 ? m.hull[0] : m.hull[1]);
    const pts = [W(-len * 0.45, -beam * 0.42), W(len * 0.10, -beam * 0.5), W(len * 0.54, 0), W(len * 0.10, beam * 0.5), W(-len * 0.45, beam * 0.42)];
    hull.prism(pts, w - 0.25, w + free);
    B.get(m.deck).cap(pts, w + free);
    const [cx, cz] = W(-0.3, 0);
    white.box(cx, cz, len * 0.42, beam * 0.64, w + free - 0.04, w + free + 0.54, ry);
    dark.box(cx, cz, len * 0.32, beam * 0.67, w + free + 0.14, w + free + 0.38, ry);
    if (yacht) {
      const [mx, mz] = W(0.55, 0), mh = 7.4 + rnd() * 2.6;
      white.box(mx, mz, 0.09, 0.09, w + free + 0.55, w + free + mh, ry);
      white.box(mx, mz, 0.06, 1.25, w + free + mh * 0.58, w + free + mh * 0.58 + 0.06, ry);
    }
  }
}
