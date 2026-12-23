// Parts of a Nam Wai house front: a window in its reveal, the gate or door, a balcony, the roof tank and what
// stands on the roof. Drawn only.
import { nwHash as hashOf, pointInPoly } from './namwai_geo.js';
import { HOUSE, DOORS, FACADE } from './namwai_house_tune.js';
import { P, fbox, cyl, UP, DOWN } from './namwai_frames.js';
import { dressWindow, dressBalcony, DRESS } from './namwai_dress.js';
import { VAR, FILM_KIND } from './namwai_pack.js';
import { film, sheet, canopy } from './namwai_facade.js';

export function drawWindow(c, F, u, y, st, wid, groundFloor, hasHood, deep = 0, wall = null) {
  const u0 = u - st.w / 2, u1 = u + st.w / 2, y1 = y + st.h, f = c.B.paint(c.style.frame.rgb, c.style.frame.v);
  const fOut = HOUSE.windowOut, gOut = deep ? -deep : HOUSE.glassOut, fIn = deep ? gOut + 0.045 : fOut - 0.01;
  // glass with window-local UVs (wid + 0..1, 0..1) so night curtains & warm glow stay crisp per pane
  c.q('glass').quad(P(F, u0, gOut, y), P(F, u1, gOut, y), P(F, u1, gOut, y1), P(F, u0, gOut, y1), [F.nx, 0, F.nz], wid, 0, wid + 1, 1);
  if (deep) {
    // the reveal: jambs and head in the wall's finish, a sloping concrete sill, the sash frame set back in it
    wall.quad(P(F, u0, -deep, y), P(F, u0, 0, y), P(F, u0, 0, y1), P(F, u0, -deep, y1), [F.ux, 0, F.uz], -deep, y, 0, y1);
    wall.quad(P(F, u1, -deep, y), P(F, u1, 0, y), P(F, u1, 0, y1), P(F, u1, -deep, y1), [-F.ux, 0, -F.uz], -deep, y, 0, y1);
    wall.quad(P(F, u0, -deep, y1), P(F, u1, -deep, y1), P(F, u1, 0, y1), P(F, u0, 0, y1), DOWN, u0, -deep, u1, 0);
    c.q('concrete').quad(P(F, u0, -deep, y + 0.03), P(F, u1, -deep, y + 0.03), P(F, u1, 0.02, y), P(F, u0, 0.02, y), UP, u0, -deep, u1, 0);
    const s = HOUSE.sash;
    fbox(f, F, u0, u0 + s, gOut, fIn, y, y1, 'o');
    fbox(f, F, u1 - s, u1, gOut, fIn, y, y1, 'o');
    fbox(f, F, u0, u1, gOut, fIn, y1 - s, y1, 'o');
    fbox(f, F, u0, u1, gOut, fIn, y, y + s, 'o');
  } else {
    // 4-sided projecting outer frame in front of glass
    fbox(f, F, u0 - 0.06, u0, 0, fOut, y - 0.05, y1 + 0.06, 'oirl');
    fbox(f, F, u1, u1 + 0.06, 0, fOut, y - 0.05, y1 + 0.06, 'oirl');
    fbox(f, F, u0 - 0.06, u1 + 0.06, 0, fOut, y1, y1 + 0.06, 'tobl');
    fbox(f, F, u0 - 0.06, u1 + 0.06, 0, fOut, y - 0.05, y, 'tobl');
  }
  // Sash mullions + upper transom bar in front of glass
  for (let i = 1; i <= st.bars; i++) { const ub = u0 + (st.w * i) / (st.bars + 1); fbox(f, F, ub - 0.022, ub + 0.022, gOut, fIn, y, y1, 'o'); }
  if (st.h > 0.9) fbox(f, F, u0, u1, gOut, fIn - 0.005, y + st.h * 0.72 - 0.018, y + st.h * 0.72 + 0.018, 'o');
  // Ground-floor security grille standing off the wall on four lugs, in the house's own plain pattern:
  // 0 uprights and three rails, 1 uprights with a band of squares, 2 flats laid level, 3 uprights with a diamond row
  if (groundFloor) {
    const S = c.style, gr = c.B.paint(S.grille.rgb, VAR.steel), go = HOUSE.grilleOut, k = S.grille.kind, a = u0 - 0.04, b = u1 + 0.04, lo = y - 0.04, hi = y1 + 0.04;
    const up = (ub, ya = lo, yb = hi) => fbox(gr, F, ub - 0.011, ub + 0.011, go, go + 0.012, ya, yb, 'o');
    const rail = (yy, t = 0.012) => fbox(gr, F, a - 0.01, b + 0.01, go - 0.012, go + 0.014, yy - t, yy + t, 'ot');
    if (k === 2) { const n = Math.max(5, Math.round((hi - lo) / 0.12)); for (let i = 0; i <= n; i++) rail(lo + ((hi - lo) * i) / n, 0.009); for (const ub of [a, (a + b) / 2, b]) up(ub); }
    else {
      const nb = Math.max(4, Math.round(st.w / 0.13)), mid = y + st.h * 0.5;
      for (let i = 0; i <= nb; i++) up(a + ((b - a) * i) / nb);
      for (const yy of k === 1 ? [lo + 0.02, mid - 0.09, mid + 0.09, hi - 0.02] : [lo + 0.02, mid, hi - 0.02]) rail(yy);
      if (k === 3) for (let i = 0; i < nb; i++) { // a row of diamonds between the uprights
        const ua = a + ((b - a) * i) / nb, ub = a + ((b - a) * (i + 1)) / nb, um = (ua + ub) / 2, N = [F.nx, 0, F.nz], t = 0.009;
        for (const [p0, q0, p1, q1] of [[ua, mid, um, mid + 0.11], [um, mid + 0.11, ub, mid], [ua, mid, um, mid - 0.11], [um, mid - 0.11, ub, mid]])
          gr.quad(P(F, p0, go, q0 - t), P(F, p1, go, q1 - t), P(F, p1, go, q1 + t), P(F, p0, go, q0 + t), N, 0, 0, 1, 1);
      }
    }
    for (const ub of [a, b]) for (const yy of [lo + 0.06, hi - 0.06]) fbox(gr, F, ub - 0.01, ub + 0.01, 0, go, yy - 0.01, yy + 0.01, 'trl');
  } else if (deep && c.style.openLeaf > 0.55 && hashOf(wid, 77) < 0.3) {
    // a casement left standing open: one leaf swung out of the reveal
    const S = c.style, lw = st.w / (st.bars + 1), ca = 0.42, sa = 0.9, N = [F.nx * ca + F.ux * sa, 0, F.nz * ca + F.uz * sa], t = 0.035;
    const L = (du, yy) => P(F, u0 + du * ca, du * sa, yy), fr = c.B.paint(S.frame.rgb, S.frame.v), pane = c.B.paint([0.16, 0.21, 0.24], VAR.alu);
    for (const side of [N, [-N[0], 0, -N[2]]]) {
      pane.quad(L(t, y + t), L(lw - t, y + t), L(lw - t, y1 - t), L(t, y1 - t), side, 0, 0, 1, 1);
      fr.quad(L(0, y), L(t, y), L(t, y1), L(0, y1), side, 0, 0, 1, 1); fr.quad(L(lw - t, y), L(lw, y), L(lw, y1), L(lw - t, y1), side, 0, 0, 1, 1);
      fr.quad(L(0, y1 - t), L(lw, y1 - t), L(lw, y1), L(0, y1), side, 0, 0, 1, 1); fr.quad(L(0, y), L(lw, y), L(lw, y + t), L(0, y + t), side, 0, 0, 1, 1);
    }
  }
  // Concrete sill and upper-floor rain hood brow
  fbox(c.q('concrete'), F, u0 - 0.08, u1 + 0.08, 0, 0.12, y - 0.12, y - 0.05, 'tob');
  if (hasHood && !groundFloor) fbox(c.q('concrete'), F, u0 - 0.10, u1 + 0.10, 0, 0.24, y1 + 0.06, y1 + 0.13, 'tob');
  dressWindow(c, F, u, y, st, wid, groundFloor ? 0 : 1);
}

// The door of a house front. The opening is a recess FACADE.doorDeep deep (the wall is built round it) with a
// threshold, jambs in the wall's finish or in tile, and often a tiled band round it on the face; at the back of it
// the open hall or a painted door leaf. In front, by the house's style: 0 a barred swing gate, 1 a folding gate
// drawn shut, 2 a folding gate pushed half open, 3 a roller shutter part raised. -> the height of its head.
export function drawGate(c, F, uc, w, y0, wall) {
  const S = c.style, A = HOUSE.gate, D = FACADE.doorDeep, u0 = uc - w / 2, u1 = uc + w / 2, y1 = y0 + A.h, G = S.gate, N = [F.nx, 0, F.nz];
  const g = c.B.paint(G.rgb, G.v), wid = Math.floor(hashOf(uc * 7.3 + F.ox, 17) * 900) + 1, tile = S.surround ? c.B.tile(S.surround, 2) : null, jamb = tile || wall;
  jamb.quad(P(F, u0, -D, y0), P(F, u0, 0, y0), P(F, u0, 0, y1), P(F, u0, -D, y1), [F.ux, 0, F.uz], -D, y0, 0, y1);
  jamb.quad(P(F, u1, -D, y0), P(F, u1, 0, y0), P(F, u1, 0, y1), P(F, u1, -D, y1), [-F.ux, 0, -F.uz], -D, y0, 0, y1);
  jamb.quad(P(F, u0, -D, y1), P(F, u1, -D, y1), P(F, u1, 0, y1), P(F, u0, 0, y1), DOWN, u0, -D, u1, 0);
  c.q('concrete').quad(P(F, u0, -D, y0 + 0.012), P(F, u1, -D, y0 + 0.012), P(F, u1, 0.03, y0 + 0.012), P(F, u0, 0.03, y0 + 0.012), UP, u0, -D, u1, 0);
  if (tile) {
    const sw = FACADE.surroundW;
    fbox(tile, F, u0 - sw, u0, 0, 0.022, y0, y1 + sw, 'ol'); fbox(tile, F, u1, u1 + sw, 0, 0.022, y0, y1 + sw, 'or'); fbox(tile, F, u0, u1, 0, 0.022, y1, y1 + sw, 'ot');
  }
  if (wid % 9 < (G.kind >= 2 ? 6 : 4)) c.q('glass').quad(P(F, u0, -D, y0), P(F, u1, -D, y0), P(F, u1, -D, y1), P(F, u0, -D, y1), N, wid, 4, wid + 1, 5);
  else {
    fbox(c.q('door' + (wid % DOORS.length)), F, u0, u1, -D, -D + 0.02, y0, y1, 'o');
    for (const ub of [uc, u0 + w * 0.08]) fbox(c.q('frame_dark'), F, ub - 0.012, ub + 0.012, -D + 0.02, -D + 0.026, y0, y1, 'o');
  }
  let head = y1;
  if (G.kind === 0) {
    fbox(g, F, u0 - 0.07, u0, 0, A.out, y0, y1 + 0.07, 'or'); fbox(g, F, u1, u1 + 0.07, 0, A.out, y0, y1 + 0.07, 'ol');
    fbox(g, F, u0, u1, 0, A.out, y1, y1 + 0.07, 'o'); fbox(g, F, u0, u1, 0, A.out, y0 + 1.0, y0 + 1.0 + A.rail, 'o'); fbox(g, F, u0, u1, 0, A.out, y0 + 0.12, y0 + 0.12 + A.rail, 'o');
    const n = Math.max(4, Math.round(w / A.bar)), b = A.leaf / 2;
    for (let i = 1; i < n; i++) { const ub = u0 + (w * i) / n; fbox(g, F, ub - b, ub + b, 0, A.out, y0 + 0.12, y1, 'or'); }
  } else if (G.kind < 3) {
    // folding gate: flat steel slats on a top track, three lattice bands; half open it stands bunched at one side
    const shut = G.kind === 1 ? 1 : 0.3 + 0.35 * G.open, n = Math.round((w * shut) / FACADE.slat), s = G.side, e = s > 0 ? u0 : u1;
    for (let i = 0; i <= n; i++) { const ub = e + s * (0.025 + i * FACADE.slat); fbox(g, F, ub - 0.024, ub + 0.024, -0.05, -0.03, y0 + 0.02, y1 - 0.05, 'o'); }
    if (shut < 1) for (let i = 1; i <= 5; i++) { const ub = e + s * (0.025 + n * FACADE.slat + i * 0.026); fbox(g, F, ub - 0.01, ub + 0.01, -0.05, -0.028, y0 + 0.02, y1 - 0.05, s > 0 ? 'or' : 'ol'); }
    const ea = Math.min(e, e + s * w * shut), eb = Math.max(e, e + s * w * shut);
    for (const yy of [y0 + 0.35, y0 + 1.1, y0 + 1.85]) fbox(g, F, ea, eb, -0.03, -0.02, yy, yy + 0.035, 'o');
    fbox(g, F, u0, u1, -0.07, 0, y1 - 0.06, y1, 'ob');
  } else {
    // roller shutter in guide channels, its box over the opening
    const up = G.open < 0.3 ? 0 : 0.35 + 1.1 * G.open, sh = c.B.paint(G.rgb, VAR.shutter);
    fbox(sh, F, u0, u1, -0.07, -0.05, y0 + up, y1, 'o'); fbox(g, F, u0, u1, -0.08, -0.04, y0 + up, y0 + up + 0.06, 'ob');
    fbox(g, F, u0, u0 + 0.05, -0.09, 0, y0, y1, 'or'); fbox(g, F, u1 - 0.05, u1, -0.09, 0, y0, y1, 'ol');
    fbox(g, F, u0 - 0.06, u1 + 0.06, 0, 0.19, y1, y1 + 0.27, 'tobrl'); head = y1 + 0.27;
    film(c, FILM_KIND.rust, F, u0, u1, y1, y1 - 0.5, -0.05 - 0.006);
  }
  if (S.eaveSkirt && G.kind !== 3) {
    const yw = y1 + 0.44, yl = y1 + 0.08, out = 0.65;
    sheet(c, S.eaveSkirt, F, u0 - 0.35, u1 + 0.35, 0.01, yw, out, yl);
    fbox(c.B.paint([0.92, 0.91, 0.88], VAR.cement), F, u0 - 0.35, u1 + 0.35, out - 0.03, out + 0.01, yl - 0.05, yl + 0.01, 'obrl');
    film(c, FILM_KIND.shade, F, u0 - 0.35, u1 + 0.35, yw, yw - 0.6);
  } else canopy(c, F, u0, u1, head, S, S.canopy || (G.kind === 3 ? 0 : 1));
  return head;
}
// The plain metal door of an outbuilding: one leaf in a frame, no bars.
export function drawDoor(c, F, uc, y0, key) {
  const D = HOUSE.door, out = HOUSE.gate.out, u0 = uc - D.w / 2, u1 = uc + D.w / 2, y1 = y0 + D.h, f = c.q('frame_alu');
  if (c.style.canopy) canopy(c, F, u0, u1, y1, c.style, 2);
  fbox(c.q('recess'), F, u0, u1, 0, 0.02, y0, y1, 'o');
  fbox(c.q('gate_' + key), F, u0, u1, 0, out, y0, y1, 'o');
  fbox(f, F, u0 - 0.05, u0, 0, out + 0.01, y0, y1 + 0.05, 'or');
  fbox(f, F, u1, u1 + 0.05, 0, out + 0.01, y0, y1 + 0.05, 'ol');
  fbox(f, F, u0, u1, 0, out + 0.01, y1, y1 + 0.05, 'o');
}

// A balcony: slab, upstand or railing, what stands on it, the shade it lays on the wall below, drying arms with
// bamboo poles and washing off its front, and on some top floors a sheet roof on two posts.
export function drawBalcony(c, F, uc, w, y, wall, solid, top) {
  const B = HOUSE.balcony, S = c.style, u0 = uc - w / 2, u1 = uc + w / 2, v1 = B.out, seed = F.ox * 3.1 + y;
  dressBalcony(c, F, u0 + 0.15, u1 - 0.15, v1 - 0.12, y, seed);
  fbox(c.B.paint(S.band.rgb, S.band.v), F, u0, u1, 0, v1, y - B.slab, y, 'tborl');
  film(c, FILM_KIND.shade, F, u0, u1, y - B.slab, y - B.slab - FACADE.shade.balcony);
  const alu = c.B.paint(S.frame.rgb, S.frame.v), kind = S.balconyKind || (solid ? 'tiledRail' : 'darkIron');
  if (S.arch && !top) {
    const ar = c.B.paint([0.92, 0.91, 0.88], VAR.cement), hy = y + 2.45;
    for (const [ua, ub] of [[u0, u0 + 0.20], [u1 - 0.20, u1]]) fbox(ar, F, ua, ub, v1 - 0.22, v1, y, hy, 'toirl');
    fbox(ar, F, u0, u1, v1 - 0.22, v1, hy - 0.22, hy, 'toirl');
    for (const [ua, ub, sg] of [[u0 + 0.20, u0 + 0.56, 1], [u1 - 0.56, u1 - 0.20, -1]]) {
      const p0 = sg > 0 ? ua : ub, p1 = sg > 0 ? ub : ua;
      ar.quad(P(F, ua, v1, hy - 0.52 * (sg > 0 ? 1 : 0.35)), P(F, ub, v1, hy - 0.52 * (sg > 0 ? 0.35 : 1)), P(F, ub, v1, hy - 0.22), P(F, ua, v1, hy - 0.22), [F.nx, 0, F.nz], 0, 0, 1, 1);
      fbox(ar, F, Math.min(p0, p1), Math.max(p0, p1), v1 - 0.20, v1, hy - 0.34, hy - 0.22, 'b');
    }
  }
  if (kind === 'tiledRail') {
    fbox(wall, F, u0, u1, v1 - 0.12, v1, y, y + B.rail * 0.68, 'toil');
    fbox(wall, F, u0, u0 + 0.12, 0, v1 - 0.12, y, y + B.rail * 0.68, 'tolr');
    fbox(wall, F, u1 - 0.12, u1, 0, v1 - 0.12, y, y + B.rail * 0.68, 'tolr');
    fbox(alu, F, u0, u1, v1 - 0.08, v1, y + B.rail - 0.05, y + B.rail, 'toi');
    for (const up of [u0 + 0.04, (u0 + u1) / 2, u1 - 0.04]) fbox(alu, F, up - 0.022, up + 0.022, v1 - 0.06, v1 - 0.02, y + B.rail * 0.68, y + B.rail - 0.05, 'olr');
    film(c, FILM_KIND.dirt, F, u0, u1, y + B.rail * 0.68, y - 0.1, v1);
  } else if (kind === 'whiteBaluster') {
    const wh = c.B.paint([0.93, 0.92, 0.89], VAR.cement);
    fbox(wh, F, u0, u1, v1 - 0.12, v1, y, y + 0.10, 'toil');
    fbox(wh, F, u0, u1, v1 - 0.12, v1, y + B.rail - 0.08, y + B.rail, 'toib');
    for (const [ua, ub] of [[u0, u0 + 0.14], [u1 - 0.14, u1]]) {
      fbox(wh, F, ua, ub, v1 - 0.14, v1 + 0.02, y, y + B.rail + 0.04, 'toirl');
      fbox(wh, F, ua, ub, 0, v1 - 0.12, y + B.rail - 0.08, y + B.rail, 'tolr');
    }
    const nb = Math.max(3, Math.round((w - 0.3) / 0.26));
    for (let i = 1; i < nb; i++) { const ub = u0 + 0.14 + ((w - 0.28) * i) / nb; fbox(wh, F, ub - 0.032, ub + 0.032, v1 - 0.09, v1 - 0.03, y + 0.10, y + B.rail - 0.08, 'oirl'); }
  } else if (kind === 'greenGlass') {
    const frame = c.B.paint([0.82, 0.83, 0.84], VAR.alu), gl = c.B.paint([0.22, 0.44, 0.38], VAR.bglass);
    const posts = Math.max(2, Math.round(w / 1.4));
    for (let i = 0; i <= posts; i++) { const up = u0 + (w * i) / posts; fbox(frame, F, up - 0.025, up + 0.025, v1 - 0.05, v1, y, y + B.rail, 'olr'); }
    fbox(frame, F, u0, u1, v1 - 0.06, v1, y + B.rail - 0.05, y + B.rail, 'toi');
    fbox(frame, F, u0, u1, v1 - 0.04, v1, y + 0.02, y + 0.06, 'toi');
    fbox(gl, F, u0 + 0.03, u1 - 0.03, v1 - 0.035, v1 - 0.015, y + 0.06, y + B.rail - 0.05, 'oi');
    for (const [ua, ub] of [[u0, u0 + 0.04], [u1 - 0.04, u1]]) {
      fbox(frame, F, ua, ub, 0, v1 - 0.05, y + B.rail - 0.05, y + B.rail, 'tolr');
      fbox(gl, F, ua + 0.01, ub - 0.01, 0.02, v1 - 0.05, y + 0.06, y + B.rail - 0.05, 'lr');
    }
  } else {
    const darkRail = c.B.paint([0.14, 0.15, 0.16], VAR.steel);
    const posts = Math.max(2, Math.round(w / 1.1));
    for (let i = 0; i <= posts; i++) { const up = u0 + (w * i) / posts; fbox(darkRail, F, up - 0.025, up + 0.025, v1 - 0.05, v1, y, y + B.rail, 'olr'); }
    fbox(darkRail, F, u0, u1, v1 - 0.06, v1, y + B.rail - 0.05, y + B.rail, 'toi');
    fbox(darkRail, F, u0, u1, v1 - 0.04, v1, y + B.rail * 0.5, y + B.rail * 0.5 + 0.04, 'o');
    const nb = Math.max(2, Math.round(w / B.bar));
    for (let i = 1; i < nb; i++) { const ub = u0 + (w * i) / nb; fbox(darkRail, F, ub - 0.012, ub + 0.012, v1 - 0.03, v1 - 0.01, y + 0.04, y + B.rail - 0.05, 'or'); }
    for (const [ua, ub] of [[u0, u0 + 0.04], [u1 - 0.04, u1]]) fbox(darkRail, F, ua, ub, 0, v1 - 0.06, y + B.rail - 0.05, y + B.rail, 'tolr');
  }
  // drying arms off the front with two bamboo poles, washing on the outer one
  if (hashOf(seed, 81) < 0.45) {
    const steel = c.B.paint([0.30, 0.31, 0.33], VAR.steel), cane = c.B.paint([0.66, 0.56, 0.32], VAR.matte), yy = y + B.rail - 0.12, reach = 0.72;
    for (const ua of [u0 + 0.3, u1 - 0.3]) fbox(steel, F, ua - 0.012, ua + 0.012, v1, v1 + reach, yy, yy + 0.025, 'tbrl');
    for (const v of [v1 + 0.3, v1 + reach - 0.06]) fbox(cane, F, u0 - 0.15, u1 + 0.2, v - 0.014, v + 0.014, yy + 0.025, yy + 0.053, 'tobi');
    for (let j = 0, e = u0 + 0.1; e < u1 - 0.4; j++) {
      const cw = 0.28 + 0.3 * hashOf(seed, 90 + j);
      if (hashOf(seed, 100 + j) < 0.7) c.washing.cloth(P(F, e, v1 + reach - 0.06, yy + 0.03), P(F, e + cw, v1 + reach - 0.06, yy + 0.03), 0.45 + 0.4 * hashOf(seed, 110 + j), [F.nx, 0, F.nz], DRESS.cloth[Math.floor(hashOf(seed, 120 + j) * DRESS.cloth.length)]);
      e += cw + 0.06 + 0.2 * hashOf(seed, 130 + j);
    }
  }
  if (top && S.balconyRoof) {
    const yw = y + 2.5, yl = y + 2.22;
    sheet(c, S.sheet, F, u0 - 0.1, u1 + 0.1, 0.01, yw, v1 + 0.2, yl);
    for (const ua of [u0, u1 - 0.035]) fbox(alu, F, ua, ua + 0.035, v1 - 0.04, v1, y + B.rail, yl + 0.04, 'oilr');
    fbox(alu, F, u0 - 0.1, u1 + 0.1, v1 + 0.17, v1 + 0.2, yl - 0.04, yl, 'ob');
    film(c, FILM_KIND.shade, F, u0 - 0.1, u1 + 0.1, yw, yw - 0.9);
  }
  if (S.overflow) fbox(c.B.paint([0.46, 0.47, 0.48], VAR.plastic), F, u0 + 0.2, u0 + 0.244, v1, v1 + 0.12, y - B.slab + 0.03, y - B.slab + 0.074, 'tobrl');
}

// The roof tank on the first edge of the house that has room for it. -> true when one was drawn.
export function drawTank(c, h, F, y, kind, key) {
  const T = HOUSE.tank;
  for (const [u, v] of [[1.3, -1.3], [F.len - 1.3, -1.3], [1.3, -2.4], [F.len / 2, -1.6]]) {
    const p = P(F, u, v, 0), e = 0.75;
    if (![[-e, -e], [e, -e], [e, e], [-e, e]].every(([dx, dz]) => pointInPoly(h.pts, p[0] + dx, p[2] + dz))) continue;
    const g = c.q('tank_' + key);
    fbox(c.q('concrete'), F, u - 0.5, u + 0.5, v - 0.5, v + 0.5, y, y + T.stand, 'torl');
    if (kind === 'cyl') cyl(g, p[0], p[2], T.r, y + T.stand, y + T.stand + T.h);
    else fbox(g, F, u - 0.6, u + 0.6, v - 0.5, v + 0.5, y + T.stand, y + T.stand + T.h * 0.85, 'torl');
    fbox(c.q('pipe'), F, u + 0.52, u + 0.60, v - 0.04, v + 0.04, y, y + T.stand + 0.5, 'oilr');
    return true;
  }
  return false;
}

// Rooftop stairwell bulkhead / tin-roofed shed (天台屋) + drying rack + TV aerial for flat NT roofs.
export function drawRoofClutter(c, h, frames, y, look, wallName, stair, seed) {
  const inside = (x, z, r) => [[-r, -r], [r, -r], [r, r], [-r, r]].every(([dx, dz]) => pointInPoly(h.pts, x + dx, z + dz));
  // 1. Rooftop stairwell hood (天台樓梯屋) with clean coping and tiny window
  if (look.clutter.shed && !stair) {
    const F = frames.reduce((a, b) => (a.len > b.len ? a : b));
    if (F.len >= 4.5) {
      const u = F.len * (0.35 + hashOf(seed, 61) * 0.3), v = -2.2, sw = 2.2, sd = 2.0, sh = 2.2;
      const p = P(F, u, v, 0);
      if (inside(p[0], p[2], 1.45)) {
        fbox(wallName, F, u - sw / 2, u + sw / 2, v - sd / 2, v + sd / 2, y, y + sh, 'toirl');
        fbox(c.q('concrete'), F, u - sw / 2 - 0.12, u + sw / 2 + 0.12, v - sd / 2 - 0.12, v + sd / 2 + 0.12, y + sh, y + sh + 0.10, 'tborl');
        fbox(c.q('gate_grey'), F, u - 0.42, u + 0.42, v + sd / 2, v + sd / 2 + 0.04, y + 0.05, y + 1.85, 'o');
        fbox(c.q('frame_dark'), F, u + 0.52, u + 0.92, v + sd / 2, v + sd / 2 + 0.03, y + 1.15, y + 1.65, 'o');
      }
    }
  }
  // 1b. Open rooftop pergola frame or striped canopy on selected 3-storey village houses
  if (c.style.pergola && !stair) {
    const F = frames.reduce((a, b) => (a.len > b.len ? a : b));
    if (F.len >= 5.2) {
      const u = F.len * 0.5, v = -2.1, pw = 3.2, pd = 2.0, ph = 2.25;
      const p = P(F, u, v, 0);
      if (inside(p[0], p[2], 1.7)) {
        const fr = c.q('frame_alu');
        for (const du of [-pw / 2, pw / 2]) for (const dv of [-pd / 2, pd / 2]) fbox(fr, F, u + du - 0.03, u + du + 0.03, v + dv - 0.03, v + dv + 0.03, y, y + ph, 'oirl');
        for (const dv of [-pd / 2, pd / 2]) fbox(fr, F, u - pw / 2 - 0.1, u + pw / 2 + 0.1, v + dv - 0.03, v + dv + 0.03, y + ph, y + ph + 0.07, 'tobi');
        for (let k = -2; k <= 2; k++) fbox(fr, F, u + k * 0.68 - 0.02, u + k * 0.68 + 0.02, v - pd / 2 - 0.1, v + pd / 2 + 0.1, y + ph + 0.04, y + ph + 0.09, 'tobrl');
        if (hashOf(seed, 66) < 0.72) sheet(c, hashOf(seed, 67) < 0.5 ? c.style.canvas : c.style.sheet, F, u - pw / 2 - 0.15, u + pw / 2 + 0.15, v - pd / 2 - 0.15, y + ph + 0.24, v + pd / 2 + 0.15, y + ph + 0.08);
      }
    }
  }
  // 1c. Rooftop patio umbrella and potted terrace shrubs
  if (!stair && frames[0].len >= 4.0) {
    const F = frames[0], u = F.len * 0.28, v = -1.7, p = P(F, u, v, 0);
    if (hashOf(seed, 68) < 0.30 && inside(p[0], p[2], 1.3)) {
      const um = c.q('pl' + (Math.floor(hashOf(seed, 69) * 4) % 4)), rU = 0.95;
      fbox(c.q('frame_alu'), F, u - 0.025, u + 0.025, v - 0.025, v + 0.025, y, y + 2.15, 'oirl');
      const top = [p[0], y + 2.38, p[2]], pts = [[p[0] - rU, y + 2.02, p[2] - rU], [p[0] + rU, y + 2.02, p[2] - rU], [p[0] + rU, y + 2.02, p[2] + rU], [p[0] - rU, y + 2.02, p[2] + rU]];
      for (let i = 0; i < 4; i++) { um.tri(pts[i], pts[(i + 1) % 4], top, UP); um.tri(pts[(i + 1) % 4], pts[i], top, DOWN); }
    }
    if (hashOf(seed, 70) < 0.58) {
      for (const ku of [0.22, 0.78]) {
        const pu = F.len * ku, pq = P(F, pu, -0.55, 0);
        if (!inside(pq[0], pq[2], 0.45)) continue;
        fbox(c.q('pot'), F, pu - 0.16, pu + 0.16, -0.71, -0.39, y, y + 0.28, 'toirl');
        let k = 0;
        c.flora.shrub(pq[0], y + 0.28, pq[2], 0.32 + 0.15 * hashOf(seed, 71 + ku), () => hashOf(seed, 72 + k++), 0.92);
      }
    }
  }
  // 2. Rooftop metal drying rack with hanging cloths
  if (look.clutter.rack) {
    const F = frames[Math.floor(hashOf(seed, 63) * frames.length) % frames.length];
    const u = F.len * 0.5, v = -1.6;
    const p = P(F, u, v, 0);
    if (F.len >= 3.6 && inside(p[0], p[2], 1.1)) {
      const al = c.q('frame_alu'), cl = c.q('cloth');
      fbox(al, F, u - 1.0, u - 0.96, v - 0.03, v + 0.03, y, y + 1.45, 'oilr');
      fbox(al, F, u + 0.96, u + 1.0, v - 0.03, v + 0.03, y, y + 1.45, 'oilr');
      fbox(al, F, u - 1.05, u + 1.05, v - 0.03, v + 0.03, y + 1.42, y + 1.47, 'toil');
      for (let i = -1; i <= 1; i++) fbox(cl, F, u + i * 0.55 - 0.18, u + i * 0.55 + 0.18, v - 0.02, v + 0.02, y + 0.72, y + 1.42, 'oi');
    }
  }
  // 3. Rooftop TV aerial mast on parapet corner
  if (look.clutter.aerial) {
    const F = frames[0], u = Math.min(F.len - 0.4, 0.5), al = c.q('frame_alu');
    fbox(al, F, u - 0.02, u + 0.02, -0.22, -0.18, y + look.parapet, y + look.parapet + 1.9, 'oilr');
    fbox(al, F, u - 0.42, u + 0.42, -0.21, -0.19, y + look.parapet + 1.75, y + look.parapet + 1.79, 'toil');
    fbox(al, F, u - 0.28, u + 0.28, -0.21, -0.19, y + look.parapet + 1.52, y + look.parapet + 1.56, 'toil');
  }
}
