// Shared dimensions, colours and weathering for the cab-over box truck (truck space: x forward, cab
// end at +x, y up from the ground; inside the 20 ft container box 6.06 x 2.44 x 2.59 m).
import { painter, weather } from './vehicle_heavy_wear.js';
import { hash01 } from './vehicle_look.js';

export const L = 6.06, W = 2.44, H = 2.59, HL = L / 2;
export const TR = 0.46, TW = 0.3, AX = [2.12, -1.4];
export const CAB0 = 1.5, CABY = 0.98, ROOF = 2.5, BOX0 = -HL + 0.02, BOX1 = 1.38, BOXY = 1.02;
// Cab front at height y: upright bumper / grille, raked windscreen, rolled into the roof.
export const frontX = (y) => (y < 1.42 ? HL - 0.08 : HL - 0.08 - (y - 1.42) * 0.2) - (y > 2.3 ? (y - 2.3) ** 2 * 3 : 0);
// Fleet cab colours (sRGB) with their metallic flake: white, red, dark blue, silver, yellow, green, white.
const CAB_PAL = [[[0.9, 0.9, 0.88], 0], [[0.6, 0.07, 0.06], 0.15], [[0.09, 0.16, 0.32], 0.5], [[0.6, 0.61, 0.62], 0.7],
  [[0.86, 0.64, 0.09], 0], [[0.13, 0.29, 0.19], 0.3], [[0.92, 0.92, 0.9], 0]];
export const cabColour = (seed) => CAB_PAL[Math.floor(hash01(seed, 4.1) * CAB_PAL.length)];

const road = weather({ ground: 1.5, axles: AX, r: TR, dirt: 0.1, wear: 0.06, chip: 0.45 });
export function truckPaints(P, seed, near = true) {
  const [rgb, flake] = cabColour(seed), cap = near ? 1 : 0.26;
  return {
    cab: painter(P, rgb, (p, n, e) => { const w = road(p, n, e); return [w[0], flake, w[2]]; }, cap),
    // dry-freight box: road film low down and on the rear, streaks under the roof rail
    box: painter(P, [0.84, 0.84, 0.81], (p, n, e) => {
      const w = road(p, n, e), rear = p[0] < BOX0 + 0.05 && n[0] < -0.5 ? 0.3 : 0, high = p[1] > 2.0 && Math.abs(n[1]) < 0.5 ? 0.18 : 0;
      return [w[0] + 0.08 + rear + high, 0, w[2] * 0.7];
    }, cap),
    steel: painter(P, [0.16, 0.16, 0.17], (p, n, e) => { const w = road(p, n, e); return [w[0] + 0.15, 0, w[2] + 0.04 + e * 0.15]; }, cap),
  };
}
