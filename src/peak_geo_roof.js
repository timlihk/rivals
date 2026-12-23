// The tram shed roof of The Peak seen from the drone: standing seams on the two metal wings and the
// clerestory monitor instead of plain slabs, an eaves gutter on the east wing and its downpipes down the east wall
// to the terrace. Drawn only: seams rise 4 cm, the pipes stand 8 cm off the wall.
import { cylGeo, place } from './geo.js';
import { noCast } from './peak_far.js';
import { PEAK_LEVELS as L } from './peak_config.js';

const NO = { collide: false };
const lite = () => ['tablet', 'low'].includes(globalThis.__game?.qualityLevel);

// The roof slabs (src/peak_buildings.js buildTerminus): [x0, x1, top y], all over z -26.4 .. 12.4.
export const SHED_ROOF = Object.freeze({ z0: -26.4, z1: 12.4, wings: [[46.2, 52.6, L.roofY + 0.36], [57.4, 64.4, L.roofY + 0.36], [51.8, 58.2, L.roofY + 1.48]] });
export const SEAM_STEP = 0.6;

export function seamXs(x0, x1) {
  const out = [], n = Math.floor((x1 - x0) / SEAM_STEP);
  for (let i = 1; i < n; i++) out.push(x0 + (x1 - x0) * (i / n));
  return out;
}

export function dressShedRoof(b, P) {
  if (lite()) return;
  const { z0, z1, wings } = SHED_ROOF, len = z1 - z0, zc = (z0 + z1) / 2;
  wings.forEach(([x0, x1, y], i) => {
    const mat = noCast(i < 2 ? P.canopyMetal : P.canopyBronze);
    for (const x of seamXs(x0, x1)) b.box(mat, x, y + 0.02, zc, 0.045, 0.04, len, NO);
  });
  // eaves gutter along the east wing and three downpipes down the east wall (x = 64.19) to the terrace
  const pipe = noCast(P.stuccoSlate), gx = 64.49, px = 64.3; // wall face x = 64.19, roof edge x = 64.4
  b.box(pipe, gx, L.roofY + 0.2, zc, 0.18, 0.16, len, NO);
  // on the piers between the east wall's openings (doors z -18.6..-13.4 and -0.8..4.8, window z -10..-4 above)
  for (const z of [-22.5, -11.7, 8.5]) {
    b.box(pipe, (gx + px) / 2, L.roofY + 0.06, z, 0.3, 0.09, 0.09, NO); // swan neck from the gutter
    b.add(pipe, place(cylGeo(0.055, 0.055, L.roofY - L.plazaY, 8), px, (L.roofY + L.plazaY) / 2, z));
    b.box(pipe, px + 0.04, L.plazaY + 0.12, z, 0.16, 0.24, 0.16, NO); // the shoe at the foot
  }
}
