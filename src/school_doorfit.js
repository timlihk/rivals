// The relief of two Hillside School fittings whose faces the finish program draws on a flat panel
// (src/school_fit.js): the classroom doors and the corridor lockers. Everything here goes into the fittings'
// one material, so it adds triangles and no draw call, and nothing here has a collider.
//   door     the painted frame standing off the wall with the leaf set back in it, a lever on its rose, the
//            glazing bead of the vision panel, a kick plate with a real edge and an overhead closer
//   lockers  a hasp on every door, a padlock on some, the number plates and a cap along the top
import { FIT, aluBox, fitPanel } from './school_fit.js';

// the measures the panel's drawing uses (the GLSL of src/school_fit.js): keep them the same
export const SC_DOOR = { h: 2.4, frame: 0.07, proud: 0.042, leverY: 1.04, visionY: 1.45, visionW: 0.23, visionH: 0.89, kick: 0.26 };
export const SC_LOCKER = { w: 0.3, tier: 0.95, haspX: 0.262, haspY: 0.47, plateY: 0.64 };

const hash = (a, b) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };

// the wall frame of a panel placed by wallFit(b, mat, kind, x, y0, z, w, h, n): o its lower left on the wall,
// R along it (the panel's own "across"), N out of the wall
export function wallAxes(x, y0, z, w, n) {
  const R = [n[1], 0, -n[0]];
  return { o: [x - R[0] * w / 2, y0, z - R[2] * w / 2], R, N: [n[0], 0, n[1]] };
}

// A door panel w wide (frame included) on a wall: the built parts in front of its drawing.
export function doorRelief(b, mat, x, y0, z, w, n) {
  const D = SC_DOOR, { o, R, N } = wallAxes(x, y0, z, w, n), box = (u0, u1, v0, v1, d, kind) => aluBox(b, mat, o, R, N, u0, u1, v0, v1, d, kind);
  box(0, D.frame, 0, D.h, D.proud, FIT.frame); box(w - D.frame, w, 0, D.h, D.proud, FIT.frame);   // jambs
  box(D.frame, w - D.frame, D.h - D.frame, D.h, D.proud, FIT.frame);                              // head
  box(D.frame + 0.012, D.frame + 0.024, D.kick + 0.3, D.h - D.frame - 0.3, 0.02);                 // hinge side: a continuous hinge
  const hx = w - D.frame - 0.1;                                                                   // lever: rose, neck, bar
  box(hx - 0.028, hx + 0.028, D.leverY - 0.028, D.leverY + 0.028, 0.024);
  box(hx - 0.011, hx + 0.011, D.leverY - 0.011, D.leverY + 0.011, 0.062);
  box(hx - 0.118, hx + 0.011, D.leverY - 0.011, D.leverY + 0.011, 0.075);
  box(hx - 0.02, hx + 0.02, D.leverY - 0.13, D.leverY - 0.07, 0.02);                              // lock cylinder plate
  const vx = w - D.frame - 0.32, a = D.visionW / 2, c = D.visionH / 2, t = 0.022;                 // glazing bead
  box(vx - a, vx + a, D.visionY + c - t, D.visionY + c, 0.022); box(vx - a, vx + a, D.visionY - c, D.visionY - c + t, 0.022);
  box(vx - a, vx - a + t, D.visionY - c + t, D.visionY + c - t, 0.022); box(vx + a - t, vx + a, D.visionY - c + t, D.visionY + c - t, 0.022);
  box(D.frame + 0.012, w - D.frame - 0.012, D.kick - 0.004, D.kick, 0.02);                        // top edge of the kick plate
  box(w - D.frame - 0.36, w - D.frame - 0.08, D.h - D.frame - 0.085, D.h - D.frame - 0.02, 0.06); // closer body, its arm to the head
  box(w - D.frame - 0.34, w - D.frame - 0.06, D.h - D.frame - 0.012, D.h - D.frame, 0.075);
}

// A bank of lockers w wide and h high: hasps, padlocks, number plates and a cap.
export function lockerRelief(b, mat, x, y0, z, w, h, n) {
  const K = SC_LOCKER, { o, R, N } = wallAxes(x, y0, z, w, n), box = (u0, u1, v0, v1, d) => aluBox(b, mat, o, R, N, u0, u1, v0, v1, d);
  const cols = Math.floor((w + 1e-6) / K.w), tiers = Math.floor((h + 1e-6) / K.tier);
  for (let i = 0; i < cols; i++) for (let j = 0; j < tiers; j++) {
    const u = i * K.w, v = j * K.tier;
    if (u + K.w > w + 1e-6) continue;
    box(u + K.haspX - 0.012, u + K.haspX + 0.012, v + K.haspY - 0.04, v + K.haspY + 0.04, 0.014);     // hasp
    box(u + 0.115, u + 0.185, v + K.plateY - 0.016, v + K.plateY + 0.016, 0.004);                      // number plate
    if (hash(i + x, j + z) < 0.4) {                                                                     // padlock: shackle and body
      box(u + K.haspX - 0.009, u + K.haspX + 0.009, v + K.haspY - 0.062, v + K.haspY - 0.03, 0.03);
      box(u + K.haspX - 0.02, u + K.haspX + 0.02, v + K.haspY - 0.105, v + K.haspY - 0.06, 0.036);
    }
  }
  box(-0.012, w + 0.012, h - 0.03, h + 0.006, 0.018);                                                   // cap along the top
}

// Loose sheets on a pin board w wide and h high (the panel of wallFit at x, y0, z facing n): A4 sheets pinned at the
// top and standing off the felt at the bottom, a little askew, so the board has real paper on it beside the
// sheets its drawing shows. They stay inside the board's built frame and in front of its panel.
export const SC_SHEET = { w: 0.21, h: 0.297, top: 0.016, lift: 0.011 };
export function pinSheets(b, mat, x, y0, z, w, h, n, id = 0) {
  const S = SC_SHEET, { o, R, N } = wallAxes(x, y0, z, w, n), count = Math.max(2, Math.round(w * 1.6));
  for (let i = 0; i < count; i++) {
    const u = 0.1 + (w - 0.2 - S.w) * (count > 1 ? i / (count - 1) : 0.5) + (hash(id + i, 3) - 0.5) * 0.12;
    const v = 0.08 + hash(i, id + 7) * (h - 0.16 - S.h), skew = (hash(id, i + 11) - 0.5) * 0.14, c = Math.cos(skew), sn = Math.sin(skew);
    const uu = Math.min(w - 0.06 - S.w, Math.max(0.06, u)), back = S.lift / S.h;
    // the sheet's own axes: across turned by `skew` in the wall plane, up leaning back to the wall towards its pin
    const right = [R[0] * c, sn, R[2] * c], up = [-R[0] * sn - N[0] * back, c, -R[2] * sn - N[2] * back];
    const p0 = [o[0] + R[0] * uu + N[0] * (S.top + S.lift), o[1] + v, o[2] + R[2] * uu + N[2] * (S.top + S.lift)];
    b.add(mat, fitPanel(FIT.sheet, p0, right, up, S.w, S.h, (id * 5 + i * 3) & 15));
  }
}
