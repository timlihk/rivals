// Headland Park kiosks: what makes a painted box read as a built hut. Board-and-batten walls with corner
// boards, an eaves fascia under a thin zinc roof with a gutter and downpipe, a pitched awning on two stays in
// place of a slab canopy, a service door with a step, a louvre vent and a conduit run. Every piece is drawn
// only (no colliders) in materials the park already has, so the hut's own box stays its one collider and no
// batch is added. Walls are axis-aligned: a wall is named by its axis ('x': the wall faces along x) and side.
import { boxGeo } from './geo.js';

export const OP_KIOSK = Object.freeze({
  batten: [0.42, 0.05, 0.028],         // m: batten spacing, width, how far it stands off the wall
  corner: 0.1, fascia: [0.2, 0.03],    // corner board; eaves fascia height and stand-off
  roof: [0.3, 0.05],                   // roof sheet: overhang, thickness
  awning: [1.25, 0.58, 0.035, 0.14],   // run out from the wall, drop over that run, sheet thickness, valance height
  door: [0.86, 2.02, 0.07],            // service door leaf w, h, frame width
  louvre: [0.6, 0.36, 5],              // vent w, h, blades
  plinth: [0.2, 0.035],                // base course height, stand-off
  window: [0.9, 0.62, 0.06, 4],        // barred side window w, h, frame width, bars
});
const K = OP_KIOSK;
// a drawn-only box, straight into the material's batch (b.box would walk the collider and registry path for each of ~600 pieces)
const put = (b, mat, x, y, z, w, h, d) => b.add(mat, boxGeo(w, h, d).translate(x, y, z));

// A box on the wall plane: `along` runs along the wall, `out` is metres off the wall face (centre), t its thickness.
function onWall(b, mat, W, along, y, out, len, h, t) {
  const off = W.at + W.side * out;
  if (W.axis === 'x') put(b, mat, off, y, along, t, h, len); else put(b, mat, along, y, off, len, h, t);
}

// Battens up a wall between a0 and a1 (skipping [skip0, skip1]), from y0 to y1.
export function battens(b, mat, W, a0, a1, y0, y1, skip = null) {
  const [step, bw, proud] = K.batten, n = Math.max(1, Math.round((a1 - a0) / step));
  for (let i = 1; i < n; i++) {
    const a = a0 + (a1 - a0) * (i / n);
    if (skip && a > skip[0] && a < skip[1]) continue;
    onWall(b, mat, W, a, (y0 + y1) / 2, proud / 2, bw, y1 - y0, proud);
  }
}

// Service door on a wall: frame, leaf, kick plate, lever handle, and a concrete step in front.
export function serviceDoor(b, P, leaf, W, along, y) {
  const [dw, dh, fw] = K.door;
  onWall(b, P.dark, W, along, y + (dh + fw) / 2, 0.03, dw + 2 * fw, dh + fw, 0.06);
  onWall(b, leaf, W, along, y + dh / 2, 0.036, dw, dh - 0.03, 0.072);
  // two raised panels and a top light on the leaf, a drip over the head
  for (const [py, ph] of [[0.62, 0.72], [1.42, 0.56]]) {
    for (const s of [-1, 1]) onWall(b, leaf, W, along + s * (dw / 2 - 0.13), y + py, 0.078, 0.035, ph, 0.012);
    for (const s of [-1, 1]) onWall(b, leaf, W, along, y + py + s * (ph / 2 - 0.0175), 0.078, dw - 0.26, 0.035, 0.012);
  }
  onWall(b, P.dark, W, along, y + dh - 0.2, 0.074, dw - 0.3, 0.14, 0.006);
  onWall(b, P.galv, W, along, y + dh + fw + 0.02, 0.06, dw + 2 * fw + 0.12, 0.03, 0.12);
  onWall(b, P.galv, W, along, y + 0.14, 0.074, dw - 0.06, 0.2, 0.004);
  onWall(b, P.galv, W, along + dw * 0.36, y + 1.02, 0.095, 0.13, 0.025, 0.05);
  onWall(b, P.kerb, W, along, y + 0.06, 0.22, dw + 0.5, 0.12, 0.44);
}

// A concrete base course round the foot of a hut (skipping the doorway on the wall that has one).
export function plinthCourse(b, P, cx, y, cz, w, d, fz, door = null) {
  const [ph, po] = K.plinth, W = hutWalls(cx, cz, w, d, fz);
  for (const [wall, a0, a1] of [[W.front, cx - w / 2, cx + w / 2], [W.back, cx - w / 2, cx + w / 2], [W.left, cz - d / 2, cz + d / 2], [W.right, cz - d / 2, cz + d / 2]]) {
    const parts = door && door.wall === wall ? [[a0 - po, door.at - door.w / 2], [door.at + door.w / 2, a1 + po]] : [[a0 - po, a1 + po]];
    for (const [p0, p1] of parts) if (p1 - p0 > 0.05) onWall(b, P.kerb, wall, (p0 + p1) / 2, y + ph / 2, po / 2, p1 - p0, ph, po);
  }
}

// A small barred window high on a side wall: dark opening, frame, bars and a sill.
export function barredWindow(b, P, trim, W, along, y) {
  const [ww, wh, fw, bars] = K.window;
  onWall(b, P.dark, W, along, y, 0.02, ww, wh, 0.04); // stands proud of the battens it crosses
  for (const s of [-1, 1]) {
    onWall(b, trim, W, along + s * (ww / 2 + fw / 2), y, 0.025, fw, wh + 2 * fw, 0.05);
    onWall(b, trim, W, along, y + s * (wh / 2 + fw / 2), 0.025, ww, fw, 0.05);
  }
  for (let i = 1; i <= bars; i++) onWall(b, P.galv, W, along - ww / 2 + (ww * i) / (bars + 1), y, 0.048, 0.016, wh, 0.016);
  onWall(b, P.kerb, W, along, y - wh / 2 - fw - 0.02, 0.05, ww + 2 * fw + 0.1, 0.04, 0.1);
}

// Louvre vent high on a wall: a dark opening behind slanted blades in a frame.
export function louvre(b, P, W, along, y) {
  const [lw, lh, blades] = K.louvre;
  onWall(b, P.dark, W, along, y, 0.006, lw + 0.08, lh + 0.08, 0.012);
  for (let i = 0; i < blades; i++) onWall(b, P.galv, W, along, y - lh / 2 + (i + 0.5) * lh / blades, 0.02, lw, lh / blades * 0.55, 0.022);
}

// Conduit from the eaves down to a switch box at hand height.
export function conduit(b, P, W, along, y, top) {
  onWall(b, P.galv, W, along, y + (1.45 + top) / 2, 0.016, 0.028, top - 1.45, 0.028);
  onWall(b, P.galv, W, along, y + 1.3, 0.05, 0.24, 0.32, 0.1);
  for (const cy of [1.9, top - 0.25]) onWall(b, P.dark, W, along, y + cy, 0.02, 0.06, 0.03, 0.04);
}

// The roof and what hangs from it: zinc sheet with a drip edge, a fascia all round, a gutter along the back
// eaves and a downpipe at one back corner. cx, cz: hut centre; w (x) by d (z); fz: the side the front faces.
export function roofAndEaves(b, P, trim, cx, y, cz, w, d, h, fz) {
  const [over, t] = K.roof, [fh, fo] = K.fascia;
  put(b, P.galv, cx, y + h + t / 2, cz, w + 2 * over, t, d + 2 * over);
  for (const s of [-1, 1]) {
    put(b, trim, cx, y + h - fh / 2, cz + s * (d / 2 + fo / 2), w + 2 * fo, fh, fo);
    put(b, trim, cx + s * (w / 2 + fo / 2), y + h - fh / 2, cz, fo, fh, d);
  }
  const gz = cz - fz * (d / 2 + over + 0.05), px = cx + w / 2 - 0.12, pz = cz - fz * (d / 2 + 0.06);
  put(b, P.galv, cx, y + h - 0.02, gz, w + 2 * over, 0.09, 0.11);
  put(b, P.galv, px, y + (h - 0.1) / 2 + 0.03, pz, 0.07, h - 0.16, 0.07);
  put(b, P.galv, px, y + 0.09, pz - fz * 0.07, 0.07, 0.07, 0.18);
}

// A pitched sheet awning over the front, `len` wide, from the wall at height `top` out over the counter, with a
// valance at its lip and two stays back to the wall.
export function awning(b, P, sheet, valance, cx, top, front, fz, len, k = 1) {
  const [run0, drop0, t, vh] = K.awning, run = run0 * k, drop = drop0 * k, slope = Math.atan2(drop, run), L = Math.hypot(run, drop);
  b.add(sheet, boxGeo(len, t, L).rotateX(fz * slope).translate(cx, top - drop / 2, front + fz * run / 2));
  put(b, valance, cx, top - drop - vh / 2 + 0.01, front + fz * (run - 0.012), len, vh, 0.024);
  for (const s of [-1, 1]) {
    const x = cx + s * (len / 2 - 0.12), rise = 0.55 * k, stay = Math.hypot(run - 0.1, rise);
    b.add(P.galv, boxGeo(0.03, 0.03, stay).rotateX(-fz * Math.atan2(rise, run - 0.1)).translate(x, top - drop - rise / 2 - 0.015, front + fz * (run - 0.1) / 2));
    put(b, P.galv, x, top - drop - rise - 0.01, front + fz * 0.012, 0.09, 0.14, 0.024);
  }
}

// Corner boards up the four corners of a hut.
export function cornerBoards(b, mat, cx, y, cz, w, d, h) {
  const c = K.corner;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) put(b, mat, cx + sx * (w / 2 + 0.012 - c / 2 + 0.02), y + h / 2, cz + sz * (d / 2 + 0.012 - c / 2 + 0.02), c, h, c);
}

// The four walls of a hut centred (cx, cz), w (x) by d (z), with their outward sides.
export function hutWalls(cx, cz, w, d, fz) {
  return {
    front: { axis: 'z', at: cz + fz * d / 2, side: fz }, back: { axis: 'z', at: cz - fz * d / 2, side: -fz },
    left: { axis: 'x', at: cx - w / 2, side: -1 }, right: { axis: 'x', at: cx + w / 2, side: 1 },
  };
}
