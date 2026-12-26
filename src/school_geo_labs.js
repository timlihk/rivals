// What stands about in the Hillside School labs and the music room, for the high and ultra tiers
// (src/school_geo_kit.js): on the lab benches glassware, a rack of test tubes, a burner on its mat under a
// tripod, a wash bottle and a pile of worksheets; reagent bottles on two wall shelves and a first-aid box; in
// the music room a drum kit on the riser, a practice amplifier, instrument cases against the wall and a pile
// of folders. Drawn only: nothing here collides and everything stands on a solid that is already there.
import { shell, turned, sheet, drum, lying, h01 } from './school_geo_kit.js';
import { SC_Y } from './school_config.js';

const { court: Y1, mid: Y2 } = SC_Y;
// Bench tops stand 0.92 m over the floor (src/school_furniture.js scLabBench).
export const SC_LAB = Object.freeze({ top: 0.92, shelf: [1.38, 1.78], shelfDepth: 0.2 });

// A beaker or a measuring cylinder: a glass drum with a little liquid standing in it.
function glass(b, H, x, y, z, r, h, fill, tint) {
  drum(b, H.white, x, y, z, r, r, h, 8, true);
  if (fill > 0) drum(b, tint, x, y + 0.004, z, r * 0.86, r * 0.86, h * fill, 6);
}
// A conical flask: wide at the foot, a narrow neck.
function flask(b, H, x, y, z, s, tint) {
  drum(b, tint, x, y + 0.003, z, 0.03 * s, 0.047 * s, 0.035 * s, 8);
  drum(b, H.white, x, y, z, 0.014 * s, 0.05 * s, 0.085 * s, 8, true);
  drum(b, H.white, x, y + 0.085 * s, z, 0.014 * s, 0.014 * s, 0.04 * s, 6, true);
}
// A rack of test tubes along `axis`: two drilled boards on end pieces, n tubes.
function tubeRack(b, H, x, y, z, axis, n, k) {
  const L = 0.05 + n * 0.032, ax = axis === 'x';
  const box = (u0, u1, y0, y1, v) => (ax ? shell(b, H.timber, x + u0, y + y0, z - v, x + u1, y + y1, z + v) : shell(b, H.timber, x - v, y + y0, z + u0, x + v, y + y1, z + u1));
  box(-L / 2, L / 2, 0, 0.012, 0.035); box(-L / 2, L / 2, 0.075, 0.087, 0.035);
  box(-L / 2, -L / 2 + 0.012, 0.012, 0.075, 0.035); box(L / 2 - 0.012, L / 2, 0.012, 0.075, 0.035);
  for (let i = 0; i < n; i++) {
    if (h01(k, i) < 0.2) continue;
    const u = -L / 2 + 0.041 + i * 0.032, tx = ax ? x + u : x, tz = ax ? z : z + u;
    drum(b, H.white, tx, y + 0.014, tz, 0.008, 0.008, 0.125, 5, true);
    if (i % 2) drum(b, [H.chairA, H.chairB, H.leaf][i % 3], tx, y + 0.016, tz, 0.0065, 0.0065, 0.03 + 0.05 * h01(i, k), 5, true);
  }
}
// A burner on a heat mat under a tripod with its gauze.
function burner(b, H, x, y, z) {
  turned(b, H.white, x, y, z, 0.2, 0.006, 0.2, 0.2);
  drum(b, H.metalDark, x, y + 0.006, z, 0.03, 0.04, 0.014, 8);
  drum(b, H.rail, x, y + 0.02, z, 0.008, 0.008, 0.1, 6);
  for (let i = 0; i < 3; i++) { const a = i * 2.094 + 0.4; shell(b, H.metalDark, x + Math.cos(a) * 0.07 - 0.004, y + 0.006, z + Math.sin(a) * 0.07 - 0.004, x + Math.cos(a) * 0.07 + 0.004, y + 0.17, z + Math.sin(a) * 0.07 + 0.004); }
  turned(b, H.metalDark, x, y + 0.17, z, 0.15, 0.004, 0.15, 0.2);
}

// One half of a bench, from its middle (u = 0) out along `axis` by sign s: the things of one working group
// (full: all of it; otherwise what was left out after the last lesson).
function benchHalf(b, H, x, z, axis, s, len, k, full) {
  const y = Y2 + SC_LAB.top, at = (u, v) => (axis === 'x' ? [x + s * u, z + v] : [x + v, z + s * u]);
  const tints = [H.chairB, H.leaf, H.chairA, H.white];
  const put = (fn, u, v, ...a) => { const [px, pz] = at(u, v); fn(b, H, px, y, pz, ...a); };
  if (full) put(burner, len * 0.17, -0.3);
  put(glass, len * 0.12, 0.34, 0.04, 0.1, 0.45, tints[k % 4]);
  put(glass, len * 0.12 + 0.11, 0.4, 0.03, 0.075, 0.3, tints[(k + 1) % 4]);
  put(flask, len * 0.24, 0.36, 1.2, tints[(k + 1) % 4]);
  if (!full) return;
  put(glass, len * 0.4, -0.38, 0.022, 0.22, 0.6, tints[(k + 2) % 4]);
  put(flask, len * 0.36, 0.05, 1, tints[k % 4]);
  put(tubeRack, len * 0.42, 0.36, axis, 6, k);
  { const [px, pz] = at(len * 0.07, -0.05); drum(b, H.white, px, y, pz, 0.03, 0.035, 0.13, 8); drum(b, H.chairA, px, y + 0.13, pz, 0.008, 0.02, 0.04, 6); } // wash bottle
  { const [px, pz] = at(len * 0.31, -0.3); for (let i = 0; i < 3; i++) sheet(b, H.white, px + 0.01 * i, y + 0.002 + i * 0.002, pz, 0.21, 0.3, 0.3 * h01(k, i) + (axis === 'x' ? 0 : 1.57)); }
}

// Two shelves of reagent bottles on a wall running along z (the wall face at x, the room on side n = -1 or +1),
// from z0 to z1, and a first-aid box beside them.
function reagentShelves(b, H, x, z0, z1, n, k) {
  const d = SC_LAB.shelfDepth, xa = Math.min(x, x + n * d), xb = Math.max(x, x + n * d);
  for (const h of SC_LAB.shelf) {
    shell(b, H.timber, xa, Y2 + h, z0, xb, Y2 + h + 0.025, z1);
    for (const z of [z0 + 0.15, (z0 + z1) / 2, z1 - 0.15]) shell(b, H.metalDark, xa, Y2 + h - 0.12, z - 0.012, xb - 0.03 * (n < 0 ? 0 : 1), Y2 + h, z + 0.012);
    for (let z = z0 + 0.1, i = 0; z < z1 - 0.08; i++) {
      const r = 0.03 + 0.022 * h01(i, h * 7 + k), tall = 0.12 + 0.12 * h01(h * 3 + k, i), q = h01(i * 3, k + h);
      if (q > 0.14) {
        const m = q < 0.5 ? H.timber : q < 0.8 ? H.white : H.chairB, cx = x + n * (d * 0.5 + 0.03 * (h01(i, 5) - 0.5));
        drum(b, m, cx, Y2 + h + 0.025, z + r, r, r, tall, 7);
        drum(b, q < 0.5 ? H.metalDark : H.chairA, cx, Y2 + h + 0.025 + tall, z + r, r * 0.45, r * 0.6, 0.03, 5);
        if (i % 2) sheet2(b, H.white, cx - n * (r + 0.001), Y2 + h + 0.025 + tall * 0.3, z + r, r * 1.3, tall * 0.4, n);
      }
      z += 2 * r + 0.015 + 0.05 * h01(k, i);
    }
  }
  // first-aid box: white, a green cross
  const fz = z1 + 0.35, fx0 = Math.min(x, x + n * 0.12), fx1 = Math.max(x, x + n * 0.12);
  shell(b, H.white, fx0, Y2 + 1.4, fz, fx1, Y2 + 1.75, fz + 0.3);
  const face = x + n * 0.121, cx0 = Math.min(face, face + n * 0.003), cx1 = Math.max(face, face + n * 0.003);
  shell(b, H.leaf, cx0, Y2 + 1.535, fz + 0.07, cx1, Y2 + 1.615, fz + 0.23);
  shell(b, H.leaf, cx0, Y2 + 1.495, fz + 0.115, cx1, Y2 + 1.655, fz + 0.185);
}
// A label on a bottle: a small upright sheet facing along -n * x.
function sheet2(b, mat, x, y, z, w, h, n) {
  const x0 = Math.min(x, x - n * 0.002), x1 = Math.max(x, x - n * 0.002);
  shell(b, mat, x0, y, z - w / 2, x1, y + h, z + w / 2);
}

// The riser's drum kit (its top at y, the players' chairs to the +z side): bass drum, snare, two toms, a floor
// tom, hi-hat, a cymbal and the stool.
function drumKit(b, H, x, y, z) {
  lying(b, H.chairB, 'z', x, y + 0.29, z, 0.28, 0.4, 12);
  for (const dz of [-0.205, 0.205]) lying(b, H.white, 'z', x, y + 0.29, z + dz, 0.265, 0.012, 12);
  for (const dx of [-0.2, 0.2]) drum(b, H.chairB, x + dx, y + 0.6, z - 0.02, 0.14, 0.14, 0.2, 12);
  for (const dx of [-0.2, 0.2]) drum(b, H.white, x + dx, y + 0.8, z - 0.02, 0.135, 0.135, 0.008, 12);
  const stand = (sx, sz, h) => { shell(b, H.rail, sx - 0.012, y, sz - 0.012, sx + 0.012, y + h, sz + 0.012); for (let i = 0; i < 3; i++) { const a = i * 2.094; turned(b, H.rail, sx + Math.sin(a) * 0.14, y, sz - Math.cos(a) * 0.14, 0.018, 0.018, 0.3, -a); } };
  stand(x - 0.5, z - 0.4, 0.58); drum(b, H.rail, x - 0.5, y + 0.58, z - 0.4, 0.17, 0.17, 0.13, 12); drum(b, H.white, x - 0.5, y + 0.71, z - 0.4, 0.165, 0.165, 0.006, 12);
  stand(x + 0.55, z - 0.45, 0.3); drum(b, H.chairB, x + 0.55, y + 0.3, z - 0.45, 0.2, 0.2, 0.36, 12); drum(b, H.white, x + 0.55, y + 0.66, z - 0.45, 0.195, 0.195, 0.006, 12);
  stand(x - 0.85, z - 0.1, 0.9); for (const h of [0.9, 0.93]) drum(b, H.timber, x - 0.85, y + h, z - 0.1, 0.03, 0.18, 0.02, 10);
  stand(x + 0.8, z + 0.05, 1.25); drum(b, H.timber, x + 0.8, y + 1.25, z + 0.05, 0.03, 0.24, 0.03, 10);
  stand(x, z - 0.75, 0.48); drum(b, H.metalDark, x, y + 0.48, z - 0.75, 0.16, 0.16, 0.07, 12);
}

// An amplifier: a black cabinet, a cloth front on the side n ([nx, nz]) and a strip of knobs.
function amp(b, H, x, y, z, n) {
  turned(b, H.metalDark, x, y, z, 0.6, 0.52, 0.3, n[0] ? 1.5708 : 0, 0.015);
  const f = 0.152, w = 0.25, x0 = x + n[0] * f, z0 = z + n[1] * f;
  if (n[0]) { shell(b, H.steel, Math.min(x0, x0 + n[0] * 0.004), y + 0.04, z - w, Math.max(x0, x0 + n[0] * 0.004), y + 0.4, z + w); shell(b, H.white, Math.min(x0, x0 + n[0] * 0.006), y + 0.43, z - w, Math.max(x0, x0 + n[0] * 0.006), y + 0.48, z + w); }
  else { shell(b, H.steel, x - w, y + 0.04, Math.min(z0, z0 + n[1] * 0.004), x + w, y + 0.4, Math.max(z0, z0 + n[1] * 0.004)); shell(b, H.white, x - w, y + 0.43, Math.min(z0, z0 + n[1] * 0.006), x + w, y + 0.48, Math.max(z0, z0 + n[1] * 0.006)); }
}

export function geoLabs(b, H) {
  // the two labs' benches: [x, z, length, axis] as src/school_furniture.js lab() stands them
  [[34.4, -24.7, 4.6, 'x'], [34.4, -22.4, 4.6, 'x'], [40.325, -11.95, 4.2, 'z'], [43.525, -11.45, 3.2, 'z']].forEach(([x, z, len, axis], i) => {
    benchHalf(b, H, x, z, axis, -1, len, i * 2 + 1, i % 2 === 0);
    benchHalf(b, H, x, z, axis, 1, len, i * 2 + 2, i % 2 === 1);
  });
  reagentShelves(b, H, 37.95, -24.2, -21.7, -1, 1);
  // the music room: the kit on the riser (top 0.3 m), an amplifier beside it, cases along the wall, folders
  drumKit(b, H, -32.1, Y1 + 0.3, 4.5);
  amp(b, H, -34.3, Y1, 4.3, [1, 0]);
  for (const [x, z, l, k] of [[-45.2, 8.4, 1.25, 0], [-45.2, 9.4, 1.05, 1], [-45.15, 10.5, 1.3, 2]]) {
    turned(b, k % 2 ? H.chairB : H.metalDark, x, Y1, z, 0.24, 0.16 + 0.05 * k, l, 0.05 * (k - 1), 0.04);
    turned(b, H.rail, x + 0.125, Y1 + 0.07, z, 0.012, 0.03, 0.12, 0.05 * (k - 1));
  }
  for (let i = 0; i < 6; i++) turned(b, [H.chairB, H.leaf, H.chairA][i % 3], -31.2 + 0.02 * h01(i, 2), Y1 + 0.3 + i * 0.022, 3.5, 0.24, 0.02, 0.32, 0.3 * (h01(i, 7) - 0.5));
}
