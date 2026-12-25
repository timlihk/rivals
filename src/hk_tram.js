// Trams on Des Voeux Road Central: the mapped tracks (a concrete bed with grooved rails in the
// carriageway), the overhead wires hung from span wires between kerb poles, the stop flag on the north
// kerb, and trams standing on the tracks. The stop shelter is the bus shelter at the same kerb (hk_furniture.js).
import { hkData } from './hk_data.js';
import { clipPolylineInside } from './map_geo.js';
import { HK_BOUNDS, HK_STREET, HK_TRAM } from './hk_config.js';
import { strip, flatPaint, groundLayer, hkTint as tint } from './hk_geo.js';
import { place, boxGeo, cylGeo } from './geo.js';
import { wireRodGeo, wireMaterial } from './thin_wire.js';
import { tram, vehicleMaterials, TRAM } from './hk_vehicles.js';
import { signPost } from './hk_signs.js';
import { tramShelter } from './hk_signals.js';

export const GAUGE = 1.067; // m, Hong Kong tram gauge

// z of a track polyline at x (linear interpolation; the tracks run along x here).
export function trackZ(pts, x) {
  for (let i = 1; i < pts.length; i++) {
    const [ax, az] = pts[i - 1], [bx, bz] = pts[i];
    if ((ax - x) * (bx - x) <= 0 && Math.abs(bx - ax) > 1e-6) return az + (bz - az) * (x - ax) / (bx - ax);
  }
  return null;
}

// The pieces of the mapped tracks that run through the play area (plus a margin), north track first.
export function playTracks(margin = 30) {
  const box = { minX: HK_BOUNDS.minX - margin, maxX: HK_BOUNDS.maxX + margin, minZ: HK_STREET.dvrc.northKerb - 2, maxZ: HK_STREET.dvrc.southKerb + 2 };
  const pieces = hkData().tram.flatMap((t) => clipPolylineInside(t, box)).filter((p) => p.length > 1);
  return pieces.sort((p, q) => (trackZ(p, 0) ?? 99) - (trackZ(q, 0) ?? 99));
}

export function buildTramway(b, M) {
  const S = HK_STREET.dvrc, B = HK_BOUNDS, T = HK_TRAM, tracks = playTracks();
  const rail = M.railHead || flatPaint(M, 0.34, 0.36, 0.38, 0.35), slab = tint(M.wall, 0.62, 0.62, 0.6), bed = M.trackBed || slab, wire = M.paint(0.12, 0.13, 0.14), insul = M.paint(0.42, 0.2, 0.12), pole = M.paint(0.3, 0.32, 0.33), cable = wireMaterial(wire);
  groundLayer(bed, 1); groundLayer(rail, 2);
  for (const t of tracks) {
    for (let i = 1; i < t.length; i++) {
      const [ax, az] = t[i - 1], [bx, bz] = t[i], L = Math.hypot(bx - ax, bz - az);
      if (L < 0.05) continue;
      const nx = -(bz - az) / L, nz = (bx - ax) / L;
      b.add(bed, strip(ax, az, bx, bz, T.bedW, 0.006));
      for (const s of [-1, 1]) b.add(rail, strip(ax + nx * s * GAUGE / 2, az + nz * s * GAUGE / 2, bx + nx * s * GAUGE / 2, bz + nz * s * GAUGE / 2, 0.07, 0.009));
      b.add(cable, wireRodGeo(ax, TRAM.pole, az, bx, TRAM.pole, bz, 0.012, 5));
    }
  }
  // span wires between poles on the north kerb and poles or wall brackets on the south side
  const zs = tracks.map((t) => trackZ(t, 0) ?? S.tramZ[0]);
  for (let x = Math.ceil((B.minX - 12) / T.spanStep) * T.spanStep; x <= B.maxX + 12; x += T.spanStep) {
    const zN = S.northKerb - 0.75, zS = S.southKerb + 0.75, y = T.spanY;
    b.add(pole, place(cylGeo(0.09, 0.12, y + 0.4, 8), x, (y + 0.4) / 2, zN));
    b.collider(x - 0.13, 0, zN - 0.13, x + 0.13, y + 0.4, zN + 0.13, { surface: 'metal' });
    // the south side is a building face for most of the road's length: a bracket there, a pole elsewhere
    if (S.buildingFace[0] <= x && x <= S.buildingFace[1]) b.add(pole, place(boxGeo(0.14, 0.14, 0.7), x, y, S.southKerb + 0.4));
    else { b.add(pole, place(cylGeo(0.09, 0.12, y + 0.4, 8), x, (y + 0.4) / 2, zS)); b.collider(x - 0.13, 0, zS - 0.13, x + 0.13, y + 0.4, zS + 0.13, { surface: 'metal' }); }
    b.add(cable, wireRodGeo(x, y, zN, x, y, zS, 0.01, 5));
    for (const t of tracks) {
      const z = trackZ(t, x);
      if (z !== null && z > S.northKerb && z < S.southKerb) {
        b.add(cable, wireRodGeo(x, y, z, x, TRAM.pole, z, 0.008, 4));
        if (M.hkCentral) { // hanger: insulator on the span wire, ear clamped to the contact wire, pull-offs either side
          b.add(insul, place(cylGeo(0.035, 0.035, 0.12, 6), x, y - 0.07, z));
          b.add(wire, place(boxGeo(0.22, 0.03, 0.02), x, TRAM.pole + 0.02, z));
          for (const s of [-1, 1]) b.add(cable, wireRodGeo(x, y, z + s * 0.5, x, TRAM.pole + 0.03, z, 0.005, 4));
        }
      }
    }
  }
  // stop flag beside the shelter at the mapped tram stop
  signPost(b, M, 'tram', T.stopX, S.northKerb - 0.55, 0, 0.8, 0.42, 2.7);
  // Cantilever canopy at the combined tram/bus stop. Adjacent flags can share a pole
  // even when their source records disagree about the presence of a shelter.
  const zStop = S.northKerb - 0.55;
  b.add(pole, place(boxGeo(0.12, 2.8, 0.12), T.stopX, 1.4, zStop));
  b.add(pole, place(boxGeo(3.9, 0.10, 0.12), T.stopX, 2.75, zStop));
  if (M.hkCentral) tramShelter(b, M, T.stopX, zStop); else b.add(slab, place(boxGeo(4.15, 0.12, 1.65), T.stopX, 2.88, zStop - 0.4));
  // trams: one at the stop on the eastbound track, one westbound further along
  const V = vehicleMaterials(M);
  for (const [x, ti, ry, livery] of T.trams) {
    const z = trackZ(tracks[ti] || [], x) ?? S.tramZ[ti];
    tram(b, M, V, x, z, ry, livery);
  }
}
