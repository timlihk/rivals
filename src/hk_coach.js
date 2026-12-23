// Central's trams and buses: each body is one lofted shell the way the cars are (src/hk_car_body.js): stations
// along the length, a ring of rows round the section (tuck-under skirt, proud waist rail, glazing set back
// in its frames, a band between the decks, an upper deck with tumblehome, a cambered roof), ends that close
// in plan as tapered superellipses with a raked front and a roof that falls to it. Windows, pillars, doors,
// bands and wheel arches are cells of that grid in another finish (src/hk_car_soup.js), shaded by the car
// program (src/hk_car_paint.js). Inside: decks, seat backs, ceiling lamps. Two versions as for the cars.
// Local frame: x forward, y up, z across. Invented shapes and plain liveries: no operator, no lettering.
import * as THREE from 'three';
import { makeSoup } from './hk_car_soup.js';

const sat = (v) => Math.min(1, Math.max(0, v));
const superEnd = (u, n) => Math.pow(Math.max(0, 1 - Math.pow(sat(u), n)), 1 / n);
const uniq = (a) => [...new Set(a.map((v) => Math.round(v * 1000) / 1000))].sort((p, q) => p - q);

// rows: [height, inset from the half width, what the strip above this row is]. Doubled rows keep the
// large panels flat; a step of a few centimetres between two close rows is a reveal or a proud rail.
export const TRAM_BODY = {
  kind: 'tram', L: 12, hw: 1.0, cap: 1.45, capN: 5, taper: 0.6, rake: 0.035, rakeY: 1.5, fall: 0.1, pitch: 1.2, pillar: 0.085, capPost: 0.14,
  rows: [
    [0.6, 0.07, 'skirt'], [0.68, 0, 'skirt'], [0.72, 0, 'skirt'], [1.34, 0, 'rail'], [1.37, -0.022, 'rail'], [1.45, -0.022, 'rail'], [1.48, 0, 'frame'],
    [1.5, 0.028, 'win1'], [2.4, 0.03, 'frame'], [2.42, 0, 'band'], [2.44, -0.016, 'band'], [2.6, -0.016, 'band'], [2.62, 0.008, 'mid'], [2.66, 0.008, 'mid'],
    [3.04, 0.022, 'frame'], [3.08, 0.05, 'win2'], [3.88, 0.078, 'frame'], [3.92, 0.05, 'cant'], [4.0, 0.055, 'roof'], [4.12, 0.13, 'roof'],
    [4.24, 0.3, 'roof'], [4.33, 0.58, 'roof'], [4.38, 9, 'roof'],
  ],
  doors: [[1, -4.45, -3.55], [-1, 3.55, 4.45]], doorTop: 2.4, doorBot: 0.7,
  decks: [0.74, 2.56], seatH: 0.86, lampY: [2.36, 3.84],
};
export const BUS_BODY = {
  kind: 'bus', L: 11.9, hw: 1.24, cap: 0.75, capN: 5.5, taper: 0.9, rake: 0.05, rakeY: 1.2, fall: 0.07, pitch: 1.3, pillar: 0.09, capPost: 0.2,
  rows: [
    [0.32, 0.06, 'skirt'], [0.38, 0, 'skirt'], [0.42, 0, 'skirt'], [0.9, 0, 'body'], [1.24, 0, 'frame'],
    [1.28, 0.028, 'win1'], [2.3, 0.03, 'frame'], [2.34, 0, 'mid'], [2.38, 0, 'mid'], [2.9, 0.004, 'frame'],
    [2.94, 0.034, 'win2'], [3.84, 0.06, 'frame'], [3.88, 0.03, 'cant'], [3.98, 0.035, 'roof'], [4.1, 0.1, 'roof'],
    [4.2, 0.26, 'roof'], [4.26, 0.56, 'roof'], [4.3, 9, 'roof'],
  ],
  axles: [-3.9, 2.9], archR: 0.62, axleY: 0.5, archRows: 4,
  doors: [[1, 4.0, 5.1], [-1, -0.9, 0.3]], doorTop: 2.3, doorBot: 0.42,
  decks: [0.44, 2.46], seatH: 0.84, lampY: [2.26, 3.8],
};

// A point of the shell: station x, ring index j (0 = the keel, then the rows), side s.
function point(S, x, j, s) {
  const Lb = S.L / 2 - S.cap, ax = Math.abs(x), u = ax > Lb ? (ax - Lb) / S.cap : 0, r = j ? S.rows[j - 1] : [S.rows[0][0], 9];
  const plan = u > 0 ? (1 - (1 - S.taper) * u * u) * superEnd(u, S.capN) : 1;
  let y = r[0];
  if (S.axles && j <= S.archRows) for (const a of S.axles) { const d = Math.abs(x - a); if (d < S.archR) y = Math.max(y, S.axleY + Math.sqrt(S.archR * S.archR - d * d)); }
  const top = S.rows[S.rows.length - 1][0];
  if (y > S.rakeY) y -= S.fall * (1 - superEnd(u, 3)) * sat((y - S.rakeY) / (top - S.rakeY)) ** 3;
  const lean = S.rake * Math.max(0, y - S.rakeY) * u * u;
  return [x - Math.sign(x) * lean, y, s * Math.max(0, S.hw - r[1]) * plan];
}

function stations(S, far) {
  const Lb = S.L / 2 - S.cap, xs = [-Lb, Lb];
  for (const u of far ? [0.5, 0.9, 1] : [S.capPost, 0.4, 0.68, 0.86, 0.97, 1]) xs.push(Lb + S.cap * u, -Lb - S.cap * u);
  if (far) { for (let x = -Lb + Lb / 2; x < Lb; x += Lb / 2) xs.push(x); return uniq(xs); }
  for (let k = Math.ceil(-Lb / S.pitch); k * S.pitch <= Lb; k++) { const c = k * S.pitch; if (Math.abs(c) < Lb - 0.2) xs.push(c - S.pillar / 2, c + S.pillar / 2); }
  for (const [, a, b] of S.doors) xs.push(a, b, (a + b) / 2 - 0.012, (a + b) / 2 + 0.012);
  for (const a of S.axles || []) for (let k = 0; k <= 6; k++) xs.push(a - S.archR * Math.cos(Math.PI * k / 6));
  return uniq(xs.filter((x) => Math.abs(x) <= S.L / 2 + 1e-6));
}

// The finish of one cell: strip `tag`, middle of the cell at x, side s.
function finishOf(S, tag, x, s, far) {
  const Lb = S.L / 2 - S.cap, ax = Math.abs(x), u = ax > Lb ? (ax - Lb) / S.cap : 0, glass = far ? 'glassFar' : 'glass', bus = S.kind === 'bus';
  const door = !far && S.doors.find(([ds, a, b]) => ds === s && x > a && x < b);
  if (tag === 'under') return 'dark';
  if (tag === 'roof') return 'cPaint2';
  if (tag === 'cant') return 'cPaint';
  if (door && tag !== 'mid' && tag !== 'band' && tag !== 'win2') {
    if (!bus) return Math.abs(x - (door[1] + door[2]) / 2) < 0.012 ? 'gap' : tag === 'skirt' ? 'coachPanel' : tag === 'frame' ? 'trim' : glass; // the tram's folding leaves: panelled below, glazed above
    return Math.abs(x - (door[1] + door[2]) / 2) < 0.012 ? 'gap' : tag === 'skirt' || tag === 'frame' ? 'trim' : glass; // glazed leaves in a dark frame
  }
  if (tag === 'win1' || tag === 'win2') {
    if (u > 0) return u < S.capPost ? 'cPaint' : glass;                            // the cab: glazed round the end between corner posts
    const k = Math.round(x / S.pitch) * S.pitch;
    return Math.abs(x - k) < S.pillar / 2 && Math.abs(k) < Lb - 0.2 ? (bus ? 'trim' : 'cPaint') : glass;
  }
  if (tag === 'frame') return bus ? 'trim' : 'cPaint';
  if (tag === 'band') return 'cPaint2';
  if (tag === 'mid') return !bus && ax < Lb - 0.9 ? 'coachPanel' : bus && u > 0.93 && x > 0 ? 'glowW' : 'cPaint'; // the tram's plain panel; the bus's blank lit destination box
  if (tag === 'skirt') return bus ? 'cPaint2' : 'cPaint';
  return 'cPaint';
}

function loft(soup, S, far) {
  const xs = stations(S, far), nI = xs.length, nJ = S.rows.length + 1, mid = (S.rows[0][0] + S.rows[nJ - 2][0]) / 2;
  const P = (i, j, s) => point(S, xs[Math.min(nI - 1, Math.max(0, i))], j < 0 ? 1 : j >= nJ ? nJ - 2 : j, j < 0 || j >= nJ ? -s : s);
  const a = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3(), o = new THREE.Vector3();
  const normal = (i, j, s) => {
    const p = P(i, j, s), q0 = P(i - 1, j, s), q1 = P(i + 1, j, s), r0 = P(i, j - 1, s), r1 = P(i, j + 1, s);
    a.set(q1[0] - q0[0], q1[1] - q0[1], q1[2] - q0[2]); c.set(r1[0] - r0[0], r1[1] - r0[1], r1[2] - r0[2]); n.crossVectors(a, c);
    const Lb = S.L / 2 - S.cap, u = sat((Math.abs(p[0]) - Lb) / S.cap);
    o.set(Math.sign(p[0]) * u * u * 2, (p[1] - mid) * 0.5, p[2] || s * 1e-3).normalize();
    if (n.length() < 1e-7) n.copy(o); else { n.normalize(); if (n.dot(o) < 0) n.negate(); }
    return [p, [n.x, n.y, n.z]];
  };
  for (const s of [1, -1]) for (let i = 0; i < nI - 1; i++) for (let j = 0; j < nJ - 1; j++) {
    const tag = j ? S.rows[j - 1][2] : 'under', fin = finishOf(S, tag, (xs[i] + xs[i + 1]) / 2, s, far);
    const id = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]].map(([ii, jj]) => { const [p, nn] = normal(ii, jj, s); return { v: soup.shared(fin, `${S.kind}${ii}_${jj}_${s}`, ...p, ...nn), p, nn }; });
    for (const [k0, k1, k2] of [[0, 1, 2], [0, 2, 3]]) {
      const A = id[k0], B = id[k1], C = id[k2];
      a.set(B.p[0] - A.p[0], B.p[1] - A.p[1], B.p[2] - A.p[2]); c.set(C.p[0] - A.p[0], C.p[1] - A.p[1], C.p[2] - A.p[2]); n.crossVectors(a, c);
      if (n.lengthSq() < 1e-12) continue;                                          // a strip folded shut over a wheel arch or at the nose
      o.set(A.nn[0] + B.nn[0] + C.nn[0], A.nn[1] + B.nn[1] + C.nn[1], A.nn[2] + B.nn[2] + C.nn[2]);
      soup.tri(fin, n.dot(o) >= 0 ? [A.v, B.v, C.v] : [A.v, C.v, B.v]);
    }
  }
}

const box = (soup, fin, x, y, z, w, h, d) => soup.geo(fin, new THREE.BoxGeometry(w, h, d).translate(x, y, z));
const wheel = (soup, fin, x, y, z, r, w, seg) => soup.geo(fin, new THREE.CylinderGeometry(r, r, w, seg).rotateX(Math.PI / 2).translate(x, y, z));
const lampX = (soup, fin, x, y, z, r, t) => soup.geo(fin, new THREE.CylinderGeometry(r, r, t, 12).rotateZ(Math.PI / 2).translate(x, y, z));

// What is bolted on and what shows through the glass.
function fit(soup, S, far) {
  const Lb = S.L / 2 - S.cap, hw = S.hw, bus = S.kind === 'bus', hl = S.L / 2;
  if (bus) {
    for (const ax of S.axles) for (const s of [-1, 1]) {
      wheel(soup, 'tyre', ax, S.axleY, s * (hw - 0.19), 0.5, 0.3, far ? 10 : 16);
      wheel(soup, far ? 'rimFar' : 'alloy', ax, S.axleY, s * (hw - 0.045), 0.29, 0.02, far ? 8 : 12);
      if (!far) wheel(soup, 'barrel', ax, S.axleY, s * (hw - 0.04), 0.1, 0.05, 8);
    }
    box(soup, 'plastic', hl - 0.03, 0.46, 0, 0.14, 0.24, 2 * hw * 0.86); box(soup, 'plastic', -hl + 0.03, 0.46, 0, 0.14, 0.24, 2 * hw * 0.86);
    for (const s of [-1, 1]) {
      box(soup, far ? 'lampFar' : 'glowW', hl - 0.075, 0.82, s * (hw - 0.5), 0.05, 0.14, 0.32); box(soup, far ? 'tailFar' : 'glowR', -hl + 0.06, 1.05, s * (hw - 0.42), 0.05, 0.3, 0.14);
      if (far) continue;
      box(soup, 'amber', hl - 0.11, 0.82, s * (hw - 0.26), 0.05, 0.12, 0.1); box(soup, 'amber', -hl + 0.07, 1.3, s * (hw - 0.42), 0.05, 0.12, 0.14);
      box(soup, 'plastic', hl - 0.32, 2.3, s * (hw + 0.14), 0.07, 0.36, 0.18); box(soup, 'trim', hl - 0.32, 2.44, s * (hw + 0.04), 0.03, 0.03, 0.2); // mirror on its arm
    }
    if (!far) {
      box(soup, 'mesh', -hl + 0.035, 0.98, 0, 0.03, 0.56, 1.5);                    // engine cover and its slats
      for (let i = 0; i < 6; i++) box(soup, 'iron', -hl + 0.02, 0.76 + i * 0.09, 0, 0.03, 0.022, 1.44);
      for (const px of [-2.6, 1.4]) box(soup, 'alloy', px, 4.3, 0, 1.6, 0.12, 1.1); // roof pods
      box(soup, 'trim', hl - 0.115, 1.8, 0, 0.04, 1.0, 0.05);                       // the screen's centre post
    }
  } else {
    for (const e of [-1, 1]) {
      box(soup, 'plastic', e * (hl - 0.13), 0.5, 0, 0.2, 0.14, 1.0); box(soup, 'dark', e * 3.5, 0.4, 0, 2.0, 0.4, 1.3);  // fender, truck frame
      for (const a of [-0.62, 0.62]) for (const s of [-1, 1]) wheel(soup, 'iron', e * 3.5 + a, 0.34, s * 0.56, 0.34, 0.11, far ? 8 : 14);
      lampX(soup, far ? 'lampFar' : 'glowW', e * (hl - 0.03), 1.08, 0, 0.09, 0.05);
      if (far) continue;
      box(soup, 'trim', e * (hl - 0.07), 4.0, 0, 0.1, 0.26, 0.86); box(soup, 'glowW', e * (hl - 0.02), 4.0, 0, 0.03, 0.18, 0.74);  // route box: blank, lit
      for (const [ds, a, b] of S.doors) if (Math.sign(a + b) === e) { box(soup, 'chrome', (a + b) / 2, 1.5, ds * (hw - 0.05), 0.03, 1.3, 0.03); box(soup, 'plastic', (a + b) / 2, 0.58, ds * (hw - 0.04), b - a, 0.05, 0.12); } // grab pole, step
    }
  }
  if (far) return;
  const inW = 2 * hw - 0.16;
  S.decks.forEach((fy, d) => {
    box(soup, 'cabin', 0, fy - 0.04, 0, 2 * Lb + S.cap, 0.08, inW);                 // deck
    box(soup, 'glowW', 0, S.lampY[d], 0, 2 * Lb - 0.6, 0.025, 0.1);                 // ceiling lamps: one strip down the saloon
    for (let k = Math.ceil(-Lb / S.pitch); k * S.pitch < Lb - 0.3; k++) for (const s of [-1, 1]) {
      const x = k * S.pitch + 0.5;
      if (S.doors.some(([ds, a, b]) => !d && ds === s && x > a - 0.4 && x < b + 0.4)) continue;
      box(soup, 'seat', x, fy + S.seatH / 2, s * (hw - 0.5), 0.1, S.seatH, 0.78);    // seat backs (the cushions never show from the street)
    }
  });
}

const cache = new Map();
// One coach in one version, in its own frame: { meshes: [body, glazing], tris }.
export function coachTemplate(kind, far) {
  const key = kind + (far ? 'f' : 'n');
  if (!cache.has(key)) {
    const soup = makeSoup(), S = kind === 'bus' ? BUS_BODY : TRAM_BODY;
    loft(soup, S, far); fit(soup, S, far);
    cache.set(key, { meshes: soup.done(), tris: soup.tris });
  }
  return cache.get(key);
}
