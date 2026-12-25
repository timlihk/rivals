// Peak Road hairpin (y = 0 -> 4 -> 8), Upper Peak Road & Taxi Rank (2 red HK taxis),
// Bus Terminus Bay (lofted double-deck bus + green-top HK minibus + 2 shelters),
// Peak Garden Pavilion, parked cars, guardrails, convex mirror, street lamps & road signs.
import * as THREE from 'three';
import { boxGeo, cylGeo, rodGeo, place } from './geo.js';
import { slab } from './prefabs_large.js';
import { streetLamp } from './hk_props.js';
import { buildCar } from './props_vehicle.js';
import { coachTemplate } from './hk_coach.js';
import { carTemplate, stand } from './hk_car.js';
import { noCast } from './peak_far.js';
import { bench } from './peak_walk.js';
import { archGeo, bowGeo } from './peak_tram_body.js';
import { minibusFront } from './peak_minibus_front.js';
import { vehicleModel, paneShell } from './vehicle_models.js';
import { streetSignPost, signFace } from './peak_signs.js';
import { settPaving, CHANNEL_WEAR } from './peak_setts.js';
import { PEAK_LEVELS as L } from './peak_config.js';
import { dividerIsland } from './peak_geo_road.js';

// The roadside railing of Hong Kong roads: round green tubes, a top and a middle rail through sleeves on round
// posts, each post capped and standing on a bolted base plate. Same collider as the flat-bar one it replaces.
function greenGuardrail(b, P, axis, at, a0, a1, y) {
  const len = a1 - a0;
  if (len < 0.4) return;
  const rail = noCast(P.railGreen), X = axis === 'x';
  const along = (a, yy, c, la, r, seg = 8) => b.add(rail, X ? rodGeo(a - la / 2, y + yy, at + c, a + la / 2, y + yy, at + c, r, seg) : rodGeo(at + c, y + yy, a - la / 2, at + c, y + yy, a + la / 2, r, seg));
  const mid = (a0 + a1) / 2, n = Math.max(1, Math.round(len / 2.4));
  along(mid, 0.96, 0, len, 0.03); along(mid, 0.5, 0, len, 0.024);
  for (const e of [a0, a1]) for (const yy of [0.96, 0.5]) b.add(rail, place(cylGeo(yy > 0.6 ? 0.031 : 0.025, yy > 0.6 ? 0.031 : 0.025, 0.008, 8), X ? e : at, y + yy, X ? at : e, 0, X ? 0 : Math.PI / 2, X ? Math.PI / 2 : 0)); // end caps
  for (let i = 0; i <= n; i++) {
    const a = a0 + (len * i) / n, px = X ? a : at, pz = X ? at : a;
    b.add(rail, place(cylGeo(0.036, 0.036, 0.99, 10), px, y + 0.495, pz));                 // post, its cap and base plate
    b.add(rail, place(cylGeo(0.02, 0.04, 0.025, 10), px, y + 1.0, pz));
    b.add(rail, place(boxGeo(0.17, 0.014, 0.17, 0.003), px, y + 0.007, pz));
    for (const [dx, dz] of [[0.06, 0.06], [-0.06, 0.06], [0.06, -0.06], [-0.06, -0.06]]) b.add(rail, place(cylGeo(0.011, 0.011, 0.012, 6), px + dx, y + 0.02, pz + dz));
    for (const [yy, r] of [[0.96, 0.037], [0.5, 0.031]]) along(a, yy, 0, 0.11, r);       // sleeves the rails pass through
  }
  if (axis === 'x') b.collider(a0, y, at - 0.10, a1, y + 1.05, at + 0.10, { bulletPass: true, surface: 'metal' });
  else b.collider(at - 0.10, y, a0, at + 0.10, y + 1.05, a1, { bulletPass: true, surface: 'metal' });
}

export function pavilion(b, P, cx, cz, y = 0) {
  const w = 7.4, d = 7.4, h = 3.5, hw = w / 2, hd = d / 2;
  slab(b, P.paveBand, cx - hw, y, cz - hd, cx + hw, y + 0.26, cz + hd, { surface: 'stone' });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    slab(b, P.timber, cx + sx * (hw - 0.42) - 0.22, y + 0.26, cz + sz * (hd - 0.42) - 0.22,
      cx + sx * (hw - 0.42) + 0.22, y + h, cz + sz * (hd - 0.42) + 0.22, { surface: 'wood' });
  }
  b.box(P.timber, cx, y + h + 0.16, cz, w + 0.6, 0.28, d + 0.6, { collide: false });
  slab(b, P.roofTile, cx - hw - 0.4, y + h + 0.28, cz - hd - 0.4, cx + hw + 0.4, y + h + 0.72, cz + hd + 0.4, { surface: 'metal' });
  b.box(P.roofTile, cx, y + h + 1.05, cz, w * 0.66, 0.66, d * 0.66, { collide: false });
  b.box(P.brass, cx, y + h + 1.56, cz, 0.55, 0.36, 0.55, { collide: false });
  bench(b, P, cx, y + 0.26, cz, 0);
}

export function doubleDeckBus(b, P, x, y, z, ry = 0) {
  const model = vehicleModel(b, 'f4_bus', x, y, z, ry);
  if (!model) {
    const tpl = coachTemplate('bus', false);
    const bodyCol = [0.76, 0.22, 0.14], trimCol = [0.84, 0.80, 0.72];
    tpl.meshes.forEach((m, i) => {
      if (!m.i.length) return;
      const g = stand(m, x, z, ry, bodyCol, trimCol);
      g.translate(0, y, 0);
      b.add(i ? P.vehGlass : P.vehBody, g);
    });
  }
  const along = Math.abs(Math.cos(ry)) > 0.5, ex = along ? 6.0 : 1.25, ez = along ? 1.25 : 6.0;
  const col = b.collider(x - ex, y, z - ez, x + ex, y + 4.35, z + ez, { surface: 'metal' });
  if (model) paneShell(col, 'f4_bus');
}

export function hkTaxi(b, P, x, y, z, ry = 0, isTaxi = true, bodyRgb = [0.54, 0.04, 0.04]) {
  const model = isTaxi && vehicleModel(b, 'f4_taxi', x, y, z, ry, 4.5);
  if (!model) {
    const tpl = carTemplate(isTaxi, false);
    const roofRgb = isTaxi ? [0.78, 0.79, 0.80] : bodyRgb;
    tpl.meshes.forEach((m, i) => {
      if (!m.i.length) return;
      const g = stand(m, x, z, ry, bodyRgb, roofRgb);
      g.translate(0, y, 0);
      b.add(i ? P.vehGlass : P.vehBody, g);
    });
    if (isTaxi) b.box(P.lamp, x, y + 1.52, z, 0.32, 0.14, 0.58, { collide: false });
  }
  const along = Math.abs(Math.cos(ry)) > 0.5, ex = along ? 2.25 : 0.94, ez = along ? 0.94 : 2.25;
  const col = b.collider(x - ex, y, z - ez, x + ex, y + 1.48, z + ez, { surface: 'metal' });
  if (model) paneShell(col, 'f4_taxi');
}

export function minibus(b, P, x, y, z) {
  const L = 6.8, W = 2.1, H = 2.65, NO = { collide: false };
  if (vehicleModel(b, 'f4_minibus', x, y, z, Math.PI, L)) { // nose to -x, as the built one
    paneShell(b.collider(x - L / 2, y, z - W / 2, x + L / 2, y + H, z + W / 2, { surface: 'metal' }), 'f4_minibus');
    return;
  }
  const cream = P.minibusCream, green = P.minibusGreen, glass = noCast(P.frame), dark = noCast(P.dark);
  // lower body with rounded corners, sill and waist mouldings, narrower glasshouse, crowned roof
  b.box(cream, x, y + 0.92, z, L - 0.3, 1.12, W, { collide: false, c: 0.22 });
  const turned = (g, ry, px) => { g.rotateY(ry); g.translate(px, 0, z); return g; };
  for (const [sgn, ry] of [[-1, -Math.PI / 2], [1, Math.PI / 2]]) {
    b.add(cream, turned(bowGeo(0, 0, 1, W / 2 - 0.04, 0.2, y + 0.4, y + 1.46), ry, x + sgn * (L / 2 - 0.2)));
    b.add(noCast(P.frame), turned(bowGeo(0, 0, 1, W / 2 - 0.1, 0.17, y + 1.5, y + 2.22), ry, x + sgn * (L / 2 - 0.22)));
    b.add(green, turned(bowGeo(0, 0, 1, W / 2 - 0.06, 0.2, y + 2.22, y + 2.5), ry, x + sgn * (L / 2 - 0.2)));
  }
  { const g = archGeo(0, y + 2.5, -L / 2 + 0.15, L / 2 - 0.15, W / 2 - 0.02, 0.2, 8); g.rotateY(Math.PI / 2); g.translate(x, 0, z); b.add(green, g); }
  b.box(dark, x, y + 0.36, z, L - 0.1, 0.14, W - 0.06, NO);
  b.box(green, x, y + 1.44, z, L - 0.36, 0.1, W + 0.02, { collide: false, c: 0.03 });
  b.box(glass, x, y + 1.86, z, L - 0.5, 0.74, W - 0.16, { collide: false, c: 0.06 });
  b.box(green, x, y + 2.36, z, L - 0.42, 0.3, W - 0.02, { collide: false, c: 0.1 });
  // window pillars and the wider door pillars
  for (let k = -2; k <= 2; k++) b.box(noCast(cream), x + k * 1.12 + 0.35, y + 1.86, z, 0.1, 0.74, W - 0.03, NO);
  for (const px of [-L / 2 + 0.32, L / 2 - 0.2]) b.box(noCast(cream), x + px, y + 1.86, z, 0.18, 0.74, W - 0.03, NO);
  // door outline on the kerb side
  for (const dz of [-1, 1]) b.box(dark, x - L / 2 + 1.5, y + 1.2, z + dz * (W / 2 + 0.005), 0.03, 1.6, 0.012, NO);
  // wheels: tyre, rim and hub in a dark arch cut into the body side
  for (const ax of [-2.15, 2.0]) for (const sz of [-1, 1]) {
    const wz = z + sz * (W / 2 - 0.13);
    b.box(dark, x + ax, y + 0.5, z + sz * (W / 2 - 0.02), 1.0, 0.62, 0.08, { collide: false, c: 0.03 });
    b.add(P.dark, place(cylGeo(0.37, 0.37, 0.26, 16), x + ax, y + 0.37, wz, 0, Math.PI / 2, 0));
    b.add(noCast(P.galv), place(cylGeo(0.21, 0.21, 0.27, 12), x + ax, y + 0.37, wz + sz * 0.005, 0, Math.PI / 2, 0));
    b.add(dark, place(cylGeo(0.08, 0.08, 0.3, 8), x + ax, y + 0.37, wz + sz * 0.01, 0, Math.PI / 2, 0));
  }
  // face: src/peak_minibus_front.js; tail: lamp clusters, bumper, blank plate
  minibusFront(b, P, x, y, z, L, W);
  b.box(dark, x + L / 2 + 0.03, y + 0.42, z, 0.12, 0.16, W - 0.1, { collide: false, c: 0.04 });
  for (const sz of [-0.72, 0.72]) {
    b.box(noCast(P.tramRed), x + L / 2 + 0.005, y + 0.95, z + sz * 1.15, 0.03, 0.34, 0.16, NO);
    b.box(noCast(P.roadYellow), x + L / 2 + 0.008, y + 1.2, z + sz * 1.15, 0.03, 0.12, 0.16, NO);
  }
  b.box(noCast(P.trim), x + L / 2 + 0.01, y + 0.7, z, 0.02, 0.14, 0.44, NO);
  b.collider(x - L / 2, y, z - W / 2, x + L / 2, y + H, z + W / 2, { surface: 'metal' });
}

export function busShelter(b, M, P, x, y, z, signKey = 'bus') {
  const w = 5.4, d = 1.8, h = 2.65;
  slab(b, P.stuccoSlate, x - w / 2, y, z + d / 2 - 0.12, x + w / 2, y + h, z + d / 2, { surface: 'metal' });
  b.box(noCast(P.canopyMetal), x, y + h + 0.08, z, w + 0.5, 0.16, d + 0.4, { collide: false });
  for (const sx of [-w / 2 + 0.1, w / 2 - 0.1]) {
    slab(b, P.galv, x + sx - 0.06, y, z - d / 2 + 0.1, x + sx + 0.06, y + h, z - d / 2 + 0.22, { surface: 'metal' });
  }
  bench(b, P, x, y, z + 0.28, Math.PI); // its back to the wall
  signFace(b, M, signKey, x, y + h + 0.28, z - d / 2 - 0.18, 1.5, 0.46, 0);
}

export function buildRoad(b, M, P, flora) {
  // 1. Lower Peak Road Asphalt (y = 0, z = 61..72, x = -102..+62) + Markings
  b.box(noCast(P.asphalt), -20, -0.01, 66.5, 164, 0.04, 11.0, { collide: false });
  for (let x = -94; x <= 54; x += 6.5) {
    b.box(noCast(P.roadLine), x, 0.015, 66.5, 2.8, 0.01, 0.14, { collide: false });
  }
  b.box(noCast(P.roadYellow), -20, 0.022, 61.3, 160, 0.01, 0.12, { collide: false });
  // kerb stones along both carriageways (drawn only, 7 cm upstand)
  for (const [kx, ky, kz] of [[-20, 0, 60.9], [-20, 0, 72.1], [20, 8, 34.9], [20, 8, 47.6]]) b.box(noCast(P.kerb), kx, ky + 0.035, kz, 162, 0.07, 0.2, { collide: false });
  // granite sett channels between each kerb and its carriageway (drawn only, 5 mm proud of the asphalt, as
  // the painted lines are); only the yellow kerb lines are lifted, to stay on top of the channel
  const channel = settPaving(P.setts, 'setts-channel', CHANNEL_WEAR);
  for (const [cx, cy, cz] of [[-20, 0, 61.225], [-20, 0, 71.775], [20, 8, 35.225], [20, 8, 47.275]]) {
    b.box(noCast(channel), cx, cy + 0.009, cz, 164, 0.012, 0.45, { collide: false });
  }
  b.box(noCast(P.roadYellow), -20, 0.022, 71.7, 160, 0.01, 0.12, { collide: false });
  slab(b, P.paveBand, -102, 0, 72.1, 62, 0.16, 72.6, { surface: 'stone' });

  // 2. Hairpin Markings & Convex Mirror (y = 4)
  b.box(noCast(P.roadYellow), -90, 4.015, 36.4, 24, 0.01, 0.14, { collide: false });
  b.add(P.galv, place(cylGeo(0.05, 0.06, 2.8, 8), -101.8, 4 + 1.4, 43.0));
  b.add(P.tramRed, place(cylGeo(0.42, 0.42, 0.10, 12), -101.5, 4 + 2.65, 43.0, 0, 0, Math.PI / 2));
  b.add(P.brass, place(cylGeo(0.36, 0.36, 0.12, 12), -101.48, 4 + 2.65, 43.0, 0, 0, Math.PI / 2));

  // 3. Upper Peak Road & Bus Bay Asphalt (y = 8, z = 35..47.5, x = -62..+102) + Zebra Crossing
  b.box(noCast(P.asphalt), 20, 8 - 0.01, 41.25, 164, 0.04, 12.5, { collide: false });
  for (let x = -56; x <= 96; x += 6.5) {
    if (Math.abs(x) < 6.5) continue;
    b.box(noCast(P.roadLine), x, 8.015, 41.25, 2.8, 0.01, 0.14, { collide: false });
  }
  b.box(noCast(P.roadYellow), 20, 8.022, 35.4, 160, 0.01, 0.12, { collide: false });
  b.box(noCast(P.roadYellow), 20, 8.022, 47.1, 160, 0.01, 0.12, { collide: false });
  for (let zx = -4.5; zx <= 4.5; zx += 1.5) {
    b.box(noCast(P.roadLine), zx, 8.016, 41.25, 0.68, 0.01, 9.6, { collide: false });
  }

  // 4. Double-Deck Bus, HK Minibus, Bus Shelters, Taxis & Parked Cars
  doubleDeckBus(b, P, 64.0, 8.0, 41.5, Math.PI);
  minibus(b, P, 42.0, 8.0, 37.0);
  busShelter(b, M, P, 64.0, 8.0, 48.2, 'bus');
  busShelter(b, M, P, 42.0, 8.0, 48.2, 'bus');

  hkTaxi(b, P, -18.0, 8.0, 44.6, 0, true);
  hkTaxi(b, P, -28.0, 8.0, 44.6, 0, true);
  busShelter(b, M, P, -20.5, 8.0, 48.2, 'taxi');
  hkTaxi(b, P, 12.0, 8.0, 36.8, Math.PI - 0.05, false, [0.12, 0.20, 0.34]);

  buildCar(b, M, -18.0, 69.2, 0.04, [0.64, 0.14, 0.12], { y: 0, lite: true });
  b.collider(-20.3, 0, 68.1, -15.7, 1.46, 70.3, { surface: 'metal' });
  buildCar(b, M, 26.0, 63.6, Math.PI - 0.04, [0.18, 0.25, 0.36], { y: 0, lite: true });
  b.collider(23.7, 0, 62.5, 28.3, 1.46, 64.7, { surface: 'metal' });
  // Central Lower Peak Road landscaped divider island (breaks E-W spawn sightline along y=0 road)
  dividerIsland(b, P);
  b.box(noCast(P.soil), 0, 2.13, 66.8, 8.6, 0.06, 3.6, { collide: false });
  if (flora) {
    flora.add('broad', -2.2, 2.15, 66.8, 0.72, 7);
    flora.add('broad', 2.2, 2.15, 66.8, 0.72, 13);
    flora.add('shrub', 0, 2.15, 66.8, 0.90, 3);
    if (!['tablet', 'low'].includes(globalThis.__game?.qualityLevel)) for (const [sx, sz, s] of [[-3.6, 65.6, 0.7], [3.7, 67.9, 0.75], [-0.9, 67.9, 0.6], [1.2, 65.5, 0.65]]) flora.add('shrub', sx, 2.15, sz, s, sx * 7);
  }

  // 5. Peak Garden Pavilion, stone garden gateway wall & planters (y = 8)
  pavilion(b, P, -68.0, 26.5, 8.0);
  // Staggered stone garden wall along x = -56 separating Peak Garden from Upper Peak Road (open gate z = 25..30)
  slab(b, P.retain, -56.6, 8.0, 18.2, -55.4, 10.6, 25.0, { surface: 'stone' });
  slab(b, P.retain, -56.6, 8.0, 30.0, -55.4, 10.6, 34.5, { surface: 'stone' });
  b.box(noCast(P.paveBand), -56.0, 10.68, 21.6, 1.36, 0.16, 7.0, { collide: false });
  b.box(noCast(P.paveBand), -56.0, 10.68, 32.25, 1.36, 0.16, 4.7, { collide: false });
  slab(b, P.paveBand, -98.5, 8.0, 21.0, -92.5, 8.68, 22.4, { surface: 'stone' });
  slab(b, P.paveBand, -98.5, 8.0, 31.0, -92.5, 8.68, 32.4, { surface: 'stone' });
  bench(b, P, -95.5, 8.0, 24.0, 0);
  bench(b, P, -58.0, 8.0, 22.0, Math.PI / 2);

  // 6. Dark-green HK roadside guardrails along Upper Road & retaining edge
  greenGuardrail(b, P, 'x', 49.3, -23.5, 75.0, 8.0);
  greenGuardrail(b, P, 'x', 49.3, 81.0, 102.0, 8.0);
  greenGuardrail(b, P, 'x', 34.8, -56.0, -25.0, 8.0);
  greenGuardrail(b, P, 'x', 34.8, -19.0, -7.2, 8.0);
  greenGuardrail(b, P, 'x', 34.8, 7.2, 19.0, 8.0);
  greenGuardrail(b, P, 'x', 34.8, 25.0, 77.0, 8.0);

  // 7. Street lamps & roadside trees & HK road signs
  for (const lx of [-52, -32, -8, 18, 48, 74, 96]) {
    streetLamp(b, P, lx, 48.9, 0, -1, 7.2, 8.0);
  }
  for (const lx of [-80, -40, 0, 40]) {
    streetLamp(b, P, lx, 73.2, 0, -1, 7.2, 0.0);
  }
  for (const [tx, tz, s] of [
    [-100, 19.5, 0.92], [-76, 19.5, 0.88], [-60, 19.5, 0.92], [-100, 34, 0.9],
  ]) {
    flora.add('broad', tx, 8.0, tz, s, Math.abs(tx + tz));
    b.collider(tx - 0.32, 8.0, tz - 0.32, tx + 0.32, 10.8, tz + 0.32, { surface: 'wood' });
  }
  for (const [sx, sz] of [[-95.5, 21.7], [-95.5, 31.7]]) {
    flora.add('shrub', sx, 8.65, sz, 0.85, Math.abs(sx));
  }

  streetSignPost(b, M, P, 'peak_rd', -44.0, 0, 60.4, 0);
  streetSignPost(b, M, P, 'peak_rd', -59.5, 8.0, 34.4, 0);
  streetSignPost(b, M, P, 'findlay', -10.5, 8.0, 34.4, 0);
  streetSignPost(b, M, P, 'garden', -74.0, 8.0, 34.0, Math.PI / 2);
}
