// GEO-town: services fixed to Old Town's facades. On each playable house's plain stair wall (no ground-floor
// openings): the yellow gas main on brackets, rising out of the pavement to a meter box and on up to the upper
// floor, with a grey electricity box and its conduit beside it. On the upper floors of the closed blocks: here and
// there a split air conditioner under a window, on wall brackets, with its pipe run in a trunking down the
// wall. All drawn on the wall face in the paint and iron batches; nothing collides; the boxes stand 0.11-0.3 m off
// the wall (no cover a player would expect).
import { wallFace } from './town_shapes.js';
import { cylGeo } from './geo.js';
import { GEO_FACADE } from './config_town_geo.js';

function paints(M) {
  if (!Object.hasOwn(M, 'geoFacade')) {
    const G = GEO_FACADE;
    M.geoFacade = {
      gas: M.paint(...G.gasPaint), meter: M.paint(0.72, 0.7, 0.63), grey: M.paint(0.5, 0.51, 0.5),
      ac: M.paint(...G.acPaint), dark: M.paint(0.09, 0.09, 0.09), conduit: M.paint(0.62, 0.62, 0.6),
    };
  }
  return M.geoFacade;
}

// The stair wall of a house: side ('-x' | '+x'), its outer face coordinate, the along-wall span a0..a1 (world z)
// and which end the downpipe already uses (+1: the a1 end).
export function stairWallServices(b, M, side, face, a0, a1, pipeEnd) {
  const P = paints(M), G = GEO_FACADE, mid = (a0 + a1) / 2, F = wallFace(b, side, face, mid);
  // wallFace '-x' runs u along +z, '+x' along -z: map world ends to local u
  const sgn = side === '-x' ? 1 : -1, half = (a1 - a0) / 2, riserEnd = -pipeEnd * sgn;
  const uR = riserEnd * (half - 0.78), uE = -riserEnd * (half - 1.6), k = 0.075;
  F.rod(P.gas, [uR, 0.02, k], [uR, G.gasY, k], G.gasR);
  F.rod(P.gas, [uR, G.gasY, k], [uE, G.gasY, k], G.gasR);
  F.rod(P.gas, [uR, G.gasY, k], [uR, 5.85, k], G.gasR * 0.8);
  F.box(P.gas, uR, 0.95, k, 0.07, 0.09, 0.07); // the stopcock
  F.box(P.gas, uR, 0.95, k + 0.06, 0.12, 0.018, 0.018);
  for (let u = Math.min(uR, uE) + 0.3; u < Math.max(uR, uE); u += 1.15) F.box(M.iron, u, G.gasY, 0.035, 0.03, 0.07, 0.07);
  for (const y of [0.55, 1.7, 3.6, 4.9]) F.box(M.iron, uR, y, 0.035, 0.07, 0.03, 0.07);
  // meter box in a stone-framed niche beside the riser
  const [mw, mh, md] = G.meter, uM = uR - riserEnd * 0.52;
  F.box(M.dressed, uM, 1.25, 0.03, mw + 0.12, mh + 0.12, 0.06);
  F.box(P.meter, uM, 1.25, md / 2, mw, mh, md);
  F.box(P.grey, uM, 1.25, md + 0.004, mw - 0.06, mh - 0.06, 0.01);
  F.box(P.gas, uM, 1.25 + mh / 2 - 0.05, md + 0.012, 0.16, 0.04, 0.008); // the yellow band on the door
  F.rod(P.gas, [uR, 1.1, k], [uM + riserEnd * mw / 2, 1.1, k], G.gasR * 0.7);
  // electricity box and its conduit up to the eaves cable
  const uB = uM - riserEnd * 0.62;
  F.box(P.grey, uB, 1.45, 0.07, 0.3, 0.4, 0.14);
  F.box(P.dark, uB, 1.45, 0.142, 0.22, 0.03, 0.006);
  F.rod(P.conduit, [uB, 1.65, 0.05], [uB, 6.1, 0.05], 0.014);
}

// A split air conditioner under the window at along-wall position c on a closed block's face (window centre wy).
export function acUnit(b, M, side, face, c, wy, seed) {
  const P = paints(M), [w, h, d] = GEO_FACADE.acSize, F = wallFace(b, side, face, c), y = wy - 1.02 - h / 2, k = 0.04 + d / 2;
  for (const s of [-1, 1]) F.box(M.iron, s * w * 0.34, y - h / 2 - 0.02, k, 0.035, 0.035, d + 0.08);
  F.box(P.ac, 0, y, k, w, h, d);
  F.add(P.dark, cylGeo(h * 0.36, h * 0.36, 0.006, 16).rotateX(Math.PI / 2), -w * 0.12, y, k + d / 2 + 0.003);
  for (let i = -3; i <= 3; i++) F.box(P.ac, -w * 0.12 + i * h * 0.1, y, k + d / 2 + 0.008, 0.012, h * 0.74, 0.01);
  F.box(P.dark, w * 0.33, y - h * 0.3, k + d / 2 + 0.003, 0.14, 0.04, 0.006);
  // the pipe trunking: out of the wall beside the unit and down past it
  const tu = (seed % 2 ? 1 : -1) * (w / 2 + 0.07);
  F.box(P.conduit, tu, y + 0.12, 0.035, 0.07, 0.07, 0.06);
  F.box(P.conduit, tu, y - 0.4, 0.035, 0.06, 1.05, 0.05);
}
