// Where Central's cladding program (src/hk_cladding.js, also the school's blocks: src/school_look.js) draws its
// window openings. Those walls are one flat plane each; the glass, frames and rooms are drawn by the shader
// from a world-space storey grid, so the skin (src/damage_skin.js) asks this port of that grid whether a
// point of such a wall is an opening (no mark there) or wall. Kept in step with the GLSL "the storey grid"
// block: test/damage_skin.test.mjs checks a few points against values worked out from it.
import { HK_PRINCES, USE } from './hk_config.js';

const SLAB1 = +HK_PRINCES.slab[1].toFixed(2);
const fract = (x) => x - Math.floor(x);
const mod = (x, y) => x - y * Math.floor(x / y);
const mix = (a, b, t) => a + (b - a) * t;
// the GLSL noiseCell(vec2 c)
export function noiseCell(cx, cy) {
  let px = fract(cx * 0.1031), py = fract(cy * 0.1030), pz = fract(cx * 0.0973);
  const d = px * (py + 33.33) + py * (pz + 33.33) + pz * (px + 33.33);
  px += d; py += d; pz += d;
  return fract((px + py) * pz);
}

export const CLAD_WALL = 0, CLAD_OPEN = 1, CLAD_TILE = 2;
// what point (x, y, z) of a cladding wall facing (nx, nz) is: CLAD_OPEN inside a window opening, CLAD_TILE on
// the school's band of mosaic under a window row (src/school_glass.js FINISH; school: true), else CLAD_WALL.
// info: the wall's `hk` vertex attribute (style + 8 x use class, seed, storey height, base height); kit: hkKit
export function claddingAt(x, y, z, nx, nz, info, kit = 0, school = false) {
  const u = x * nz + z * -nx, yb = y - info[3];
  const style = mod(info[0], 8), useClass = Math.floor(info[0] / 8), seed = info[1];
  const b1 = noiseCell(seed, 1.7), b2 = noiseCell(seed, 5.3), b3 = noiseCell(seed, 9.1);
  const glassy = style < 0.5, gallery = useClass === USE.arcade;
  const shopY = gallery && yb >= SLAB1 ? yb - SLAB1 : yb;
  const shop = shopY >= 0 && shopY < 4.6 && info[3] === 0 && style < 3 && (useClass < 4.5 || gallery);
  let FH = Math.max(info[2], 2.5), yy = yb, W, m, sill, head;
  const gv = Math.floor(b3 * 3);
  FH *= mix(0.9, 1.14, fract(seed * 3.17));
  if (shop) { FH = 4.6; yy = shopY; W = 5.4; m = 0.11; sill = 0.34; head = 3.32; }
  else if (glassy) { W = gv < 0.5 ? 1.2 + b2 * 0.4 : gv < 1.5 ? 1.65 + b2 * 0.5 : 1.9 + b2 * 0.65; m = gv > 1.5 ? 0.028 : 0.045; sill = 0.03; head = FH - 0.03; }
  else if (style < 1.5) { W = 1.35 + (b2 - 0.5) * 0.42; m = 0.04; sill = FH * (0.25 + 0.08 * b1); head = FH * 0.88; }
  else if (style < 2.5) { W = 2.7 + b2 * 0.7; m = W * 0.21; sill = FH * 0.31; head = FH * 0.83; }
  else if (style < 3.5) { W = 3.6; m = 1.08; sill = FH * 0.22; head = FH * 0.78; }
  else return CLAD_WALL;
  const us = u + (shop && kit > 0.5 ? 0 : b1 * 37), cu = us - Math.floor(us / W) * W, fl = Math.floor(yy / FH), cy = yy - fl * FH;
  const refuge = glassy && fl >= 6 && mod(fl + Math.floor(b2 * 5), 13 + Math.floor(b1 * 5)) <= 0.5;
  if (cu > m && cu < W - m && cy > sill && cy < head && !refuge) return CLAD_OPEN;
  return school && style < 1.5 && b3 >= 0.3 && cy > 0.12 && cy < sill - 0.06 ? CLAD_TILE : CLAD_WALL;
}
export const claddingOpen = (x, y, z, nx, nz, info, kit = 0) => claddingAt(x, y, z, nx, nz, info, kit) === CLAD_OPEN;
