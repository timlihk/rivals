// What turns the two box buildings of The Peak into architecture, drawn only (no colliders, so the pinned
// collision set and the nav graph are untouched): every window opening glazed in bays between mullions with
// a stone sill, a glazed transom over every doorway, glass door leaves folded back against the outside wall,
// steel-and-glass canopies on tie rods over the ground-floor doors, a dark stone plinth, bronze string courses
// at every storey, and a skirting inside. All of it is worked out from the list of walls and openings that
// src/peak_buildings.js records as it builds them, so a changed opening carries its dressing with it.
import { rodGeo } from './geo.js';
import { noCast } from './peak_far.js';
import { PEAK_LEVELS as L } from './peak_config.js';

const NO = { collide: false };
// A box on a wall that runs along `axis` at the fixed coordinate `at`: centre c along the wall, len along it,
// dep across it.
export const onWall = (b, mat, axis, at, c, y, len, h, dep) => (axis === 'x' ? b.box(mat, c, y, at, len, h, dep, NO) : b.box(mat, at, y, c, dep, h, len, NO));
// A point (along, across) of a wall as world x, z.
export const wallXZ = (axis, at, c, off = 0) => (axis === 'x' ? [c, at + off] : [at + off, c]);

// The stretches of a wall between the openings (and shop bays) that `cut` accepts: [[s0, s1], ...].
export function solidSpans(w, cut, bays = true) {
  const gaps = w.ops.filter(cut).map((o) => [o.c - o.w / 2, o.c + o.w / 2]);
  if (bays) for (const g of w.bays) gaps.push([g.c - g.w / 2 - 0.25, g.c + g.w / 2 + 0.25]);
  gaps.sort((p, q) => p[0] - q[0]);
  const out = [];
  let cur = w.a0;
  for (const [g0, g1] of gaps) { if (g0 - cur > 0.05) out.push([cur, g0]); cur = Math.max(cur, g1); }
  if (w.a1 - cur > 0.05) out.push([cur, w.a1]);
  return out;
}

// Panes between mullions filling s0..s1, y0..y1 in the wall plane.
function glazeBand(b, P, w, s0, s1, y0, y1, module = 1.5, mat = P.glazing) {
  const n = Math.max(1, Math.round((s1 - s0) / module)), bw = (s1 - s0) / n, mid = (y0 + y1) / 2, h = y1 - y0;
  for (let i = 0; i < n; i++) onWall(b, mat, w.axis, w.at, s0 + (i + 0.5) * bw, mid, bw - 0.05, h - 0.04, 0.03);
  for (let i = 1; i < n; i++) onWall(b, P.frame, w.axis, w.at, s0 + i * bw, mid, 0.055, h, 0.1);
}

// A glass door leaf folded back flat against the outside face, hinge at `hinge`, running `dir` along the wall.
function doorLeaf(b, P, w, hinge, dir, y) {
  const lw = 0.95, lh = 2.62, c = hinge + dir * (lw / 2 + 0.02), at = w.at + w.out * (w.t / 2 + 0.07), f = 0.06;
  onWall(b, P.glazingFixed, w.axis, at, c, y + lh / 2 + 0.03, lw - 2 * f, lh - 2 * f, 0.024);
  for (const e of [-1, 1]) onWall(b, P.frame, w.axis, at, c + e * (lw / 2 - f / 2), y + lh / 2 + 0.03, f, lh, 0.045);
  for (const yy of [0.03 + f / 2, lh + 0.03 - f / 2, 0.24]) onWall(b, P.frame, w.axis, at, c, y + yy, lw - 2 * f, yy === 0.24 ? 0.3 : f, 0.045);
  onWall(b, P.galv, w.axis, at + w.out * 0.05, c + dir * (lw / 2 - 0.14), y + 1.15, 0.03, 0.62, 0.03);
}

// Steel-and-glass canopy over a doorway, hung from the wall on two tie rods.
function canopy(b, P, w, c, len, y, proj = 1.7) {
  const face = w.at + w.out * (w.t / 2), mid = face + w.out * proj / 2, steel = noCast(P.frame);
  onWall(b, steel, w.axis, face + w.out * (proj - 0.04), c, y, len, 0.14, 0.08);
  onWall(b, steel, w.axis, face + w.out * 0.05, c, y, len, 0.14, 0.1);
  const n = Math.max(2, Math.round(len / 1.5));
  for (let i = 0; i <= n; i++) onWall(b, steel, w.axis, mid, c - len / 2 + (len * i) / n, y, 0.06, 0.1, proj);
  onWall(b, noCast(P.glazingFixed), w.axis, mid, c, y + 0.07, len - 0.1, 0.03, proj - 0.1);
  for (const e of [-1, 1]) {
    const a = c + e * (len / 2 - 0.2), [x0, z0] = wallXZ(w.axis, face, a), [x1, z1] = wallXZ(w.axis, face + w.out * (proj - 0.1), a);
    b.add(noCast(P.galv), rodGeo(x0, y + 1.15, z0, x1, y + 0.08, z1, 0.018, 6));
  }
}

export function dressFacades(b, M, P, walls) {
  for (const w of walls) {
    const ground = w.y0 === L.plazaY, yT = w.y0 + w.h;
    for (const op of w.ops) {
      const s0 = op.c - op.w / 2, s1 = op.c + op.w / 2, yb = w.y0 + op.y;
      if (op.y > 0) {
        glazeBand(b, P, w, s0, s1, yb, yb + op.h, 2.2);
        if (w.out) onWall(b, P.paveBand, w.axis, w.at + w.out * (w.t / 2 + 0.03), op.c, yb - 0.035, op.w + 0.18, 0.07, 0.14);
        continue;
      }
      if (op.h >= 3 && op.h <= 3.5) { // doorway: glazed transom above head height
        onWall(b, P.frame, w.axis, w.at, op.c, w.y0 + 2.72, op.w, 0.07, 0.1);
        glazeBand(b, P, w, s0, s1, w.y0 + 2.755, yb + op.h, 1.6, P.glazingFixed);
      }
      if (!w.out || !ground || op.h > 3.5) continue;
      const free = solidSpans(w, () => true);
      for (const dir of [-1, 1]) {
        const hinge = op.c + dir * (op.w / 2 + 0.09), end = hinge + dir * 1.0;
        if (free.some(([a, c]) => Math.min(hinge, end) >= a + 0.05 && Math.max(hinge, end) <= c - 0.05)) doorLeaf(b, P, w, hinge, dir, w.y0);
      }
      canopy(b, P, w, op.c, op.w + 1.2, w.y0 + 3.42);
    }
    if (!w.out) continue;
    // plinth course outside, skirting inside
    if (ground) for (const [a, c] of solidSpans(w, (o) => o.y === 0)) onWall(b, P.paveBand, w.axis, w.at + w.out * (w.t / 2 + 0.025), (a + c) / 2, w.y0 + 0.26, c - a, 0.52, 0.05);
    // string courses at each storey head
    const ext = w.axis === 'x' ? 0.33 : 0.19;
    for (let y = w.y0 + 4; y <= yT + 0.01; y += 4) {
      onWall(b, noCast(P.canopyBronze), w.axis, w.at + w.out * (w.t / 2 + 0.07), (w.a0 + w.a1) / 2, y - 0.17, w.a1 - w.a0 + 2 * ext, 0.34, 0.14);
      onWall(b, noCast(P.frame), w.axis, w.at + w.out * (w.t / 2 + 0.1), (w.a0 + w.a1) / 2, y + 0.025, w.a1 - w.a0 + 2 * ext, 0.05, 0.2);
    }
  }
}
