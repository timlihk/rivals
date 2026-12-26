// The cable car station of Headland Park: the mapped OSM station footprint built as a real terminal hall
// with exterior pilasters & architectural fascia, steel-truss entrance portico, clerestory glass panes
// (breakable), an open north portal where the gondola cables enter cleanly, boarding platform with safety
// markings and spoked bull wheels, glass-fronted ticket booth, turnstiles, and an airy open-archway Red
// spawn bay looking straight into the bright concourse (never staring at a blank concrete wall).
// Map data (c) OpenStreetMap contributors (ODbL).
import { cylGeo, planeGeo, rodGeo, place } from './geo.js';
import { guardrail } from './hk_props.js';
import { oceanparkGround, OP_BF, pairs } from './oceanpark_ground.js';
import { opBuildings } from './oceanpark_appear.js';
import { lift } from './oceanpark_look.js';
import { signFace } from './oceanpark_signs.js';
import { OP_NAV, OP_SPAWN, OP_STATION as S, OP_STEEL } from './oceanpark_config.js';
import { parkLeanBuild } from './oceanpark_tier.js';
import { OP_G } from '../assets/maps/hk_oceanpark/oceanpark_data.js';
import { extent } from './hk_data.js';
import { registryOf } from './destruct_registry.js';
import { parkDetail } from './oceanpark_detail.js';
import { stationDetail } from './oceanpark_ride_detail.js';
import { stationFront } from './oceanpark_station_front.js';
import { furnishHall } from './oceanpark_station_hall.js';

let hall = null;
export function stationHall() {
  if (hall) return hall;
  const g = oceanparkGround(), bld = opBuildings().find((q) => q.flags & OP_BF.station), e = extent(bld.pts);
  hall = { x0: e.x0, x1: e.x1, z0: e.z0, z1: e.z1, h: bld.h, y: g.yAt((e.x0 + e.x1) / 2, (e.z0 + e.z1) / 2) };
  return hall;
}

// The bull wheels: midpoint of each mapped cable loop's two southernmost points inside the hall.
export function wheelCentres() {
  return OP_G.map((l) => {
    const p = pairs(l, 1).sort((a, b) => b[1] - a[1]).slice(0, 2);
    return { x: (p[0][0] + p[1][0]) / 2, z: (p[0][1] + p[1][1]) / 2 };
  });
}

// Adds the cable car station terminal to WorldBuilder b.
export function buildStation(b, M, P) {
  const H = stationHall(), t = S.wallT, y = H.y, top = y + H.h;
  const seg = (axis, at, mat, u0, u1, y0, y1, o, th = t) => {
    if (u1 - u0 < 0.05 || y1 - y0 < 0.05) return;
    if (axis === 'x') b.box(mat, (u0 + u1) / 2, (y0 + y1) / 2, at, u1 - u0, y1 - y0, th, o);
    else b.box(mat, at, (y0 + y1) / 2, (u0 + u1) / 2, th, y1 - y0, u1 - u0, o);
  };
  // Wall run with door openings + breakable clerestory glass band + optional mid-height portal (north cableway)
  const run = (axis, at, a0, a1, doors = [], portal = null) => {
    const cuts = [a0, ...doors.flatMap((d) => [d[0], d[1]]), a1];
    for (let k = 0; k + 1 < cuts.length; k += 2) {
      if (portal && cuts[k] < portal[1] && cuts[k + 1] > portal[0]) {
        const p0 = Math.max(cuts[k], portal[0]), p1 = Math.min(cuts[k + 1], portal[1]);
        if (p0 > cuts[k]) seg(axis, at, P.hall, cuts[k], p0, y - 0.6, y + S.glassY0, { surface: 'concrete' });
        seg(axis, at, P.hall, p0, p1, y - 0.6, y + portal[2], { surface: 'concrete' });
        seg(axis, at, P.hall, p0, p1, y + portal[3], y + S.glassY0, { surface: 'concrete' });
        if (p1 < cuts[k + 1]) seg(axis, at, P.hall, p1, cuts[k + 1], y - 0.6, y + S.glassY0, { surface: 'concrete' });
      } else {
        seg(axis, at, P.hall, cuts[k], cuts[k + 1], y - 0.6, y + S.glassY0, { surface: 'concrete' });
      }
    }
    for (const [d0, d1, dh] of doors) seg(axis, at, P.hall, d0, d1, y + dh, y + S.glassY0, { surface: 'concrete' });
    seg(axis, at, P.hall, a0, a1, y + S.glassY1, top, { surface: 'concrete' });
    // Architectural fascia band below the clerestory
    seg(axis, at, P.hallTrim, a0, a1, y + S.glassY0 - 0.35, y + S.glassY0 + 0.06, { collide: false }, t + 0.16);
    const n = Math.max(1, Math.round((a1 - a0) / S.paneW)), pw = (a1 - a0) / n;
    for (let k = 0; k < n; k++) {
      const u = a0 + (k + 0.5) * pw;
      seg(axis, at, P.glass, u - pw / 2 + 0.06, u + pw / 2 - 0.06, y + S.glassY0 + 0.05, y + S.glassY1 - 0.05, { collide: false }, 0.06);
      seg(axis, at, P.galv, u - pw / 2 - 0.05, u - pw / 2 + 0.05, y + S.glassY0, y + S.glassY1, { collide: false }, t + 0.08);
    }
  };
  run('z', H.x0 + t / 2, H.z0, H.z1, [S.westDoor]);
  run('z', H.x1 - t / 2, H.z0, H.z1);
  run('x', H.z0 + t / 2, H.x0 + t, H.x1 - t, [], S.northPortal);
  run('x', H.z1 - t / 2, H.x0 + t, H.x1 - t, [S.southDoor]);

  const W = H.x1 - H.x0, D = H.z1 - H.z0, cx = (H.x0 + H.x1) / 2, cz = (H.z0 + H.z1) / 2;
  // Exterior structural pilasters along west & south facades
  for (let z = H.z0 + 4; z < H.z1 - 2; z += 7.5) {
    if (z > S.westDoor[0] - 0.8 && z < S.westDoor[1] + 0.8) continue;
    b.box(P.kerb, H.x0 - 0.16, y + H.h / 2, z, 0.36, H.h, 0.55, { collide: false });
  }
  // Steel-truss entrance portico above the main west doorway
  const wdMid = (S.westDoor[0] + S.westDoor[1]) / 2, wdW = S.westDoor[1] - S.westDoor[0];
  b.box(P.hallTrim, H.x0 - 1.4, y + S.westDoor[2] + 0.25, wdMid, 2.8, 0.38, wdW + 2.4, { collide: false });
  for (const dz of [-wdW / 2 - 0.6, wdW / 2 + 0.6]) {
    b.box(P.galv, H.x0 - 2.5, y + (S.westDoor[2] + 0.1) / 2, wdMid + dz, 0.24, S.westDoor[2] + 0.1, 0.24, { surface: 'metal' });
  }
  // Roof with overhanging eaves, raised daylight lantern, internal steel trusses & overhead lamp strips
  b.box(P.hallRoof, cx, top + S.roofT / 2, cz, W + 2 * S.roofOver, S.roofT, D + 2 * S.roofOver, { collide: false, c: 0.05 });
  b.box(P.hallTrim, cx, top + 0.1, cz, W + 2 * S.roofOver + 0.12, 0.45, D + 2 * S.roofOver + 0.12, { collide: false });
  b.box(P.hallRoof, cx, top + S.roofT + S.lantern[2] / 2, cz, W * S.lantern[0], S.lantern[2], D * S.lantern[1], { collide: false, c: 0.05 });
  b.collider(H.x0, top, H.z0, H.x1, OP_NAV.maxH, H.z1, { surface: 'metal' });
  const reg = registryOf(b);
  for (let k = 0; k < 5; k++) {
    const rz = H.z0 + D * (k + 0.5) / 5;
    b.box(P.galv, cx, top - 0.35, rz, W - 2 * t, 0.52, 0.32, { collide: false });
    const draw = () => b.box(P.lamp, cx, top - 0.66, rz, W * 0.55, 0.08, 0.24, { collide: false });
    if (reg) reg.decor('lampFit', reg.capture(draw)); else draw();
  }
  b.add(P.slab, place(planeGeo(W - 2 * t, D - 2 * t, cx, cz), cx, y + S.floorLift, cz));
  for (const [x, z] of S.columns) b.box(P.hall, x, y + H.h / 2, z, S.column, H.h, S.column, { surface: 'concrete', c: 0.03 });

  // Red spawn concourse bay (south-east of hall): solid mezzanine block overhead & north partition,
  // with a WIDE OPEN ARCHWAY on the west side (z = -5.2..+5.2) so Red spawns look straight out into
  // the bright station concourse and west entrance instead of staring at a blank concrete wall!
  const R = OP_SPAWN.B, sx = S.spineX, x0 = sx - t / 2, z0 = S.coreZ0 - t / 2;
  b.box(P.hall, (x0 + R.x1) / 2, (y + S.coreH + top) / 2, (z0 + R.z1) / 2, R.x1 - x0, top - y - S.coreH, R.z1 - z0, { surface: 'concrete' });
  b.box(P.hall, (sx + t / 2 + R.x1) / 2, y + S.coreH / 2, S.coreZ0, R.x1 - sx - t / 2, S.coreH, t, { surface: 'concrete' });
  // Flank piers framing the wide archway at x = sx (leaving -5.2..+5.2 completely open!)
  b.box(P.hall, sx, y + S.coreH / 2, (R.doorZ0 + R.doorZ1) / 2, t, S.coreH, R.doorZ1 - R.doorZ0, { surface: 'concrete' });
  b.box(P.hall, sx, y + S.coreH / 2, (R.doorZ2 + R.doorZ3) / 2, t, S.coreH, R.doorZ3 - R.doorZ2, { surface: 'concrete' });
  b.box(P.hallTrim, sx - 0.05, y + S.coreH - 0.22, 0, t + 0.14, 0.36, R.doorZ2 - R.doorZ1 + 0.4, { collide: false });
  for (const z of [-3, 3]) b.box(P.galv, R.x1 - 0.45, y + 1, z, 0.8, 2, 2.4, { surface: 'metal', c: 0.02 });

  // Glass-fronted ticket / operator booth on the south side of the concourse (axis-aligned breakable glass!)
  const tx = 83.2, tz = 5.4;
  b.box(P.hallTrim, tx, y + 0.55, tz, 4.4, 1.1, 2.4, { surface: 'concrete' });
  b.box(P.kerb, tx, y + 1.14, tz, 4.6, 0.08, 2.6, { collide: false });
  b.box(P.hallTrim, tx, y + 2.75, tz, 4.5, 0.42, 2.5, { surface: 'metal' });
  for (const dx of [-2.1, 2.1]) b.box(P.galv, tx + dx, y + 1.85, tz, 0.14, 1.5, 2.3, { surface: 'metal' });
  b.box(P.glass, tx, y + 1.85, tz - 1.12, 3.9, 1.35, 0.06, { collide: false }); // breakable ticket glass pane
  b.box(P.glass, tx, y + 1.85, tz + 1.12, 3.9, 1.35, 0.06, { collide: false });
  b.box(P.dark, tx, y + 2.75, tz - 1.28, 2.66, 0.58, 0.044, { collide: false, c: 0 });
  signFace(b, M, 'tickets', tx, y + 2.75, tz - 1.28, 2.6, 0.52, 0);

  // Ticket turnstile gates across the concourse: the chamfered top is built on desktop-class devices only
  for (const z of S.turnstiles[1]) {
    b.box(P.galv, S.turnstiles[0], y + 0.55, z, 0.52, 1.1, 1.4, { surface: 'metal', c: OP_STEEL.turnstileChamfer });
    b.box(P.hallTrim, S.turnstiles[0], y + 1.12, z, 0.56, 0.08, 1.44, { collide: false, c: parkLeanBuild() ? 0 : OP_STEEL.turnstileTop });
  }

  // Gondola boarding bay: raised safety markings, fenced machinery zones, spoked bull wheels & overhead guide rail
  const L = lift(b, y), [bz0, bz1] = S.bayZ;
  for (const w of wheelCentres()) {
    const wx0 = w.x - S.wheelR - S.fence, wx1 = w.x + S.wheelR + S.fence;
    guardrail(L, P, 'z', wx0, bz0, bz1, { h: S.fenceH });
    guardrail(L, P, 'z', wx1, bz0, bz1, { h: S.fenceH });
    guardrail(L, P, 'x', bz0, wx0, wx1, { h: S.fenceH });
    guardrail(L, P, 'x', bz1, wx0, wx1, { h: S.fenceH });
    // Spoked bull wheel rim + central gearbox hub + 6 radial spokes + overhead steel guide beam
    b.add(P.steel, place(cylGeo(S.wheelR, S.wheelR, 0.24, 24), w.x, y + S.cableY + 0.14, w.z));
    b.add(P.hallTrim, place(cylGeo(0.55, 0.65, 0.9, 12), w.x, y + S.cableY - 0.15, w.z));
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2;
      b.add(P.galv, rodGeo(w.x, y + S.cableY + 0.14, w.z, w.x + Math.cos(a) * S.wheelR, y + S.cableY + 0.14, w.z + Math.sin(a) * S.wheelR, 0.08, 5));
    }
    b.box(P.galv, w.x, y + S.cableY / 2, w.z, 0.62, S.cableY, 0.62, { surface: 'metal' });
    b.box(P.steel, w.x, y + S.cableY + 0.55, (H.z0 + w.z) / 2, 0.45, 0.36, w.z - H.z0 + 1.0, { collide: false });
    b.box(P.galv, w.x, y + S.cableY + 0.35, w.z, 0.36, 0.46, 0.36, { collide: false });
    const hTop = top, hBot = y + S.cableY + 0.55;
    for (const hz of [w.z, (H.z0 + w.z) / 2, H.z0 + 1.5]) {
      b.box(P.galv, w.x, (hBot + hTop) / 2, hz, 0.18, hTop - hBot, 0.18, { collide: false });
    }
  }
  // Yellow platform edge tactile safety strip + dark boarding zone band
  b.box(P.yellow, cx, y + 0.035, S.platformZ, W - 2 * t, 0.03, 0.36, { collide: false });
  b.box(P.dark, cx, y + 0.032, S.platformZ - 0.45, W - 2 * t, 0.025, 0.45, { collide: false });
  // Bold bilingual station signage over the west entrance portico
  b.box(P.dark, H.x0 - 2.84, y + S.westDoor[2] + 0.95, wdMid, 0.044, 1.92, 4.48, { collide: false, c: 0 });
  signFace(b, M, 'cable', H.x0 - 2.84, y + S.westDoor[2] + 0.95, wdMid, 4.4, 1.85, Math.PI / 2);
  furnishHall(b, M, P, H, S);
  stationDetail(parkDetail(b), M, P, H, S, wheelCentres());
  stationFront(parkDetail(b), P, H, S);
  return H;
}
