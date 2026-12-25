// House fronts of Nam Wai as built things: what each house's walls are made of and how it has aged (styleOf), and
// the parts that give a front its relief and shade: plinth course, projecting floor-slab bands and roof cornice with
// the shade under them, corner pilasters, tiled door surrounds, downpipes with hopper heads, overflow stubs and their
// runs, split air-conditioner units on brackets, cable runs, wall lights, canopies of corrugated sheet on steel
// angles, algae on the faces turned from the sun. Drawn only: nothing here collides, and everything keeps within
// the reach of what already hung on these walls (balconies 1.1 m, canopies 1.0 m, above head height).
import { nwHash as hashOf } from './namwai_geo.js';
import { NW_SUN } from './namwai_sky.js';
import { FACADE as A, HOUSE, PLASTER } from './namwai_house_tune.js';
import { P, fbox, pickOf, UP } from './namwai_frames.js';
import { VAR, FILM_KIND as K, SHEET_KIND } from './namwai_pack.js';
import { villageSplit } from './namwai_village.js';

const OFF = 0.006; // m, films float this far off the surface under them
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const grey = (c) => { const g = c[0] * 0.3 + c[1] * 0.5 + c[2] * 0.2; return [g, g, g]; };

// Everything decided once per house: age 0 (just repainted) .. 1 (untouched for decades), its own shade of the
// wall colour, which faces carry which finish, and what has been added to it.
export function styleOf(look, seed, own = null) {
  const r = (n) => hashOf(seed, 200 + n), shed = look.cls === 'shed';
  const age = Math.min(0.97, shed ? 0.45 + 0.5 * r(0) : r(0) * r(0) * 0.6 + 0.4 * r(9)), fin = look.wall.finish;
  // the house's own shade: a little off the palette colour, paler and greyer with age
  const tint = [1 + (r(1) - 0.5) * 0.10, 1 + (r(2) - 0.5) * 0.08, 1 + (r(3) - 0.5) * 0.10];
  const wallRgb = mix(look.wall.rgb.map((v, i) => v * tint[i]), grey(look.wall.rgb).map((v) => v * 1.04), fin === 'plaster' ? age * 0.3 : 0.05);
  const f = pickOf(A.frame, r(4)), g = pickOf(A.gate, r(5));
  const st = {
    age, wallRgb, tileVar: Math.floor(r(6) * 4),
    // a tiled or brick front often has plain rendered sides and back
    side: !shed && fin === 'tile' && r(7) < A.sideShare ? { finish: 'plaster', rgb: pickOf(A.sideRender, r(8)) } : null,
    // a rendered front often has a tiled dado, or a tiled ground storey
    dado: !shed && fin === 'plaster' && r(10) < A.dado.share ? { rgb: pickOf(A.surrounds, r(11)), full: r(12) < 0.65, v: 2 + Math.floor(r(13) * 2) % 2 } : null,
    plinth: r(14) < A.plinth.share ? { h: A.plinth.h[0] + (A.plinth.h[1] - A.plinth.h[0]) * r(15), rgb: pickOf(A.trim, r(16)), v: r(17) < 0.45 ? VAR.cement : VAR.skirt } : null,
    band: { rgb: pickOf(A.bands, r(18)), v: VAR.cement }, cornice: !shed && r(19) < A.cornice.share,
    pilaster: !shed && r(20) < A.pilaster.share,
    frame: { rgb: f.slice(0, 3), v: f[3] }, grille: { kind: Math.floor(r(21) * 4), rgb: pickOf(A.gate, r(22)).slice(0, 3) },
    gate: { kind: shed ? 0 : Math.floor(r(23) * 4), rgb: g.slice(0, 3), v: g[3], open: r(24), side: r(25) < 0.5 ? 1 : -1 },
    surround: !shed && r(26) < 0.6 ? pickOf(A.surrounds, r(27)) : null,
    canopy: shed ? (r(28) < 0.3 ? 1 : 0) : Math.floor(r(28) * 4), sheet: SHEET_KIND.corr + Math.floor(r(29) * 4), canvas: Math.floor(r(30) * 6),
    split: shed ? 0 : Math.floor(r(31) * 3.4), cables: r(32) < 0.75, lamp: r(33) < 0.7, balconyRoof: r(34) < 0.4, openLeaf: r(35),
    roofTrim: shed || look.roof.form !== 'flat' ? 'none' : r(37) < 0.36 ? 'mansardRed' : r(37) < 0.54 ? 'mansardTerra' : r(37) < 0.78 ? 'capRed' : 'slabTrim',
    eaveSkirt: !shed && look.roof.form === 'flat' && r(37) < 0.78 ? (r(38) < 0.76 ? SHEET_KIND.tileRed : SHEET_KIND.tileTerra) : 0,
    pitchedRed: !shed && look.roof.form === 'flat' && look.storeys >= 2 && r(43) < 0.22,
    balconyKind: look.balcony.key === 'solid' ? 'tiledRail' : r(39) < 0.32 ? 'whiteBaluster' : r(39) < 0.64 ? 'greenGlass' : r(39) < 0.84 ? 'darkIron' : 'tiledRail',
    balconyGlass: !shed && r(39) >= 0.32 && r(39) < 0.64,
    arch: !shed && r(42) < 0.28, glassBlock: !shed && fin === 'plaster' && r(44) < 0.22,
    pergola: !shed && look.storeys >= 3 && r(41) < 0.42,
    overflow: r(36) < 0.8, r,
  };
  if (own && own.calm) Object.assign(st, { age: Math.min(age, 0.2), wallRgb: fin === 'plaster' ? own.calm : wallRgb, plinth: null, dado: null, surround: null, pilaster: false, glassBlock: false });
  return st;
}

// The batch a wall face of this house is drawn in.
export function wallOf(c, look, st, isFront) {
  if (!isFront && st.side) return c.B.wall(st.side.finish, st.side.rgb, 0);
  return c.B.wall(look.wall.finish, st.wallRgb, look.wall.finish === 'tile' ? st.tileVar : 0);
}

// A film on wall F: strongest at yS, faded out at yF, between u0 and u1, v out from the wall.
export function film(c, kind, F, u0, u1, yS, yF, v = 0) {
  c.B.film(kind).quad(P(F, u0, v + OFF, yF), P(F, u1, v + OFF, yF), P(F, u1, v + OFF, yS), P(F, u0, v + OFF, yS), [F.nx, 0, F.nz], 0, 1, 1, 0);
}
// A sloping sheet from the wall (v0, y0) out to its lip (v1, y1); kind: a sheet kind of src/namwai_pack.js.
export function sheet(c, kind, F, u0, u1, v0, y0, v1, y1) {
  c.B.sheet(kind).quad(P(F, u0, v0, y0), P(F, u1, v0, y0), P(F, u1, v1, y1), P(F, u0, v1, y1), UP, u0, 0, u1, 1);
}
// A thin steel member in the plane across the wall at u: from (v0, y0) to (v1, y1), t thick, seen from both sides.
function strut(g, F, u, v0, y0, v1, y1, t = 0.03) {
  for (const s of [-1, 1]) g.quad(P(F, u + s * 0.012, v0, y0), P(F, u + s * 0.012, v1, y1), P(F, u + s * 0.012, v1, y1 + t), P(F, u + s * 0.012, v0, y0 + t), [F.ux * s, 0, F.uz * s], 0, 0, 1, 1);
}
const shaded = (F) => F.nx * NW_SUN.x + F.nz * NW_SUN.z < -0.15;

// Plinth, slab bands, cornice and pilasters of one wall, with the shade and the runs they make. gap: [u0, u1] of
// the door opening (the plinth stops either side of it) or null.
export function wallRelief(c, F, st, p, gap, isFront) {
  const { floors, roofTop, yBot, look } = p, storeys = look.storeys, B = c.B, steel = B.paint(st.band.rgb, st.band.v);
  if (st.plinth) {
    const g = B.paint(st.plinth.rgb, st.plinth.v), y1 = floors[0] + st.plinth.h, o = A.plinth.out;
    for (const [a, b] of gap ? [[0, gap[0]], [gap[1], F.len]] : [[0, F.len]]) if (b - a > 0.05) fbox(g, F, a - (a ? 0 : o), b + (b < F.len ? 0 : o), 0, o, yBot, y1, 'to' + (a ? 'l' : '') + (b < F.len ? 'r' : ''));
  }
  if (storeys >= 2) for (let k = 1; k < storeys; k++) {
    fbox(steel, F, -A.bandOut, F.len + A.bandOut, 0, A.bandOut, floors[k] - A.bandH, floors[k], 'tob');
    film(c, K.shade, F, 0, F.len, floors[k] - A.bandH, floors[k] - A.bandH - A.shade.band);
  }
  if (st.cornice) {
    const C = A.cornice;
    fbox(steel, F, -C.out, F.len + C.out, 0, C.out, roofTop - C.h, roofTop, 'tob');
    film(c, K.shade, F, 0, F.len, roofTop - C.h, roofTop - C.h - A.shade.cornice);
  }
  if (st.pilaster && isFront) {
    const W = A.pilaster, g = wallOf(c, look, st, true);
    for (const [a, b] of [[0, W.w], [F.len - W.w, F.len]]) fbox(g, F, a, b, 0, W.out, floors[0], roofTop, a ? 'ol' : 'or');
  }
  // subtle algae and damp on the faces turned from the sun: up from the foot and down from the coping
  if (shaded(F) && F.len > 2.5) {
    const n = Math.max(1, Math.round(F.len / 4));
    for (let i = 0; i < n; i++) {
      const a = (F.len * i) / n, b = (F.len * (i + 1)) / n, h = hashOf(p.seed, 300 + F.i * 9 + i);
      if (h < 0.22 + 0.35 * st.age) film(c, K.algae, F, a, b, floors[0] - 0.2, floors[0] + 0.55 + 0.9 * h);
      if (h > 0.85 - 0.3 * st.age) film(c, K.algae, F, a, b, roofTop + look.parapet, roofTop - 0.3 - 1.0 * (1 - h));
    }
  }
}

// A downpipe from the roof with a hopper head under the parapet outlet, brackets at every storey and a shoe.
export function downpipe(c, F, u, st, p) {
  const { floors, roofTop, yBot, look } = p, R = HOUSE.pipe, H = A.hopper, B = c.B;
  const pipe = B.paint([0.52, 0.54, 0.55], VAR.plastic), dark = B.paint([0.17, 0.18, 0.2], VAR.steel), top = roofTop - 0.12;
  fbox(pipe, F, u - R.r, u + R.r, R.out, R.out + 2 * R.r, yBot + 0.4, top - H.h, 'orl');
  fbox(pipe, F, u - H.w / 2, u + H.w / 2, 0.02, H.d, top - H.h, top, 'tobrl');                       // hopper head
  fbox(pipe, F, u - 0.04, u + 0.04, 0, H.d * 0.6, top, top + 0.08, 'torl');                           // the outlet through the parapet
  for (let k = 0; k < look.storeys; k++) fbox(dark, F, u - 0.085, u + 0.085, 0, R.out + 2 * R.r + 0.012, floors[k] + 0.55, floors[k] + 0.59, 'torl');
  fbox(pipe, F, u - R.r, u + R.r, R.out, R.out + 0.2, floors[0] + 0.12, floors[0] + 0.22, 'torl');     // shoe
  film(c, K.dirt, F, u - 0.32, u + 0.32, top - H.h, top - H.h - 2.2 - 2 * st.age);
  film(c, K.algae, F, u - 0.45, u + 0.45, floors[0] - 0.1, floors[0] + 1.3);
}

// An overflow stub through the wall at y, with what has run out of it over the years.
export function overflow(c, F, u, y, st, v = 0) {
  fbox(c.B.paint([0.46, 0.47, 0.48], VAR.plastic), F, u - 0.022, u + 0.022, v, v + 0.13, y, y + 0.044, 'tobrl');
  film(c, K.dirt, F, u - 0.2, u + 0.2, y, y - 1.6 - 2.4 * st.age, v);
  film(c, st.r(60 + u) < 0.5 ? K.lime : K.rust, F, u - 0.09, u + 0.09, y, y - 0.9 - 1.2 * st.age, v);
}

// A split air-conditioner's outdoor unit on two steel brackets, its pipe run up the wall and its drip stain.
export function splitUnit(c, F, u, y, st, id) {
  const S = A.split, B = c.B, body = B.paint([0.80, 0.80, 0.76], VAR.plastic), dark = B.paint([0.10, 0.11, 0.12], VAR.matte), steel = B.paint([0.34, 0.35, 0.36], VAR.steel);
  const u0 = u - S.w / 2, u1 = u + S.w / 2, v0 = S.out, v1 = S.out + S.d;
  if (!villageSplit(c.b, F, u, y - 0.03, S, id)) { // the scanned unit where the pack is in, else the drawn box
    fbox(body, F, u0, u1, v0, v1, y, y + S.h, 'tobrl');
    fbox(dark, F, u0 + 0.06, u0 + 0.52, v1, v1 + 0.004, y + 0.05, y + S.h - 0.05, 'o');                 // fan grille
    fbox(body, F, u0 + 0.24, u0 + 0.34, v1 + 0.004, v1 + 0.008, y + S.h / 2 - 0.05, y + S.h / 2 + 0.05, 'o'); // its boss
    for (const ub of [u0 + 0.1, u1 - 0.1]) { fbox(steel, F, ub - 0.015, ub + 0.015, 0, v1 + 0.03, y - 0.03, y, 'tbrl'); strut(steel, F, ub, 0, y - 0.3, v1, y - 0.03); }
  } // (the scan stands on its own brackets)
  // insulated pipe pair and drain: out of the unit's side, up the wall and in
  const up = 0.5 + 1.1 * hashOf(id, 3), ps = u1 + 0.06, lag = B.paint([0.84, 0.83, 0.78], VAR.plastic);
  fbox(lag, F, u1, ps + 0.022, 0.012, 0.05, y + 0.12, y + 0.165, 'tob');
  fbox(lag, F, ps - 0.022, ps + 0.022, 0.012, 0.05, y + 0.12, y + 0.12 + up, 'orl');
  film(c, K.dirt, F, u0 + 0.05, u1 - 0.05, y - 0.03, y - 1.1 - 1.3 * st.age);
  film(c, K.rust, F, u0 + 0.02, u0 + 0.2, y - 0.03, y - 0.7 - hashOf(id, 4));
}

// A cable run along the front under the first-floor band: a sagging bundle on clips, a drop to the meter box.
export function cables(c, F, y, st, id) {
  const g = c.B.paint([0.06, 0.06, 0.065], VAR.plastic), n = Math.max(2, Math.round(F.len / 1.5)), N = [F.nx, 0, F.nz];
  for (let j = 0; j < 2; j++) for (let i = 0; i < n; i++) {
    const a = 0.2 + ((F.len - 0.4) * i) / n, b = 0.2 + ((F.len - 0.4) * (i + 1)) / n, sag = 0.05 + 0.07 * hashOf(id, 20 + i + j * 9), t = 0.018 - j * 0.006, yy = y - j * 0.07, m = (a + b) / 2;
    g.quad(P(F, a, 0.03, yy - t), P(F, m, 0.03, yy - sag - t), P(F, m, 0.03, yy - sag + t), P(F, a, 0.03, yy + t), N, 0, 0, 1, 1);
    g.quad(P(F, m, 0.03, yy - sag - t), P(F, b, 0.03, yy - t), P(F, b, 0.03, yy + t), P(F, m, 0.03, yy - sag + t), N, 0, 0, 1, 1);
  }
  const ud = hashOf(id, 71) < 0.5 ? 0.42 : F.len - 0.42;
  fbox(g, F, ud - 0.012, ud + 0.012, 0.02, 0.035, y - 1.6, y, 'o');
}

// A bulkhead light by the door: a steel back box and a lens that glows (variant lamp).
export function wallLight(c, F, u, y, st) {
  fbox(c.B.paint([0.2, 0.2, 0.21], VAR.steel), F, u - 0.09, u + 0.09, 0, 0.05, y - 0.07, y + 0.07, 'tobrl');
  fbox(c.B.paint(st.r(40) < 0.5 ? [1.0, 0.86, 0.6] : [0.86, 0.94, 1.0], VAR.lamp), F, u - 0.065, u + 0.065, 0.05, 0.1, y - 0.05, y + 0.05, 'tobrl');
}

// A canopy over an opening u0..u1 whose head is at y. kind 1: the cast concrete brow; 2: corrugated sheet on two
// steel angles with a fascia angle; 3: faded canvas on a tube frame. Each lays its shade on the wall below.
export function canopy(c, F, u0, u1, y, st, kind) {
  const C = A.canopy, B = c.B, a = u0 - 0.25, b = u1 + 0.25;
  if (kind === 1) { fbox(c.q('concrete'), F, a, b, 0, 0.62, y + 0.10, y + 0.20, 'tborl'); film(c, K.shade, F, a, b, y + 0.1, y + 0.1 - A.shade.canopy * 0.6); return; }
  if (!kind) return;
  const steel = B.paint(kind === 2 ? [0.30, 0.31, 0.32] : [0.72, 0.73, 0.74], kind === 2 ? VAR.steel : VAR.alu), yw = y + C.lift + C.rise, yl = y + C.lift;
  sheet(c, kind === 2 ? st.sheet : st.canvas, F, a, b, 0.01, yw, C.out, yl);
  if (kind === 3) c.B.sheet(st.canvas).quad(P(F, a, C.out, yl), P(F, b, C.out, yl), P(F, b, C.out, yl - 0.14), P(F, a, C.out, yl - 0.14), [F.nx, 0, F.nz], a, 1, b, 1.2);
  for (const u of [a + 0.08, b - 0.08]) { strut(steel, F, u, 0, yw - 0.04, C.out, yl - 0.04); strut(steel, F, u, 0, yl - 0.55, C.out - 0.05, yl - 0.05); }
  fbox(steel, F, a, b, C.out - 0.03, C.out, yl - 0.05, yl - 0.01, 'ob');
  film(c, K.shade, F, a, b, yw, yw - A.shade.canopy);
  film(c, K.dirt, F, a, b, yw + 0.02, yw + 0.5);
}

// What hangs on the front besides: a wall light by each door, the cable run, a split unit by the balcony.
export function frontServices(c, F, st, p, doors) {
  const { floors, look, seed } = p;
  if (p.open.includes(F)) return;
  if (st.lamp) for (const d of doors) wallLight(c, F, d.uc + (d.w / 2 + 0.32) * st.gate.side, d.y0 + 2.05, st);
  if (st.cables && look.storeys > 1 && F.len > 3) cables(c, F, floors[1] - A.bandH - 0.12, st, seed);
  if (st.split && look.storeys > 1 && F.len > 5.5) splitUnit(c, F, st.gate.side > 0 ? 0.85 : F.len - 0.85, floors[1] + 0.3, st, seed + 7);
}
