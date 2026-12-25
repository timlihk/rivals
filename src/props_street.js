// Town dressing: what turns the house boxes into buildings (window sills and shutters, balconies,
// door canopies, drainpipes, corner quoins, chimneys, a deep cornice) and the street furniture
// (kerbs, benches, bins, planters, sign posts). Decoration never collides except where a body could
// stand on or bump into it (balcony decks, kerbs, benches, bins, planters, sign posts).
import { signFittings } from './sign_fittings.js';
import { boxGeo, cylGeo, place } from './geo.js';
import { registerSmoke, registryOf, lightProp } from './destruct_registry.js';

// Outward unit normal of a wall side.
const OUT = { '-x': [-1, 0], '+x': [1, 0], '-z': [0, -1], '+z': [0, 1] };

// Puts a box `along` the wall (a = position along it, y), `out` m proud of the outer face, with size
// len (along) x h x depth (out from the wall).
// `face` is the absolute coordinate of the outer wall face.
function onWall(b, mat, side, face, a, y, len, h, depth, o = { collide: false }) {
  const [nx, nz] = OUT[side];
  if (nx) b.box(mat, face + nx * depth / 2, y, a, depth, h, len, o);
  else b.box(mat, a, y, face + nz * depth / 2, len, h, depth, o);
}

// Window sill under each window and, if `shutter` is given, a pair of painted shutters folded back
// beside it. `face` is the outer face coordinate (x for x-sides, z for z-sides), `ops` the openings
// of one storey at base y0.
export function windowDressing(b, M, side, face, ops, y0, shutter) {
  for (const op of ops) {
    if (op.y <= 0) continue;
    const yb = y0 + op.y;
    onWall(b, M.stone, side, face, op.c, yb - 0.05, op.w + 0.3, 0.09, 0.14);
    if (!shutter) continue;
    for (const s of [-1, 1]) onWall(b, shutter, side, face, op.c + s * (op.w / 2 + 0.36), yb + op.h / 2, 0.56, op.h + 0.1, 0.04);
  }
}

// Balcony in front of an upper window: deck (collides, at floor level), a slatted front rail (bullets
// pass) and two brackets. `a` = window centre along the wall.
export function balcony(b, M, side, face, a, yFloor, rail) {
  const [nx, nz] = OUT[side], W = 2.0, D = 0.95;
  const deck = { surface: 'concrete', c: 0.01 };
  onWall(b, M.stone, side, face, a, yFloor - 0.08, W, 0.16, D, deck);
  for (const s of [-1, 1]) onWall(b, M.stone, side, face, a + s * (W / 2 - 0.15), yFloor - 0.4, 0.12, 0.5, D * 0.7);
  const [fx, fz] = nx ? [face + nx * (D - 0.03), 0] : [0, face + nz * (D - 0.03)];
  for (let k = 0; k <= 8; k++) {
    const u = a - W / 2 + 0.05 + (k * (W - 0.1)) / 8;
    b.box(rail, nx ? fx : u, yFloor + 0.5, nx ? u : fz, 0.04, 1.0, 0.04, { collide: false });
  }
  if (nx) b.box(rail, fx, yFloor + 1.02, a, 0.06, 0.06, W, { collide: false });
  else b.box(rail, a, yFloor + 1.02, fz, W, 0.06, 0.06, { collide: false });
  for (const s of [-1, 1]) onWall(b, rail, side, face, a + s * (W / 2 - 0.02), yFloor + 1.02, 0.06, 0.06, D);
  // thin bullet-pass rail colliders along the front and both ends; the deck itself stays walkable
  const far = face + (nx || nz) * D, lo = Math.min(face, far), hi = Math.max(face, far), y1 = yFloor + 1.05, rt = 0.03;
  const ro = { bulletPass: true, surface: 'metal' };
  if (nx) {
    b.collider(far - rt, yFloor, a - W / 2, far + rt, y1, a + W / 2, ro);
    for (const s of [-1, 1]) b.collider(lo, yFloor, a + s * W / 2 - rt, hi, y1, a + s * W / 2 + rt, ro);
  } else {
    b.collider(a - W / 2, yFloor, far - rt, a + W / 2, y1, far + rt, ro);
    for (const s of [-1, 1]) b.collider(a + s * W / 2 - rt, yFloor, lo, a + s * W / 2 + rt, y1, hi, ro);
  }
}

// Sloped canvas canopy over a door, `color` [r, g, b].
export function doorCanopy(b, M, side, face, a, color) {
  const [nx, nz] = OUT[side], W = 2.2, D = 1.1, mat = M.paint(color[0], color[1], color[2]);
  const g = boxGeo(nx ? D : W, 0.05, nx ? W : D, 0.01);
  if (nx) g.rotateZ(-nx * 0.32); else g.rotateX(nz * 0.32);
  const cx = nx ? face + nx * D / 2 : a, cz = nx ? a : face + nz * D / 2;
  b.add(mat, place(g, cx, 2.72, cz));
  for (const s of [-1, 1]) {
    const bx = nx ? cx : a + s * (W / 2 - 0.05), bz = nx ? a + s * (W / 2 - 0.05) : cz;
    b.box(M.steel, bx, 2.66, bz, nx ? D : 0.03, 0.03, nx ? 0.03 : D, { collide: false });
  }
}

// Drainpipe from the roof edge to the ground at (x, z), with a hopper head and a shoe.
export function drainpipe(b, M, x, z, top) {
  b.add(M.steel, place(cylGeo(0.055, 0.055, top, 8, true), x, top / 2, z));
  b.box(M.steel, x, top - 0.12, z, 0.2, 0.22, 0.2, { collide: false });
  b.box(M.steel, x, 0.08, z, 0.14, 0.16, 0.22, { collide: false });
}

// Stone quoins up a building corner at (x, z); (ix, iz) point into the building. Alternating long and
// short blocks sit 3 cm proud of both faces.
export function quoins(b, M, x, z, ix, iz, top) {
  for (let y = 0.3, i = 0; y < top - 0.2; y += 0.45, i++) {
    const La = i % 2 ? 0.34 : 0.6, Lb = i % 2 ? 0.6 : 0.34;
    b.box(M.stone, x + ix * La / 2, y, z - iz * 0.03, La, 0.4, 0.06, { collide: false });
    b.box(M.stone, x - ix * 0.03, y, z + iz * Lb / 2, 0.06, 0.4, Lb, { collide: false });
  }
}

// Brick-red chimney stack with two pots, standing on a roof at height y.
export function chimney(b, M, mat, x, z, y, h = 1.7) {
  registerSmoke(b, x, y + h + 0.5, z); // the pots smoke (src/weather_atmos.js)
  b.box(mat, x, y + h / 2, z, 0.8, h, 0.6, { collide: false, c: 0.02 });
  b.box(M.stone, x, y + h + 0.05, z, 0.92, 0.1, 0.72, { collide: false });
  for (const s of [-1, 1]) b.add(M.clay, place(cylGeo(0.1, 0.12, 0.4, 8), x + s * 0.2, y + h + 0.3, z));
}

// Deep cornice round a w x d footprint centred on (x, z) at height y (overhang `out`).
export function cornice(b, mat, x, z, w, d, y, out = 0.28, hh = 0.2) {
  b.box(mat, x, y, z - d / 2 - out / 2, w + 2 * out, hh, out, { collide: false });
  b.box(mat, x, y, z + d / 2 + out / 2, w + 2 * out, hh, out, { collide: false });
  b.box(mat, x - w / 2 - out / 2, y, z, out, hh, d, { collide: false });
  b.box(mat, x + w / 2 + out / 2, y, z, out, hh, d, { collide: false });
}

// --- street furniture
// Kerb run from a0 to a1 along `axis` at the fixed coordinate `at`: one collider, 0.12 m high.
export function kerb(b, mat, axis, at, a0, a1) {
  const len = a1 - a0, c = (a0 + a1) / 2;
  if (axis === 'x') b.box(mat, c, 0.06, at, len, 0.12, 0.26, { surface: 'stone', c: 0.02 });
  else b.box(mat, at, 0.06, c, 0.26, 0.12, len, { surface: 'stone', c: 0.02 });
}

export function bench(b, M, x, z, axis, y = 0) {
  const ax = axis === 'x', L = 1.8;
  for (const k of [-0.16, 0.0, 0.16]) b.box(M.wood, ax ? x : x + k, y + 0.45, ax ? z + k : z, ax ? L : 0.12, 0.04, ax ? 0.12 : L, { collide: false });
  b.box(M.wood, ax ? x : x - 0.26, y + 0.75, ax ? z - 0.26 : z, ax ? L : 0.04, 0.32, ax ? 0.04 : L, { collide: false });
  for (const s of [-1, 1]) b.box(M.steel, ax ? x + s * 0.75 : x, y + 0.22, ax ? z : z + s * 0.75, ax ? 0.06 : 0.55, 0.44, ax ? 0.55 : 0.06, { collide: false });
  b.collider(x - (ax ? L / 2 : 0.3), y, z - (ax ? 0.3 : L / 2), x + (ax ? L / 2 : 0.3), y + 0.5, z + (ax ? 0.3 : L / 2), { surface: 'wood' });
}

export function bin(b, M, x, z) {
  const reg = registryOf(b), draw = () => {
    b.add(M.paint(0.18, 0.36, 0.24), place(cylGeo(0.3, 0.26, 0.9, 12), x, 0.45, z)); // same paint as the green shutters
    b.add(M.steel, place(cylGeo(0.33, 0.33, 0.06, 12), x, 0.92, z));
  };
  const geos = reg ? reg.capture(draw) : (draw(), []);
  const col = b.collider(x - 0.3, 0, z - 0.3, x + 0.3, 0.95, z + 0.3, { surface: 'metal' });
  if (reg) reg.light('bin', col, geos); // can be shot apart (src/destruct.js)
}

// Stone planter with a clipped shrub (a squashed green lump).
export function planter(b, M, x, z, shrub) {
  b.box(M.stone, x, 0.35, z, 1.2, 0.7, 1.2, { surface: 'stone', c: 0.04 });
  b.box(M.clay, x, 0.66, z, 1.02, 0.06, 1.02, { collide: false });
  const g = boxGeo(0.95, 0.6, 0.95, 0.28); b.add(shrub, place(g, x, 0.98, z));
}

// Post with a two-sided sign board at the top, facing along `axis`.
export const signPost = lightProp('sign', function signPost(b, M, x, z, axis, color) {
  b.add(M.steel, place(cylGeo(0.05, 0.05, 2.8, 8), x, 1.4, z));
  signFittings(b, M.steel, x, 0, z, 2.8, 0.05, { y: 2.45, h: 0.6, w: 0.9, ry: axis === 'x' ? Math.PI / 2 : 0 });
  b.collider(x - 0.06, 0, z - 0.06, x + 0.06, 2.8, z + 0.06, { surface: 'metal' });
  const ax = axis === 'x';
  b.box(M.paint(color[0], color[1], color[2]), x, 2.45, z, ax ? 0.04 : 0.9, 0.6, ax ? 0.9 : 0.04, { collide: false, c: 0.01 });
});
