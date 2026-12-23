// East Peak Tram Terminus: enterable two-car crimson-and-cream funicular tram at y = 16.25,
// hydraulic buffer stop, trackside signals, ticket turnstiles, and steep 24-degree catenary-free
// incline track & haulage cable plunging down a rock-cut gorge into the backdrop (farBuilder).
import { gorgeWalls } from './peak_rock.js';
import { boxGeo, cylGeo, place, rodGeo } from './geo.js';
import { slab } from './prefabs_large.js';
import { noCast } from './peak_far.js';
import { signFace } from './peak_signs.js';
import { tramShell, GAUGE, RAIL_TOP, DECK_T } from './peak_tram_body.js';
import { PEAK_LEVELS as L, PEAK_ZONES as Z } from './peak_config.js';
import { registryOf } from './destruct_registry.js';

// One side of the car: the same colliders as a solid wall with its two doorways, drawn as a crimson lower
// panel, a glazed window band between cream pillars, a cream upper band and a brass waist rail.
function tramSide(b, P, x, sx, cz, hl, deckY, doors) {
  const H = 2.75, T = 0.18, sill = 1.05, head = 2.3;
  const spans = [];
  let cur = cz - hl;
  for (const d of doors) { spans.push([cur, d.c - d.w / 2]); cur = d.c + d.w / 2; }
  spans.push([cur, cz + hl]);
  for (const [a, c] of spans) b.collider(x - T / 2, deckY, a, x + T / 2, deckY + H, c, { surface: 'metal' });
  for (const d of doors) b.collider(x - T / 2, deckY + d.h, d.c - d.w / 2, x + T / 2, deckY + H, d.c + d.w / 2, { surface: 'metal' });
  const glass = P.glazingFixed, cream = noCast(P.tramCream);
  for (const [a, c] of spans) {
    const len = c - a, mid = (a + c) / 2;
    b.box(P.tramRed, x, deckY + sill / 2, mid, T, sill, len, { collide: false });
    b.box(glass, x + sx * 0.05, deckY + (sill + head) / 2, mid, 0.02, head - sill, len, { collide: false });
    const n = Math.max(1, Math.round(len / 1.15));
    for (let i = 0; i <= n; i++) b.box(cream, x, deckY + (sill + head) / 2, a + (len * i) / n, T, head - sill, 0.12, { collide: false });
    b.box(cream, x, deckY + (head + H) / 2, mid, T, H - head, len, { collide: false });
  }
  for (const d of doors) {
    b.box(cream, x, deckY + (d.h + H) / 2, d.c, T, H - d.h, d.w, { collide: false });
    for (const e of [-1, 1]) b.box(P.dark, x, deckY + d.h / 2, d.c + e * (d.w / 2 + 0.04), T + 0.04, d.h, 0.08, { collide: false });
  }
  b.box(noCast(P.brass), x + sx * 0.1, deckY + sill, cz, 0.04, 0.07, hl * 2 + 0.02, { collide: false });
}

// Single enterable Funicular Tram Car centered at (cx, y0, cz), facing north (-z).
// Walkable floor at y0 + 0.25 (0.25 m step-up from platform), two 2.4 m open doors on BOTH sides.
export function tramCar(b, M, P, cx, y0, cz) {
  const len = Z.tram.carLen, w = Z.tram.w, h = Z.tram.h;
  const hw = w / 2, hl = len / 2, deckY = y0 + 0.25;

  // Walkable floor deck (0.25 m step-up, seamless for player & nav): the collider is the solid slab from the
  // floor to the deck it always was; what is drawn is the thin floor plate of it, so the bogies drawn by
  // tramShell() stand in the open under the body instead of being sealed inside a drawn box.
  b.collider(cx - hw, y0, cz - hl, cx + hw, deckY, cz + hl, { surface: 'wood' });
  b.box(P.timber, cx, deckY - DECK_T / 2, cz, w, DECK_T, len, { collide: false });

  // Side walls with two 2.4 m wide open doorways on both West & East sides (so players fight through the cars)
  const sideOpen = [
    { c: cz - 2.6, w: 2.4, y: 0, h: 2.35 },
    { c: cz + 2.6, w: 2.4, y: 0, h: 2.35 },
  ];
  for (const sx of [-1, 1]) tramSide(b, P, cx + sx * (hw - 0.10), sx, cz, hl, deckY, sideOpen);

  // Sloped nose & tail bulkheads (solid end shields with crimson skirt, cream upper cab & warm headlamps)
  for (const sz of [-1, 1]) {
    const ez = cz + sz * (hl - 0.12);
    slab(b, P.tramRed, cx - hw + 0.18, deckY, ez - 0.12, cx + hw - 0.18, deckY + 1.25, ez + 0.12, { surface: 'metal' });
    slab(b, P.tramCream, cx - hw + 0.18, deckY + 1.25, ez - 0.12, cx + hw - 0.18, deckY + 2.75, ez + 0.12, { surface: 'metal' });
  }

  // Cambered crimson roof + roof vent pods + warm interior saloon light strip
  slab(b, P.tramRed, cx - hw - 0.04, deckY + 2.75, cz - hl - 0.04, cx + hw + 0.04, y0 + h, cz + hl + 0.04, { surface: 'metal' });
  tramShell(b, P, cx, y0, cz, len, w, h);
  const reg = registryOf(b), drawLamp = () => b.box(P.lamp, cx, deckY + 2.70, cz, 0.28, 0.05, len - 1.6, { collide: false });
  if (reg) reg.decor('lampFit', reg.capture(drawLamp)); else drawLamp();
  // Saloon fittings, drawn only and all within 0.3 m of the sides or above head height: slatted benches
  // between the doorways, a cream ceiling lining, grab rails under it and stanchions at the doors.
  b.box(noCast(P.tramCream), cx, deckY + 2.73, cz, w - 0.4, 0.03, len - 0.5, { collide: false });
  for (const sx of [-1, 1]) {
    const wx = cx + sx * (hw - 0.19);
    for (const [z0, z1] of [[cz - hl + 0.3, cz - 3.8], [cz - 1.4, cz + 1.4], [cz + 3.8, cz + hl - 0.3]]) {
      const zm = (z0 + z1) / 2, zl = z1 - z0;
      b.box(P.seat, wx - sx * 0.15, deckY + 0.44, zm, 0.3, 0.05, zl, { collide: false });
      b.box(P.seat, wx - sx * 0.03, deckY + 0.78, zm, 0.04, 0.36, zl, { collide: false });
      for (const e of [z0 + 0.12, z1 - 0.12]) b.box(P.dark, wx - sx * 0.14, deckY + 0.21, e, 0.26, 0.42, 0.05, { collide: false });
    }
    b.add(noCast(P.brass), rodGeo(wx - sx * 0.22, deckY + 2.2, cz - hl + 0.4, wx - sx * 0.22, deckY + 2.2, cz + hl - 0.4, 0.016, 6));
    for (const dz of [-3.8, -1.4, 1.4, 3.8]) {
      b.add(noCast(P.brass), rodGeo(wx - sx * 0.02, deckY, cz + dz, wx - sx * 0.02, deckY + 2.35, cz + dz, 0.02, 6));
      // the grab rail hangs from the ceiling lining (underside deckY + 2.715) on a drop rod over each stanchion
      b.add(noCast(P.brass), rodGeo(wx - sx * 0.22, deckY + 2.2, cz + dz, wx - sx * 0.22, deckY + 2.715, cz + dz, 0.01, 5));
    }
  }
  // Interior centre bench handrail (visual only so interior passage stays completely clear)
  b.box(noCast(P.brass), cx, deckY + 0.85, cz, 0.05, 1.7, 0.05, { collide: false });
}

export function buildTram(b, far, M, P) {
  const cx = Z.tram.cx, y0 = L.plazaY;
  const railMat = noCast(P.steel), tieMat = noCast(P.dark);

  // Twin steel running rails & sleepers inside Terminus Shed (z = -25.8 .. +3.0)
  for (const sx of [-1, 1]) {
    b.box(railMat, cx + sx * (GAUGE / 2), y0 + RAIL_TOP / 2, -11.4, 0.09, RAIL_TOP, 28.8, { collide: false });
  }
  for (let z = -25.4; z <= 2.6; z += 0.9) {
    b.box(tieMat, cx, y0 + 0.015, z, 2.3, 0.03, 0.22, { collide: false });
  }
  // Centre haulage cable along track bed
  b.add(noCast(P.dark), rodGeo(cx, y0 + 0.05, -25.8, cx, y0 + 0.05, 2.4, 0.03, 6));

  // Two-Car Funicular Tram at the platform
  tramCar(b, M, P, cx, y0, Z.tram.car1Z);
  tramCar(b, M, P, cx, y0, Z.tram.car2Z);
  // Coupler bar between Car 1 and Car 2
  b.box(P.dark, cx, y0 + 0.42, (Z.tram.car1Z + Z.tram.car2Z) / 2, 0.42, 0.28, 1.4, { collide: false });

  // Hydraulic buffer stop behind Car 2 (z = +2.4)
  slab(b, P.dark, cx - 1.25, y0, 2.1, cx + 1.25, y0 + 1.05, 2.9, { surface: 'metal' });
  b.box(P.tramRed, cx, y0 + 0.82, 2.08, 2.2, 0.24, 0.12, { collide: false });

  // Low trackside safety gate at North Portal (z = -25.6, x = 48..62, matches terrain bulletPass guard)
  b.box(noCast(P.railWhite), cx, y0 + 0.92, -25.7, 13.8, 0.07, 0.08, { collide: false });
  b.box(noCast(P.railWhite), cx, y0 + 0.48, -25.7, 13.8, 0.05, 0.06, { collide: false });
  for (let px = 48.4; px <= 61.6; px += 2.2) {
    b.box(noCast(P.railWhite), px, y0 + 0.48, -25.7, 0.07, 0.95, 0.07, { collide: false });
  }

  // Railway aspect signal mast beside North Portal (x = 51.8, z = -24.5)
  b.add(P.galv, place(cylGeo(0.08, 0.09, 3.8, 8), 51.8, y0 + 1.9, -24.5));
  b.box(P.dark, 51.8, y0 + 3.4, -24.5, 0.42, 0.92, 0.28, { collide: false });
  b.box(P.minibusGreen, 51.8, y0 + 3.6, -24.34, 0.18, 0.18, 0.06, { collide: false });
  b.box(P.tramRed, 51.8, y0 + 3.2, -24.34, 0.18, 0.18, 0.06, { collide: false });
  b.collider(51.6, y0, -24.7, 52.0, y0 + 3.8, -24.3, { surface: 'metal' });

  // Ticket turnstiles inside West Ticket Hall & bilingual Terminus gantry signs
  for (const tx of [29.0, 32.5, 39.5, 43.0]) {
    slab(b, P.galv, tx - 0.16, y0, -3.5, tx + 0.16, y0 + 1.02, -2.5, { surface: 'metal' });
  }
  b.box(P.dark, 25.72, y0 + 3.55, -18.0, 0.14, 0.72, 3.4, { collide: false });
  signFace(b, M, 'tram', 25.63, y0 + 3.55, -18.0, 3.2, 0.62, -Math.PI / 2);
  signFace(b, M, 'tram', 55.0, y0 + 7.2, -26.25, 4.4, 0.95, 0);

  // Steep 24-degree catenary-free incline track & gorge plunging north down the slope (`far`)
  const slope = (24 * Math.PI) / 180, tanS = Math.tan(slope);
  const startZ = -26.0, endZ = -240.0, spanZ = startZ - endZ;
  const startY = y0 - 0.1, endY = startY - spanZ * tanS;
  const midZ = (startZ + endZ) / 2, midY = (startY + endY) / 2;
  const trackLen = Math.hypot(spanZ, startY - endY);

  // Concrete incline track bed + twin rails + centre steel haulage cable (NO catenary)
  far.add(P.retain, place(boxGeo(5.6, 0.8, trackLen), cx, midY - 0.45, midZ, 0, -slope, 0));
  for (const sx of [-1, 1]) {
    far.add(P.steel, place(boxGeo(0.12, 0.14, trackLen), cx + sx * (GAUGE / 2), midY + 0.06, midZ, 0, -slope, 0));
  }
  far.add(P.dark, rodGeo(cx, startY + 0.08, startZ, cx, endY + 0.08, endZ, 0.04, 6));

  for (const wall of gorgeWalls()) far.add(P.rockFar, wall);
  // Sleepers, cable guide rollers & flanking rock-cut gorge retaining walls down the slope
  for (let z = -28; z >= -232; z -= 3.6) {
    const ty = startY - (startZ - z) * tanS;
    far.add(P.dark, place(boxGeo(2.5, 0.12, 0.34), cx, ty + 0.02, z, 0, -slope, 0));
  }
  for (let z = -34; z >= -210; z -= 16) {
    const ty = startY - (startZ - z) * tanS;
    far.box(P.steel, cx, ty + 0.14, z, 0.32, 0.18, 0.32, { collide: false });
  }
}
