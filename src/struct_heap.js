// The drawn surface of a collapsed block's rubble, as heights over a grid (pure: no THREE / DOM; tests in
// test/struct_heap.test.mjs). It follows what collides (src/struct_plan.js blockLayout): the fill's height over
// the inner footprint, the core's where a large heap has one, so that feet stand on what is drawn; between them
// it slopes, it is uneven everywhere, and with the walls down (skirt > 0) it runs out past the footprint to
// nothing, in a ragged line.
//   heapHeights(c, layout, skirt, cell, noise, rnd) -> { nx, nz, x0, z0, dx, dz, h, jx, jz }   h[j * (nx + 1) + i], m over
//   c.minY; jx, jz: how far that point is drawn off its place on the grid, m
import { STRUCT as S } from './config_struct.js';

const smooth = (a, b, v) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

export function heapHeights(c, layout, skirt, cell, noise, rnd) {
  const HP = S.heap, x0 = c.minX - skirt, z0 = c.minZ - skirt, W = c.maxX - c.minX + 2 * skirt, D = c.maxZ - c.minZ + 2 * skirt;
  const nx = Math.max(2, Math.round(W / cell)), nz = Math.max(2, Math.round(D / cell)), dx = W / nx, dz = D / nz;
  // smooth unevenness: random values on a coarse grid, blended
  const gx = Math.ceil(nx / 3) + 2, gz = Math.ceil(nz / 3) + 2, coarse = [];
  for (let k = 0; k < gx * gz; k++) coarse.push(rnd() - 0.5);
  const bump = (i, j) => {
    const u = i / 3, v = j / 3, a = Math.floor(u), b = Math.floor(v), fu = u - a, fv = v - b, q = (p, r) => coarse[Math.min(gz - 1, r) * gx + Math.min(gx - 1, p)];
    return (q(a, b) * (1 - fu) + q(a + 1, b) * fu) * (1 - fv) + (q(a, b + 1) * (1 - fu) + q(a + 1, b + 1) * fu) * fv;
  };
  const core = layout.core, h = new Array((nx + 1) * (nz + 1)), jx = new Array(h.length), jz = new Array(h.length);
  const toe = skirt * 0.45, wander = Math.min(HP.wander, skirt * 0.5);
  for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
    const x = x0 + dx * i, z = z0 + dz * j;
    // m inside the footprint (negative: outside), its corners rounded
    const ax = Math.min(x - c.minX, c.maxX - x), az = Math.min(z - c.minZ, c.maxZ - z), R = HP.round;
    const e = ax < 0 || az < 0 ? -Math.hypot(Math.min(ax, 0), Math.min(az, 0)) : ax < R && az < R ? R - Math.hypot(R - ax, R - az) : Math.min(ax, az);
    let y;
    if (!skirt) y = layout.fill + bump(i, j) * 2 * noise + (rnd() - 0.5) * noise * 0.6;
    else {
      // its outline wanders in and out of the footprint's, and it runs out to nothing past it (no flat apron)
      const eo = e + bump(i, j) * 2 * wander * (1 - smooth(0.1, HP.edge + 0.1, e)), up = smooth(-toe, HP.edge, eo);
      y = layout.fill * up * Math.sqrt(up);
      if (core) { const k = Math.min(x - core.minX, core.maxX - x, z - core.minZ, core.maxZ - z); y += core.rise * smooth(-HP.ramp, HP.ramp * 0.5, k) + HP.crown * smooth(0, 0.8, k); }
      if (eo > -toe) y += (bump(i, j) * 1.6 * noise + (rnd() - 0.5) * noise * 0.5) * smooth(-toe, HP.edge, eo + 0.1);
    }
    // (its points are moved off the grid's lines, so that its outline has no straight runs)
    const edgeRow = i === 0 || j === 0 || i === nx || j === nz;
    jx[j * (nx + 1) + i] = edgeRow ? 0 : (rnd() - 0.5) * 0.6 * dx; jz[j * (nx + 1) + i] = edgeRow ? 0 : (rnd() - 0.5) * 0.6 * dz;
    h[j * (nx + 1) + i] = Math.max(0, y);
  }
  return { nx, nz, x0, z0, dx, dz, h, jx, jz };
}
