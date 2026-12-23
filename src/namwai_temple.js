// Exterior geometry of Nam Wai Tin Hau Temple (OSM 446656790): terraced red-brick forecourt with steps,
// double-hall red brick-tile walls with flush gable end-walls, white frieze, emerald-green glazed
// cylindrical-tile pitched gable roofs with ornate ridge/finials, recessed entrance porch with blank
// horizontal plaque and lanterns, green-mullioned windows, and side incense pavilion (exterior only, zero text).
import { BD } from './namwai_backdrop_tune.js';

// Double-sided pitched hip roof with slight corner upturn (FrontSide upper & lower faces).
function hipRoof(t, at, y0, y1, hx, hz, ridge, lift) {
  const P = (lx, y, lz) => { const [x, z] = at(lx, lz); return [x, y, z]; };
  const a = P(-hx, y0 + lift, -hz), b = P(hx, y0 + lift, -hz), c = P(hx, y0 + lift, hz), d = P(-hx, y0 + lift, hz);
  const m1 = P(0, y0, -hz), m2 = P(hx, y0, 0), m3 = P(0, y0, hz), m4 = P(-hx, y0, 0), r0 = P(0, y1, -ridge), r1 = P(0, y1, ridge);
  for (const [p, q, r] of [[b, m2, r0], [m2, r1, r0], [m2, c, r1], [d, m4, r1], [m4, r0, r1], [m4, a, r0], [c, m3, r1], [m3, d, r1], [a, m1, r0], [m1, b, r0]]) {
    t.tri(p, q, r);
    t.tri(p, q, r, false);
  }
}

// Traditional pitched gable roof along local z with slight upturned corner eaves and cylindrical tile-rib rows.
function gableRoof(t, at, rot, y0, y1, x0, x1, hz, lift, ribs = 14) {
  const [c, s] = rot, xm = (x0 + x1) / 2, P = (lx, y, lz) => { const [x, z] = at(lx, lz); return [x, y, z]; };
  const f0 = P(x1, y0 + lift, -hz), fm = P(x1, y0, 0), f1 = P(x1, y0 + lift, hz);
  const b0 = P(x0, y0 + lift, -hz), bm = P(x0, y0, 0), b1 = P(x0, y0 + lift, hz);
  const r0 = P(xm, y1, -hz), r1 = P(xm, y1, hz), rm = P(xm, y1, 0);
  const faces = [
    [f0, fm, rm], [f0, rm, r0], [fm, f1, r1], [fm, r1, rm],
    [b1, bm, rm], [b1, rm, r1], [bm, b0, r0], [bm, r0, rm],
  ];
  for (const [p, q, r] of faces) { t.tri(p, q, r); t.tri(p, q, r, false); }
  const half = (x1 - x0) / 2, ry = Math.atan2(y1 - y0, half);
  for (let i = 0; i <= ribs; i++) {
    const lz = -hz + 0.18 + (i / ribs) * (hz * 2 - 0.36);
    const eaveLift = lift * Math.max(0, (Math.abs(lz) / hz - 0.55) / 0.45);
    for (const dir of [-1, 1]) {
      const steps = 3;
      for (let k = 0; k < steps; k++) {
        const t0 = k / steps, t1 = (k + 1) / steps;
        const p0 = P(xm + dir * half * t0, y1 - (y1 - y0 - eaveLift) * t0 + 0.04, lz - 0.04);
        const p1 = P(xm + dir * half * t1, y1 - (y1 - y0 - eaveLift) * t1 + 0.04, lz - 0.04);
        const p2 = P(xm + dir * half * t1, y1 - (y1 - y0 - eaveLift) * t1 + 0.04, lz + 0.04);
        const p3 = P(xm + dir * half * t0, y1 - (y1 - y0 - eaveLift) * t0 + 0.04, lz + 0.04);
        const nxl = dir * Math.sin(ry), nyl = Math.cos(ry);
        t.quad(dir > 0 ? [p3, p2, p1, p0] : [p0, p1, p2, p3], [c * nxl, nyl, -s * nxl]);
      }
    }
  }
}

// Triangular red-brick gable wall filling flush beneath a pitched roof at lz = ±hz (zero protruding cubes).
function gableEnd(B, m, at, ry, x0, x1, y0, y1, lz, sign) {
  const xm = (x0 + x1) / 2, P = (lx, y, off) => { const [x, z] = at(lx, lz + off); return [x, y, z]; };
  const tri = B.get(m.hall);
  const a0 = P(x0, y0, 0), b0 = P(x1, y0, 0), pk0 = P(xm, y1 - 0.04, 0);
  const a1 = P(x0, y0, -sign * 0.24), b1 = P(x1, y0, -sign * 0.24), pk1 = P(xm, y1 - 0.04, -sign * 0.24);
  if (sign > 0) { tri.tri(a0, b0, pk0); tri.tri(b1, a1, pk1); } else { tri.tri(b0, a0, pk0); tri.tri(a1, b1, pk1); }
}

// Ornate emerald & pale ceramic ridge beam with sleek upturned horn finials and central vermilion pearl.
function templeRidge(box, rx, y, rz, len, withPearl = true) {
  box('templeRoof', 0.26, len + 0.35, y - 0.06, y + 0.20, rx, rz);
  box('plaster0', 0.16, len + 0.1, y + 0.20, y + 0.31, rx, rz);
  for (const e of [-1, 1]) {
    box('templeRoof', 0.26, 0.32, y + 0.08, y + 0.44, rx, rz + e * (len / 2 + 0.16));
    box('plaster0', 0.16, 0.20, y + 0.38, y + 0.56, rx, rz + e * (len / 2 + 0.24));
  }
  if (withPearl) box('red', 0.26, 0.30, y + 0.24, y + 0.54, rx, rz);
}

export function buildTemple(B, L, H, m) {
  const w = L.landmarks.worship[0];
  if (!w) return;
  const T = BD.temple, { cx, cz, hw, hd, ang } = w.box, base = H(cx, cz) + 0.1, ry = -ang, c = Math.cos(ry), s = Math.sin(ry);
  const at = (lx, lz) => [cx + lx * c + lz * s, cz - lx * s + lz * c];
  const matOf = (k) => (k === 'plaster0' ? m.plaster[0] : m[k]);
  const box = (k, wd, d, y0, y1, lx, lz) => { const [x, z] = at(lx, lz); B.get(matOf(k)).box(x, z, wd, d, y0, y1, ry); };
  const fx = hw - T.inset, fz = hd - T.inset, y0 = base + T.plinth + 0.28, y1 = y0 + T.wall;

  // 1. Granite terrace platform & red brick-tile main hall + lower front entrance hall
  box('wall', hw * 2 + 6.2, hd * 2 + 1.8, base - 2.4, y0, 1.8, 0);
  box('hall', fx + 0.9, fz * 2, y0, y1 - 0.32, -fx / 2 + 0.25, 0);
  box('plaster0', fx + 0.94, fz * 2 + 0.04, y1 - 0.32, y1, -fx / 2 + 0.25, 0);
  const py1 = y1 - 0.50, px0 = 0.2, px1 = fx + 0.55, pex = px1 + T.eave * 0.85, pez = fz + 0.65;
  box('hall', px1 - px0, fz * 1.92, y0, py1 - 0.26, (px0 + px1) / 2, 0);
  box('plaster0', px1 - px0 + 0.04, fz * 1.92 + 0.04, py1 - 0.26, py1, (px0 + px1) / 2, 0);
  for (const e of [-1, 1]) box('hall', 1.15, 0.42, y0, py1, px1 + 0.35, e * (fz * 0.96 - 0.21));
  for (const e of [-1, 1]) {
    gableEnd(B, m, at, ry, -fx - 0.2, 0.70, y1, y1 + T.ridgeH, e * fz, e);
    gableEnd(B, m, at, ry, px0, px1, py1, py1 + 1.55, e * (fz * 0.96), e);
  }

  // 2. Emerald-green glazed cylindrical-tile pitched gable roofs + ornate ridges
  const ex = fx + T.eave, ez = hd + T.eave, ridgeY = y1 + T.ridgeH;
  gableRoof(B.get(m.templeRoof), at, [c, s], y1, ridgeY, -ex - 0.1, 0.95, ez, T.lift, 16);
  templeRidge(box, (-ex - 0.1 + 0.95) / 2, ridgeY, 0, ez * 1.94, true);
  box('plaster0', fx + 0.8, fz * 1.88, y1 - 0.14, y1, -fx / 2 + 0.25, 0);
  const pRidgeY = py1 + 1.55;
  gableRoof(B.get(m.templeRoof), at, [c, s], py1, pRidgeY, px0 - 0.25, pex, pez, T.lift * 0.75, 14);
  templeRidge(box, (px0 - 0.25 + pex) / 2, pRidgeY, 0, pez * 1.90, false);
  box('plaster0', px1 - px0 + 0.3, fz * 1.80, py1 - 0.14, py1, (px0 + px1) / 2, 0);

  // 3. Recessed entrance doorway, granite surround, blank plaque, lanterns & green-mullioned side windows
  box('dark', 0.28, T.door[0], y0, y0 + T.door[1], px1 + 0.02, 0);
  box('wall', 0.36, T.door[0] + 0.9, y0, y0 + 0.16, px1 + 0.22, 0);
  for (const e of [-1, 1]) {
    box('wall', 0.34, 0.26, y0, y0 + T.door[1] + 0.26, px1 + 0.08, e * (T.door[0] / 2 + 0.13));
    box('red', 0.32, 0.32, y0 + T.door[1] + 0.10, y0 + T.door[1] + 0.54, px1 + 0.60, e * (T.door[0] / 2 + 0.45));
  }
  box('wall', 0.34, T.door[0] + 0.58, y0 + T.door[1], y0 + T.door[1] + 0.28, px1 + 0.08, 0);
  box('eave', 0.12, 1.95, y0 + T.door[1] + 0.36, y0 + T.door[1] + 0.92, px1 + 0.12, 0);
  box('plaster0', 0.14, 1.75, y0 + T.door[1] + 0.44, y0 + T.door[1] + 0.84, px1 + 0.14, 0);
  for (const lz of [-3.3, 3.3]) {
    box('dark', 0.16, 1.15, y0 + 1.05, y0 + 2.45, px1 + 0.04, lz);
    box('wall', 0.22, 1.32, y0 + 0.98, y0 + 1.06, px1 + 0.08, lz);
    box('wall', 0.22, 1.32, y0 + 2.44, y0 + 2.52, px1 + 0.08, lz);
    for (let k = -2; k <= 2; k++) box('templeRoof', 0.12, 0.05, y0 + 1.06, y0 + 2.44, px1 + 0.11, lz + k * 0.22);
  }

  // 4. Small green-roofed incense pavilion (side shrine) on forecourt
  const ix = px1 + 2.55, iz = -(hd - 1.35), ipY = y0 + 2.15;
  box('hall', 1.45, 1.45, y0, y0 + 0.72, ix, iz);
  box('dark', 0.85, 0.85, y0 + 0.72, y0 + 1.28, ix, iz);
  for (const dx of [-0.62, 0.62]) for (const dz of [-0.62, 0.62]) box('red', 0.14, 0.14, y0 + 0.72, ipY, ix + dx, iz + dz);
  hipRoof(B.get(m.templeRoof), (dx, dz) => at(ix + dx, iz + dz), ipY, ipY + 0.92, 1.15, 1.15, 0.35, 0.14);
  box('plaster0', 0.22, 0.45, ipY + 0.88, ipY + 1.06, ix, iz);

  // 5. Forecourt red-brick perimeter wall with vermilion coping & 6 steps descending to the slope
  for (const e of [-1, 1]) {
    const wz = e * (hd * 0.56 + 1.35);
    box('hall', 0.28, hd * 0.78, y0, y0 + 0.96, hw + 2.8, wz);
    box('eave', 0.36, hd * 0.78 + 0.08, y0 + 0.96, y0 + 1.08, hw + 2.8, wz);
    box('hall', 0.42, 0.42, y0, y0 + 1.25, hw + 2.8, e * 1.45);
    box('eave', 0.48, 0.48, y0 + 1.25, y0 + 1.36, hw + 2.8, e * 1.45);
    box('hall', 4.4, 0.28, y0, y0 + 0.96, hw + 0.65, e * (hd + 0.72));
    box('eave', 4.48, 0.36, y0 + 0.96, y0 + 1.08, hw + 0.65, e * (hd + 0.72));
  }
  for (let i = 0; i < 6; i++) {
    const sy = y0 - (i + 1) * 0.22;
    box('wall', 0.50, 2.7, sy - 0.7, sy, hw + 3.05 + i * 0.44, 0);
  }
}
