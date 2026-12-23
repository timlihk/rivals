// Life on Victoria Harbour as seen from The Peak (far façade batch, style PLAIN: no windows): ferries on the
// crossing, a container ship and a liner under way with their wakes, lighters and tugs at anchor, small craft,
// finger piers and a quay wall along both shores. Every vessel is a generic hull: no liveries, no names.
import { PEAK_HILL as H } from './peak_hill_config.js';
import { shoreZ } from './peak_hill.js';
import { rng } from './peak_noise.js';

export const PLAIN = 6; // style of src/peak_far_mats.js cityFacade that draws no window grid
const Y = H.harbourY;

// Footprint of a hull of length len and beam bm at (x, z), bow towards heading a (0 = +x), as CW points.
function hull(x, z, len, bm, a, bow = 0.28) {
  const c = Math.cos(a), s = Math.sin(a), h = len / 2, w = bm / 2;
  return [[-h, -w], [h - len * bow, -w], [h, 0], [h - len * bow, w], [-h, w]].map(([u, v]) => [x + u * c - v * s, z + u * s + v * c]);
}
const slabAt = (x, z, len, bm, a, off = 0) => hull(x + Math.cos(a) * off, z + Math.sin(a) * off, len, bm, a, 0);

function wake(fb, x, z, len, bm, a, k = 5) {
  const c = Math.cos(a), s = Math.sin(a), L = len * k, w = bm * 2.4;
  const p = (u, v) => [x + u * c - v * s, z + u * s + v * c];
  fb.prism([p(-len / 2 + 2, -bm * 0.35), p(-len / 2 + 2, bm * 0.35), p(-len / 2 - L, w), p(-len / 2 - L, -w)], Y + 0.05, Y + 0.35, [0.62, 0.68, 0.72], [PLAIN, 1, 3, Y], [0.62, 0.68, 0.72]);
}

function ferry(fb, x, z, a, moving, tone) {
  const len = 44, bm = 10;
  fb.prism(hull(x, z, len, bm, a, 0.18), Y, Y + 3.2, tone, [PLAIN, 2, 3, Y]);
  fb.prism(slabAt(x, z, len * 0.82, bm * 0.9, a), Y + 3.2, Y + 6.4, [0.72, 0.72, 0.68], [1, 3, 3.2, Y], [0.6, 0.6, 0.57]);
  fb.prism(slabAt(x, z, len * 0.3, bm * 0.5, a, 2), Y + 6.4, Y + 8.6, [0.7, 0.7, 0.66], [PLAIN, 4, 3, Y]);
  fb.prism(slabAt(x, z, 2.4, 2.4, a, -3), Y + 6.4, Y + 11, [0.16, 0.16, 0.16], [PLAIN, 5, 3, Y]);
  if (moving) wake(fb, x, z, len, bm, a, 6);
}

function containerShip(fb, x, z, a, R) {
  const len = 210, bm = 30;
  fb.prism(hull(x, z, len, bm, a, 0.14), Y, Y + 9, [0.1, 0.12, 0.17], [PLAIN, 6, 3, Y], [0.2, 0.18, 0.16]);
  const tones = [[0.42, 0.16, 0.12], [0.14, 0.24, 0.36], [0.4, 0.33, 0.14], [0.32, 0.34, 0.34], [0.16, 0.3, 0.2], [0.5, 0.48, 0.44]];
  for (let u = -80; u <= 62; u += 14.5) {
    const h = 5 + Math.floor(R() * 4) * 2.6;
    fb.prism(slabAt(x, z, 13, bm * 0.86, a, u), Y + 9, Y + 9 + h, tones[Math.floor(R() * tones.length)], [PLAIN, 7, 2.6, Y]);
  }
  fb.prism(slabAt(x, z, 14, bm * 0.8, a, -94), Y + 9, Y + 32, [0.74, 0.74, 0.7], [1, 8, 3, Y]);
  fb.prism(slabAt(x, z, 5, 6, a, -98), Y + 32, Y + 40, [0.5, 0.15, 0.1], [PLAIN, 9, 3, Y]);
  wake(fb, x, z, len, bm, a, 3.2);
}

function liner(fb, x, z, a) {
  const len = 230, bm = 30;
  fb.prism(hull(x, z, len, bm, a, 0.2), Y, Y + 11, [0.8, 0.8, 0.77], [1, 10, 3, Y]);
  fb.prism(slabAt(x, z, len * 0.74, bm * 0.9, a, -6), Y + 11, Y + 26, [0.82, 0.82, 0.79], [1, 11, 3, Y], [0.6, 0.62, 0.62]);
  fb.prism(slabAt(x, z, len * 0.4, bm * 0.7, a, -10), Y + 26, Y + 32, [0.8, 0.8, 0.78], [1, 12, 3, Y]);
  fb.prism(slabAt(x, z, 12, 9, a, -30), Y + 32, Y + 43, [0.12, 0.16, 0.3], [PLAIN, 13, 3, Y]);
}

function lighter(fb, x, z, a, R) {
  const len = 52 + R() * 30, bm = 14;
  fb.prism(hull(x, z, len, bm, a, 0.06), Y, Y + 3, [0.2, 0.19, 0.18], [PLAIN, 14, 3, Y], [0.3, 0.26, 0.2]);
  fb.prism(slabAt(x, z, len * 0.5, bm * 0.7, a, 4), Y + 3, Y + 5.5 + R() * 3, [0.38, 0.3, 0.2], [PLAIN, 15, 3, Y]);
  fb.prism(slabAt(x, z, 5, 5, a, -len * 0.4), Y + 3, Y + 16, [0.42, 0.36, 0.14], [PLAIN, 16, 3, Y]); // derrick mast
}

function smallCraft(fb, x, z, a, moving, R) {
  const len = 11 + R() * 9, bm = 4;
  fb.prism(hull(x, z, len, bm, a, 0.35), Y, Y + 1.6, R() < 0.5 ? [0.7, 0.7, 0.68] : [0.16, 0.24, 0.3], [PLAIN, 17, 3, Y]);
  fb.prism(slabAt(x, z, len * 0.35, bm * 0.7, a, -1), Y + 1.6, Y + 3.6, [0.75, 0.75, 0.72], [PLAIN, 18, 3, Y]);
  if (moving) wake(fb, x, z, len, bm, a, 9);
}

// Piers and quay walls: Central's waterfront (shore from src/peak_hill.js) and the Kowloon side (kShore(x)).
function waterfront(fb, kShore) {
  const quay = [0.3, 0.3, 0.29], deck = [0.36, 0.35, 0.33];
  for (let x = -1400; x < 1400; x += 60) {
    const z0 = Math.min(shoreZ(x), shoreZ(x + 60)) - 4;
    fb.prism([[x, z0 - 5], [x + 60, z0 - 5], [x + 60, z0 + 14], [x, z0 + 14]], Y - 2, H.landY + 0.6, quay, [PLAIN, 19, 3, Y], deck);
  }
  for (const [x, len, w, shed] of [[-620, 150, 34, 1], [-330, 110, 22, 1], [-120, 130, 22, 1], [40, 130, 22, 0], [250, 170, 40, 1], [640, 120, 26, 0], [980, 190, 50, 1]]) {
    const z0 = shoreZ(x) - 6;
    fb.prism([[x - w / 2, z0 - len], [x + w / 2, z0 - len], [x + w / 2, z0], [x - w / 2, z0]], Y - 2, H.landY + 0.8, quay, [PLAIN, 20, 3, Y], deck);
    if (shed) fb.prism([[x - w / 2 + 3, z0 - len + 12], [x + w / 2 - 3, z0 - len + 12], [x + w / 2 - 3, z0 - 14], [x - w / 2 + 3, z0 - 14]], H.landY + 0.8, H.landY + 11, [0.62, 0.62, 0.58], [1, 21, 4, H.landY], [0.3, 0.36, 0.34]);
  }
  for (const [x, len, w] of [[-1500, 320, 70], [-760, 180, 30], [-180, 240, 46], [520, 420, 90], [1300, 200, 36]]) {
    const z0 = kShore(x) + 4;
    fb.prism([[x - w / 2, z0], [x + w / 2, z0], [x + w / 2, z0 + len], [x - w / 2, z0 + len]], Y - 2, H.landY + 0.8, quay, [PLAIN, 22, 3, Y], deck);
  }
}

export function buildHarbour(fb, kShore) {
  const R = rng(113);
  waterfront(fb, kShore);
  containerShip(fb, -820, -2260, 0.12, R);
  liner(fb, 520, kShore(520) + 150, 0);
  // the crossings: ferries part-way over, one just leaving each shore
  ferry(fb, -260, -1840, -1.2, true, [0.1, 0.26, 0.16]); ferry(fb, -150, -2380, 1.9, true, [0.1, 0.26, 0.16]);
  ferry(fb, 210, -1650, -1.45, true, [0.2, 0.2, 0.22]); ferry(fb, 300, -2100, 1.7, true, [0.56, 0.16, 0.12]);
  ferry(fb, -470, shoreZ(-470) - 60, 0, false, [0.1, 0.26, 0.16]); ferry(fb, 760, -1900, 0.3, true, [0.2, 0.2, 0.22]);
  for (let i = 0; i < 9; i++) lighter(fb, -1500 + R() * 2700, -1750 - R() * 800, R() * 0.5 - 0.25, R);
  for (let i = 0; i < 26; i++) smallCraft(fb, -1300 + R() * 2600, -1560 - R() * 1050, R() * 6.28, R() < 0.6, R);
}
