// Ship-to-shore container cranes over the moored ships, just beyond the ends of the play area (visual only: they
// stand outside the boundary, so they carry no colliders). What makes a container terminal read as one from far
// off: the A-frame and the boom against the sky, the portal over the quay, stays, a machinery house, a trolley
// with its spreader over the deck cargo. Every piece is painted or steel, so it joins the port's existing batches.
import { beamGeo, rodGeo, cylGeo, place } from './geo.js';
import { STS } from './config_port_geo.js';

// crane: { x (centre along the quay), s (+1 north quay, water at +z; -1 south), halfGauge, spreaderY }.
export function stsCrane(b, M, crane) {
  const { x, s, halfGauge: hg, spreaderY } = crane;
  const o = { collide: false }, C = STS, paint = M.paint(...C.colour), white = M.paint(0.86, 0.87, 0.85);
  const zw = s * C.railWater, zl = s * C.railLand, legTop = C.boomY - C.boomH / 2;
  for (const dx of [-hg, hg]) {
    for (const z of [zw, zl]) {
      b.box(paint, x + dx, legTop / 2, z, C.leg, legTop, C.leg, o);
      b.box(M.steel, x + dx, 0.75, z, C.leg + 0.4, 1.1, 6, o); // bogie frame on the rail
      for (const e of [-2, -0.7, 0.7, 2]) b.add(M.steel, place(wheel(), x + dx, 0.42, z + e));
    }
    b.box(paint, x + dx, C.portalY, (zw + zl) / 2, C.leg * 0.9, 1.6, Math.abs(zw - zl), o); // sill girder over the lane
    b.add(paint, beamGeo(x + dx, 1.4, zl, x + dx, C.portalY - 0.8, (zw + zl) / 2, 0.5, 0.5));
  }
  for (const z of [zw, zl]) {
    b.box(paint, x, C.portalY + 0.4, z, 2 * hg, 2.4, C.leg * 0.9, o); // portal beam over the rail
    b.box(paint, x, legTop - 1, z, 2 * hg, 2, C.leg * 0.9, o); // head beam under the boom
    for (const d of [-1, 1]) b.add(paint, beamGeo(x, C.portalY + 1.6, z, x + d * hg, legTop - 2, z, 0.45, 0.45));
  }
  boom(b, M, x, s, paint, white, zw, zl);
  aFrame(b, M, x, s, paint, zw, zl);
  trolley(b, M, x, s, white, spreaderY);
  legStairs(b, M, x - hg, zw);
  const reel = cylGeo(1.15, 1.15, 0.5, 18); reel.rotateZ(Math.PI / 2);
  b.add(M.steel, place(reel, x + hg + C.leg / 2 + 0.24, 2.6, zl + s * 1.2)); // power cable reel
}

function wheel() { const g = cylGeo(0.42, 0.42, 0.5, 10); g.rotateZ(Math.PI / 2); return g; }

function boom(b, M, x, s, paint, white, zw, zl) {
  const C = STS, o = { collide: false }, z0 = zl - s * C.backReach, z1 = zw + s * C.outReach;
  const len = Math.abs(z1 - z0), zc = (z0 + z1) / 2;
  for (const dx of [-C.boomGap, C.boomGap]) {
    b.box(paint, x + dx, C.boomY, zc, 1.1, C.boomH, len, o);
    const sx = Math.sign(dx), top = C.boomY + C.boomH / 2;
    b.box(M.tread, x + dx + sx * 0.95, top - 0.03, zc, 0.8, 0.06, len, o); // walkway
    b.box(M.rail, x + dx + sx * 1.3, top + 0.9, zc, 0.05, 0.05, len, o); // handrail
    for (let z = Math.min(z0, z1) + 1; z < Math.max(z0, z1); z += 3) {
      b.box(M.rail, x + dx + sx * 1.3, top + 0.45, z, 0.05, 0.9, 0.05, o);
    }
  }
  for (let z = Math.min(z0, z1) + 2; z < Math.max(z0, z1); z += 6) {
    b.box(paint, x, C.boomY - C.boomH / 2 + 0.25, z, 2 * C.boomGap, 0.4, 0.4, o); // cross ties
  }
  // machinery house on the back reach, the hinge where the boom folds up over the ship
  const zh = zl - s * (C.backReach - C.house[2] / 2 - 1);
  b.box(white, x, C.boomY + C.boomH / 2 + C.house[1] / 2, zh, ...C.house, o);
  for (let i = -2; i <= 2; i++) b.box(M.steel, x + C.house[0] / 2 + 0.03, C.boomY + C.boomH / 2 + 2, zh + i * 1.6, 0.06, 1.1, 0.9, o);
  b.add(M.steel, place(cylGeo(0.7, 0.7, 2.4 * C.boomGap, 12), x, C.boomY, zw + s * 1.5, 0, 0, Math.PI / 2));
  for (const z of [zw + s * 8, zw + s * 32]) for (const dx of [-C.boomGap, C.boomGap]) {
    b.box(M.steel, x + dx, C.boomY - C.boomH / 2 - 0.15, z, 0.6, 0.3, 0.6, o);
    b.box(M.lampOff, x + dx, C.boomY - C.boomH / 2 - 0.32, z, 0.45, 0.04, 0.45, o);
  }
}

// A-frame above the waterside legs, with forestays to the boom tip and backstays to the back reach.
function aFrame(b, M, x, s, paint, zw, zl) {
  const C = STS, top = C.boomY + C.boomH / 2, za = zw - s * 2;
  for (const dx of [-C.boomGap, C.boomGap]) {
    const ax = x + dx * 0.8;
    b.add(paint, beamGeo(x + dx, top, zw + s * 1, ax, C.apexY, za, 0.9, 0.9));
    b.add(paint, beamGeo(x + dx, top, zl, ax, C.apexY, za, 0.9, 0.9));
    b.add(paint, beamGeo(x + dx, top + 4, (zw + zl) / 2 + s * 2, ax, C.apexY - 6, za - s * 1.5, 0.4, 0.4));
    for (const f of C.stays) b.add(M.steel, rodGeo(ax, C.apexY - 0.5, za, x + dx, top, zw + s * C.outReach * f, 0.07, 6));
    b.add(M.steel, rodGeo(ax, C.apexY - 0.5, za, x + dx, top, zl - s * (C.backReach - 2), 0.08, 6));
  }
  b.box(paint, x, C.apexY + 0.6, za, 2 * C.boomGap * 0.8 + 1, 1.4, 1.4, { collide: false });
  b.box(M.steel, x, C.apexY + 2.6, za, 0.12, 2.6, 0.12, { collide: false }); // aviation light mast
}

function trolley(b, M, x, s, white, spreaderY) {
  const C = STS, o = { collide: false }, zt = s * (C.railWater + C.trolleyOut), yb = C.boomY - C.boomH / 2;
  const yel = M.paint(0.78, 0.55, 0.08);
  b.box(white, x, yb - 0.8, zt, 2 * C.boomGap + 1.2, 1.6, 6, o);
  b.box(white, x - C.boomGap + 0.8, yb - 3.2, zt - s * 1.5, 2.4, 2.6, 2.6, o); // operator cab
  b.box(M.paint(0.05, 0.07, 0.09), x - C.boomGap + 0.8, yb - 3.4, zt - s * 0.18, 2.1, 1.6, 0.06, o);
  for (const dx of [-1.6, 1.6]) for (const dz of [-0.5, 0.5]) {
    b.add(M.steel, rodGeo(x + dx * 0.6, yb - 1.5, zt + dz, x + dx * 0.9, spreaderY + 0.6, zt + dz, 0.035, 5));
  }
  b.box(yel, x, spreaderY + 0.45, zt, 3.2, 0.7, 1.4, o); // headblock
  b.box(yel, x, spreaderY, zt, 12.2, 0.4, 2.5, o); // spreader
}

// zig-zag stair tower up one landside leg: landings and flights
function legStairs(b, M, lx, z0) {
  const o = { collide: false }, C = STS, side = lx - C.leg / 2 - 0.7;
  for (let y = 4, k = 0; y < C.boomY - 2; y += 4, k++) {
    b.box(M.tread, side, y, z0, 1.4, 0.08, 2.4, o);
    b.box(M.rail, side - 0.68, y + 0.55, z0, 0.04, 1.1, 2.4, o);
    const d = k % 2 ? 1 : -1;
    b.add(M.steel, beamGeo(side, y - 3.9, z0 - d * 1.1, side, y - 0.1, z0 + d * 1.1, 0.9, 0.08));
  }
}
