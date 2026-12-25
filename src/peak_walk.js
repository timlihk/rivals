// Lugard Road & Harlech Road 4 m hill walk, 40 m viaduct on tall columns over the slope,
// Open North Lookout Terrace (y=16 & upper y=18), Tram Gorge Overpass, white hillside railings
// with vault-proof cliff fall-guards, benches, lamps, overhanging banyans, and HK street signs.
import { boxGeo, cylGeo, place } from './geo.js';
import { slab } from './prefabs_large.js';
import { streetLamp } from './hk_props.js';
import { noCast } from './peak_far.js';
import { addStair } from './peak_terrain.js';
import { streetSignPost, signFace } from './peak_signs.js';
import { coinScope } from './peak_dress.js';
import { PEAK_LEVELS as L, PEAK_ZONES as Z, PEAK_STAIRS } from './peak_config.js';
import { heavyProp } from './destruct_heavy.js';
import { walkPier } from './peak_geo_walk.js';
import { banyanRoots } from './peak_geo_litter.js';

function hillsideRail(b, P, axis, at, a0, a1, y, fallGuard = true) {
  const len = a1 - a0, mid = (a0 + a1) / 2;
  if (len < 0.4) return;
  const rail = noCast(P.railWhite);
  const put = (mat, a, yy, la, hh, th) => (axis === 'x'
    ? b.box(mat, a, y + yy, at, la, hh, th, { collide: false })
    : b.box(mat, at, y + yy, a, th, hh, la, { collide: false }));
  put(P.paveBand, mid, 0.14, len, 0.28, 0.22);
  put(rail, mid, 0.62, len, 0.06, 0.06);
  put(rail, mid, 1.12, len, 0.07, 0.08);
  const n = Math.max(1, Math.round(len / 2.4));
  for (let i = 0; i <= n; i++) put(rail, a0 + (len * i) / n, 0.62, 0.08, 0.96, 0.08);
  const guardTop = fallGuard ? 6.2 : 1.16;
  if (axis === 'x') b.collider(a0, y, at - 0.12, a1, y + guardTop, at + 0.12, { bulletPass: true, surface: 'metal' });
  else b.collider(at - 0.12, y, a0, at + 0.12, y + guardTop, a1, { bulletPass: true, surface: 'metal' });
}

// A park bench of the kind the summit has: hardwood slats with eased edges on two flat-steel frames (leg, back
// post, seat rail and arm rest each), bolted down on foot plates. The same footprint and height as the plank
// bench it replaces: the collider below is unchanged.
export const bench = heavyProp('bench', function bench(b, P, x, y, z, ry = 0) { // a rocket breaks it (src/destruct_heavy.js)
  const seat = noCast(P.timber), leg = noCast(P.dark), cs = Math.cos(ry), sn = Math.sin(ry);
  // (lx along the bench, lz across it: + is the front edge) to the world
  const at = (geo, lx, ly, lz) => place(geo, x + cs * lx + sn * lz, y + ly, z - sn * lx + cs * lz, ry);
  for (const lz of [-0.165, -0.045, 0.075, 0.195]) b.add(seat, at(boxGeo(1.8, 0.036, 0.1, 0.008), 0, 0.452, lz));
  for (const ly of [0.585, 0.695, 0.805]) b.add(seat, at(boxGeo(1.8, 0.09, 0.03, 0.008), 0, ly, -0.238));
  for (const s of [-0.72, 0.72]) {
    b.add(leg, at(boxGeo(0.05, 0.43, 0.05, 0.006), s, 0.215, 0.2));       // front leg
    b.add(leg, at(boxGeo(0.05, 0.85, 0.05, 0.006), s, 0.425, -0.27));     // rear leg and back post
    b.add(leg, at(boxGeo(0.05, 0.04, 0.5, 0.006), s, 0.412, -0.035));     // seat rail under the slats
    b.add(leg, at(boxGeo(0.05, 0.035, 0.5, 0.006), s, 0.64, -0.035));     // arm rest
    b.add(leg, at(boxGeo(0.05, 0.19, 0.04, 0.006), s, 0.545, 0.205));     // its front upright
    for (const lz of [0.2, -0.27]) b.add(leg, at(boxGeo(0.11, 0.012, 0.11), s, 0.006, lz)); // foot plates
  }
  const along = Math.abs(Math.cos(ry)) > 0.5, ex = along ? 0.92 : 0.30, ez = along ? 0.30 : 0.92;
  b.collider(x - ex, y, z - ez, x + ex, y + 0.85, z + ez, { surface: 'wood' });
});

export function banyanTree(b, P, flora, x, y, z, seed = 1, leanZ = -1) {
  flora.F.tree('broad', x, y, z, seed, 3.4, 4.6, 0.36);
  slab(b, P.paveBand, x - 0.52, y, z - 0.52, x + 0.52, y + 0.24, z + 0.52, { surface: 'stone' });
  for (let i = 0; i < 3; i++) {
    const rx = x + (i - 1) * 1.05, rz = z + leanZ * (1.15 + (i % 2) * 0.55);
    b.add(noCast(P.timber), place(cylGeo(0.032, 0.022, 2.8, 5), rx, y + 3.0, rz));
  }
  b.collider(x - 0.36, y + 0.24, z - 0.36, x + 0.36, y + 3.0, z + 0.36, { surface: 'wood' });
  if (!['tablet', 'low'].includes(globalThis.__game?.qualityLevel)) banyanRoots(b, P, x, y, z, seed); // rich tiers only
}

export function buildWalk(b, far, M, P, flora) {
  const y = L.plazaY;

  // 1. 4 N-S Contour Trail Connectors to Lugard Walk (y = 16)
  for (const lk of Z.lugardLinks) {
    slab(b, P.paveWalk, lk.x0, 0, lk.z0, lk.x1, y, lk.z1, { surface: 'stone' });
  }

  // 2. Lugard / Harlech 4 m Walk Deck (z = -60..-56) + 40 m Viaduct (x = -56..-16) + Tram Overpass (x = +48..+62)
  slab(b, P.paveWalk, -104.0, 0, -60.0, -56.0, y, -56.0, { surface: 'stone' });          // West Harlech walk
  slab(b, P.paveWalk, -56.0, y - 0.65, -60.0, -16.0, y, -56.0, { surface: 'stone' });   // 40 m Viaduct deck (open slope below!)
  slab(b, P.paveWalk, -16.0, 0, -60.0, 48.0, y, -56.0, { surface: 'stone' });           // Central-East Lugard walk
  slab(b, P.paveWalk, 48.0, y - 0.65, -60.0, 62.0, y, -56.0, { surface: 'stone' });     // Tram Gorge Overpass
  slab(b, P.paveWalk, 62.0, 0, -60.0, 104.0, y, -56.0, { surface: 'stone' });           // East Ridge walk

  // 3. Open North Lookout Terrace (x = -16..+16, z = -72..-56, y = 16) + Stepped Upper Viewing Deck (y = 18)
  slab(b, P.pavePlaza, -16.0, y - 0.8, -72.0, 16.0, y, -60.0, { surface: 'stone' });
  slab(b, P.pavePlaza, -10.0, y, -68.0, 10.0, L.lookoutUpY, -60.0, { surface: 'stone' });
  for (const s of PEAK_STAIRS.filter((q) => q.y0 === L.plazaY && q.y1 === L.lookoutUpY)) {
    addStair(b, P.paveBand, P.railWhite, s.x, s.z, s.y0, s.y1, s.dir, s.w);
  }
  // Upper lookout parapet on N/W/E (clear stairs)
  hillsideRail(b, P, 'x', -67.88, -9.8, 9.8, L.lookoutUpY, false);
  hillsideRail(b, P, 'z', -9.88, -67.8, -65.8, L.lookoutUpY, false);
  hillsideRail(b, P, 'z', -9.88, -62.2, -60.2, L.lookoutUpY, false);
  hillsideRail(b, P, 'z', 9.88, -67.8, -65.8, L.lookoutUpY, false);
  hillsideRail(b, P, 'z', 9.88, -62.2, -60.2, L.lookoutUpY, false);

  // 4. 40 m Viaduct Columns, Cross-Beams & Lookout Pier Substructure plunging down the slope (in `far`)
  for (const vx of [-54, -46, -38, -30, -22]) {
    far.box(P.retain, vx, y - 16.0, -58.0, 1.35, 32.0, 1.45, { collide: false });
    far.box(P.retain, vx, y - 1.15, -58.0, 1.8, 1.1, 4.4, { collide: false });
    if (vx < -22) {
      far.box(P.retain, vx + 4.0, y - 1.2, -59.6, 6.8, 1.1, 0.9, { collide: false });
      far.box(P.retain, vx + 4.0, y - 1.2, -56.4, 6.8, 1.1, 0.9, { collide: false });
    }
  }
  far.box(P.paveBand, -36.0, y - 0.35, -60.12, 40.2, 0.72, 0.35, { collide: false });
  far.box(P.paveBand, -36.0, y - 0.35, -55.88, 40.2, 0.72, 0.35, { collide: false });
  // Cantilevered Lookout & East/West rim piers
  for (const lx of [-13, 0, 13]) {
    far.box(P.retain, lx, y - 17.0, -70.6, 1.6, 34.0, 1.6, { collide: false });
  }
  far.box(P.paveBand, 0, y - 0.42, -72.12, 32.4, 0.85, 0.42, { collide: false });
  for (let x = -98; x <= 98; x += 14) {
    if ((x >= -56 && x <= -16) || (x >= -16 && x <= 16) || (x >= 46 && x <= 64)) continue;
    far.box(P.retain, x, y - 14.0, -59.4, 1.4, 28.0, 1.4, { collide: false });
  }

  // 5. White hillside cliff railings & tall bulletPass fall-guards along entire north rim + viaduct + overpass
  hillsideRail(b, P, 'x', -59.95, -104.0, -16.0, y, true);
  hillsideRail(b, P, 'z', -15.95, -72.0, -60.0, y, true);
  hillsideRail(b, P, 'x', -71.95, -16.0, 16.0, y, true);
  hillsideRail(b, P, 'z', 15.95, -72.0, -60.0, y, true);
  hillsideRail(b, P, 'x', -59.95, 16.0, 104.0, y, true);
  // South edge of Tram Overpass (over plunging rails)
  hillsideRail(b, P, 'x', -56.05, 48.0, 62.0, y, true);

  // 6. Sightline-breaking stone piers, benches, lamps & binoculars along Lugard Walk & Lookout
  for (const px of [-74, -40, -28, 34, 72]) walkPier(b, P, px, y);
  for (const bx of [-82, -50, -34, -4, 4, 30, 76]) {
    const bz = bx >= -10 && bx <= 10 ? -70.6 : -59.0;
    bench(b, P, bx, y, bz, 0);
  }
  for (const lx of [-98, -68, -44, -22, -13, 13, 28, 66, 94]) {
    const lz = lx >= -16 && lx <= 16 ? -71.2 : -59.4;
    streetLamp(b, P, lx, lz, 0, 1, 5.2, y);
  }
  // Viewing binoculars on Upper Lookout Deck
  for (const vx of [-4.5, 4.5]) coinScope(b, P, vx, L.lookoutUpY, -66.9, 0);
  // fixed to the face of the north rail (z = -67.88; it stood 0.22 m in front of it with nothing holding it)
  signFace(b, M, 'lookout', 0, L.lookoutUpY + 0.55, -67.82, 1.8, 0.62, Math.PI);

  // 7. Overhanging banyan trees along Lugard Walk uphill toe (z = -56.60, clear of rockCutRidge at z = -56.0)
  for (const [tx, seed] of [
    [-101, 11], [-83, 17], [-66, 23], [27, 29], [42, 37], [68, 43], [98, 53],
  ]) {
    banyanTree(b, P, flora, tx, y, -56.60, seed, -1);
  }

  // 8. Bilingual HK road & viaduct signs
  streetSignPost(b, M, P, 'harlech', -86.5, y, -56.5, 0);
  streetSignPost(b, M, P, 'viaduct', -56.5, y, -56.5, 0);
  streetSignPost(b, M, P, 'lugard', -16.5, y, -56.5, 0);
  streetSignPost(b, M, P, 'lugard', 25.0, y, -56.5, 0);
}
