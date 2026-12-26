// Covered footbridges of the Central elevated walkway network: deck, solid balustrades, glazing, a canopy
// roof on steel frames, piers, and the ends: 'open' (meets a building's walkway level), 'shutter' (a closed
// roller shutter), 'landing' (a platform with a stair down to the pavement) or 'far' (runs on past the play
// area: visual only beyond `shutterAt`, where a shutter closes it).
import { slab, solidStairs } from './prefabs_large.js';
import { HK_BOUNDS } from './hk_config.js';
import { flatPaint, hkTint as tint } from './hk_geo.js';
import { place, rodGeo, boxGeo } from './geo.js';
import { registryOf } from './destruct_registry.js';

const STRING = { t: 0.09, up: 0.26 };   // the stair's wall strings: thickness, height above the pitch line
const DECK = 0.4, BAL = 1.1, ROOF = 3.0, PIER = 0.6, SOFFIT = { rib: 1.5, beams: 0.42, depth: 0.10, edge: 0.22 };


// The underside structure of a Central footbridge: edge and spine downstand beams, transverse ribs every
// 1.5 m, two service conduits and clipped linear soffit lamps. High-tier copies only (src/hk_tiers.js highDetail),
// so the tablet keeps the plain deck it had; nothing here collides (the deck's own boxes carry the colliders).
const hiMats = new WeakMap();
function soffitMats(M) {
  if (!hiMats.has(M)) {
    const conc = tint(M.wall, 0.7317, 0.7308, 0.7279), steel = M.paint(0.3851, 0.4013, 0.4137), glow = flatPaint(M, 0.9113, 0.9017, 0.8421);
    for (const m of [conc, steel, glow]) if (m.userData) { m.userData.hkHigh = true; if (m !== conc) m.userData.noShadow = true; }
    glow.emissive.setRGB(.50, .39, .26);
    hiMats.set(M, { conc, steel, glow });
  }
  return hiMats.get(M);
}
function bridgeSoffit(b, M, o, lo, hi) {
  const { conc, steel, glow } = soffitMats(M), ax = o.axis === 'x', hw = o.w / 2, yb = o.y - DECK, a0 = Math.max(o.a0, lo), a1 = Math.min(o.a1, hi);
  if (a1 - a0 < 1) return;
  const box = (p0, p1, c0, c1, y0, y1, mat) => ax ? slab(b, mat, p0, y0, o.at + c0, p1, y1, o.at + c1, { surface: 'concrete', collide: false })
    : slab(b, mat, o.at + c0, y0, p0, o.at + c1, y1, p1, { surface: 'concrete', collide: false });
  const rod = (a0r, a1r, c, y0r, y1r, r, mat) => b.add(mat, ax ? rodGeo(a0r, y0r, o.at + c, a1r, y1r, o.at + c, r, 6) : rodGeo(o.at + c, y0r, a0r, o.at + c, y1r, a1r, r, 6));
  for (const s of [-1, 1]) box(a0, a1, s > 0 ? hw - 0.28 : -hw, s > 0 ? hw : -hw + 0.28, yb - SOFFIT.edge, yb, conc);
  for (const s of [-1, 1]) { const c = s * hw * SOFFIT.beams; box(a0, a1, c - 0.07, c + 0.07, yb - 0.17, yb, conc); }
  const n = Math.max(1, Math.round((a1 - a0) / SOFFIT.rib));
  for (let i = 0; i <= n; i++) { const a = a0 + (a1 - a0) * i / n; box(a - 0.065, a + 0.065, -hw + 0.3, hw - 0.3, yb - SOFFIT.depth, yb, conc); }
  for (const [c, r] of [[-0.34, 0.031], [-0.24, 0.019]]) {
    rod(a0 + 0.1, a1 - 0.1, c, yb - 0.148, yb - 0.148, r, steel);
    for (let a = a0 + 0.9; a < a1 - 0.4; a += 2.4) b.add(steel, place(boxGeo(0.05, 0.035, 0.026), ax ? a : o.at + c, yb - 0.118, ax ? o.at + c : a));
  }
  const lights = Math.max(1, Math.round((a1 - a0) / 3.4)), reg = registryOf(b), lamp = (fn) => (reg ? reg.decor('lampFit', reg.capture(fn)) : fn());
  for (let i = 0; i < lights; i++) {
    const a = a0 + (a1 - a0) * (i + 0.5) / lights, c = 0.34;
    if (ax) { b.add(steel, place(boxGeo(0.92, 0.06, 0.17), a, yb - 0.05, o.at + c)); lamp(() => b.add(glow, place(boxGeo(0.80, 0.012, 0.115), a, yb - 0.084, o.at + c))); }
    else { b.add(steel, place(boxGeo(0.17, 0.06, 0.92), o.at + c, yb - 0.05, a)); lamp(() => b.add(glow, place(boxGeo(0.115, 0.012, 0.80), o.at + c, yb - 0.084, a))); }
  }
}

// o: { axis: 'x' | 'z' (direction of travel), at (fixed coordinate), a0 < a1, y (deck top), w, end0, end1, shutterAt }
export function footbridge(b, M, o) {
  const m = {
    deck: tint(M.wall, 0.85, 0.85, 0.84), bal: tint(M.wall, 0.9, 0.9, 0.88), steel: M.paint(0.55, 0.58, 0.6),
    roof: M.paint(0.78, 0.8, 0.8), shutter: M.paint(0.5, 0.52, 0.53), glass: M.glass, floor: tint(M.stone, 0.8, 0.78, 0.74),
  };
  const B = HK_BOUNDS, ax = o.axis === 'x', hw = o.w / 2, y = o.y;
  // pieces inside the play area collide, the part beyond a 'far' end is drawn only
  const cut = o.shutterAt !== undefined ? o.shutterAt : null;
  const lo = cut !== null && o.end0 === 'far' ? cut : o.a0, hi = cut !== null && o.end1 === 'far' ? cut : o.a1;
  const box = (a0, a1, c0, c1, y0, y1, mat, collide) => {
    if (a1 - a0 < 0.01) return;
    const opt = { surface: 'concrete', collide };
    if (ax) slab(b, mat, a0, y0, o.at + c0, a1, y1, o.at + c1, opt); else slab(b, mat, o.at + c0, y0, a0, o.at + c1, y1, a1, opt);
  };
  const both = (a0, a1, c0, c1, y0, y1, mat) => {
    box(Math.max(a0, lo), Math.min(a1, hi), c0, c1, y0, y1, mat, true);
    if (a0 < lo) box(a0, Math.min(a1, lo), c0, c1, y0, y1, mat, false);
    if (a1 > hi) box(Math.max(a0, hi), a1, c0, c1, y0, y1, mat, false);
  };
  both(o.a0, o.a1, -hw, hw, y - DECK, y, m.deck);
  for (const s of [-1, 1]) {
    const c0 = s < 0 ? -hw : hw - 0.2, c1 = c0 + 0.2;
    both(o.a0, o.a1, c0, c1, y, y + BAL, m.bal);
    box(o.a0, o.a1, c0 + 0.08, c1 - 0.08, y + BAL, y + ROOF - 0.1, m.glass, false);
  }
  box(o.a0, o.a1, -hw - 0.35, hw + 0.35, y + ROOF, y + ROOF + 0.18, m.roof, false);
  box(Math.max(o.a0, lo), Math.min(o.a1, hi), -hw, hw, y + ROOF, y + ROOF + 0.18, m.roof, true);
  // roof frames and piers every ~6 m (piers only where they stand on open ground: callers pick spans)
  const n = Math.max(1, Math.round((o.a1 - o.a0) / 6));
  for (let i = 0; i <= n; i++) {
    const a = o.a0 + 0.15 + (o.a1 - o.a0 - 0.3) * i / n;
    for (const s of [-1, 1]) box(a - 0.06, a + 0.06, s * hw - 0.06, s * hw + 0.06, y + BAL, y + ROOF, m.steel, false);
  }
  for (const a of o.piers || []) box(a - PIER / 2, a + PIER / 2, -PIER / 2, PIER / 2, 0, y - DECK, m.steel, a >= lo && a <= hi);
  for (const [end, a] of [[o.end0, o.a0], [o.end1, o.a1]]) {
    if (end === 'shutter') box(a - 0.1, a + 0.1, -hw, hw, y, y + ROOF, m.shutter, true);
  }
  if (cut !== null) box(cut - 0.1, cut + 0.1, -hw, hw, y, y + ROOF, m.shutter, true);
  if (o.end1 === 'landing') landing(b, m, o);
  if (M.hkCentral) bridgeSoffit(b, M, o, lo, hi);
}

// Platform at the a1 end and a stair down to the pavement, running back along +x beside the bridge foot.
function landing(b, m, o) {
  const y = o.y, hw = o.w / 2, len = Math.round(y / 0.2) * 0.28, sw = 1.8;
  const pz0 = o.a1, pz1 = o.a1 + 3.4, x0 = o.at - hw, x1 = o.at + hw;
  slab(b, m.deck, x0, y - DECK, pz0, x1, y, pz1, { surface: 'concrete' });
  slab(b, m.bal, x0 - 0.2, y, pz0, x0, y + BAL, pz1, { surface: 'concrete' });
  slab(b, m.bal, x0, y, pz1 - 0.2, x1 + 0.01, y + BAL, pz1, { surface: 'concrete' });
  const sz = pz1 - 0.2 - sw / 2;
  solidStairs(b, m.floor, x1 + len, sz, 0, y, '-x', sw, { surface: 'stone' });
  // a wall string up each flank, so the stair's side is one raking face and not the ends of its steps
  for (const side of [-1, 1]) {
    const g = boxGeo(len, 1, STRING.t), gp = g.attributes.position, gu = g.attributes.uv;
    for (let i = 0; i < gp.count; i++) {
      const lx = gp.getX(i), top = gp.getY(i) > 0 ? y * (0.5 - lx / len) + STRING.up : 0;
      gp.setY(i, top); gu.setXY(i, Math.abs(gp.getZ(i)) > STRING.t / 2 - 1e-4 && Math.abs(lx) < len / 2 - 1e-4 ? lx : gp.getZ(i), top);
    }
    g.computeVertexNormals();
    b.add(m.bal, g.translate(x1 + len / 2, 0, sz + side * (sw / 2 + STRING.t / 2 + 0.004)));
  }
  slab(b, m.bal, x1, y - 0.01, sz - sw / 2 - 0.2, x1 + 1.2, y + BAL, sz - sw / 2, { surface: 'concrete' });
  for (const [x, z] of [[x0 + 0.3, pz1 - 0.3], [x1 - 0.3, pz0 + 0.3]]) slab(b, m.steel, x - 0.25, 0, z - 0.25, x + 0.25, y - DECK, z + 0.25, { surface: 'metal' });
}
