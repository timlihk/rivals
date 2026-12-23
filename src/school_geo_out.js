// Outdoor detail of the Hillside School geometry pass, for the high and ultra tiers (src/school_geo_kit.js):
// on the roofs, the fans of the plant, a water tank on a stand with its ladder, guard rails, lightning rods and a
// mast, so the blocks do not end in a ruled line against the sky; over the pavilion and hall windows, a concrete
// sun hood and a sill; on the ground, manhole and drain covers, patched paving, leaf litter in the corners. The
// plain concrete cover blocks get their high-tier body from coverBlock() (called by src/school_outdoor.js).
// Drawn only: nothing here collides.
import { shell, sheet, drum, h01, geoMats } from './school_geo_kit.js';
import { boxGeo, place } from './geo.js';
import { scWindows } from './school_windows.js';
import { scFlora } from './school_flora.js';
import { scHi } from './school_tier.js';
import { SC_GEO } from './school_geo_config.js';
import { SC_WALK, SC_COURT, SC_LOOP, SC_HALL, SC_Y } from './school_config.js';

const O = SC_GEO.out;
// The hash src/school_dress.js places the roof plant with (so the fans land on the plant it drew).
const dressHash = (a, b) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };

// A plain concrete cover block (centre x, y, z, size w, h, d, as b.box takes it): the tiers below high keep the
// plain box with its collider; the high and ultra tiers draw it with arrises taken off, a darker plinth course
// and a precast coping that oversails it.
export function coverBlock(b, P, x, y, z, w, h, d, coping = true) {
  const H = geoMats(P), C = O.cover, y0 = y - h / 2, y1 = y + h / 2;
  b.box(P.split(P.retain).lo, x, y, z, w, h, d, { surface: 'concrete' });
  const top = coping ? y1 - C.cope : y1;
  b.add(H.retain, place(boxGeo(w, top - y0 - C.plinth, d, C.arris), x, (y0 + C.plinth + top) / 2, z));
  b.add(H.hallPlinth, place(boxGeo(w + 2 * C.proud, C.plinth, d + 2 * C.proud, 0.01), x, y0 + C.plinth / 2, z));
  if (coping) b.add(H.kerb, place(boxGeo(w + 2 * C.over, C.cope, d + 2 * C.over, 0.012), x, top + C.cope / 2, z));
}

// Roof of a block without a deck (src/school_dress.js roof): fans on its plant, a tank, rails, rods, a mast.
function roof(b, H, [x0, x1, , y, z0, z1], k) {
  const hall = y < 10, R = O.roof;
  if (!hall) for (let i = 0; i < 3; i++) {
    const cx = x0 + ((x1 - x0) * (i + 0.5)) / 3, r = dressHash(cx, z0), cz = z0 + 3 + r * (z1 - z0 - 6), top = y + 1.5 + r;
    for (const dx of [-0.52, 0.52]) {
      drum(b, H.metalDark, cx + dx, top, cz, 0.36, 0.36, 0.16, 14, true);
      drum(b, H.louvre, cx + dx, top + 0.1, cz, 0.33, 0.33, 0.01, 14);
      shell(b, H.metalDark, cx + dx - 0.02, top + 0.11, cz - 0.33, cx + dx + 0.02, top + 0.13, cz + 0.33);
    }
    for (const s of [-1, 1]) shell(b, H.louvre, cx - 0.95, y + 0.45, cz + s * 0.7 - (s < 0 ? 0.02 : 0), cx + 0.95, top - 0.2, cz + s * 0.7 + (s > 0 ? 0.02 : 0), false);
  }
  // guard rail on posts inside the upstand
  const e = 0.5, yy = y + 0.5;
  for (const [a, c, zz, ax] of [[x0 + e, x1 - e, z0 + e, 'x'], [x0 + e, x1 - e, z1 - e, 'x'], [z0 + e, z1 - e, x0 + e, 'z'], [z0 + e, z1 - e, x1 - e, 'z']]) {
    const n = Math.max(1, Math.round((c - a) / R.post));
    const bx = (u0, u1, y0, y1, t) => (ax === 'x' ? shell(b, H.rail, u0, y0, zz - t, u1, y1, zz + t) : shell(b, H.rail, zz - t, y0, u0, zz + t, y1, u1));
    bx(a, c, yy + R.railH - 0.04, yy + R.railH, 0.025);
    bx(a, c, yy + R.railH / 2 - 0.02, yy + R.railH / 2, 0.015);
    for (let i = 0; i <= n; i++) { const u = a + ((c - a) * i) / n; bx(u - 0.025, u + 0.025, yy - 0.5, yy + R.railH - 0.04, 0.025); }
  }
  // lightning rods along the upstand
  for (let x = x0 + 1; x < x1; x += R.rod) for (const zz of [z0 + 0.17, z1 - 0.17]) shell(b, H.rail, x - 0.008, y + 0.5, zz - 0.008, x + 0.008, y + 0.5 + R.rodH, zz + 0.008);
  if (hall) return;
  // a water tank on a steel stand at the block's end away from the plant line, with a cat ladder
  const tx = k.key === 'atrium' ? x1 - 3.2 : (x0 + x1) / 2 + (x0 < 0 ? -1 : 1) * ((x1 - x0) / 2 - 2.6), tz = z1 - 2.4;
  for (const dx of [-1.1, 1.1]) for (const dz of [-0.7, 0.7]) shell(b, H.metalDark, tx + dx - 0.05, y + 0.1, tz + dz - 0.05, tx + dx + 0.05, y + R.stand, tz + dz + 0.05);
  shell(b, H.metalDark, tx - 1.25, y + R.stand, tz - 0.85, tx + 1.25, y + R.stand + 0.1, tz + 0.85);
  b.add(H.plant, place(boxGeo(2.4, R.tank, 1.6, 0.06), tx, y + R.stand + 0.1 + R.tank / 2, tz));
  for (let i = 1; i < 4; i++) shell(b, H.metalDark, tx - 1.21, y + R.stand + 0.1 + (R.tank * i) / 4, tz - 0.81, tx + 1.21, y + R.stand + 0.14 + (R.tank * i) / 4, tz + 0.81);
  const lx = tx + 1.22, top = y + R.stand + 0.1 + R.tank;
  for (const dz of [-0.2, 0.2]) shell(b, H.rail, lx, y + 0.1, tz + dz - 0.015, lx + 0.03, top + 0.9, tz + dz + 0.015);
  for (let yy2 = y + 0.4; yy2 < top + 0.8; yy2 += 0.3) shell(b, H.rail, lx, yy2, tz - 0.2, lx + 0.03, yy2 + 0.025, tz + 0.2);
  // a mast with two short arms and a dish, at one corner
  const mx = x0 < 0 ? x0 + 1.6 : x1 - 1.6, mz = z0 + 1.6;
  shell(b, H.rail, mx - 0.04, y + 0.1, mz - 0.04, mx + 0.04, y + R.mast, mz + 0.04);
  for (const [hy, len] of [[R.mast - 0.6, 0.9], [R.mast - 1.6, 0.6]]) shell(b, H.rail, mx - len, y + hy, mz - 0.02, mx + len, y + hy + 0.04, mz + 0.02);
  drum(b, H.white, mx + 0.25, y + R.mast - 2.6, mz + 0.18, 0.32, 0.26, 0.12, 14);
  shell(b, H.kerb, mx - 0.4, y + 0.1, mz - 0.4, mx + 0.4, y + 0.25, mz + 0.4);
}

// Over each window band of a pavilion or hall: a sun hood (a thin concrete slab on the outside face) and a sill.
function windowHoods(b, H, blocks) {
  for (const w of scWindows(blocks)) {
    const [nx, nz] = w.n, zs = w.axis === 'z', o = zs ? nz : nx, F = w.shell;
    const slab = (mat, a, c, y0, y1, t0, t1) => (zs
      ? shell(b, mat, a, y0, Math.min(F + o * t0, F + o * t1), c, y1, Math.max(F + o * t0, F + o * t1))
      : shell(b, mat, Math.min(F + o * t0, F + o * t1), y0, a, Math.max(F + o * t0, F + o * t1), y1, c));
    const lo = w.y0 < 9 && !w.hall;   // the pavilion rooms: from the terrace these are at eye level
    slab(H.kerb, w.p - 0.12, w.q + 0.12, w.y0 - 0.07, w.y0, 0, O.sill);
    if (lo || w.hall) slab(H.render, w.p - 0.25, w.q + 0.25, w.y1 + 0.08, w.y1 + 0.2, 0, lo ? O.hood : O.hood * 0.7);
  }
}

// Ground: manhole covers in a frame, gully gratings, patches of newer paving, leaf litter where wind leaves it.
function ground(b, H) {
  for (const [x, y, z] of O.manholes) {
    shell(b, H.metalDark, x - 0.38, y, z - 0.38, x + 0.38, y + 0.008, z + 0.38);
    drum(b, H.metalDark, x, y + 0.008, z, 0.3, 0.3, 0.006, 16);
    for (let i = -2; i <= 2; i++) shell(b, H.rail, x - 0.22, y + 0.014, z + i * 0.09 - 0.008, x + 0.22, y + 0.017, z + i * 0.09 + 0.008);
  }
  for (const [x, y, z, w, d] of O.patches) sheet(b, H.kerb, x, y + 0.003, z, w, d, 0);
  for (const [x, y, z, w, d, n] of O.litter) {
    for (let i = 0; i < n; i++) sheet(b, H.soil, x + (h01(x, i) - 0.5) * w, y + 0.004 + i * 0.0006, z + (h01(i, z) - 0.5) * d, 0.25 + 0.5 * h01(i, x + z), 0.2 + 0.4 * h01(z, i), h01(i, 7) * 3);
  }
}

// Weeds where paving meets a wall and nobody sweeps: clumps of the shared grass set at the foot of the
// retaining walls (in the strip between the wall and its slot drain), drawn with a high-tier copy of its finish.
const HI_FLORA = new Map();
function weeds(b) {
  const f = scFlora(O.weeds.seed), F = f.F, rnd = f.rnd;
  for (const [x0, x1, y, z, dz] of O.weeds.strips) {
    for (let x = x0; x < x1; x += O.weeds.step * (0.4 + 1.2 * rnd())) {
      if (rnd() < 0.35) continue;
      const h = 0.08 + 0.22 * rnd() * rnd();
      F.grass(x, y, z + dz * rnd(), h, 0.18 + 0.25 * rnd(), rnd, 0.8 + 0.2 * rnd(), rnd() < 0.6 ? 3 : 0, 2);
    }
  }
  F.flush({ add(m, g) { if (!HI_FLORA.has(m)) HI_FLORA.set(m, scHi(m)); b.add(HI_FLORA.get(m), g); } });
}

// Standing seams on the sheet roofs of the canopies (falls along z): a thin rib every O.seam m across x0..x1.
function seams(b, H, x0, x1, z0, z1, y) {
  for (let x = x0 + O.seam / 2; x < x1; x += O.seam) shell(b, H.roof, x - 0.012, y, z0, x + 0.012, y + 0.035, z1);
}
// The flat-topped canopies and shelters seen from the drone: seams on the sheet roofs, an upstand and vents on
// the island shelter, air handlers with their fans and a duct on the hall roofs.
function canopyRoofs(b, H) {
  const W = SC_WALK, C = SC_COURT, L = SC_LOOP;
  seams(b, H, W.x[0], W.x[1], W.z[0], W.z[1] + 0.2, W.canopyY + 0.24);
  seams(b, H, -C.wallX - 0.2, C.wallX + 0.2, C.wallZ[0] - 0.2, C.wallZ[1] + 0.2, C.roofY + 0.554);
  seams(b, H, L.canopy[0], L.canopy[1], L.canopy[2], L.canopy[3], L.canopyY + 0.42);
  const [z0, z1] = [L.island[2], L.island[3] - 0.2], top = SC_Y.top + L.shelter[4] + 0.3;   // the island shelter's slab
  for (const [a, c, d, e] of [[-6.3, 6.3, z0, z0 + 0.2], [-6.3, 6.3, z1 - 0.19, z1 + 0.01], [-6.3, -6.1, z0, z1], [6.1, 6.3, z0, z1]]) shell(b, H.kerb, a, top, d, c, top + 0.25, e);
  for (const x of [-3.2, 2.4]) { shell(b, H.plant, x - 0.4, top, -40.4, x + 0.4, top + 0.45, -39.6); drum(b, H.metalDark, x, top + 0.45, -40, 0.25, 0.25, 0.06, 12, true); }
  for (const s of [-1, 1]) for (const x of [-39, -25]) {
    const cx = s * x, y = SC_HALL.y1, cz = SC_HALL.rect[2] + 1.6;
    shell(b, H.kerb, cx - 1.1, y, cz - 0.75, cx + 1.1, y + 0.15, cz + 0.75);
    b.add(H.plant, place(boxGeo(1.9, 1.05, 1.3, 0.03), cx, y + 0.15 + 0.525, cz));
    for (const dx of [-0.45, 0.45]) drum(b, H.metalDark, cx + dx, y + 1.2, cz, 0.3, 0.3, 0.1, 12, true);
    shell(b, H.plant, cx - 0.3, y + 0.35, cz + 0.65, cx + 0.3, y + 0.75, cz + 2.4);
  }
}

export function geoOutdoor(b, H, blocks) {
  for (const k of blocks) if (!k.roofDeck) roof(b, H, k.box, k);
  canopyRoofs(b, H);
  windowHoods(b, H, blocks);
  ground(b, H);
  weeds(b);
}
