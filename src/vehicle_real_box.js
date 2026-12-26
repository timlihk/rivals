// The modelled box truck's cargo box was a plain white block. A dry-freight body is built of panels: aluminium top
// and bottom rails, corner posts, side posts every 60 cm with a seam between them, and at the rear two doors with
// their lock rods, keepers and hinges. They are added here as trim on the box's own faces (measured once from the
// model), and the box paint takes the road film a working lorry carries: grey low down and on the rear, streaks
// under the roof rail. Drawn only; the truck's collision box is unchanged.
import { rbox, tube } from './vehicle_heavy_geo.js';
import { trim } from './vehicle_heavy_wear.js';
import { fbm } from './vehicle_look.js';

// posts: side posts between the corner posts; out: how far the trim stands off the panel (m);
// film: [base, low (at the sill, fading over `rise` m), rear, under the roof rail] dirt levels added to the paint's own.
export const REAL_BOX = Object.freeze({ posts: 6, out: 0.012, rail: [0.07, 0.11], film: [0.1, 0.42, 0.26, 0.2], rise: 1.1 });
const B = REAL_BOX;
const bounds = new WeakMap();

// The cargo box's faces in vehicle space: { x0, x1 (front), y0, y1, hw, rear }.
export function boxFaces(model, boxFront) {
  if (bounds.has(model)) return bounds.get(model);
  const row = model.levels.near.paint.find((r) => r.role === 'paint_box');
  if (!row) return null;
  const p = row.g.attributes.position, n = row.g.attributes.normal, f = { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity, hw: 0, rear: Infinity };
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    if (!(x < boxFront)) continue;
    f.rear = Math.min(f.rear, x);
    if (Math.abs(n.getZ(i)) > 0.9 && Math.abs(z) > f.hw - 0.03) { f.hw = Math.max(f.hw, Math.abs(z)); f.x0 = Math.min(f.x0, x); f.x1 = Math.max(f.x1, x); f.y0 = Math.min(f.y0, y); f.y1 = Math.max(f.y1, y); }
  }
  const ok = Number.isFinite(f.x0) && f.x1 - f.x0 > 1 && f.y1 - f.y0 > 0.8;
  bounds.set(model, ok ? f : null);
  return bounds.get(model);
}

// Dirt added to a box vertex's own: p its place, nx its normal's x.
export function boxFilm(f, p, nx) {
  const low = Math.max(0, 1 - (p[1] - f.y0) / B.rise), rear = nx < -0.5 && p[0] < f.x0 + 0.1 ? B.film[2] : 0, high = p[1] > f.y1 - 0.35 ? B.film[3] : 0;
  return B.film[0] + B.film[1] * low * low + rear + high * fbm(p[0] * 3.1, 1.7, p[2] * 2.3);
}

// near: the full set; the far shell keeps the rails and posts so the box does not go blank at a distance.
export function dressBox(P, f, near) {
  const len = f.x1 - f.x0, xm = (f.x0 + f.x1) / 2, h = f.y1 - f.y0, ym = (f.y0 + f.y1) / 2, A = (g) => trim(P, g, near ? 'aluDull' : 'alu');
  for (const s of [-1, 1]) {
    const z = s * (f.hw + B.out / 2);
    A(rbox(len + 0.02, B.rail[0], B.out + 0.01, xm, f.y1 - B.rail[0] / 2, z, 0, 0));
    A(rbox(len + 0.02, B.rail[1], B.out + 0.014, xm, f.y0 + B.rail[1] / 2, z, 0, 0));
    for (const x of [f.x0 + 0.04, f.x1 - 0.04]) A(rbox(0.08, h, B.out + 0.012, x, ym, z, 0, 0));
    for (let k = 1; k <= B.posts; k++) {
      const x = f.x0 + (k * len) / (B.posts + 1);
      A(rbox(0.06, h - B.rail[0] - B.rail[1], B.out, x, ym + (B.rail[1] - B.rail[0]) / 2, z, 0, 0));
      if (near) for (const dx of [-0.045, 0.045]) trim(P, rbox(0.005, h - 0.26, 0.003, x + dx, ym, s * (f.hw + 0.002), 0, 0), 'dark');
    }
    if (!near) continue;
    trim(P, rbox(len - 0.2, 0.005, 0.003, xm, f.y0 + h * 0.52, s * (f.hw + 0.002), 0, 0), 'dark'); // the panels' seam
    for (const x of [f.x0 + 0.5, xm, f.x1 - 0.4]) trim(P, rbox(0.08, 0.04, 0.02, x, f.y0 + 0.05, s * (f.hw + 0.02), 0, 0), x === xm ? 'marker' : 'lensAmber');
  }
  // the rear: a steel frame, two doors meeting in the middle, lock rods with keepers, hinges
  const X = f.rear - B.out / 2, dw = f.hw - 0.07, y0 = f.y0 + 0.1, y1 = f.y1 - 0.09;
  trim(P, rbox(B.out + 0.02, 0.09, 2 * f.hw, X, f.y1 - 0.045, 0, 0, 0), 'steel');
  trim(P, rbox(B.out + 0.02, 0.1, 2 * f.hw, X, f.y0 + 0.05, 0, 0, 0), 'steel');
  for (const s of [-1, 1]) trim(P, rbox(B.out + 0.02, h, 0.07, X, ym, s * (f.hw - 0.035), 0, 0), 'steel');
  trim(P, rbox(0.004, y1 - y0, 0.014, f.rear - 0.003, (y0 + y1) / 2, 0, 0, 0), 'dark');
  if (!near) return;
  for (const s of [-1, 1]) {
    for (const y of [y0 + 0.2, (y0 + y1) / 2, y1 - 0.2]) A(rbox(0.024, 0.08, 0.15, X - 0.006, y, s * (dw - 0.03), 0, 0));
    for (const zz of [0.2, dw - 0.3]) {
      trim(P, tube([[X - 0.022, f.y0 + 0.02, s * zz], [X - 0.022, f.y1 - 0.03, s * zz]], 0.012, 6, true), 'chrome');
      for (const y of [f.y0 + 0.05, f.y1 - 0.06]) trim(P, rbox(0.035, 0.06, 0.055, X - 0.014, y, s * zz, 0, 0), 'dark');
      trim(P, rbox(0.026, 0.03, 0.17, X - 0.028, f.y0 + h * 0.36, s * (zz + 0.07), 0, 0), 'aluDull');
    }
  }
}
