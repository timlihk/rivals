// Dry-freight box body of the box truck: subdivided painted panels, aluminium top and bottom rails,
// corner posts and steel corner castings, external side posts with rivet lines, a rear frame and
// either a ribbed roll-up door (handle, latch, pull strap) or twin barn doors (hinges, lock rods,
// cams and keepers, handles), chosen by seed; marker and tail lamps, contour tape.
import { rbox, tube } from './vehicle_heavy_geo.js';
import { trim } from './vehicle_heavy_wear.js';
import { decalStrip } from './vehicle_decals.js';
import { hash01 } from './vehicle_look.js';
import { W, H, BOX0, BOX1, BOXY } from './vehicle_truck_dims.js';

const HW = W / 2 - 0.01, LEN = BOX1 - BOX0, XM = (BOX0 + BOX1) / 2, YM = (H - 0.02 + BOXY) / 2;
const OFF = 0.004;

function shell(c, near) {
  c.box(rbox(LEN - 0.04, H - 0.04 - BOXY, 2 * HW - 0.04, XM, YM - 0.01, 0, near ? 0.015 : 0, near ? 1.6 : 0));
  const A = (g) => trim(c.P, g, near ? 'aluDull' : 'alu');
  for (const s of [-1, 1]) {
    A(rbox(LEN, 0.09, 0.05, XM, H - 0.065, s * (HW - 0.015), near ? 0.012 : 0, 0));                 // top rail
    A(rbox(LEN, 0.14, 0.05, XM, BOXY + 0.07, s * (HW - 0.015), near ? 0.012 : 0, 0));               // bottom rail
    for (const x of [BOX0 + 0.04, BOX1 - 0.04]) A(rbox(0.09, H - BOXY - 0.04, 0.07, x, (H + BOXY) / 2 - 0.02, s * (HW - 0.025), near ? 0.012 : 0, 0));
    if (!near) continue;
    for (const x of [BOX0 + 0.06, BOX1 - 0.06]) c.steel(rbox(0.13, 0.12, 0.12, x, BOXY + 0.06, s * (HW - 0.05), 0.012, 0)); // corner castings
    for (let k = 1; k < 7; k++) {                                                                      // side posts + rivets
      const x = BOX0 + k * LEN / 7;
      A(rbox(0.07, H - BOXY - 0.24, 0.018, x, YM, s * (HW - 0.01), 0, 0));
      trim(c.P, rbox(0.006, H - BOXY - 0.26, 0.004, x - 0.02, YM, s * (HW + 0.0), 0, 0), 'dark');
      trim(c.P, rbox(0.006, H - BOXY - 0.26, 0.004, x + 0.02, YM, s * (HW + 0.0), 0, 0), 'dark');
    }
    trim(c.P, rbox(LEN - 0.2, 0.006, 0.004, XM, 1.8, s * (HW - 0.019), 0, 0), 'dark');               // panel seam
    for (const x of [BOX0 + 0.5, XM, BOX1 - 0.4]) {                                                   // side markers (amber)
      trim(c.P, rbox(0.08, 0.04, 0.02, x, BOXY + 0.05, s * (HW + 0.02), 0, 0), x === XM ? 'marker' : 'lensAmber');
    }
    for (const q of decalStrip('tapeY', LEN - 0.4, 0.05)) { if (s < 0) q.rotateY(Math.PI); q.translate(XM, BOXY + 0.1, s * (HW + 0.011 + OFF)); c.P.plate.push(q); }
  }
  A(rbox(LEN, 0.05, 2 * HW, XM, H - 0.025, 0, 0, 0));                                                 // roof sheet edge
}

// Rear frame plus doors: 0 = roll-up, 1 = barn doors. F = the rear frame's face (the collider ends
// at BOX0 - 0.02, so everything bolted on stays within 3 cm of it).
const F = BOX0 - 0.015;
function rear(c, near, seed) {
  const P = c.P, kind = hash01(seed, 2.7) > 0.5 ? 1 : 0, y0 = BOXY + 0.13, y1 = H - 0.14, dw = HW - 0.1;
  c.steel(rbox(0.07, 0.12, 2 * HW, F + 0.035, H - 0.08, 0, near ? 0.012 : 0, near ? 2 : 0));         // header
  c.steel(rbox(0.07, 0.14, 2 * HW, F + 0.035, BOXY + 0.06, 0, near ? 0.015 : 0, near ? 2 : 0));      // sill
  for (const s of [-1, 1]) c.steel(rbox(0.07, H - BOXY - 0.1, 0.1, F + 0.035, YM, s * (HW - 0.05), near ? 0.012 : 0, 0));
  if (!near) { c.box(rbox(0.02, y1 - y0, 2 * dw, F + 0.02, (y0 + y1) / 2, 0, 0, 0)); return kind; }
  if (kind === 0) {
    const n = 9, ph = (y1 - y0) / n;
    for (let k = 0; k < n; k++) c.box(rbox(0.03, ph - 0.01, 2 * dw, F + 0.02, y0 + (k + 0.5) * ph, 0, 0.008, 1.5)); // slats
    trim(P, rbox(0.03, 0.03, 0.5, F - 0.01, y0 + 0.12, 0, 0.008, 0), 'chrome');                         // lift handle
    trim(P, rbox(0.02, 0.08, 0.1, F, y0 + 0.08, 0.45, 0, 0), 'dark');                                    // latch
    trim(P, rbox(0.006, 0.55, 0.04, F - 0.004, y0 - 0.1, -0.3, 0, 0), 'black');                          // pull strap
  } else {
    for (const s of [-1, 1]) {
      c.box(rbox(0.035, y1 - y0, dw - 0.01, F + 0.022, (y0 + y1) / 2, s * (dw / 2 + 0.005), 0.008, 1.6));
      for (const y of [y0 + 0.2, (y0 + y1) / 2, y1 - 0.2]) trim(P, rbox(0.03, 0.09, 0.16, F - 0.005, y, s * (dw - 0.02), 0.008, 0), 'aluDull'); // hinges
      for (const zz of [0.24, dw - 0.32]) {
        const z = s * zz;
        trim(P, tube([[F - 0.015, BOXY + 0.02, z], [F - 0.015, H - 0.04, z]], 0.013, 6, true), 'chrome'); // lock rods
        for (const y of [BOXY + 0.06, H - 0.08]) trim(P, rbox(0.04, 0.07, 0.06, F - 0.01, y, z, 0.008, 0), 'dark'); // cams / keepers
        trim(P, rbox(0.03, 0.03, 0.18, F - 0.02, 1.55, z + s * 0.08, 0.008, 0), 'aluDull');            // handle
      }
    }
  }
  return kind;
}

// Rear marker lamps and the red / white contour tape on the sill.
function rearFit(c, near) {
  const P = c.P;
  for (const s of [-1, 1]) {
    trim(P, rbox(0.02, 0.06, 0.07, F - 0.01, H - 0.08, s * (HW - 0.13), 0, 0), s > 0 ? 'lensRed' : 'marker');
    if (!near) continue;
    for (const q of decalStrip('tape', 0.9, 0.06)) { q.rotateY(-Math.PI / 2); q.translate(F - OFF, BOXY + 0.06, s * 0.62); P.plate.push(q); }
  }
}

export function truckBox(c, seed) {
  shell(c, c.near); rear(c, c.near, seed); rearFit(c, c.near);
}
