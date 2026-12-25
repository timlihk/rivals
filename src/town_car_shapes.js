// Old Town's parked vehicles as shapes: a small five-door hatchback and a three-wheel utility truck. The bodies
// are lofted by the method of Central's cars (src/hk_car_body.js: one continuous surface of rounded sections,
// glass, lamps and shut lines as cells of the same grid) from Town's own section sets; the kit bolted on here
// is Town's own (steel wheels with hub caps, mirrors, handles, wipers, seats, the truck's bed and load).
// Invented shapes: no make, no badge, no plate. Local frame: x forward, y up, z across.
import * as THREE from 'three';
import { boxGeo, cylGeo, rodGeo } from './geo.js';
import { SALOON, shape, loftBody } from './hk_car_body.js';
import { makeSoup } from './hk_car_soup.js';

const scaled = (pts, k) => pts.map(([x, v]) => [x * k, v]);
const HK = 1.95 / 2.19;
export const HATCH = {
  ...SALOON, L: 3.9, W: 0.82, axF: 1.28, axR: -1.22, tyreR: 0.29, rimR: 0.19, archR: 0.335,
  capF: [0.36, 2.6, 0.16, 2.1, 0.55, 0.88, 0.46], capR: [0.34, 2.5, 0.15, 2.1, 0.8, 0.82, 0.5],
  bot: scaled(SALOON.bot, HK), crown: scaled(SALOON.crown, HK), wide: scaled(SALOON.wide, HK),
  belt: [[-1.95, 0.93], [-1.4, 0.94], [-0.8, 0.93], [0, 0.915], [0.85, 0.89], [1.4, 0.84], [1.95, 0.775]],
  sweep: [[-1.95, 0], [-1.91, -0.01], [-1.86, -0.05], [-1.22, -0.07], [-0.5, 0], [0.12, 0.16], [0.85, 0.16], [1.35, 0.03], [1.95, 0]],
  roofY: 1.455, roofX: -0.5, roofSag: 0.02, header: 0.12, XA: 0.85, XF: 0.12, XR: -1.22, XD: -1.86,
  xB: -0.2, XC: -1.2, gaps: [0.8, -0.2, -1.1], bonnetEdge: 0.15, tailBar: false, tailIn: 0.72, tailOut: 0.97,
  tailRows: [0.24, 0.4, 0.56, 0.8],
};
// The truck's cab: a short upright box with a rounded nose, no arches of its own (one wheel sits under it).
export const CAB = {
  ...SALOON, L: 1.5, W: 0.62, axF: 0, axR: 0, tyreR: 0, rimR: 0, archR: 0.001,
  capF: [0.22, 2.4, 0.14, 2.0, 0.6, 0.9, 0.5], capR: [0.08, 4, 0.04, 3, 0.92, 0.92, 0.56],
  bot: [[-0.75, 0.34], [0, 0.32], [0.75, 0.37]], belt: [[-0.75, 0.92], [0, 0.92], [0.4, 0.9], [0.75, 0.84]],
  crown: [[-0.75, 0.02], [0, 0.03], [0.75, 0.03]], wide: [[-0.75, 1], [0, 1], [0.4, 0.97], [0.75, 0.86]],
  sweep: [[-0.75, 0], [-0.66, -0.02], [-0.5, -0.02], [-0.15, 0], [0.2, 0.1], [0.5, 0.1], [0.65, 0.02], [0.75, 0]],
  roofY: 1.47, roofX: -0.15, roofSag: 0.02, header: 0.08, XA: 0.5, XF: 0.2, XR: -0.5, XD: -0.66,
  shelf: 0.06, beltIn: 0.95, tumble: 0.25, rc: 0.05, bow: 0.008, dloF: 0.12, xB: -0.47, XC: -0.45,
  gaps: [0.42, -0.44], bonnetEdge: 0.1, lampIn: 0.5, lampOut: 0.93, tailIn: 0.6, tailOut: 0.6, tailBar: false,
  noseRows: [0.3, 0.52, 0.58, 0.8], tailRows: [0.3, 0.46, 0.54, 0.64],
};
const TRUCK = { cabX: 1.05, bed: [-1.85, 0.27], bedW: 0.68, floor: 0.54, side: 0.36, axR: -1.02, R: 0.245 };

const lathe = (pts, seg) => new THREE.LatheGeometry(pts.map(([r, a]) => new THREE.Vector2(r, a)), seg).rotateX(Math.PI / 2);
const mid = (a, b, t = 0.5) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

// A steel wheel: tyre with a bulging sidewall, a painted rim with a pressed centre and a bright hub cap.
function wheel(soup, x, z, s, R, r) {
  const put = (name, g) => soup.geo(name, g.rotateY(s > 0 ? 0 : Math.PI).translate(x, R, z));
  put('tyre', lathe([[r + 0.004, -0.07], [R - 0.02, -0.075], [R, -0.05], [R, 0.05], [R - 0.016, 0.082], [R - 0.05, 0.094], [r + 0.012, 0.086], [r + 0.004, 0.07]], 14));
  put('rimFar', lathe([[r + 0.004, 0.07], [r - 0.008, 0.076], [r - 0.02, 0.05], [r * 0.62, 0.036], [r * 0.52, 0.058]], 14));
  put('alloy', lathe([[r * 0.52, 0.058], [r * 0.44, 0.078], [r * 0.2, 0.088], [0.001, 0.09]], 12));
  put('dark', cylGeo(r, r, 0.01, 10).rotateX(Math.PI / 2).translate(0, 0, -0.06));
}

function hatchKit(soup, sh) {
  const S = sh.S, half = sh.half, R = (x, e) => sh.rows(x, e), bx = (name, x, y, z, w, h, d, c = 0) => soup.geo(name, boxGeo(w, h, d, c).translate(x, y, z));
  const yb = R(0).l1[1], wb = R(0).belt[2], yl = R(0).belt[1];
  bx('dark', 0, yb + 0.02, 0, S.L - 0.5, 0.05, 1.3);
  for (const ax of [S.axF, S.axR]) {
    const w = R(ax).l4[2];
    bx('dark', ax, S.tyreR + 0.12, 0, S.archR * 2 + 0.04, 0.5, 2 * w - 0.5);
    for (const s of [-1, 1]) wheel(soup, ax, s * (w - 0.115), s, S.tyreR, S.rimR);
  }
  const tip = R(half - 0.002), end = R(-half + 0.002), zw = S.W * (S.lampIn - 0.05);
  bx('dark', half - 0.33, (tip.l2[1] + tip.belt[1]) / 2, 0, 0.5, tip.belt[1] - tip.l2[1] - 0.02, 2 * zw + 0.16);
  for (let i = 1; i < 4; i++) bx('trim', half - 0.016, tip.l5[1] + (tip.cr[1] - tip.l5[1]) * i / 4, 0, 0.02, 0.009, 2 * zw);
  bx('dark', -half + 0.3, (end.l3[1] + end.belt[1]) / 2, 0, 0.4, end.belt[1] - end.l3[1] - 0.03, 1.1);
  soup.geo('iron', cylGeo(0.022, 0.022, 0.14, 8).rotateZ(Math.PI / 2).translate(-half + 0.05, end.l1[1] + 0.01, -0.46));
  // tail: a wrapped bumper with a blank plate recess, the tailgate's handle and wiper, a high brake strip,
  // reflectors in the bumper, the lamp clusters divided into amber, red and clear
  const ty = end.l4[1], bz = R(-half + 0.1).l4[2];
  soup.geo('plastic', boxGeo(0.1, 0.13, 2 * bz - 0.06, 0.04).translate(-half + 0.04, end.l2[1] + 0.07, 0));
  for (const s of [-1, 1]) soup.geo('plastic', boxGeo(0.3, 0.13, 0.07, 0.03).translate(-half + 0.19, end.l2[1] + 0.07, s * (bz - 0.005)));
  bx('coachPanel', -half - 0.004, ty + 0.05, 0, 0.012, 0.13, 0.54, 0.004); // the blank plate itself
  bx('chrome', -half - 0.006, ty + 0.2, 0, 0.014, 0.022, 0.2, 0.004);
  const hi = R(S.XR - 0.06).t4; bx('bowlR', hi[0] - 0.02, hi[1] + 0.012, 0, 0.03, 0.018, 0.3, 0.004);
  const wp = R(S.XD + 0.1).t4; soup.geo('rubber', rodGeo(wp[0] - 0.012, wp[1] + 0.03, 0.02, wp[0] - 0.02, wp[1] + 0.02, 0.36, 0.008, 4));
  for (const s of [-1, 1]) {
    bx('bowlR', -half + 0.012, end.l2[1] + 0.07, s * (bz - 0.22), 0.012, 0.035, 0.12, 0.004);
    const lr = R(-half + S.capR[0] * 0.3), lc = mid(lr.cr, lr.belt);
    bx('amber', lc[0] - 0.008, lc[1] + 0.045, s * (lc[2] + 0.004), 0.05, 0.03, 0.012, 0.004);
    bx('chrome', lc[0] - 0.008, lc[1] - 0.045, s * (lc[2] + 0.004), 0.05, 0.022, 0.012, 0.004);
  }
  const fx = (f, c) => half - c[0] + c[0] * Math.pow(1 - Math.pow(f, c[1]), 1 / c[1]);
  for (const s of [1, -1]) {
    const r = R(fx(S.lampIn + 0.2, S.capF)), c = mid(r.l6, r.belt), rad = (r.belt[1] - r.l6[1]) * 0.4;
    soup.geo('chrome', new THREE.TorusGeometry(rad, 0.007, 4, 12).rotateY(Math.PI / 2).translate(c[0] - 0.02, c[1], s * c[2]));
    const o = R(fx(S.lampOut - 0.05, S.capF)), oc = mid(o.l6, o.belt);
    bx('amber', oc[0] - 0.03, oc[1], s * (oc[2] - 0.02), 0.05, 0.035, 0.02, 0.006);
    const m = R(S.XA - S.dloF - 0.02), mz = m.belt[2];
    bx('trim', m.belt[0], m.belt[1] + 0.04, s * (mz + 0.015), 0.05, 0.03, 0.07, 0.008);
    soup.geo('plastic', new THREE.SphereGeometry(1, 8, 5).scale(0.06, 0.055, 0.075).translate(m.belt[0] + 0.012, m.belt[1] + 0.085, s * (mz + 0.08)));
    bx('chrome', m.belt[0] - 0.026, m.belt[1] + 0.085, s * (mz + 0.08), 0.006, 0.075, 0.1);
    for (const hx of [S.xB + 0.15, S.gaps[2] + 0.15]) { const h = R(hx), q = mid(h.l6, h.cr, 0.35); bx('dark', hx, q[1], s * (q[2] - 0.004), 0.18, 0.045, 0.012, 0.004); bx('plastic', hx, q[1] + 0.004, s * (q[2] + 0.009), 0.15, 0.02, 0.016, 0.006); }
    const sx = S.xB + 0.28;
    bx('seat', sx + 0.2, yl - 0.36, s * 0.35, 0.48, 0.14, 0.46, 0.05);
    soup.geo('seat', boxGeo(0.12, 0.62, 0.46, 0.05).rotateZ(-0.2).translate(sx - 0.06, yl - 0.04, s * 0.35));
    soup.geo('seat', boxGeo(0.09, 0.18, 0.24, 0.04).rotateZ(-0.12).translate(sx - 0.14, yl + 0.36, s * 0.35));
  }
  const base = S.XA - 0.085;
  for (const [z0, z1] of [[0.5, 0.02], [-0.04, -0.5]]) {
    const wr = R(base, [0, 1]).e1[2], pts = [0, 1].map((t) => { const z = z0 + (z1 - z0) * t, p = R(base + 0.02 * t, [Math.abs(z) / wr]).e0; return [p[0] + 0.004, p[1] + 0.02, z]; });
    soup.geo('rubber', rodGeo(...pts[0], ...pts[1], 0.008, 4));
  }
  bx('cabin', (S.XA + S.XD) / 2, (yl + 0.32) / 2 - 0.05, 0, S.XA - S.XD - 0.3, yl - 0.42, 2 * wb - 0.1);
  bx('cabin', S.XA - 0.34, yl - 0.02, 0, 0.44, 0.13, 2 * wb - 0.12, 0.04);
  soup.geo('cabin', new THREE.TorusGeometry(0.17, 0.016, 4, 12).rotateY(Math.PI / 2).rotateZ(-0.38).translate(S.XA - 0.6, yl + 0.06, 0.35));
  soup.geo('seat', boxGeo(0.14, 0.58, 2 * wb - 0.24, 0.05).rotateZ(-0.2).translate(S.XR + 0.3, yl - 0.1, 0));
  bx('seat', S.XR + 0.56, yl - 0.36, 0, 0.48, 0.14, 2 * wb - 0.24, 0.05);
}

// Everything of the truck that is not the cab's shell: chassis, bed with drop sides, three wheels, a load.
function truckKit(soup, cabSh) {
  const T = TRUCK, bx = (name, x, y, z, w, h, d, c = 0) => soup.geo(name, boxGeo(w, h, d, c).translate(x, y, z));
  const [x0, x1] = T.bed, len = x1 - x0, cx = (x0 + x1) / 2, W = T.bedW, top = T.floor + T.side;
  for (const s of [-1, 1]) bx('dark', cx + 0.25, T.floor - 0.11, s * 0.3, len + 0.5, 0.09, 0.06);
  bx('dark', T.axR, T.R, 0, 0.09, 0.09, 2 * W - 0.2);
  bx('paint', cx, T.floor - 0.03, 0, len, 0.06, 2 * W);
  bx('plastic', cx, T.floor + 0.004, 0, len - 0.08, 0.01, 2 * W - 0.08);
  for (const s of [-1, 1]) {
    bx('paint', cx, T.floor + T.side / 2, s * (W - 0.016), len, T.side, 0.032, 0.006);
    bx('paint', cx, top - 0.012, s * (W - 0.004), len, 0.035, 0.05, 0.008);
    for (let i = 0; i < 4; i++) bx('paint', x0 + 0.2 + i * (len - 0.4) / 3, T.floor + T.side / 2 - 0.02, s * (W + 0.004), 0.05, T.side - 0.06, 0.018, 0.004);
    for (const hx of [x0 + 0.5, x1 - 0.5]) bx('iron', hx, T.floor + 0.02, s * (W + 0.012), 0.07, 0.05, 0.014);
    wheel(soup, T.axR, s * (W - 0.1), s, T.R, 0.15);
    soup.geo('paint', new THREE.CylinderGeometry(T.R + 0.05, T.R + 0.05, 0.2, 10, 1, true, Math.PI / 2, Math.PI).rotateX(Math.PI / 2).translate(T.axR, T.R + 0.01, s * (W - 0.1)));
    bx('bowlR', x0 - 0.012, T.floor + 0.09, s * (W - 0.13), 0.02, 0.09, 0.15, 0.006);
    bx('amber', x0 - 0.012, T.floor + 0.09, s * (W - 0.26), 0.02, 0.09, 0.08, 0.006);
  }
  bx('paint', x0 + 0.016, T.floor + T.side / 2, 0, 0.032, T.side, 2 * W, 0.006);
  bx('paint', x0 + 0.004, top - 0.012, 0, 0.05, 0.035, 2 * W, 0.008);
  bx('paint', x1 - 0.016, T.floor + T.side / 2 + 0.12, 0, 0.032, T.side + 0.24, 2 * W, 0.006);
  bx('rubber', x0 - 0.02, T.floor - 0.2, 0, 0.012, 0.22, 2 * W - 0.3);
  // the single front wheel in its fork, under the nose
  const fx = T.cabX + 0.27;
  wheel(soup, fx, 0.0, 1, T.R, 0.15);
  for (const s of [-1, 1]) soup.geo('iron', rodGeo(fx, T.R, s * 0.1, fx - 0.08, T.R + 0.3, s * 0.1, 0.018, 5));
  bx('dark', T.cabX, 0.33, 0, 1.2, 0.06, 0.9);
  // cab trim: mirrors on stalks, door handles, a wiper, the bench seen through the glass
  const R = (x) => cabSh.rows(x), S = cabSh.S, m = R(S.XA - S.dloF - 0.02), yl = R(0).belt[1], wb = R(0).belt[2];
  for (const s of [-1, 1]) {
    soup.geo('iron', rodGeo(T.cabX + m.belt[0], m.belt[1] + 0.1, s * m.belt[2], T.cabX + m.belt[0] + 0.03, m.belt[1] + 0.2, s * (m.belt[2] + 0.14), 0.007, 4));
    bx('plastic', T.cabX + m.belt[0] + 0.03, m.belt[1] + 0.22, s * (m.belt[2] + 0.15), 0.02, 0.13, 0.085, 0.006);
    const h = R(-0.3), q = mid(h.l6, h.cr, 0.4);
    bx('plastic', T.cabX - 0.3, q[1], s * (q[2] + 0.008), 0.12, 0.022, 0.016, 0.005);
  }
  // nose: a round lamp in a bright ring over each flat lamp cell, amber indicators outboard, a tube bumper
  const half = cabSh.half, fxc = (f) => half - S.capF[0] + S.capF[0] * Math.pow(1 - Math.pow(f, S.capF[1]), 1 / S.capF[1]);
  for (const s of [-1, 1]) {
    const lr = R(fxc((S.lampIn + S.lampOut) / 2)), c = mid(lr.l6, lr.belt), rad = Math.max(0.05, (lr.belt[1] - lr.l6[1]) * 0.55);
    const at = (g, dx) => g.rotateY(Math.PI / 2 - s * 0.45).translate(T.cabX + c[0] + dx, c[1], s * c[2]);
    soup.geo('chrome', at(new THREE.TorusGeometry(rad, 0.011, 5, 14), 0.012));
    soup.geo('bowl', at(lathe([[rad - 0.004, 0], [rad * 0.65, 0.022], [0.001, 0.03]], 12).scale(1, 1, -1), 0.0));
    soup.geo('lens', at(lathe([[rad - 0.006, 0], [rad * 0.7, 0.014], [0.001, 0.02]], 12), 0.014));
    const o = R(fxc(S.lampOut + 0.03)), oc = mid(o.l5, o.l6);
    bx('amber', T.cabX + oc[0] + 0.006, oc[1], s * oc[2], 0.03, 0.04, 0.06, 0.008);
    soup.geo('iron', rodGeo(T.cabX + half - 0.16, 0.4, s * 0.3, T.cabX + half + 0.03, 0.4, s * 0.3, 0.012, 4));
  }
  soup.geo('iron', rodGeo(T.cabX + half + 0.03, 0.4, -0.5, T.cabX + half + 0.03, 0.4, 0.5, 0.022, 6));
  bx('seat', T.cabX - 0.3, yl - 0.3, 0, 0.42, 0.14, 2 * wb - 0.16, 0.05);
  soup.geo('seat', boxGeo(0.1, 0.56, 2 * wb - 0.16, 0.05).rotateZ(-0.1).translate(T.cabX - 0.52, yl - 0.02, 0));
  soup.geo('cabin', new THREE.TorusGeometry(0.16, 0.015, 4, 12).rotateY(Math.PI / 2).rotateZ(-0.5).translate(T.cabX + 0.1, yl + 0.02, 0.2));
  bx('cabin', T.cabX, (yl + 0.34) / 2, 0, 1.1, yl - 0.4, 2 * wb - 0.08);
}
// The truck's load, each lot in one colour (sRGB) and roughness: sacks slumped against the headboard, two
// crates of bottles, a folded tarpaulin.
function truckLoad() {
  const T = TRUCK, [x0, x1] = T.bed, cx = (x0 + x1) / 2, lots = [];
  const lot = (rgb, rough, fill) => { const soup = makeSoup(); fill(soup); const m = soup.done(), c = new THREE.Color().setRGB(...rgb, THREE.SRGBColorSpace); for (let i = 0; i < m[0].z.length; i++) { m[0].c.set([c.r, c.g, c.b], i * 3); m[0].u[i * 2] = rough; } lots.push(m); };
  lot([0.62, 0.52, 0.36], 0.95, (soup) => {
  const sack = (x, y, z, ry, w) => soup.geo('rimFar', new THREE.SphereGeometry(1, 9, 6).scale(0.34, 0.15, w).rotateY(ry).translate(x, y, z));
  sack(x1 - 0.42, T.floor + 0.16, -0.3, 0.2, 0.22); sack(x1 - 0.45, T.floor + 0.16, 0.24, -0.15, 0.24); sack(x1 - 0.5, T.floor + 0.42, -0.04, 0.5, 0.23);
  });
  lot([0.5, 0.36, 0.2], 0.85, (soup) => {
  for (const [x, z, ry] of [[x0 + 0.42, 0.3, 0.1], [x0 + 0.5, -0.28, -0.2]]) {
    for (const [dy, hh] of [[0.07, 0.035], [0.17, 0.035], [0.27, 0.035]]) for (const k of [-1, 1]) soup.geo('rimFar', boxGeo(0.5, hh + 0.04, 0.016).translate(0, dy, k * 0.18).rotateY(ry).translate(x, T.floor, z));
    for (const k of [-1, 1]) soup.geo('rimFar', boxGeo(0.016, 0.3, 0.36).translate(k * 0.25, 0.15, 0).rotateY(ry).translate(x, T.floor, z));
    for (let i = 0; i < 6; i++) soup.geo('rimFar', cylGeo(0.012, 0.04, 0.3, 6).translate((i % 3 - 1) * 0.14, 0.2, (i < 3 ? -1 : 1) * 0.08).rotateY(ry).translate(x, T.floor, z));
  }
  });
  lot([0.3, 0.33, 0.24], 0.9, (soup) => soup.geo('rimFar', boxGeo(0.7, 0.09, 0.5, 0.04).rotateY(0.3).translate(cx - 0.05, T.floor + 0.055, 0.1)));
  // a market trader's stake sides: weathered timber uprights dropped into the bed sides and two rails along each,
  // a board floor showing between the lots, and a rope over the sacks tied off to the rails
  lot([0.36, 0.29, 0.21], 0.92, (soup) => {
    const W = T.bedW, top = T.floor + T.side, len = x1 - x0, bx = (x, y, z, w, h, d, c = 0.004) => soup.geo('rimFar', boxGeo(w, h, d, c).translate(x, y, z));
    for (const sd of [-1, 1]) {
      for (let i = 0; i < 4; i++) bx(x0 + 0.14 + i * (len - 0.3) / 3, top + 0.1, sd * (W - 0.045), 0.045, 0.52, 0.03);
      for (const [dy, hh] of [[0.14, 0.075], [0.31, 0.06]]) bx(cx - 0.01, top + dy, sd * (W - 0.072), len - 0.16, hh, 0.02);
    }
    for (let i = 0; i < 6; i++) bx(cx, T.floor + 0.012, -W + 0.1 + (i + 0.5) * (2 * W - 0.2) / 6, len - 0.1, 0.012, (2 * W - 0.2) / 6 - 0.012, 0.002);
  });
  lot([0.55, 0.47, 0.33], 0.95, (soup) => {
    const W = T.bedW, top = T.floor + T.side, xr = x1 - 0.47;
    soup.geo('rimFar', rodGeo(xr, top + 0.3, -(W - 0.07), xr, T.floor + 0.58, -0.05, 0.009, 5));
    soup.geo('rimFar', rodGeo(xr, T.floor + 0.58, -0.05, xr, top + 0.3, W - 0.07, 0.009, 5));
  });
  return lots.reduce(join);
}

function shift(meshes, dx) { for (const m of meshes) for (let i = 0; i < m.p.length; i += 3) m.p[i] += dx; return meshes; }
function join(a, b) {
  return a.map((m, k) => {
    const o = b[k], n = m.z.length, cat = (x, y) => { const r = new Float32Array(x.length + y.length); r.set(x); r.set(y, x.length); return r; };
    const i = new Uint32Array(m.i.length + o.i.length); i.set(m.i); for (let j = 0; j < o.i.length; j++) i[m.i.length + j] = o.i[j] + n;
    const z = new Uint8Array(n + o.z.length); z.set(m.z); z.set(o.z, n);
    return { p: cat(m.p, o.p), n: cat(m.n, o.n), c: cat(m.c, o.c), u: cat(m.u, o.u), z, i };
  });
}

const cache = new Map(), shapes = new Map();
const shapeOf = (kind) => { if (!shapes.has(kind)) shapes.set(kind, shape(kind === 'truck' ? CAB : HATCH)); return shapes.get(kind); };
// Where a vehicle's side shut lines fall, for the paint shader (src/town_cars.js): the x of each door gap
// (9 where it has none), the sill and belt heights and the half width at the belt, in the vehicle's own frame.
export function townCarLines(kind) {
  const sh = shapeOf(kind), S = sh.S, mid = (S.gaps[0] + S.gaps[S.gaps.length - 1]) / 2, r = sh.rows(mid), dx = kind === 'truck' ? TRUCK.cabX : 0;
  return { gaps: [0, 1, 2].map((i) => (S.gaps[i] === undefined ? 9 : S.gaps[i] + dx)), sill: r.l1[1], belt: r.belt[1], halfWidth: r.belt[2] };
}
// One vehicle in its own frame: [body, glazing] with positions, normals, colours, finish uv, indices, paint zones.
export function townCarTemplate(kind) {
  if (!cache.has(kind)) {
    const soup = makeSoup();
    if (kind === 'truck') {
      const sh = shapeOf(kind), rest = makeSoup();
      loftBody(soup, sh);
      truckKit(rest, sh);
      cache.set(kind, join(join(shift(soup.done(), TRUCK.cabX), rest.done()), truckLoad()));
    } else {
      const sh = shapeOf(kind);
      loftBody(soup, sh);
      hatchKit(soup, sh);
      cache.set(kind, soup.done());
    }
  }
  return cache.get(kind);
}
