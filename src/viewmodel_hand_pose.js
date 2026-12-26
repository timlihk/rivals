// Finger poses for the first-person glove hands (viewmodel_hand.js), pure maths (no three.js, no DOM).
// Canonical hand frame: wrist at the origin, +Y toward the knuckles, +Z out of the back of the hand (the palm
// faces -Z), thumb on +X * ts (ts = +1 / -1). Grips are fitted by contact: the gripped part of the weapon is
// an occupancy grid (Occ) in the hand's axes with its origin at the grip point; the palm is lowered onto it,
// then every finger closes joint by joint until its pad touches, and the thumb swings in and closes the same
// way. So fingers neither float off nor pass through whatever shape the weapon has there.

// Metric hand (m), right-hand-like with the thumb on +X: the joints of the glove mesh as tools/handsnew/prep.py found
// them (ARM_MESH.rig.hand; test/hand_mesh.test.mjs holds the two together). k: knuckle (MCP pivot); len: phalanx lengths;
// r / rt: radius at the knuckle / tip. thumb.p: base joint, dir: rest direction, toward: the way it flexes.
// palm: half-width and half-thickness at the wrist and at the cuff end (fore), cuff length, half-widths on
// the thumb (xr) and little-finger (xl) side at the knuckles, back / front thickness there, `past` = how far
// the palm runs beyond the knuckle pivots, zPalm = palm surface of the mesh at rest; press: how far the padded palm gives against a grip (seating uses zPalm + press).
export const HAND = {
  fingers: [
    { k: [0.034, 0.0868, -0.0045], len: [0.0406, 0.0238, 0.0207], r: 0.0096, rt: 0.0078 },
    { k: [0.0109, 0.0894, 0.002], len: [0.0448, 0.0273, 0.0218], r: 0.0104, rt: 0.0085 },
    { k: [-0.0123, 0.0871, -0.0001], len: [0.0414, 0.0255, 0.0212], r: 0.0101, rt: 0.0082 },
    { k: [-0.0305, 0.0811, -0.0075], len: [0.0323, 0.0188, 0.0186], r: 0.0089, rt: 0.0067 },
  ],
  thumb: { p: [0.0329, 0.0198, -0.0078], dir: [0.62, 0.72, -0.3], toward: [0, 0, -1], len: [0.044, 0.0279, 0.0247], r: [0.0185, 0.0118, 0.0104, 0.0092] },
  palm: { wrist: [0.029, 0.0185], fore: [0.0335, 0.0265], cuff: 0.062, xr: 0.0425, xl: 0.0395, back: 0.0125, front: 0.0205, past: 0.006, zPalm: -0.022, press: 0.005 },
  web: { c: [0.043, 0.05, -0.012], r: [0.019, 0.027, 0.0095] },
};

const norm = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);

// Occupancy grid over an axis-aligned box [mn, mx] with cubic cells.
export class Occ {
  constructor(mn, mx, cell) {
    this.o = mn; this.cell = cell; this.mx = mx;
    this.n = [0, 1, 2].map((k) => Math.max(1, Math.ceil((mx[k] - mn[k]) / cell)));
    this.grid = new Uint8Array(this.n[0] * this.n[1] * this.n[2]);
    this.st = new Float64Array(9 * 64);
    this.count = 0;
  }
  mark(x, y, z) {
    const c = this.cell, n = this.n, i = Math.floor((x - this.o[0]) / c), j = Math.floor((y - this.o[1]) / c), k = Math.floor((z - this.o[2]) / c);
    if (i < 0 || j < 0 || k < 0 || i >= n[0] || j >= n[1] || k >= n[2]) return;
    const q = (k * n[1] + j) * n[0] + i;
    if (!this.grid[q]) { this.grid[q] = 1; this.count++; }
  }
  at(x, y, z) {
    const c = this.cell, n = this.n, i = Math.floor((x - this.o[0]) / c), j = Math.floor((y - this.o[1]) / c), k = Math.floor((z - this.o[2]) / c);
    if (i < 0 || j < 0 || k < 0 || i >= n[0] || j >= n[1] || k >= n[2]) return false;
    return this.grid[(k * n[1] + j) * n[0] + i] === 1;
  }
  // Mark a triangle's surface: split at the longest edge until the edges are under a cell; parts wholly
  // outside the box are dropped early. Returns the number of pieces visited (a measure of the work).
  tri(ax, ay, az, bx, by, bz, cx, cy, cz) {
    const st = this.st, o = this.o, m = this.mx, lim2 = (this.cell * 0.9) ** 2;
    st[0] = ax; st[1] = ay; st[2] = az; st[3] = bx; st[4] = by; st[5] = bz; st[6] = cx; st[7] = cy; st[8] = cz;
    let sp = 1, work = 0;
    while (sp > 0) {
      const b = --sp * 9;
      work++;
      const x0 = st[b], y0 = st[b + 1], z0 = st[b + 2], x1 = st[b + 3], y1 = st[b + 4], z1 = st[b + 5], x2 = st[b + 6], y2 = st[b + 7], z2 = st[b + 8];
      if ((x0 < o[0] && x1 < o[0] && x2 < o[0]) || (x0 > m[0] && x1 > m[0] && x2 > m[0]) || (y0 < o[1] && y1 < o[1] && y2 < o[1])
        || (y0 > m[1] && y1 > m[1] && y2 > m[1]) || (z0 < o[2] && z1 < o[2] && z2 < o[2]) || (z0 > m[2] && z1 > m[2] && z2 > m[2])) continue;
      const l01 = (x1 - x0) ** 2 + (y1 - y0) ** 2 + (z1 - z0) ** 2, l12 = (x2 - x1) ** 2 + (y2 - y1) ** 2 + (z2 - z1) ** 2, l20 = (x0 - x2) ** 2 + (y0 - y2) ** 2 + (z0 - z2) ** 2;
      const mxl = Math.max(l01, l12, l20);
      if (mxl <= lim2 || sp >= 61) { this.mark(x0, y0, z0); this.mark(x1, y1, z1); this.mark(x2, y2, z2); this.mark((x0 + x1 + x2) / 3, (y0 + y1 + y2) / 3, (z0 + z1 + z2) / 3); continue; }
      // longest edge u -> v, w opposite: children (u, mid, w) and (mid, v, w)
      const u = mxl === l01 ? 0 : mxl === l12 ? 3 : 6, v = (u + 3) % 9, w = (u + 6) % 9;
      const ux = st[b + u], uy = st[b + u + 1], uz = st[b + u + 2], vx = st[b + v], vy = st[b + v + 1], vz = st[b + v + 2];
      const wx = st[b + w], wy = st[b + w + 1], wz = st[b + w + 2], hx = (ux + vx) / 2, hy = (uy + vy) / 2, hz = (uz + vz) / 2;
      st[b] = ux; st[b + 1] = uy; st[b + 2] = uz; st[b + 3] = hx; st[b + 4] = hy; st[b + 5] = hz; st[b + 6] = wx; st[b + 7] = wy; st[b + 8] = wz;
      st[b + 9] = hx; st[b + 10] = hy; st[b + 11] = hz; st[b + 12] = vx; st[b + 13] = vy; st[b + 14] = vz; st[b + 15] = wx; st[b + 16] = wy; st[b + 17] = wz;
      sp += 2;
    }
    return work;
  }
}

// Joint positions of a finger: out = [K, end of proximal, end of middle, tip] (12 numbers). lean: tilt of
// the finger in the palm plane toward the thumb side (rad); curls: [MCP, PIP, DIP] (rad, + closes).
export function fingerChain(f, ts, lean, curls, out = []) {
  const ux = Math.sin(lean) * ts, uy = Math.cos(lean);
  let x = f.k[0] * ts, y = f.k[1], z = f.k[2], d = 0;
  out[0] = x; out[1] = y; out[2] = z;
  for (let j = 0; j < 3; j++) {
    d += curls[j];
    const c = Math.cos(d), L = f.len[j];
    x += ux * c * L; y += uy * c * L; z -= Math.sin(d) * L;
    out[j * 3 + 3] = x; out[j * 3 + 4] = y; out[j * 3 + 5] = z;
  }
  return out;
}

// Does a phalanx touch? Its start (x, y, z), direction angle d in the finger plane, pad radius r. The
// quarter next to its joint is skipped from sample `from` (it sits where the phalanx before it already rests).
function segTouch(occ, x, y, z, ux, uy, d, L, r, from) {
  const c = Math.cos(d), s = Math.sin(d);
  for (let i = from; i <= 4; i++) {
    const t = (i / 4) * L, px = x + ux * c * t, py = y + uy * c * t, pz = z - s * t;
    if (occ(px, py, pz) || occ(px - ux * s * r, py - uy * s * r, pz - c * r)) return true;
  }
  return false;
}

// Close one finger joint by joint until each phalanx touches. opt: { max: [3], start: [3], step, lean }.
// Returns { curls: [3], hit: [3] }. A joint that never touches stops at max (or follows the joint before it).
export function closeFinger(f, ts, occ, opt = {}) {
  const max = opt.max || [1.5, 1.8, 1.15], start = opt.start || [0, 0, 0], step = opt.step || 0.025, lean = opt.lean || 0;
  const ux = Math.sin(lean) * ts, uy = Math.cos(lean), curls = [0, 0, 0], hit = [false, false, false];
  let x = f.k[0] * ts, y = f.k[1], z = f.k[2], d = 0;
  for (let j = 0; j < 3; j++) {
    const L = f.len[j], r = (f.r + (f.rt - f.r) * (j / 2.5)) * 0.82;
    let a = start[j];
    for (; a < max[j]; a += step) if (segTouch(occ, x, y, z, ux, uy, d + a, L, r, j ? 2 : 1)) { hit[j] = true; break; }
    a = clamp(a, start[j], max[j]);
    curls[j] = a; d += a;
    x += ux * Math.cos(d) * L; y += uy * Math.cos(d) * L; z -= Math.sin(d) * L;
  }
  return { curls, hit };
}

// Thumb direction after flexing by a (rad) from unit dir toward unit e (e perpendicular to dir).
const flex = (dir, e, a) => { const c = Math.cos(a), s = Math.sin(a); return [dir[0] * c + e[0] * s, dir[1] * c + e[1] * s, dir[2] * c + e[2] * s]; };
// Unit vector of `toward` made perpendicular to unit dir (the side the thumb flexes to).
export function flexSide(dir, toward) {
  const k = dir[0] * toward[0] + dir[1] * toward[1] + dir[2] * toward[2];
  const e = [toward[0] - dir[0] * k, toward[1] - dir[1] * k, toward[2] - dir[2] * k];
  if (Math.hypot(e[0], e[1], e[2]) < 1e-5) return norm([dir[1], -dir[0], 1e-3]);
  return norm(e);
}

function thumbTouch(occ, p, dir, e, L, r, from) {
  for (let i = from; i <= 4; i++) {
    const t = (i / 4) * L, x = p[0] + dir[0] * t, y = p[1] + dir[1] * t, z = p[2] + dir[2] * t;
    if (occ(x, y, z) || occ(x + e[0] * r, y + e[1] * r, z + e[2] * r)) return true;
  }
  return false;
}

// Thumb: swing the metacarpal from th.from to th.to until the thumb touches, then close the two joints.
// th: { from, to, toward: [x, y, z] (x for a thumb on +X), max: [mcp, ip], free: [swing 0..1, mcp, ip] }.
// Returns { dir, e (unit, already mirrored by ts), curls: [mcp, ip], hit }.
export function closeThumb(t, ts, th, occ) {
  const P = [t.p[0] * ts, t.p[1], t.p[2]], mir = (v) => [v[0] * ts, v[1], v[2]];
  const A = norm(mir(th.from)), B = norm(mir(th.to)), tw = norm(mir(th.toward || [0, 0, -1]));
  const at = (k) => norm([A[0] + (B[0] - A[0]) * k, A[1] + (B[1] - A[1]) * k, A[2] + (B[2] - A[2]) * k]);
  const L0 = t.len[0], L1 = t.len[1], L2 = t.len[2], r = t.r[1] * 0.8, max = th.max || [0.7, 0.9];
  const ends = (dir, e, c) => {
    const p1 = [P[0] + dir[0] * L0, P[1] + dir[1] * L0, P[2] + dir[2] * L0], d1 = flex(dir, e, c[0]);
    const p2 = [p1[0] + d1[0] * L1, p1[1] + d1[1] * L1, p1[2] + d1[2] * L1];
    return { p1, d1, e1: flex(e, [-dir[0], -dir[1], -dir[2]], c[0]), p2 };
  };
  const N = 30;
  let k = 0, hit = false;
  if (th.tuck) {
    // from the far end back: the furthest swing at which the thumb is clear of the part
    for (k = N; k >= 0; k--) {
      const dir = at(k / N), e = flexSide(dir, tw), s = ends(dir, e, [0, 0]);
      if (!thumbTouch(occ, s.p1, dir, e, L1 + L2 * 0.6, r, 1)) { hit = true; k++; break; }
    }
  } else for (; k <= N; k++) {
    const dir = at(k / N), e = flexSide(dir, tw), s = ends(dir, e, [0, 0]);
    if (thumbTouch(occ, s.p1, dir, e, L1 + L2 * 0.6, r, 1)) { hit = true; break; }
  }
  if (hit && k === 0 && !th.tuck) {
    // it starts inside the part (a body wider than the grip): swing on until it is clear and rest it there
    for (k = 1; k <= N; k++) {
      const dir = at(k / N), e = flexSide(dir, tw), s = ends(dir, e, [0, 0]);
      if (!thumbTouch(occ, s.p1, dir, e, L1 + L2 * 0.6, r, 1)) break;
    }
    if (k > N) hit = false; else k++;
  }
  if (!hit) {
    const f = th.free || [1, 0.2, 0.3], dir = at(f[0]);
    return { dir, e: flexSide(dir, tw), curls: [f[1], f[2]], hit: false };
  }
  const dir = at(Math.max(0, k - 1) / N), e = flexSide(dir, tw), curls = [0, 0];
  let s = ends(dir, e, curls);
  // th.slack: [mcp, ip] a joint takes when it closes to its limit without meeting anything (else it stays there)
  let met = false;
  for (; curls[0] < max[0]; curls[0] += 0.03) { s = ends(dir, e, curls); if (thumbTouch(occ, s.p1, s.d1, s.e1, L1, r, 2)) { met = true; break; } }
  if (!met && th.slack) curls[0] = th.slack[0];
  s = ends(dir, e, curls);
  met = false;
  for (; curls[1] < max[1]; curls[1] += 0.03) {
    const d2 = flex(s.d1, s.e1, curls[1]), e2 = flex(s.e1, [-s.d1[0], -s.d1[1], -s.d1[2]], curls[1]);
    if (thumbTouch(occ, s.p2, d2, e2, L2, t.r[2] * 0.8, 2)) { met = true; break; }
  }
  if (!met && th.slack) curls[1] = th.slack[1];
  return { dir, e, curls: [Math.min(curls[0], max[0]), Math.min(curls[1], max[1])], hit: true };
}

// Height of the wrist above the grip point (along +Z) at which the palm rests on the gripped part: lowered
// from `far` until at least `need` palm sample points are inside it. back: wrist sits this far behind the
// grip point along Y. Returns def when the palm never touches.
export function seatPalm(hand, ts, occ, back, def, need = 3, far = 0.085, near = -0.012) {
  const zp = hand.palm.zPalm + (hand.palm.press || 0);
  for (let s = far; s >= near; s -= 0.001) {
    let n = 0;
    for (let y = 0.03; y <= 0.082; y += 0.0104) for (let x = -0.03; x <= 0.031; x += 0.0122) if (occ(x * ts, y - back, zp + s)) n++;
    if (n >= need) return s + 0.001;
  }
  return def;
}

// Far edge (largest y, about the grip point) of the gripped part under one finger: the strip 6 mm wide at
// x, from 3 to 19 mm below the palm surface zTop. null when nothing is there.
export function farEdge(occ, x, zTop) {
  for (let y = 0.062; y > -0.03; y -= 0.002) {
    let n = 0;
    for (let dx = -0.003; dx <= 0.003; dx += 0.003) for (let z = zTop - 0.003; z > zTop - 0.02; z -= 0.004) if (occ(x + dx, y, z)) n++;
    if (n >= 2) return y;
  }
  return null;
}

// A thing in the hand that is not part of the weapon (what a reloading hand brings: viewmodel_load.js), as occupancy
// in the hand's axes about the grip point: a rod of radius r and half length `half` through the grip point, lying in
// the palm plane along dir [x, y]; flat: its half width across, for a plate (a rod is as wide as it is thick).
export function itemOcc(item) {
  const dx = item.dir[0], dy = item.dir[1], r = item.r, h = item.half, w = item.flat || 0;
  return (x, y, z) => {
    const t = x * dx + y * dy;
    if (t > h || t < -h) return false;
    const a = Math.abs(x * dy - y * dx);
    return w ? a <= w && Math.abs(z) <= r : a * a + z * z <= r * r;
  };
}

// Fit a whole hand onto a grip. occ(x, y, z): occupancy in the hand's axes about the grip point.
// style: { back, seat (default / fixed seat), fixedSeat, lean: [4], max, start, open, fixed: [[3] x 4], item (itemOcc),
// trigger: [3] (index finger laid along the frame; used when trigger = true), thumb: {...} }.
// Returns { back, seat, fingers: [[3] x 4], lean: [4], thumb: { dir, e, curls } }.
export function fitGrip(hand, ts, style, occ, trigger) {
  if (style.item) { const gun = occ, item = itemOcc(style.item); occ = (x, y, z) => item(x, y, z) || gun(x, y, z); }
  const lean = style.lean || [0.05, 0, -0.04, -0.1], zp = hand.palm.zPalm + (hand.palm.press || 0);
  let back = style.back ?? 0.08;
  let seat = style.fixedSeat ? style.seat : seatPalm(hand, ts, occ, back, style.seat ?? 0.03, style.need);
  if (style.autoBack) {
    // put the knuckle line just short of the far edge of what lies under the palm, then seat again
    // (median over the fingers that wrap, so a trigger guard or rail under one finger does not decide it)
    const edges = hand.fingers.map((f) => farEdge(occ, f.k[0] * ts, seat + zp)).filter((e, i) => e !== null && !(trigger && i === 0)).sort((p, q) => p - q);
    if (edges.length) back = clamp(hand.fingers[1].k[1] - edges[(edges.length - 1) >> 1] + (style.edge ?? 0.004), style.autoBack[0], style.autoBack[1]);
    if (!style.fixedSeat) seat = seatPalm(hand, ts, occ, back, style.seat ?? 0.03, style.need);
  }
  // in hand coordinates: the weapon, plus the hand's own palm for the outer phalanges
  const world = (x, y, z) => occ(x, y - back, z + seat);
  const self = (x, y, z) => world(x, y, z) || (y < 0.074 && y > 0 && z > zp - 0.004 && z < 0.01);
  const fingers = hand.fingers.map((f, i) => {
    if (style.fixed) return (style.fixed[i] || style.fixed[0]).slice();
    if (i === 0 && trigger && style.trigger) return capped(f, ts, lean[i], style.trigger, world);
    const r = closeFinger(f, ts, self, { max: style.max, start: style.start, lean: lean[i] });
    if (!r.hit[2] && r.hit[1]) r.curls[2] = Math.min(r.curls[2], r.curls[1] * 0.7);
    if (!r.hit[0] && !r.hit[1] && !r.hit[2] && style.free) return (Array.isArray(style.free[0]) ? style.free[i] : style.free).slice();
    return r.curls.map((a, j) => Math.max((style.start || [0, 0, 0])[j], a * (1 - (style.open || 0))));
  });
  const shifted = (x, y, z) => world(x, y, z);
  const th = style.along ? thumbAlong(style.along, ts, style.thumb, style.alongK) : style.thumb;
  const thumb = th.fixed ? fixedThumb(hand.thumb, ts, th) : closeThumb(hand.thumb, ts, th, shifted);
  return { back, seat, fingers, lean: lean.slice(), thumb };
}

// Thumb sweep for a hand whose grip runs along `along` (hand axes, either sense): the thumb starts held out along
// the part on its own side (no further from the fingers than K.out rad), a little below the palm plane, and swings
// in toward the index finger until it meets the part: it ends lying along what the hand holds.
// K: viewmodel_config.js FP_THUMB_ALONG.
export function thumbAlong(along, ts, base, K) {
  let x = along[0] * ts, y = along[1];
  if (x < 0) { x = -x; y = -y; }
  const a = Math.min(K.out, Math.atan2(x, y));
  return { ...base, from: [Math.sin(a), Math.cos(a), -K.dip[0]], to: [Math.sin(K.in), Math.cos(K.in), -K.dip[1]],
    toward: K.toward, max: K.max, slack: K.slack, free: K.free };
}

// A given finger pose, opened as far as needed to stay clear of the weapon.
function capped(f, ts, lean, want, occ) {
  const r = closeFinger(f, ts, occ, { max: want, lean });
  return r.curls;
}

function fixedThumb(t, ts, th) {
  const dir = norm([th.fixed[0] * ts, th.fixed[1], th.fixed[2]]), tw = norm([(th.toward || [0, 0, -1])[0] * ts, (th.toward || [0, 0, -1])[1], (th.toward || [0, 0, -1])[2]]);
  return { dir, e: flexSide(dir, tw), curls: (th.curls || [0.2, 0.3]).slice(), hit: false };
}

// Blend two fits (a toward b by k) into out (same shape; no allocation).
export function blendFit(a, b, k, out) {
  out.back = a.back + (b.back - a.back) * k; out.seat = a.seat + (b.seat - a.seat) * k;
  for (let i = 0; i < 4; i++) {
    for (let j = 0; j < 3; j++) out.fingers[i][j] = a.fingers[i][j] + (b.fingers[i][j] - a.fingers[i][j]) * k;
    out.lean[i] = a.lean[i] + (b.lean[i] - a.lean[i]) * k;
  }
  const A = a.thumb, B = b.thumb, T = out.thumb, d = T.dir, e = T.e;
  for (let i = 0; i < 3; i++) { d[i] = A.dir[i] + (B.dir[i] - A.dir[i]) * k; e[i] = A.e[i] + (B.e[i] - A.e[i]) * k; }
  const dl = Math.hypot(d[0], d[1], d[2]) || 1;
  d[0] /= dl; d[1] /= dl; d[2] /= dl;
  const dot = d[0] * e[0] + d[1] * e[1] + d[2] * e[2];
  e[0] -= d[0] * dot; e[1] -= d[1] * dot; e[2] -= d[2] * dot;
  const el = Math.hypot(e[0], e[1], e[2]);
  if (el < 1e-5) { e[0] = A.e[0]; e[1] = A.e[1]; e[2] = A.e[2]; } else { e[0] /= el; e[1] /= el; e[2] /= el; }
  T.curls[0] = A.curls[0] + (B.curls[0] - A.curls[0]) * k;
  T.curls[1] = A.curls[1] + (B.curls[1] - A.curls[1]) * k;
  return out;
}

// Spheres [x, y, z, r] covering a fitted hand's fingers, thumb and palm (hand coordinates), so the other
// hand can be fitted around it (two-hand pistol hold).
export function handSpheres(hand, ts, fit) {
  const out = [], pts = [];
  hand.fingers.forEach((f, i) => {
    fingerChain(f, ts, fit.lean[i], fit.fingers[i], pts);
    for (let j = 0; j < 3; j++) for (let t = 0; t <= 1; t += 0.34) out.push([pts[j * 3] + (pts[j * 3 + 3] - pts[j * 3]) * t, pts[j * 3 + 1] + (pts[j * 3 + 4] - pts[j * 3 + 1]) * t, pts[j * 3 + 2] + (pts[j * 3 + 5] - pts[j * 3 + 2]) * t, f.r]);
  });
  for (let y = 0.01; y < 0.085; y += 0.0125) for (let x = -0.026; x <= 0.03; x += 0.014) out.push([x * ts, y, -0.002, 0.0145]);
  const t = hand.thumb, th = fit.thumb;
  for (let s = 0; s <= 1; s += 0.25) out.push([t.p[0] * ts + th.dir[0] * t.len[0] * s, t.p[1] + th.dir[1] * t.len[0] * s, t.p[2] + th.dir[2] * t.len[0] * s, t.r[0]]);
  return out;
}

export const emptyFit = () => ({ back: 0.08, seat: 0.03, fingers: [[0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0]], lean: [0, 0, 0, 0], thumb: { dir: [0, 1, 0], e: [0, 0, -1], curls: [0, 0] } });
