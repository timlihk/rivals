// Central's car bodies: one continuous lofted surface per body, bumper to bumper. Every station is a rounded
// section (tuck-under at the sill, the widest point low on the door, a hard shoulder crease, a shelf up to the
// belt, a greenhouse with tumblehome, a rounded cantrail, a crowned top) and the stations follow the side
// profile: bonnet, raked screen, roof, rear screen, boot. Nose and tail close in plan and in profile as
// superellipses, so there is no flat end panel. Screens, side glass, pillars, seals, lamps, grille and shut
// lines are cells of the same grid given another finish; smooth normals come from the grid itself.
// Local frame: x forward, y up, z across. Invented shapes: no make, no badge.
import * as THREE from 'three';

const sat = (v) => Math.min(1, Math.max(0, v));
const smin = (a, b, k) => { const h = sat(0.5 + 0.5 * (b - a) / k); return b + (a - b) * h - k * h * (1 - h); };
const smax = (a, b, k) => -smin(-a, -b, k);
const superEnd = (u, n) => Math.pow(Math.max(0, 1 - Math.pow(sat(u), n)), 1 / n);
// A smooth curve through [x, value] points (x ascending).
export function curve(pts) {
  return (x) => {
    const n = pts.length;
    if (x <= pts[0][0]) return pts[0][1];
    if (x >= pts[n - 1][0]) return pts[n - 1][1];
    let i = 0; while (x > pts[i + 1][0]) i++;
    const a = pts[Math.max(i - 1, 0)], p = pts[i], q = pts[i + 1], d = pts[Math.min(i + 2, n - 1)], h = q[0] - p[0], t = (x - p[0]) / h;
    const m1 = (q[1] - a[1]) / (q[0] - a[0]) * h, m2 = (d[1] - p[1]) / (d[0] - p[0]) * h, t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * p[1] + (t3 - 2 * t2 + t) * m1 + (3 * t2 - 2 * t3) * q[1] + (t3 - t2) * m2;
  };
}

// Both bodies fit the rank's collider box (4.4 x 1.84 x 1.46 m).
// cap: [plan length, plan exponent, profile length, profile exponent, how much of the height above the bumper
// line is left at the very end, the same below it, bumper line height]
export const SALOON = {
  L: 4.38, W: 0.878, axF: 1.36, axR: -1.34, tyreR: 0.325, rimR: 0.228, archR: 0.366,
  capF: [0.46, 2.7, 0.2, 2.1, 0.5, 0.88, 0.46], capR: [0.38, 3.1, 0.13, 2.3, 0.72, 0.8, 0.56],
  bot: [[-2.19, 0.31], [-1.85, 0.25], [-1.3, 0.19], [1.3, 0.18], [1.85, 0.22], [2.19, 0.27]],
  belt: [[-2.19, 0.935], [-1.62, 0.955], [-1.0, 0.95], [0, 0.925], [0.98, 0.893], [1.6, 0.84], [2.19, 0.775]],
  crown: [[-2.19, 0.02], [-1.7, 0.035], [-1.2, 0.05], [0.2, 0.05], [0.98, 0.047], [1.7, 0.04], [2.19, 0.028]],
  wide: [[-2.19, 0.93], [-1.4, 0.985], [-0.4, 1], [0.6, 1], [1.4, 0.985], [2.19, 0.94]],
  sweep: [[-2.19, 0], [-1.95, -0.03], [-1.62, -0.13], [-0.98, -0.13], [-0.35, 0], [0.2, 0.17], [0.98, 0.17], [1.5, 0.03], [2.19, 0]],
  roofY: 1.44, roofX: -0.3, roofSag: 0.03, header: 0.14, XA: 0.98, XF: 0.2, XR: -0.98, XD: -1.62,
  shelf: 0.075, beltIn: 0.94, tumble: 0.42, rc: 0.06, bow: 0.012, dloF: 0.2, xB: -0.2, XC: -1.1,
  gaps: [0.9, -0.2, -1.02], bonnetEdge: 0.17, lampIn: 0.5, lampOut: 0.93, tailIn: 0.42, tailOut: 0.95,
  noseRows: [0.3, 0.55, 0.6, 0.86], tailRows: [0.3, 0.5, 0.62, 0.8], tailBar: true,
};
// The taxi: an older, squarer three-box saloon (upright screens, flat roof, square corners, a long boot).
export const TAXI = {
  ...SALOON, W: 0.86, axF: 1.38, axR: -1.33, tyreR: 0.315, rimR: 0.2, archR: 0.36,
  capF: [0.34, 3.1, 0.13, 2.6, 0.66, 0.9, 0.46], capR: [0.28, 3.6, 0.1, 2.8, 0.8, 0.85, 0.56],
  bot: [[-2.19, 0.33], [-1.85, 0.27], [-1.3, 0.21], [1.3, 0.2], [1.85, 0.24], [2.19, 0.29]],
  belt: [[-2.19, 0.9], [-1.5, 0.905], [-1.0, 0.905], [0, 0.9], [1.05, 0.885], [1.6, 0.85], [2.19, 0.8]],
  crown: [[-2.19, 0.018], [-1.7, 0.025], [-1.2, 0.04], [0.2, 0.04], [1.05, 0.035], [1.7, 0.03], [2.19, 0.022]],
  wide: [[-2.19, 0.965], [-1.4, 0.995], [-0.4, 1], [0.6, 1], [1.4, 0.995], [2.19, 0.97]],
  sweep: [[-2.19, 0], [-1.9, -0.02], [-1.5, -0.09], [-1.02, -0.09], [-0.35, 0], [0.42, 0.11], [1.05, 0.11], [1.5, 0.02], [2.19, 0]],
  roofY: 1.452, roofX: -0.3, roofSag: 0.014, header: 0.055, XA: 1.05, XF: 0.42, XR: -1.02, XD: -1.5,
  shelf: 0.06, beltIn: 0.955, tumble: 0.3, rc: 0.05, bow: 0.008, dloF: 0.16, xB: -0.2, XC: -1.06,
  gaps: [0.93, -0.2, -1.0], bonnetEdge: 0.12, lampIn: 0.56, lampOut: 0.9, tailIn: 0.5, tailOut: 0.96,
  noseRows: [0.3, 0.52, 0.58, 0.8], tailRows: [0.3, 0.46, 0.54, 0.64], tailBar: false, taxi: true,
};

const ROWS = ['u0', 'l1', 'l2', 'l3', 'l4', 'l5', 'l6', 'cr', 'cr2', 'belt', 's1', 's2', 's4', 's5', 'c1', 'c2', 'c3', 't1', 't2', 't4'];
const FAR_ROWS = ['l1', 'l3', 'l5', 'cr', 'belt', 's4', 'c3', 't2', 't4'];
const LOWER = 7; // rows below this index are cut by the wheel arches

// The surface of a body: rows(x) gives the half section at station x as { tag: [x, y, z] }.
export function shape(S) {
  const half = S.L / 2, belt = curve(S.belt), crown = curve(S.crown), bot = curve(S.bot), wide = curve(S.wide), sweep = curve(S.sweep);
  const roof = (x) => S.roofY - S.roofSag * ((x - S.roofX) / 0.8) ** 2;
  const yA = belt(S.XA) + crown(S.XA), yD = belt(S.XD) + crown(S.XD);
  const scrF = (x) => yA + (roof(S.XF) + 0.02 - yA) * (S.XA - x) / (S.XA - S.XF);
  const scrR = (x) => yD + (roof(S.XR) + 0.02 - yD) * (x - S.XD) / (S.XR - S.XD);
  const top = (x) => smax(belt(x) + crown(x), smin(smin(roof(x), scrF(x), S.header), scrR(x), S.header * 1.2), 0.025);
  const plan = (x) => (x > 0 ? superEnd((x - half + S.capF[0]) / S.capF[0], S.capF[1]) : superEnd((-x - half + S.capR[0]) / S.capR[0], S.capR[1]));
  const arch = (x) => { const d = Math.min(Math.abs(x - S.axF), Math.abs(x - S.axR)); return d < S.archR ? S.tyreR + Math.sqrt(S.archR * S.archR - d * d) : 0; };
  function rows(x, extra = []) { // extra: more points across the top, as fractions of its half width (tags e0, e1 ...)
    const c = x > 0 ? S.capF : S.capR, e = Math.abs(x) - half, W = S.W * wide(x), yb = bot(x), yl = belt(x), yt = top(x);
    const H = Math.max(0, yt - crown(x) - yl), sw = sweep(x), ys = yl - S.shelf, h = ys - yb, wb = W * S.beltIn;
    const rc = 0.028 + (S.rc - 0.028) * sat(H / 0.2), rv = Math.min(rc, H) + 0.01, Hs = Math.max(0, H - rv), wr = wb - S.tumble * Hs, ye = yl + Hs + rv;
    const nb = sat((e + c[0]) / c[0] * 1.6), nr = x > 0 ? S.noseRows : S.tailRows, f = (a, b) => a + (b - a) * nb, ay = arch(x);
    const low = [[0.6, yb], [0.93, yb], [0.978, yb + f(0.05, 0.03)], [0.992, yb + f(0.22, nr[0]) * h], [1, yb + f(0.5, nr[1]) * h], [0.998, yb + f(0.75, nr[2]) * h], [0.988, f(ys - 0.03, yb + nr[3] * h)], [0.975, ys], [0.975, ys]];
    const out = {}, put = (tag, px, y, z) => { out[tag] = [px, y, z]; };
    low.forEach(([k, y], j) => put(ROWS[j], x, j < LOWER ? Math.min(Math.max(y, ay), ys - 0.03 + j * 0.003) : y, W * k));
    put('belt', x, yl, wb);
    for (const [tag, t] of [['s1', 0.06], ['s2', 0.5], ['s4', 0.93], ['s5', 1]]) put(tag, x - sw * t, yl + Hs * t, wb + (wr - wb) * t + S.bow * 4 * t * (1 - t) * sat(H / 0.3));
    for (const [tag, a] of [['c1', 0.52], ['c2', 1.05], ['c3', 1.5708]]) put(tag, x - sw, yl + Hs + rv * Math.sin(a), wr - rc * (1 - Math.cos(a)));
    for (const [tag, s] of [['t1', 0.9], ['t2', 0.55], ['t4', 0], ...extra.map((v, i) => ['e' + i, v])]) put(tag, x - sw * s * s, ye + (yt - ye) * (1 - s * s), (wr - rc) * s);
    // the ends: the plan closes as a superellipse, the profile is drawn in towards the bumper line
    const pz = plan(x), g = superEnd((e + c[2]) / c[2], c[3]);
    for (const k in out) { const p = out[k]; p[2] *= pz; p[1] = p[1] > c[6] ? c[6] + (p[1] - c[6]) * (c[4] + (1 - c[4]) * g) : c[6] - (c[6] - p[1]) * (c[5] + (1 - c[5]) * g); }
    return out;
  }
  return { S, half, rows, plan, top, belt, arch, H: (x) => Math.max(0, top(x) - crown(x) - belt(x)) };
}

// Stations, front to rear. Near: the ends by plan width, every arch point, three stations 6 mm apart at each
// shut line, the edges of every pane and pillar, then filled to `step`. Far: the corners of the silhouette only.
function stations(sh, far) {
  const S = sh.S, half = sh.half, xs = [], G = 0.006;
  const add = (x, o) => { if (!xs.some((s) => Math.abs(s.x - x) < (o ? 1e-4 : 0.016))) xs.push({ x, ...o }); };
  const gap = (x, kind) => { add(x + G, {}); add(x, { gap: kind }); add(x - G, {}); };
  if (!far) { for (const x of S.gaps) gap(x, 'side'); gap(half - S.bonnetEdge, 'deck'); gap(S.XD - 0.04, 'deck'); }
  for (const [c, s, a, b] of [[S.capF, 1, S.lampIn, S.lampOut], [S.capR, -1, S.tailIn, S.tailOut]]) {
    for (const f of far ? [0, a, b] : [0, a - 0.2, a - 0.03, a, (a + b) / 2 - 0.1, (a + b) / 2 + 0.06, b, 0.975, 0.996]) add(s * (half - c[0] + c[0] * Math.pow(1 - Math.pow(f, c[1]), 1 / c[1])));
    add(s * (half - c[0]));
  }
  const n = far ? 4 : 8;
  for (const ax of [S.axF, S.axR]) for (let k = 0; k <= n; k++) add(ax + S.archR * Math.cos(k * Math.PI / n));
  for (const x of far ? [S.XA, S.XA - S.dloF, S.XF, S.xB, S.XC, S.XR, S.XD] : [S.XA + 0.03, S.XA - 0.03, S.XA - 0.075, S.XA - S.dloF, S.XF + 0.045, S.XF, S.XF + 0.14, S.XF - 0.1, S.XF - 0.22, S.XR + 0.24, S.XR + 0.11, S.XR - 0.14, S.xB + 0.06, S.xB - 0.06, S.XC, S.XR, S.XR - 0.045, S.XD + 0.05, S.XD]) add(x);
  xs.sort((p, q) => q.x - p.x);
  const step = far ? 0.7 : 0.17;
  for (let i = 0; i < xs.length - 1; i++) { const d = xs[i].x - xs[i + 1].x; if (d > step) { const k = Math.ceil(d / step); for (let j = 1; j < k; j++) xs.splice(i + j, 0, { x: xs[i].x - d * j / k }); i += k - 1; } }
  return xs;
}

// What the cell under row `tag` is made of between two stations (xm: its middle). null: left open.
// An array [finish, inset] draws the cell again set back along x (the lamp bowl, the grille's dark back).
function finish(sh, tag, xm, a, b, far) {
  const S = sh.S, g = a.gap || b.gap, cabin = xm < S.XA && xm > S.XD, pf = sh.plan(xm), nose = xm > sh.half - S.capF[0], tail = xm < -sh.half + S.capR[0];
  const scrF = xm < S.XA - 0.03 && xm > S.XF, scrR = xm < S.XR && xm > S.XD, dlo = xm < S.XA - S.dloF && xm > S.XC;
  const edge = far ? false : (scrF && (xm > S.XA - 0.075 || xm < S.XF + 0.045)) || (scrR && (xm > S.XR - 0.045 || xm < S.XD + 0.05));
  const upper = cabin ? 'paint2' : 'paint', deck = g === 'deck' && !cabin ? 'gap' : null;
  switch (tag) {
    case 't2': case 't4': case 't1':
      if (!far && Math.abs(xm - S.XA) < 0.03) return 'plastic';                        // scuttle under the wipers
      if (scrF || scrR) return far ? 'glassFar' : edge || tag === 't1' ? 'frit' : 'glass';
      return deck || (cabin && xm < S.XF && xm > S.XR ? 'paint2' : 'paint');
    case 'c1': case 'c2': case 'c3': return deck || upper;
    case 's5': return dlo ? 'trim' : upper;
    case 's2': case 's4': return dlo ? (far ? 'glassFar' : Math.abs(xm - S.xB) < 0.06 ? 'frit' : 'glass') : upper;
    case 's1': return dlo ? 'rubber' : upper;
    case 'l1': return 'plastic';
    default: break;
  }
  if (g === 'side') return 'gap';
  const lampRow = tag === 'cr' || tag === 'belt';
  if (nose) {
    if (lampRow && pf > S.lampIn && pf < S.lampOut) return far ? 'lampFar' : ['lens', 'bowl'];
    if (pf < S.lampIn - 0.03 && (tag === 'l6' || tag === 'cr')) return far ? 'plastic' : ['mesh'];
    if (pf < S.lampIn + 0.12 && tag === 'l3') return far ? 'plastic' : ['mesh'];
    if (tag === 'l5' && pf < S.lampIn - 0.03) return 'chrome';
    if (tag === 'l2') return 'plastic';
  }
  if (tail) {
    if (lampRow && pf > S.tailIn && pf < S.tailOut) return far ? 'tailFar' : !S.tailBar && pf < S.tailIn + 0.13 ? ['lens', 'bowl'] : ['lensR', 'bowlR'];
    if (lampRow && pf <= S.tailIn && tag === 'cr' && S.tailBar) return far ? 'tailFar' : ['lensR', 'bowlR'];
    if (tag === 'l2' || tag === 'l3') return 'plastic';
  }
  return 'paint';
}

// Lofts the body into `soup` (src/hk_car_soup.js). Returns the triangle count it added.
export function loftBody(soup, sh, far = false) {
  const tags = far ? FAR_ROWS : ROWS, xs = stations(sh, far), ns = xs.length, nr = tags.length, P = new Float32Array(ns * nr * 3), idx = [];
  xs.forEach((s, i) => { const r = sh.rows(s.x); tags.forEach((t, j) => P.set(r[t], (i * nr + j) * 3)); });
  for (let i = 0; i < ns - 1; i++) for (let j = 0; j < nr - 1; j++) { const a = i * nr + j; idx.push(a, a + 1, a + nr + 1, a, a + nr + 1, a + nr); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P.slice(), 3)); g.setIndex(idx); g.computeVertexNormals();
  const N = g.attributes.normal.array; g.dispose();
  for (let v = 0; v < ns * nr; v++) { // the centre line leans to neither side; a point with no face of its own takes its neighbour's normal
    const k = v * 3, mid = Math.abs(P[k + 2]) < 1e-6, l = Math.hypot(N[k], N[k + 1], mid ? 0 : N[k + 2]);
    if (l > 1e-4) { N[k] /= l; N[k + 1] /= l; N[k + 2] = mid ? 0 : N[k + 2] / l; } else if (v % nr) { N[k] = N[k - 3]; N[k + 1] = N[k - 2]; N[k + 2] = N[k - 1]; } else N[k + 1] = -1;
  }
  // shut lines: the middle station of each triple sinks into the surface
  const top = tags.indexOf('s5');
  xs.forEach((s, i) => { if (!s.gap) return; for (let j = 0; j < nr; j++) if (s.gap === 'side' ? j < top - 3 && j > 0 : j > top && !(s.x < sh.S.XA && s.x > sh.S.XD)) { const v = (i * nr + j) * 3; for (let k = 0; k < 3; k++) P[v + k] -= N[v + k] * 0.011; } });
  const INSET = { bowl: 0.045, bowlR: 0.035, mesh: 0.03 };
  let tris = 0;
  for (let i = 0; i < ns - 1; i++) for (let j = 0; j < nr - 1; j++) {
    const fin = finish(sh, tags[j + 1], (xs[i].x + xs[i + 1].x) / 2, xs[i], xs[i + 1], far);
    if (!fin) continue;
    const a = i * nr + j, quad = [a, a + 1, a + nr + 1, a, a + nr + 1, a + nr];
    for (const name of Array.isArray(fin) ? fin : [fin]) for (const side of [1, -1]) for (let t = 0; t < 6; t += 3) {
      const [p, q, r] = side > 0 ? [quad[t], quad[t + 1], quad[t + 2]] : [quad[t], quad[t + 2], quad[t + 1]];
      if (area(P, p, q, r) < 1e-9) continue;
      const dx = (INSET[name] || 0) * (xs[i].x > 0 ? -1 : 1);
      soup.tri(name, [p, q, r].map((v) => soup.shared(name, side * (v + 1), P[v * 3] + dx, P[v * 3 + 1], side * P[v * 3 + 2], N[v * 3], N[v * 3 + 1], side * N[v * 3 + 2])));
      tris++;
    }
  }
  return tris;
}
function area(P, a, b, c) {
  const ux = P[b * 3] - P[a * 3], uy = P[b * 3 + 1] - P[a * 3 + 1], uz = P[b * 3 + 2] - P[a * 3 + 2], vx = P[c * 3] - P[a * 3], vy = P[c * 3 + 1] - P[a * 3 + 1], vz = P[c * 3 + 2] - P[a * 3 + 2];
  return Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
}
