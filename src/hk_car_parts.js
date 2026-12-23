// What is bolted to a Central car body (src/hk_car_body.js): wheels in their arches, lamp internals, grille,
// plates, mirrors, handles, wipers, the cabin seen through the glass. Everything is placed from the body's own
// surface, so both bodies take the same kit. Local frame: x forward, y up, z across.
import * as THREE from 'three';
import { boxGeo, cylGeo, rodGeo } from './geo.js';

// A profile [[radius, along the axle] ...] turned about the axle (z, outward positive). The surface faces the
// right-hand side of the profile's direction of travel; neighbouring spans share a normal unless they turn sharply.
function turned(pts, seg) {
  const pos = [], nor = [], idx = [], rings = [];
  const sn = pts.slice(1).map((q, j) => { const dr = q[0] - pts[j][0], da = q[1] - pts[j][1], l = Math.hypot(dr, da) || 1; return [da / l, -dr / l]; });
  const ring = (j, n) => { const at = pos.length / 3; for (let k = 0; k <= seg; k++) { const c = Math.cos(k / seg * 6.2832), s = Math.sin(k / seg * 6.2832); pos.push(pts[j][0] * c, pts[j][0] * s, pts[j][1]); nor.push(n[0] * c, n[0] * s, n[1]); } return at; };
  pts.forEach((p, j) => {
    const a = sn[j - 1], b = sn[j];
    if (a && b && a[0] * b[0] + a[1] * b[1] > 0.6) { const l = Math.hypot(a[0] + b[0], a[1] + b[1]), r = ring(j, [(a[0] + b[0]) / l, (a[1] + b[1]) / l]); rings.push([r, r]); } else rings.push([a ? ring(j, a) : -1, b ? ring(j, b) : -1]);
  });
  for (let j = 0; j < pts.length - 1; j++) for (let k = 0; k < seg; k++) { const a = rings[j][1] + k, b = rings[j + 1][0] + k; idx.push(a, a + 1, b, b, a + 1, b + 1); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setIndex(idx);
  return g;
}
const disc = (r, t, seg) => cylGeo(r, r, t, seg).rotateX(Math.PI / 2);
const mid = (a, b, t = 0.5) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

function wheel(soup, S, x, z, s, far) {
  const R = S.tyreR, r = S.rimR, put = (name, g) => soup.geo(name, g.rotateY(s > 0 ? 0 : Math.PI).translate(x, R, z));
  if (far) { put('tyre', disc(R, 0.21, 10)); put('rimFar', disc(r, 0.215, 8)); return; }
  // tyre: tread with two grooves, a square shoulder, a sidewall that bulges past the rim, the bead
  put('tyre', turned([[R, -0.07], [R, -0.034], [R - 0.008, -0.032], [R - 0.008, -0.022], [R, -0.02], [R, 0.02], [R - 0.008, 0.022], [R - 0.008, 0.032], [R, 0.034], [R, 0.08], [R - 0.014, 0.098],
    [R - 0.05, 0.11], [r + 0.02, 0.104], [r + 0.004, 0.09]], 18));
  // rim: lip, a deep barrel, the dished spokes, hub
  put('alloy', turned([[r + 0.004, 0.09], [r - 0.006, 0.096], [r - 0.016, 0.086]], 18)); put('barrel', turned([[r - 0.016, 0.086], [r - 0.024, 0.02], [r - 0.03, -0.07]], 18));
  put('dark', disc(r - 0.02, 0.01, 12).translate(0, 0, -0.06));
  put('iron', disc(r - 0.055, 0.02, 16).translate(0, 0, 0.012));                                               // brake disc
  put('caliper', boxGeo(0.07, 0.11, 0.05).translate(-(r - 0.085), 0.03, 0.03));
  const n = S.taxi ? 6 : 5;
  for (let i = 0; i < n; i++) for (const d of S.taxi ? [0] : [-0.2, 0.2]) { // spokes dished in towards the hub (the saloon's in pairs)
    const len = r - 0.05;
    put('alloy', boxGeo(len, S.taxi ? 0.056 : 0.03, 0.026).rotateY(-0.16).translate(0.035 + len / 2, 0, 0.06).rotateZ(d * 0.5).rotateZ(i / n * 6.2832 + d * 0.5));
  }
  put('alloy', turned([[0.044, 0.05], [0.044, 0.068], [0.03, 0.074], [0, 0.075]], 10));
}

// The near kit. Returns the upright sheet quads the car wants (plates, the roof sign): [cell, x, y, z, w, h, facing].
export function dress(soup, sh, far) {
  const S = sh.S, half = sh.half, R = (x, e) => sh.rows(x, e), bx = (name, x, y, z, w, h, d, c = 0) => soup.geo(name, boxGeo(w, h, d, c).translate(x, y, z)), quads = [];
  const yb = R(0).l1[1], wb = R(0).belt[2], yl = R(0).belt[1];
  bx('dark', 0, yb + 0.02, 0, S.L - 0.5, 0.05, 1.3);                                                             // floor pan
  for (const ax of [S.axF, S.axR]) {
    const w = R(ax).l4[2];
    if (!far) bx('dark', ax, S.tyreR + 0.12, 0, S.archR * 2 + 0.04, 0.5, 2 * w - 0.5);                           // arch liners
    for (const s of [-1, 1]) {
      wheel(soup, S, ax, s * (w - 0.128), s, far);
      if (far) continue;
      soup.geo('paint', new THREE.TorusGeometry(S.archR + 0.003, 0.014, 4, 12, Math.PI).translate(ax, S.tyreR, s * (w - 0.011)));   // arch lip
      bx('rubber', ax - S.archR - 0.004, yb + 0.07, s * (w - 0.13), 0.014, 0.15, 0.2);                                  // mud flap
    }
  }
  if (S.taxi) { const p = R(S.XF - 0.5).t4; bx('trim', p[0], p[1] + 0.012, 0, 0.16, 0.03, 0.4, 0.008); bx('glowW', p[0], p[1] + 0.085, 0, 0.1, 0.12, 0.34, 0.02); for (const s of [1, -1]) quads.push(['taxi', p[0] + s * 0.052, p[1] + 0.085, 0, 0.3, 0.1, s]); }
  if (far) return quads;
  const tip = R(half - 0.002), end = R(-half + 0.002), zw = S.W * (S.lampIn - 0.05);
  // nose: the blocks behind the openings, slats, a blank badge boss, the plate on its plinth
  bx('dark', half - 0.33, (tip.l2[1] + tip.belt[1]) / 2, 0, 0.5, tip.belt[1] - tip.l2[1] - 0.02, 2 * zw + 0.16);
  for (let i = 1; i < 5; i++) bx('trim', half - 0.016, tip.l5[1] + (tip.cr[1] - tip.l5[1]) * i / 5, 0, 0.02, 0.007, 2 * zw);
  for (let i = 1; i < 3; i++) bx('trim', half - 0.022, tip.l2[1] + (tip.l3[1] - tip.l2[1]) * i / 3, 0, 0.02, 0.008, 2 * zw);
  soup.geo('chrome', cylGeo(0.047, 0.047, 0.012, 16).rotateZ(Math.PI / 2).translate(half - 0.006, (tip.l5[1] + tip.cr[1]) / 2, 0));
  soup.geo('trim', cylGeo(0.039, 0.039, 0.012, 16).rotateZ(Math.PI / 2).translate(half - 0.003, (tip.l5[1] + tip.cr[1]) / 2, 0));
  const py = (tip.l3[1] + tip.l4[1]) / 2, ry = S.tailBar ? (end.l4[1] + end.l5[1]) / 2 + 0.01 : (end.l5[1] + end.l6[1]) / 2 + 0.02;
  bx('trim', half + 0.002, py, 0, 0.016, 0.135, 0.54, 0.004); quads.push(['plateF', half + 0.0112, py, 0, 0.5, 0.11, 1]);
  bx('dark', -half - 0.001, ry, 0, 0.016, 0.15, 0.58, 0.004); quads.push(['plateR', -half - 0.0102, ry, 0, 0.5, 0.11, -1]);
  bx('dark', -half + 0.36, (end.l3[1] + end.belt[1]) / 2, 0, 0.5, end.belt[1] - end.l3[1] - 0.03, 1.1);
  soup.geo('chrome', cylGeo(0.026, 0.03, 0.12, 10).rotateZ(Math.PI / 2).translate(-half + 0.05, end.l1[1] + 0.02, -0.52));   // tail pipe
  // lamps: two projector rings in each headlamp bowl, an amber corner; light bars and a reversing lamp behind the red lens
  const fx = (f, c) => half - c[0] + c[0] * Math.pow(1 - Math.pow(f, c[1]), 1 / c[1]);
  for (const s of [1, -1]) {
    for (const f of [S.lampIn + 0.1, S.lampIn + 0.26]) {
      const r = R(fx(f, S.capF)), c = mid(r.l6, r.belt), rad = (r.belt[1] - r.l6[1]) * 0.36;
      soup.geo('chrome', new THREE.TorusGeometry(rad, 0.006, 5, 14).rotateY(Math.PI / 2).translate(c[0] - 0.02, c[1], s * c[2]));
      soup.geo('iron', turned([[rad - 0.004, 0], [rad * 0.6, 0.012], [0, 0.016]], 10).rotateY(Math.PI / 2).translate(c[0] - 0.034, c[1], s * c[2]));
    }
    const o = R(fx(S.lampOut - 0.05, S.capF)), oc = mid(o.l6, o.belt); bx('amber', oc[0] - 0.03, oc[1], s * (oc[2] - 0.02), 0.05, 0.035, 0.02, 0.006);
    // light guides: a tube along the foot of the headlamp, two along the tail lamp, each following the corner
    const guide = (name, c, sign, f0, f1, t, back) => { const pts = [0, 0.25, 0.5, 0.75, 1].map((k) => { const r = R(sign * fx(f0 + (f1 - f0) * k, c)), p = mid(r.l6, r.belt, t); return [p[0] - sign * back, p[1], s * (p[2] - back * 0.6)]; }); for (let i = 0; i < 4; i++) soup.geo(name, rodGeo(...pts[i], ...pts[i + 1], 0.0055, 4)); };
    guide('glowW', S.capF, 1, S.lampIn + 0.04, S.lampOut - 0.05, 0.16, 0.012);
    guide('glowR', S.capR, -1, S.tailIn + 0.05, S.tailOut - 0.04, 0.3, 0.014); guide('glowR', S.capR, -1, S.tailIn + 0.05, S.tailOut - 0.04, 0.7, 0.014);
    // door mirror on its stalk, handles on both doors
    const m = R(S.XA - S.dloF - 0.02), mz = m.belt[2];
    bx('trim', m.belt[0], m.belt[1] + 0.04, s * (mz + 0.015), 0.05, 0.03, 0.07, 0.008);
    soup.geo('paint', new THREE.SphereGeometry(1, 10, 6).scale(0.07, 0.062, 0.082).translate(m.belt[0] + 0.012, m.belt[1] + 0.088, s * (mz + 0.086)));
    bx('chrome', m.belt[0] - 0.028, m.belt[1] + 0.088, s * (mz + 0.086), 0.006, 0.085, 0.115);
    for (const hx of [S.xB + 0.15, S.gaps[2] + 0.15]) {
      const h = R(hx), c = mid(h.l6, h.cr, 0.35);
      bx('dark', hx, c[1], s * (c[2] - 0.004), 0.2, 0.05, 0.012, 0.004);
      bx(S.taxi ? 'chrome' : 'paint', hx, c[1] + 0.004, s * (c[2] + 0.011), 0.17, 0.022, 0.018, 0.007);
    }
    // cabin: front seats with headrests
    const sx = S.xB + 0.28;
    bx('seat', sx + 0.2, yl - 0.36, s * 0.37, 0.5, 0.14, 0.5, 0.05);
    soup.geo('seat', boxGeo(0.13, 0.64, 0.5, 0.05).rotateZ(-0.2).translate(sx - 0.06, yl - 0.04, s * 0.37));
    soup.geo('seat', boxGeo(0.1, 0.19, 0.26, 0.04).rotateZ(-0.12).translate(sx - 0.14, yl + 0.37, s * 0.37));
    soup.geo('seat', boxGeo(0.09, 0.16, 0.24, 0.035).translate(S.XR + 0.2, yl + 0.26, s * 0.4));                 // rear headrests
  }
  // fuel flap (four gaps round a panel on the near-side rear wing) and an aerial fin on the roof
  const q = R(S.axR - 0.02), qc = mid(q.l6, q.cr, 0.2), qz = qc[2] + 0.001;
  for (const [dx, dy, w, h] of [[0, 0.075, 0.16, 0.005], [0, -0.075, 0.16, 0.005], [0.08, 0, 0.005, 0.15], [-0.08, 0, 0.005, 0.15]]) bx('gap', S.axR - 0.02 + dx, qc[1] - 0.02 + dy, qz, w, h, 0.004);
  const fin = R(S.XR + 0.1).t4;
  if (!S.taxi) soup.geo('paint2', boxGeo(0.16, 0.05, 0.035, 0.016).rotateZ(0.12).translate(fin[0], fin[1] + 0.012, 0));
  else soup.geo('chrome', rodGeo(fin[0], fin[1], 0.3, fin[0] - 0.3, fin[1] + 0.42, 0.3, 0.004, 5));
  // wipers: an arm and a blade each, laid along the foot of the screen
  const base = S.XA - 0.085;
  for (const [z0, z1] of [[0.52, 0.02], [-0.04, -0.52]]) {
    const wr = R(base, [0, 1]).e1[2], pts = [0, 0.5, 1].map((t) => { const z = z0 + (z1 - z0) * t, p = R(base + 0.02 * t, [Math.abs(z) / wr]).e0; return [p[0] + 0.004, p[1] + 0.02, z]; });
    for (let i = 0; i < 2; i++) { soup.geo('rubber', rodGeo(...pts[i], ...pts[i + 1], 0.008, 4)); }
    const pv = R(S.XA + 0.01, [Math.abs(z0) / wr]).e0; soup.geo('trim', rodGeo(pv[0], pv[1] + 0.012, z0 + 0.03, ...pts[1], 0.006, 4));
  }
  // cabin: a tub up to the door cappings, dash and wheel, the rear bench, the parcel shelf
  bx('cabin', (S.XA + S.XD) / 2, (yl + 0.32) / 2 - 0.05, 0, S.XA - S.XD - 0.3, yl - 0.42, 2 * wb - 0.1);
  bx('cabin', S.XA - 0.34, yl - 0.02, 0, 0.44, 0.13, 2 * wb - 0.12, 0.04);
  soup.geo('cabin', new THREE.TorusGeometry(0.175, 0.016, 5, 14).rotateY(Math.PI / 2).rotateZ(-0.38).translate(S.XA - 0.6, yl + 0.06, 0.37));
  soup.geo('seat', boxGeo(0.14, 0.6, 2 * wb - 0.24, 0.05).rotateZ(-0.24).translate(S.XR + 0.18, yl - 0.1, 0));
  bx('seat', S.XR + 0.45, yl - 0.36, 0, 0.5, 0.14, 2 * wb - 0.24, 0.05);
  bx('cabin', (S.XR + S.XD) / 2 + 0.06, yl - 0.02, 0, S.XR - S.XD + 0.1, 0.02, 2 * wb - 0.2);
  soup.geo('cabin', boxGeo(0.03, 0.055, 0.2, 0.01).translate(S.XF - 0.02, R(S.XF).t4[1] - 0.1, 0));               // mirror
  return quads;
}
