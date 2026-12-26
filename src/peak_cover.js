// Central Peak Plaza civic dressing (granite inlay bands, glass/metal kiosks, 3 flagpoles,
// bronze orientation dial, planters, benches, lamps) and 16 breakable crates across all levels.
// Keeps Hold B central plaza pocket around (0, 16, -7) >= 9 m clear.
import { cylGeo, boxGeo, place } from './geo.js';
import { slab } from './prefabs_large.js';
import { crate } from './world.js';
import { streetLamp } from './hk_props.js';
import { noCast } from './peak_far.js';
import { bench } from './peak_walk.js';
import { signFace } from './peak_signs.js';
import { dressPlaza } from './peak_dress.js';
import { buildGroundDetail } from './peak_ground.js';
import { PEAK_LEVELS as L } from './peak_config.js';

export function planterBox(b, P, flora, x, y, z, w, d, h = 0.82, tree = 0.9) {
  slab(b, P.paveBand, x - w / 2, y, z - d / 2, x + w / 2, y + h, z + d / 2, { surface: 'stone' });
  b.box(P.soil, x, y + h - 0.04, z, w - 0.36, 0.06, d - 0.36, { collide: false });
  if (flora) {
    // low clipped planting over the soil
    const hx = w / 2 - 0.34, hz = d / 2 - 0.34;
    flora.hedge(x - hx, x + hx, z - hz, z + hz, y + h - 0.04, y + h + 0.4);
  }
  // a standard tree in every planter: shade and height on the open paving (the trunk stands inside the box)
  if (flora && tree) flora.add('near', x, y + h - 0.1, z, tree, Math.abs(x * 5 + z * 3) + 2);
}

export function infoKiosk(b, M, P, x, y, z, signKey = 'info') {
  slab(b, P.kiosk, x - 1.6, y, z - 1.1, x + 1.6, y + 2.65, z + 1.1, { surface: 'concrete' });
  b.box(noCast(P.canopyBronze), x, y + 2.82, z, 4.1, 0.20, 3.2, { collide: false });
  // drawn only (the collider is the slab): a dark plinth, corner posts and a head rail round the boarding,
  // a dark staff door on the west side and a louvred vent high on the back
  // (the batched materials themselves: a no-shadow copy of each would be one more draw call apiece)
  const trim = P.frame, stone = P.frame;
  b.box(stone, x, y + 0.11, z, 3.26, 0.22, 2.26, { collide: false });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.box(trim, x + sx * 1.6, y + 1.42, z + sz * 1.1, 0.12, 2.4, 0.12, { collide: false });
  b.box(trim, x, y + 2.58, z, 3.3, 0.14, 2.3, { collide: false });
  b.box(trim, x - 1.615, y + 1.2, z - 0.25, 0.03, 2.0, 0.92, { collide: false });
  for (let k = 0; k < 5; k++) b.box(trim, x + 0.9, y + 2.02 + k * 0.07, z - 1.115, 0.7, 0.025, 0.03, { collide: false });
  b.box(noCast(P.shopInterior), x, y + 1.55, z + 1.12, 2.7, 1.4, 0.05, { collide: false });
  b.box(P.glazing, x, y + 1.55, z + 1.16, 2.6, 1.35, 0.04, { collide: false });
  b.box(P.paveBand, x, y + 0.92, z + 1.24, 2.8, 0.12, 0.28, { collide: false });
  signFace(b, M, signKey, x, y + 2.48, z + 1.16, 2.4, 0.56, 0);
  signFace(b, M, 'lookout', x, y + 2.48, z - 1.16, 2.4, 0.56, Math.PI);
}

export function flagpole(b, P, x, y, z, bannerMat) {
  slab(b, P.paveBand, x - 0.42, y, z - 0.42, x + 0.42, y + 0.36, z + 0.42, { surface: 'stone' });
  b.add(P.galv, place(cylGeo(0.055, 0.08, 8.6, 8), x, y + 4.66, z));
  b.box(P.brass, x, y + 9.02, z, 0.16, 0.16, 0.16, { collide: false });
  b.box(noCast(bannerMat), x + 0.9, y + 8.15, z, 1.7, 0.95, 0.04, { collide: false });
  b.collider(x - 0.14, y + 0.36, z - 0.14, x + 0.14, y + 3.2, z + 0.14, { surface: 'metal' });
}

// Low stepped granite & brushed-bronze Victoria Peak orientation dial (replaces Pass 1 brick box / drum).
export function orientationDial(b, P, x, y, z) {
  slab(b, P.paveBand, x - 1.45, y, z - 1.45, x + 1.45, y + 0.36, z + 1.45, { surface: 'stone' });
  slab(b, P.pavePlaza, x - 1.05, y + 0.36, z - 1.05, x + 1.05, y + 0.78, z + 1.05, { surface: 'stone' });
  b.add(P.brass, place(cylGeo(0.86, 0.92, 0.08, 20), x, y + 0.82, z));
  b.add(P.stuccoSlate, place(cylGeo(0.68, 0.68, 0.04, 20), x, y + 0.86, z));
  b.box(P.brass, x, y + 0.91, z, 0.08, 0.06, 1.15, { collide: false });
}

export function buildCover(b, M, P, flora) {
  const y = L.plazaY;

  // 1. Granite paving inlay borders across Central Peak Plaza (flush visual strips)
  for (const ix of [-18, 0, 18]) {
    b.box(noCast(P.paveBand), ix, y + 0.008, -7.0, 0.9, 0.016, 36.0, { collide: false });
  }
  for (const iz of [-22, -7, 2]) {
    b.box(noCast(P.paveBand), 0, y + 0.008, iz, 48.0, 0.016, 0.9, { collide: false });
  }

  // 2. Plaza landmark focal points (leaving Hold B pocket at (0, 16, -7) clear >= 9 m)
  orientationDial(b, P, 0, y, 1.2);
  infoKiosk(b, M, P, -14.0, y, -16.5, 'info');
  infoKiosk(b, M, P, 14.0, y, -16.5, 'snacks');
  flagpole(b, P, -8.5, y, -23.5, P.tramRed);
  flagpole(b, P, 0.0, y, -23.5, P.minibusGreen);
  flagpole(b, P, 8.5, y, -23.5, P.brass);

  // low planting beds along the toes of the rock cuts facing the plaza (shrubs soften the blasted faces)
  for (const [x0, x1] of [[-54.5, -25.5], [-16.8, -9.2], [9.2, 16.8]]) {
    slab(b, P.paveBand, x0, y, -28, x1, y + 0.5, -26.9, { surface: 'stone' });
    b.box(P.soil, (x0 + x1) / 2, y + 0.47, -27.45, x1 - x0 - 0.3, 0.06, 0.8, { collide: false });
    if (flora) for (let x = x0 + 1; x <= x1 - 0.9; x += 1.9) flora.add('shrub', x, y + 0.45, -27.45, 1.05, Math.abs(x * 7));
  }
  planterBox(b, P, flora, -13.5, y, -1.5, 3.4, 1.5);
  planterBox(b, P, flora, 13.5, y, -1.5, 3.4, 1.5);
  planterBox(b, P, flora, -7.0, y, -19.5, 3.2, 1.4);
  planterBox(b, P, flora, 7.0, y, -19.5, 3.2, 1.4);
  bench(b, P, -16.0, y, 2.0, Math.PI / 2);
  bench(b, P, 16.0, y, 2.0, Math.PI / 2);

  dressPlaza(b, M, P);
  buildGroundDetail(b, P);

  // 3. Harlech Terrace (W), East Ridge (E) & Findlay Mid Terrace (y = 12) cover
  planterBox(b, P, flora, -64.0, y, -14.0, 2.4, 4.4);
  planterBox(b, P, flora, -64.0, y, 1.0, 2.4, 4.4);
  planterBox(b, P, flora, 72.0, y, -14.0, 2.4, 4.4);
  planterBox(b, P, flora, 72.0, y, 2.0, 2.4, 4.4);
  planterBox(b, P, flora, -12.0, L.midTerraceY, 18.5, 3.8, 1.5);
  planterBox(b, P, flora, 12.0, L.midTerraceY, 18.5, 3.8, 1.5);
  bench(b, P, -74.0, y, -26.0, 0);
  bench(b, P, 76.0, y, -26.0, 0);

  for (const [lx, lz, dx, dz] of [
    [-19, -1.0, 1, 0], [19, -1.0, -1, 0],
    [-19, -21.0, 1, 0], [19, -21.0, -1, 0],
    [-70, -18, 1, 0], [74, -18, -1, 0],
  ]) {
    streetLamp(b, P, lx, lz, dx, dz, 7.2, y);
  }

  // 4. Breakable wooden crates across all areas & elevations (0..28 m)
  const crates = [
    [-18.0, y, -9.5, 0.92, 0.2],
    [18.0, y, -9.5, 0.92, -0.2],
    [-33.0, y, 4.5, 0.90, 0.1],
    [-44.0, y, -16.5, 0.88, 0.4],
    [32.0, y, 4.5, 0.92, 0.15],
    [50.2, y, -14.0, 0.90, 0.0],
    [59.8, y, -6.0, 0.90, 0.2],
    [-32.0, L.upperY, -14.0, 0.85, 0.2],
    [29.0, L.upperY, -4.0, 0.85, -0.2],
    [-4.5, L.upperY, 7.5, 0.82, 0.0],
    [-44.0, L.roofY, 4.5, 0.86, 0.3],
    [36.0, L.roofY, -16.0, 0.86, -0.3],
    [-42.0, L.topDeckY, -6.0, 0.84, 0.15],
    [-14.5, L.midTerraceY, 15.5, 0.90, -0.1],
    [-82.0, L.hairpinY, 46.0, 0.92, 0.25],
    [53.0, L.upperRoadY, 34.0, 0.92, -0.2],
  ];
  for (const [cx, cy, cz, sz, ry] of crates) {
    crate(b, M, cx, cz, sz, { y: cy, ry });
  }

  // 5. Terrace corner broadleaved trees
  for (const [tx, tz, s] of [
    [-98, -28, 0.95], [-98, 4, 0.95], [96, -28, 0.95], [96, 6, 0.95],
  ]) {
    flora.add('near', tx, y, tz, s, Math.abs(tx * 2 + tz));
    b.collider(tx - 0.32, y, tz - 0.32, tx + 0.32, y + 2.8, tz + 0.32, { surface: 'wood' });
  }
}
