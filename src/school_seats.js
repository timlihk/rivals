// Chairs and stools of the Hillside School rooms, drawn only (the desk or bench they belong to carries the
// collider). A chair is a moulded seat and back on a tube frame; it stands at its desk (tucked in, pulled
// out a little or turned), is turned up on the desk top for the cleaners, or is one of a stack by the wall.
import { boxGeo, cylGeo, place } from './geo.js';
import { quadGeo, orient, sidesBox } from './school_geo.js';
import { lightDecor } from './destruct_registry.js';

const hash = (a, b) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };
// Parts in the chair's own frame (seat centre at the origin of x / z, +z the way the sitter faces), then
// turned by yaw and moved to (x, y, z). flip: upside down (seat on a table top at y).
function chairParts(b, P, mat, x, y, z, yaw, flip) {
  const put = (m, g, px, py, pz) => { if (flip) { g.rotateX(Math.PI); py = 0.46 - py; pz = -pz; } b.add(m, place(place(g, px, py, pz), x, y, z, yaw)); };
  // a strip of the moulded shell: quads through the profile points [y, z] across the width w, seen from `side`
  const strip = (pts, w, side) => {
    for (let i = 0; i + 1 < pts.length; i++) {
      const [y0, z0] = pts[i], [y1, z1] = pts[i + 1], l = Math.hypot(y1 - y0, z1 - z0) || 1, n = [0, side * (z1 - z0) / l, -side * (y1 - y0) / l];
      put(mat, quadGeo(orient([[-w / 2, y0, z0], [w / 2, y0, z0], [w / 2, y1, z1], [-w / 2, y1, z1]], n), n), 0, 0, 0);
    }
  };
  // seat: a waterfall front edge, a dished middle, the rear turned up; back: leaning, its top rolled away
  const seat = [[0.425, 0.2], [0.452, 0.17], [0.44, 0], [0.45, -0.17]], back = [[0.60, -0.185], [0.72, -0.205], [0.82, -0.235]];
  const under = (p, t) => p.map(([py, pz]) => [py - t, pz]);
  strip(seat, 0.40, -1); strip(under(seat, 0.022), 0.40, 1);
  strip(back, 0.38, -1); strip(back.map(([py, pz]) => [py, pz - 0.02]), 0.38, 1);
  strip([[0.403, 0.2], [0.425, 0.2]], 0.40, -1);                    // the seat's front edge
  strip([[0.82, -0.235], [0.82, -0.255]], 0.38, -1);                // the back's top edge
  for (const s of [-1, 1]) { // slim tube legs; the rear pair runs up behind the back
    const leg = (x0, y0, z0, y1) => { const g = []; sidesBox({ add: (m, q) => g.push(q) }, P.rail, x0 - 0.009, y0, z0 - 0.009, x0 + 0.009, y1, z0 + 0.009); for (const q of g) put(P.rail, q, 0, 0, 0); };
    leg(s * 0.17, 0, 0.15, 0.43);
    leg(s * 0.17, 0, -0.195, 0.80);
  }
}
export const scChair = lightDecor('chair', (b, P, mat, x, y, z, yaw = 0) => chairParts(b, P, mat, x, y, z, yaw, false));
export const scChairUp = lightDecor('chair', (b, P, mat, x, y, z, yaw = 0) => chairParts(b, P, mat, x, y, z, yaw, true));
// n chairs stacked, the frames nested 0.11 m apart.
export const scChairStack = lightDecor('chair', function scChairStack(b, P, x, y, z, n, yaw = 0) {
  for (let i = 0; i < n; i++) chairParts(b, P, i % 2 ? P.chairA : P.chairB, x, y + i * 0.11, z + i * 0.018, yaw, false);
});
// The chair of desk k at (x, y, z) (desk top at `top`, the sitter's side is +z): owned by scDesk so nothing floats.
export function scDeskChair(b, P, x, y, z, top, k) {
  const h = hash(k, x + z), mat = k % 2 ? P.chairA : P.chairB;
  if (h < 0.5) chairParts(b, P, mat, x - 0.22 + 0.3 * hash(k, 3), top, z + 0.02, (hash(k, 7) - 0.5) * 0.3, true);
  else if (h < 0.9) chairParts(b, P, mat, x + (hash(k, 5) - 0.5) * 0.25, y, z + 0.24 + 0.22 * hash(k, 9), Math.PI + (hash(k, 11) - 0.5) * (h < 0.7 ? 0.2 : 1.1), false);
}
// A lab stool turned up on a bench top at y: round seat down, four legs and a foot ring up.
export const scStoolUp = lightDecor('chair', function scStoolUp(b, P, x, y, z) {
  b.add(P.timber, place(cylGeo(0.16, 0.16, 0.03, 10), x, y + 0.015, z));
  for (const [dx, dz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) b.add(P.rail, place(boxGeo(0.02, 0.6, 0.02), x + dx * 0.11, y + 0.33, z + dz * 0.11));
  for (const [w, d, dx, dz] of [[0.24, 0.016, 0, -0.11], [0.24, 0.016, 0, 0.11], [0.016, 0.24, -0.11, 0], [0.016, 0.24, 0.11, 0]]) b.add(P.rail, place(boxGeo(w, 0.016, d), x + dx, y + 0.42, z + dz));
});
