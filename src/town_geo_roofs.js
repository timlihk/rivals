// GEO-town: what stands on Old Town's roofs against the sky. On the flat roofs of the eight playable houses: a TV
// mast with one or two yagi aerials and guy wires, a water tank on a steel stand or a roof hatch, a vent stack, and
// a satellite dish on the parapet. On the pitched roofs (closed blocks, the far rows): a mast strapped to the ridge
// or a dish under the eave. Every dish in town looks the same way (they all point at one satellite). Rods, boxes
// and lathes in the iron, paint and timber batches; no colliders (the roofs are out of reach; the drone flies
// through aerials as through the existing chimneys' smoke).
import { boxGeo, cylGeo, rodGeo, place } from './geo.js';
import { makeRng } from './textures.js';
import { GEO_ROOF } from './config_town_geo.js';

const DISH = { yaw: GEO_ROOF.dishYaw, tilt: GEO_ROOF.dishTilt };
const lerp = (a, b, t) => a + (b - a) * t;
export const posSeed = (x, z, k = 0) => (Math.abs(Math.round(x * 13.1 + z * 7.7 + k * 31)) % 100003) + 1;

function mats(M) {
  if (!Object.hasOwn(M, 'geoRoof')) {
    M.geoRoof = {
      steel: M.iron, galv: M.paint(0.56, 0.57, 0.55), white: M.paint(0.78, 0.77, 0.72),
      tank: [M.paint(0.66, 0.65, 0.6), M.paint(0.36, 0.4, 0.44), M.paint(0.18, 0.18, 0.19)],
      hatch: M.surface('joinery', 0x6f7a74), felt: M.paint(0.74, 0.73, 0.68), feltOld: M.paint(0.66, 0.67, 0.58),
    };
  }
  return M.geoRoof;
}

// A yagi: boom along yaw a at (x, y, z), n elements across it.
function yagi(b, R, x, y, z, a, len, n) {
  const ca = Math.sin(a), sa = Math.cos(a), px = Math.cos(a), pz = -Math.sin(a);
  b.add(R.galv, rodGeo(x - ca * len * 0.3, y, z - sa * len * 0.3, x + ca * len * 0.7, y, z + sa * len * 0.7, 0.012, 4));
  for (let i = 0; i < n; i++) {
    const t = -0.3 + (i + 0.5) / n, half = lerp(0.26, 0.15, (i + 0.5) / n), cx = x + ca * len * t, cz = z + sa * len * t;
    b.add(R.galv, rodGeo(cx - px * half, y, cz - pz * half, cx + px * half, y, cz + pz * half, 0.005, 3));
  }
}

// A mast from (x, y0, z) to height h with aerials, guyed to three points `guys` ([x, y, z]) when given.
export function mast(b, M, x, y0, z, h, rnd, guys = null) {
  const R = mats(M), top = y0 + h, a = 1.2 + rnd() * 0.9;
  b.add(R.galv, place(cylGeo(0.022, 0.026, h, 6, true), x, y0 + h / 2, z));
  b.add(R.steel, place(boxGeo(0.22, 0.03, 0.22), x, y0 + 0.015, z));
  yagi(b, R, x, top - 0.12, z, a, 1.1 + rnd() * 0.6, 7 + Math.floor(rnd() * 4));
  if (rnd() < 0.6) yagi(b, R, x, top - 0.75 - rnd() * 0.3, z, a + (rnd() - 0.5) * 0.5, 0.8 + rnd() * 0.4, 5 + Math.floor(rnd() * 3));
  if (rnd() < 0.5) b.add(R.galv, rodGeo(x, top - 0.2, z, x, top + 0.45, z, 0.008, 3)); // a whip on top
  for (const g of guys || []) b.add(R.steel, rodGeo(x, y0 + h * 0.62, z, g[0], g[1], g[2], 0.0035, 3));
}

// A satellite dish at (x, y, z) facing DISH on a pole down to y = foot (default: a short stub on a wall bracket).
export function dish(b, M, x, y, z, r, foot = y - r - 0.2) {
  const R = mats(M), cy = Math.cos(DISH.yaw), sy = Math.sin(DISH.yaw);
  const g = cylGeo(r, r * 0.3, r * 0.22, 14).rotateX(Math.PI / 2 - DISH.tilt);
  b.add(R.white, place(g, x, y, z, DISH.yaw));
  const fx = x + sy * r * 0.95 * Math.cos(DISH.tilt), fy = y + r * 0.95 * Math.sin(DISH.tilt) - r * 0.2, fz = z + cy * r * 0.95 * Math.cos(DISH.tilt);
  b.add(R.galv, rodGeo(x, y - r * 0.55, z, fx, fy, fz, 0.008, 3));
  b.add(R.white, place(boxGeo(0.05, 0.05, 0.09), fx, fy, fz, DISH.yaw));
  b.add(R.steel, rodGeo(x - sy * 0.06, y - 0.05, z - cy * 0.06, x - sy * 0.06, foot, z - cy * 0.06, 0.018, 5));
}

function tank(b, M, x, y, z, rnd) {
  const R = mats(M), [r, h] = GEO_ROOF.tank, rr = r * (0.85 + rnd() * 0.3), hh = h * (0.85 + rnd() * 0.3), leg = 0.36;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.add(R.steel, place(boxGeo(0.05, leg, 0.05), x + sx * rr * 0.75, y + leg / 2, z + sz * rr * 0.75));
  for (const sz of [-1, 1]) b.add(R.steel, place(boxGeo(rr * 1.7, 0.05, 0.06), x, y + leg, z + sz * rr * 0.75));
  const paint = R.tank[Math.floor(rnd() * R.tank.length)];
  b.add(paint, place(cylGeo(rr, rr, hh, 18), x, y + leg + 0.03 + hh / 2, z));
  b.add(paint, place(cylGeo(rr * 0.4, rr * 0.45, 0.07, 12), x, y + leg + hh + 0.06, z));
  for (const k of [0.3, 0.7]) b.add(paint, place(cylGeo(rr + 0.012, rr + 0.012, 0.03, 18, true), x, y + leg + 0.03 + hh * k, z));
  b.add(R.galv, rodGeo(x + rr, y + leg + 0.15, z, x + rr + 0.18, y + leg + 0.15, z, 0.02, 5));
  b.add(R.galv, rodGeo(x + rr + 0.18, y + leg + 0.15, z, x + rr + 0.18, y + 0.04, z, 0.02, 5));
}

function hatch(b, M, x, y, z, ry) {
  const R = mats(M), [w, h, d] = GEO_ROOF.hatch;
  b.add(R.hatch, place(boxGeo(w, h, d, 0.02), x, y + h / 2, z, ry));
  b.add(R.steel, place(boxGeo(w + 0.08, 0.04, d + 0.08), x, y + h + 0.02, z, ry));
}

function vent(b, M, x, y, z) {
  const R = mats(M), [r, h] = GEO_ROOF.vent;
  b.add(R.galv, place(cylGeo(r, r, h, 8, true), x, y + h / 2, z));
  b.add(R.galv, place(cylGeo(r * 2.1, r * 1.2, 0.12, 8), x, y + h + 0.1, z));
}

// Weathered felt repairs on the mossy roof slab (the slab itself stays visible): lighter lapped seam strips across
// it and one repair sheet in a moss-grey, both no darker than the old slab in sun.
function felt(b, M, x, z, ix, iz, y, rnd) {
  const R = mats(M);
  for (let u = -iz + 1.2; u < iz - 0.6; u += 1.9) b.add(R.felt, place(boxGeo(2 * ix, 0.014, 0.07), x, y + 0.008, z + u));
  const pw = 1.2 + rnd() * 1.4, pd = 0.9 + rnd();
  b.add(R.feltOld, place(boxGeo(pw, 0.012, pd), x + (rnd() - 0.5) * (ix - pw / 2), y + 0.01, z + (rnd() - 0.5) * (iz - pd / 2), rnd() * 0.3));
}

// The flat roof of a playable house: footprint centre (x, z), w x d, roof surface at y, parapet height par,
// m the layout mirror (the chimney stands at x + m (w/2 - 1.2), z - m (d/2 - 1)).
export function houseRoof(b, M, x, z, w, d, y, par, m, rich) {
  const rnd = makeRng(posSeed(x, z, 3)), ix = w / 2 - 0.3, iz = d / 2 - 0.3;
  const mx = x - m * (ix - 0.9 - rnd() * 1.2), mz = z + m * (iz - 0.8 - rnd() * 0.6), top = y + par + 0.05;
  const guys = [[x - m * ix, top, mz + m * 0.4], [mx + m * 1.6, top, z + m * iz], [mx + m * 1.8, top, mz - m * 2.4]];
  mast(b, M, mx, y, mz, GEO_ROOF.mast[0] + rnd() * (GEO_ROOF.mast[1] - GEO_ROOF.mast[0]), rnd, guys);
  if (!rich) return;
  felt(b, M, x, z, ix, iz, y, rnd);
  const tx = x + m * (rnd() - 0.5) * 2, tz = z + m * (iz - 1.3);
  if (rnd() < 0.6) tank(b, M, tx, y, tz, rnd);
  else hatch(b, M, tx, y, tz - m * 0.4, rnd() * 0.2);
  vent(b, M, x - m * (ix - 0.5), y, z - m * (rnd() * 2));
  if (rnd() < 0.7) {
    const [r0, r1] = GEO_ROOF.dish, side = rnd() < 0.5 ? 1 : -1;
    dish(b, M, x + side * (ix - 0.35), top + 0.25, z - m * (iz - 0.9 - rnd()), lerp(r0, r1, rnd()), y);
  }
}

// A pitched roof whose ridge runs along x at (x, ridgeY, z), w long, eaves at eaveY d/2 out each side.
export function ridgeKit(b, M, x, z, w, d, eaveY, ridgeY, far = false) {
  const rnd = makeRng(posSeed(x, z, 5)), roll = rnd();
  if (roll < GEO_ROOF.ridgeMast) {
    const u = x + (rnd() - 0.5) * w * 0.6;
    mast(b, M, u, ridgeY - 0.15, z, (GEO_ROOF.mast[0] - 0.6) + rnd() * 1.4, rnd, far ? null : [[u + 1.6, lerp(eaveY, ridgeY, 0.5), z - d * 0.25], [u - 1.6, lerp(eaveY, ridgeY, 0.5), z + d * 0.25]]);
  } else if (roll < GEO_ROOF.ridgeMast + GEO_ROOF.ridgeDish) {
    const s = Math.cos(DISH.yaw) > 0 ? 1 : -1;
    dish(b, M, x + (rnd() - 0.5) * w * 0.5, eaveY - 0.75, z + s * (d / 2 + 0.25), lerp(GEO_ROOF.dish[0], GEO_ROOF.dish[1], rnd()));
  }
}
