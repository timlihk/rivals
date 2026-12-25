// Stepped hilltop topography, retaining walls with drainage weep holes, slope-stabilization netting,
// rock-cut canyon ridges, Findlay Ramp, stair flights (riser 0.25 m, tread 0.45 m), and vault-proof guards.
import * as THREE from 'three';
import { place, planeGeo, rodGeo } from './geo.js';
import { boundary } from './prefabs.js';
import { slab, ramp } from './prefabs_large.js';
import { stairFlight } from './stair_motion.js';
import { noCast } from './peak_far.js';
import { craggyMass, craggyY, boulder } from './peak_rock.js';
import { toeBoulder } from './peak_boulders.js';
import { PEAK_BOUNDS as B, PEAK_LEVELS as L, PEAK_STAIR as ST, PEAK_ZONES as Z, PEAK_STAIRS } from './peak_config.js';

const DIRS = { '+x': [1, 0], '-x': [-1, 0], '+z': [0, 1], '-z': [0, -1] };

export function addStair(b, mat, railMat, x, z, y0, y1, dir, width, nosing = null) {
  const [dx, dz] = DIRS[dir];
  const n = Math.max(1, Math.round((y1 - y0) / ST.riser));
  const rise = (y1 - y0) / n, run = ST.tread;
  const flight = stairFlight(x, z, y0, dx, dz, width, n, run, rise);
  for (let i = 0; i < n; i++) {
    const a = i * run, cx = x + dx * (a + run / 2), cz = z + dz * (a + run / 2);
    const top = y0 + (i + 1) * rise;
    const ext = i < n - 1 ? ST.overlap : 0;
    const x0 = dx ? cx - run / 2 - (dx < 0 ? ext : 0) : cx - width / 2;
    const x1 = dx ? cx + run / 2 + (dx > 0 ? ext : 0) : cx + width / 2;
    const z0 = dz ? cz - run / 2 - (dz < 0 ? ext : 0) : cz - width / 2;
    const z1 = dz ? cz + run / 2 + (dz > 0 ? ext : 0) : cz + width / 2;
    b.box(noCast(mat), cx, (y0 + top) / 2, cz, dx ? run : width, top - y0, dz ? run : width, { collide: false, c: 0.008 });
    b.collider(x0, y0, z0, x1, top, z1, { surface: 'stone', stair: flight });
    // non-slip nosing strip on the front edge of the tread (drawn only)
    if (nosing) b.box(nosing, cx - dx * (run / 2 - 0.035), top + 0.004, cz - dz * (run / 2 - 0.035), dx ? 0.06 : width - 0.1, 0.012, dz ? 0.06 : width - 0.1, { collide: false });
  }
  const totalRun = n * run;
  // each side (drawn only): a raking stringer that hides the saw-tooth of the treads, a handrail and a knee
  // rail parallel to the pitch, and a baluster every third tread
  for (const s of [-1, 1]) {
    const off = s * (width / 2 + 0.07);
    const at = (t, h) => [x + dx * totalRun * t + (dx ? 0 : off), y0 + rise + (y1 - y0) * t + h, z + dz * totalRun * t + (dz ? 0 : off)];
    const rod = (h, r, seg) => b.add(noCast(railMat), rodGeo(...at(0, h), ...at(1, h), r, seg));
    rod(-0.1, 0.1, 4); rod(0.92, 0.028, 8); rod(0.5, 0.016, 6);
    for (let i = 0; i <= n; i += 3) {
      const [px, py, pz] = at(Math.min(i, n) / n, 0.41);
      b.box(noCast(railMat), px, py, pz, 0.045, 1.02, 0.045, { collide: false });
    }
  }
  return { x: x + dx * totalRun, z: z + dz * totalRun };
}

// Sloped rock-cut / slope-netting embankment (visual wedge + stepped rock-cut face + solid collider).
function rockCutRidge(b, P, x0, x1, z0, z1, baseY, crestY, flora) {
  const cx = (x0 + x1) / 2, w = x1 - x0;
  // Solid core collider inset from cliff toe so visual rock slope stays sunlit in baked GI while remaining vault-proof
  b.collider(x0 + 1.2, L.subY, z0 + 3.2, x1 - 1.2, L.wallTop, z1 - 2.0, { surface: 'stone' });
  b.collider(x0, L.subY, z0, x1, baseY + 3.6, z1, { surface: 'stone' });
  // Blasted granite cut: near-vertical fractured faces on every side rising to a wooded crest
  const seed = Math.abs(x0 * 0.37 + z0 * 0.11);
  const crest = Math.min(crestY + 1.2, baseY + 3 + 0.42 * Math.min(x1 - x0, z1 - z0));
  b.add(P.rockCut, craggyMass(x0, x1, z0, z1, baseY, crest, seed));
  // fallen blocks at the foot of the plaza face: in the planting bed where there is one (bigger), else scree
  // small enough to step through, hard against the face
  const bed = z1 === -28 && x1 <= 18;
  for (let k = 0, x = x0 + 1.5; x < x1 - 1.4; k++) {
    const r = bed ? 0.28 + ((k * 13) % 7) * 0.08 : 0.1 + ((k * 13) % 5) * 0.03;
    const bz = z1 + (bed ? 0.3 + ((k * 5) % 3) * 0.22 : 0.12), by = baseY + (bed ? 0.5 : 0) + r * 0.3;
    // only the blocks in the planting bed are scans (about 1,500 triangles each): the scree stays 70-triangle stones
    if (!(bed && toeBoulder(b, x, by, bz, r, k))) b.add(P.rockCut, boulder(x, by, bz, r, seed + k));
    x += bed ? 1.5 + ((k * 7) % 5) * 0.6 : 0.7 + ((k * 7) % 6) * 0.5;
  }
  // Masonry toe wall & drainage gutter along the Lugard Walk uphill side (z0), creepers over its coping
  b.box(P.masonry, cx, baseY + 0.9, z0 + 0.35, w, 1.8, 0.7, { collide: false });
  b.box(noCast(P.paveBand), cx, baseY + 1.83, z0 + 0.33, w, 0.07, 0.8, { collide: false });
  if (flora) for (let k = 0, x = x0 + 2.2; x < x1 - 1.5; x += 3.1 + ((k * 7) % 4) * 0.9, k++) flora.add('creeper', x, baseY + 1.9, z0 + 0.12, 0.8 + ((k * 3) % 4) * 0.15, k);
  b.box(noCast(P.paveBand), cx, baseY + 0.04, z0 - 0.18, w, 0.08, 0.36, { collide: false });
  if (flora) {
    const top = (x, z) => craggyY(x0, x1, z0, z1, baseY, crest, seed, x, z);
    let k = 0;
    for (let z = z0 + 3.4; z <= z1 - 3.4; z += 4.6) {
      for (let x = x0 + 3.4; x <= x1 - 3.4; x += 4.6) {
        const jx = x + (((k * 37) % 10) / 10 - 0.5) * 1.6, jz = z + (((k * 53) % 10) / 10 - 0.5) * 1.6;
        k++;
        if (k % 5 === 0) flora.add('broad', jx, top(jx, jz) - 0.3, jz, 0.9 + ((k * 7) % 5) * 0.08, k + Math.abs(z0));
        else flora.add('shrub', jx, top(jx, jz) - 0.2, jz, 1.7 + ((k * 3) % 4) * 0.15, k);
      }
    }
    for (let sx = x0 + 3.5; sx <= x1 - 3.5; sx += 6.0) {
      flora.add('shrub', sx, baseY + 1.75, z0 + 0.4, 0.95, Math.abs(sx));
    }
    drapeLips(flora, top, x0, x1, z0, z1, baseY);
  }
}

// Creepers growing down over the lip of a cut on the plaza side and both ends (kept above head height).
function drapeLips(flora, top, x0, x1, z0, z1, baseY) {
  const lip = (x, z, ox, oz, k) => {
    const y = top(x - ox * 1.6, z - oz * 1.6);
    const s = Math.min(1, (y - baseY - 4.4) / 2.2);
    if (s > 0.15) flora.add('drape', x - ox * 0.55, y, z - oz * 0.55, s, k);
  };
  let k = 0;
  for (let x = x0 + 1.4; x <= x1 - 1.4; x += 3.0) lip(x + ((k * 29) % 10) / 12, z1, 0, 1, k++);
  for (let z = z0 + 4; z <= z1 - 1.4; z += 4.2) { lip(x0, z, -1, 0, k++); lip(x1, z, 1, 0, k++); }
}

// Angled shotcrete/slope-netting batter against a retaining face (visual only, non-blocking).
function slopeBatter(b, mat, x0, x1, zTop, zBot, yTop, yBot) {
  const g = new THREE.BufferGeometry();
  const pos = new Float32Array([
    x0, yTop, zTop, x1, yTop, zTop, x1, yBot, zBot, x0, yBot, zBot,
    x0, yBot, zBot, x0, yTop, zTop, x0, yBot, zTop,
    x1, yTop, zTop, x1, yBot, zBot, x1, yBot, zTop,
  ]);
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(10 * 2), 2));
  g.setIndex([0, 2, 1, 0, 3, 2, 4, 5, 6, 7, 8, 9]);
  g.computeVertexNormals();
  b.add(mat, g);
}

export function buildTerrain(b, P, flora) {
  // 1. Solid sub-floor across entire play bounds (ensures boxFree(x, -0.3, z) === false everywhere)
  b.collider(B.minX, L.subY, B.minZ, B.maxX, L.lowRoadY, B.maxZ, { surface: 'stone' });

  // 2. Perimeter inescapable boundary (height 44 m)
  boundary(b, B.minX, B.minZ, B.maxX, B.maxZ, L.wallTop);

  // 3. Lower Peak Road base plane (y = 0, z = 54..80, x = -112..+84)
  b.add(noCast(P.paveWalk), place(planeGeo(196, 26, 0, 0), -14, -0.02, 67));
  b.add(noCast(P.paveWalk), place(planeGeo(36, 16, 0, 0), 94, -0.02, 62));

  // 4. SW Hairpin Turn Deck & Lower Garden Switchback (y = 4)
  slab(b, P.asphalt, -104, 0, 36, -76, L.hairpinY, 50, { surface: 'stone' }); // Hairpin turn
  slab(b, P.paveWalk, -76, 0, 48, -62, L.hairpinY, 52, { surface: 'stone' }); // Inner hairpin verge
  // Pedestrian garden switchback landing (y = 4) between Lower Road and Upper Road
  slab(b, P.paveWalk, -56, 0, 49.5, -42, L.hairpinY, 53.0, { surface: 'stone' });
  // SE Road Mid Landing (y = 4) connecting Lower Peak Road -> Bus Terminus
  slab(b, P.paveWalk, 62, 0, 54.0, 84, L.hairpinY, 62.0, { surface: 'stone' });

  // Solid retaining support under hairpin48 ramp + Asphalt Hairpin Ramps (0 -> 4 and 4 -> 8). It runs to the
  // Peak Garden terrace face (z = 36): a gap there was a 0.8 m slot down to the sub-floor with no way out.
  slab(b, P.retain, -76, 0, 36, -62, L.hairpinY - 0.02, 48.2, { surface: 'stone' });
  ramp(b, P.asphalt, -96, 62, L.lowRoadY, L.hairpinY, '-z', 12.0, 12.0, { surface: 'stone' });
  ramp(b, P.asphalt, -76, 42.5, L.hairpinY, L.upperRoadY, '+x', 11.0, 14.0, { surface: 'stone' });

  // 5. Upper Peak Road, Peak Garden & Bus Terminus Bay (y = 8)
  slab(b, P.paveWalk, -104, 0, 18, -56, L.upperRoadY, 36.0, { surface: 'stone' }); // Peak Garden terrace
  slab(b, P.paveWalk, -62, 0, 26, 104, L.upperRoadY, 49.5, { surface: 'stone' }); // Upper Road & Bus Bay slab
  // Pedestrian balcony landing at top of shortcut48
  slab(b, P.paveWalk, -34.8, 0, 49.5, -24, L.upperRoadY, 53.5, { surface: 'stone' });
  // Visual stained concrete retaining wall & slope-netting batter along Upper Road south drop (z = 49.5..55.5)
  b.box(P.retain, 35, L.upperRoadY / 2, 49.5, 134, L.upperRoadY, 0.5, { collide: false });
  slopeBatter(b, P.slopeNet, -24, 54, 49.75, 55.2, L.upperRoadY - 0.3, L.lowRoadY);
  b.collider(-24, L.lowRoadY, 49.5, 54, L.upperRoadY, 55.2, { surface: 'stone' });
  slopeBatter(b, P.slopeNet, -88, -56, 50.0, 56.0, L.hairpinY - 0.2, L.lowRoadY);

  // 6. Findlay Forecourt / Mid Terrace (y = 12)
  slab(b, P.pavePlaza, -104, 0, 8, -56, L.midTerraceY, 18, { surface: 'stone' });
  slab(b, P.pavePlaza, -56, 0, 12, 104, L.midTerraceY, 26, { surface: 'stone' });
  // Retaining wall faces & slope-netting panels along z = 26 between stair openings
  for (const [x0, x1] of [[-56, -24.5], [-19.5, -6.2], [6.2, 19.5], [24.5, 77.5], [82.5, 104]]) {
    b.box(P.masonry, (x0 + x1) / 2, (L.upperRoadY + L.midTerraceY) / 2, 26.0, x1 - x0, 4.0, 0.45, { collide: false });
    slab(b, P.paveBand, x0 + 0.1, L.midTerraceY, 25.65, x1 - 0.1, L.midTerraceY + 0.92, 25.98, { surface: 'stone' });
  }
  slopeBatter(b, P.slopeNet, -54, -26, 26.2, 29.2, L.midTerraceY - 0.2, L.upperRoadY);
  slopeBatter(b, P.slopeNet, 26, 76, 26.2, 29.2, L.midTerraceY - 0.2, L.upperRoadY);

  // 7. Sweeping Central Findlay Ramp (y = 8 -> 12 -> 16, x = -6..+6)
  ramp(b, P.pavePlaza, 0, 35.0, L.upperRoadY, L.midTerraceY, '-z', 12.0, 9.0, { surface: 'stone' });
  ramp(b, P.pavePlaza, 0, 23.0, L.midTerraceY, L.plazaY, '-z', 12.0, 11.0, { surface: 'stone' });
  for (const sx of [-1, 1]) {
    slab(b, P.masonry, sx * 6.2 - 0.24, L.upperRoadY, 12.0, sx * 6.2 + 0.24, L.plazaY + 0.65, 35.0, { surface: 'stone' });
  }

  // 8. Summit Saddle Plateau (y = 16): Harlech Terrace, Lookout, Plaza, Terminus, East Ridge
  slab(b, P.pavePlaza, -104, 0, -36, -56, L.plazaY, 8, { surface: 'stone' });     // Harlech West Terrace
  slab(b, P.pavePlaza, -56, 0, -28, 48, L.plazaY, 12, { surface: 'stone' });      // Lookout + Plaza + East Hall
  slab(b, P.pavePlaza, 48, 0, -26, 64, L.plazaY, 12, { surface: 'stone' });       // Tram Shed floor
  slab(b, P.pavePlaza, 64, 0, -36, 104, L.plazaY, 12, { surface: 'stone' });      // East Ridge Terrace
  // Retaining wall & low parapet along Summit south edge (z = 12), clear of East Terminus (x = 26..64)
  for (const [x0, x1] of [[-56, -24.5], [-19.5, -6.2], [6.2, 19.5], [24.5, 25.8], [64.2, 77.5], [82.5, 104]]) {
    b.box(P.masonry, (x0 + x1) / 2, (L.midTerraceY + L.plazaY) / 2, 12.0, x1 - x0, 4.0, 0.45, { collide: false });
    slab(b, P.paveBand, x0 + 0.1, L.plazaY, 11.65, x1 - 0.1, L.plazaY + 0.92, 11.98, { surface: 'stone' });
  }

  // 9. Rock-Cut Ridges between Summit Plateau & Lugard Walk (split around the 4 connectors & Tram Gorge)
  rockCutRidge(b, P, -88, -56, -56, -36, L.plazaY, 22.5, flora);
  rockCutRidge(b, P, -56, -24, -56, -28, L.plazaY, 23.5, flora);
  rockCutRidge(b, P, -18, -8, -56, -28, L.plazaY, 23.0, flora);
  rockCutRidge(b, P, 8, 18, -56, -28, L.plazaY, 23.0, flora);
  rockCutRidge(b, P, 24, 48, -56, -28, L.plazaY, 23.0, flora);
  rockCutRidge(b, P, 62, 84, -56, -36, L.plazaY, 22.5, flora);

  // 10. All Ground-to-Plateau Stair Flights (y < 16)
  for (const s of PEAK_STAIRS.filter((q) => q.y0 < L.plazaY)) {
    addStair(b, P.paveBand, P.railWhite, s.x, s.z, s.y0, s.y1, s.dir, s.w, noCast(P.nosing));
  }

  // 11. Unplayable drop & steep-slope blockers (bulletPass: true so bullets cross gorge/cliffs freely,
  //     and zero stray nav nodes or stuck pits exist anywhere inside bounds).
  // North cliff outside Lugard Walk & North Lookout
  b.collider(-112, L.subY, -80, -16.1, L.wallTop, -60.05, { bulletPass: true, surface: 'stone' });
  b.collider(16.1, L.subY, -80, 112, L.wallTop, -60.05, { bulletPass: true, surface: 'stone' });
  b.collider(-16.1, L.subY, -80, 16.1, L.wallTop, -72.05, { bulletPass: true, surface: 'stone' });
  // Tram Gorge pit between Terminus North Portal (z=-26) and Lugard Overpass (z=-56), and beneath Overpass
  b.collider(48.05, L.subY, -56.0, 61.95, L.wallTop, -26.22, { bulletPass: true, surface: 'metal' });
  b.collider(47.85, L.subY, -60.0, 62.15, L.plazaY - 0.65, -56.0, { bulletPass: true, surface: 'metal' });
  b.collider(48.0, L.plazaY, -26.2, 62.0, 24.0, -25.85, { bulletPass: true, surface: 'metal' });
  // ... and the strip between that blocker and the East Ridge Terrace (x = 64), north of the ridge (z = -36): a
  // player walking off the terrace there fell 16 m into a 2 m slot and could not leave
  b.collider(61.95, L.subY, -36.0, 64.0, L.wallTop, -26.22, { bulletPass: true, surface: 'metal' });

  // Outer perimeter slope edges (west/east flanks and south hillside behind road)
  b.collider(-112, L.subY, -60, -104.2, L.wallTop, 80, { bulletPass: true, surface: 'stone' });
  b.collider(104.2, L.subY, -60, 112, L.wallTop, 80, { bulletPass: true, surface: 'stone' });
  b.collider(-112, L.subY, 74.2, 112, L.wallTop, 80, { bulletPass: true, surface: 'stone' });
  b.collider(84.2, L.subY, 50.0, 104.2, L.wallTop, 74.2, { bulletPass: true, surface: 'stone' });

}
