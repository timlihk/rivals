// Vegetation of the Nam Wai village map: banyans, bamboo clumps, banana and papaya plants, shrubs,
// vegetable plots, and the grass and weeds that break up the bare ground. Placement comes from the
// tables in src/namwai_props_tune.js; only trunks and stems collide. The helpers at the top are shared
// with src/namwai_props.js.
import { rodGeo } from './geo.js';
import { tree, treeMaterials } from './hk_trees.js';
import { rng, distToPolygon, distToPolyline, pointInPoly } from './namwai_geo.js';
import { NW_BOUNDS, KIND } from './namwai_config.js';
import { NW_PROPS as P } from './namwai_props_tune.js';
import { playSurfaceY } from './namwai_backdrop.js';
import { nwConc } from './namwai_mats.js';
import { floraOf } from './namwai_flora.js';

// The colliders a shared helper would add through builder b, and none of its geometry (the look is drawn
// by src/namwai_flora.js instead). Mirrors WorldBuilder.box.
export function collidersOnly(b) {
  return {
    add: () => {},
    collider: (...a) => b.collider(...a),
    box: (mat, x, y, z, w, h, d, o = {}) => {
      if (o.collide === false) return;
      const ry = o.ry ? Math.abs(Math.cos(o.ry)) : 1, ex = (ry > 0.5 ? w : d) / 2, ez = (ry > 0.5 ? d : w) / 2;
      b.collider(x - ex, y - h / 2, z - ez, x + ex, y + h / 2, z + ez, o);
    },
  };
}

// A builder that lifts everything the shared helpers draw from y = 0 to the ground at `y`.
export function lifted(b, y) {
  return {
    base: b,
    add: (mat, geo) => b.add(mat, geo.translate(0, y, 0)),
    box: (mat, x, yy, z, w, h, d, o) => b.box(mat, x, yy + y, z, w, h, d, o),
    collider: (x0, y0, z0, x1, y1, z1, o) => b.collider(x0, y0 + y, z0, x1, y1 + y, z1, o),
  };
}

// Bounding boxes of the houses, routes, stairs and the stream channel, so that a clearance test rejects
// most of them at once.
export function obstacles(L) {
  const box = (pts, pad) => {
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (const [x, z] of pts) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
    return [x0 - pad, z0 - pad, x1 + pad, z1 + pad];
  };
  return {
    houses: L.houses.map((h) => ({ pts: h.pts, box: box(h.pts, 1) })),
    routes: L.routes.map((r) => ({ pts: r.pts, half: r.width / 2, box: box(r.pts, r.width / 2 + 1) })),
    flights: L.ground.flights.map((f) => [f.x0, f.z0, f.x1, f.z1]),
    nullah: L.nullah,
  };
}

// Is the box x0..x1, z0..z1 clear of the houses, the route corridors, the stairs, the stream channel
// and (unless o.edge is 0) the edge of the play area? o overrides the clearances of NW_PROPS.clear.
export function clear(ob, x0, z0, x1, z1, o = {}) {
  const c = P.clear, N = ob.nullah, nx = Math.max(1, Math.ceil((x1 - x0) / 0.5)), nz = Math.max(1, Math.ceil((z1 - z0) / 0.5));
  const house = o.house ?? c.house, corr = o.corridor ?? c.corridor, edge = o.edge ?? c.edge, nul = o.nullah ?? c.nullah;
  for (let i = 0; i <= nx; i++) for (let j = 0; j <= nz; j++) {
    const x = x0 + ((x1 - x0) * i) / nx, z = z0 + ((z1 - z0) * j) / nz;
    if (edge && (x < NW_BOUNDS.minX + edge || x > NW_BOUNDS.maxX - edge || z < NW_BOUNDS.minZ + edge || z > NW_BOUNDS.maxZ - edge)) return false;
    for (const h of ob.houses) if (x > h.box[0] && x < h.box[2] && z > h.box[1] && z < h.box[3] && distToPolygon(h.pts, x, z) < house) return false;
    for (const r of ob.routes) if (x > r.box[0] && x < r.box[2] && z > r.box[1] && z < r.box[3] && distToPolyline(r.pts, x, z) < r.half + corr) return false;
    if (x > N.x0 - nul && x < N.x1 + nul && z > N.z0 - nul && z < N.z1 + nul) return false;
    for (const f of ob.flights) if (x > f[0] - c.flight && x < f[2] + c.flight && z > f[1] - c.flight && z < f[3] + c.flight) return false;
  }
  return true;
}

// Vegetable plot: a raised bed of soil in a timber frame, three rows of plants and bean poles at one end.
function plot(b, F, T, M, x, y, z, ax, rnd) {
  const len = 4.2, wid = 1.4, h = 0.24, dx = ax === 'x' ? 1 : 0, dz = ax === 'x' ? 0 : 1;
  const box = (mat, a, c, yy, la, hh, dc) => b.box(mat, x + dx * a + dz * c, y + yy, z + dz * a + dx * c, ax === 'x' ? la : dc, hh, ax === 'x' ? dc : la, { collide: false });
  box(T.soil, 0, 0, h / 2, len - 0.1, h, wid - 0.1);
  for (const s of [-1, 1]) { box(M.wood, 0, (s * wid) / 2, h / 2, len, h, 0.06); box(M.wood, (s * len) / 2, 0, h / 2, 0.06, h, wid); }
  for (let r = 0; r < 3; r++) for (let i = 0; i < 9; i++) {
    const a = -len / 2 + 0.3 + (i * (len - 1.6)) / 8, c = (r - 1) * 0.4;
    F.veg(x + dx * a + dz * c, y + h, z + dz * a + dx * c, 0.26 + rnd() * 0.1, rnd);
  }
  // bean poles: two A-frames and a top pole over the last metre of the bed
  for (const s of [0, 1]) {
    const a = len / 2 - 0.9 + s * 0.8, px = x + dx * a, pz = z + dz * a, top = y + h + 1.9;
    for (const t of [-1, 1]) b.add(M.wood, rodGeo(px + dz * t * 0.35, y + h, pz + dx * t * 0.35, px, top, pz, 0.02, 5));
    for (let k = 0; k < 4; k++) F.shrub(px + dz * (k % 2 ? 0.12 : -0.12), y + h + 0.35 + k * 0.38, pz + dx * (k % 2 ? 0.12 : -0.12), 0.24, rnd, 1.1);
  }
  b.add(M.wood, rodGeo(x + dx * (len / 2 - 1.1), y + h + 1.9, z + dz * (len / 2 - 1.1), x + dx * (len / 2 + 0.1), y + h + 1.9, z + dz * (len / 2 + 0.1), 0.02, 5));
}

// b: WorldBuilder, M: materials, L: village layout, ob: obstacles(L). -> { trunks, plots, skipped }
export function buildPlants(b, M, L, ob) {
  const T = treeMaterials(M), rnd = rng(P.seed), g = L.ground, veg = { edge: 0 };
  const y = (x, z) => g.heightAt(x, z), sy = (x, z) => playSurfaceY(g, x, z);
  const stem = (x, z, r, h) => b.collider(x - r, y(x, z) - 0.05, z - r, x + r, y(x, z) + h, z + r, { surface: 'wood' });
  let trunks = 0;
  const ok = (x, z, r) => clear(ob, x - r, z - r, x + r, z + r, veg);
  const F = floraOf(L);
  for (const t of P.banyan) if (ok(t.x, t.z, 0.6)) {
    const ty = y(t.x, t.z);
    tree(lifted(collidersOnly(b), ty), T, t.x, t.z, 'banyan', P.seed + t.x + 8, t.ring); trunks += t.ring ? 2 : 1;
    F.tree('banyan', t.x, ty, t.z, P.seed + t.x + 8, t.h || (t.ring ? 3.5 : 3.1), t.R || 6.2, 0.46, !t.h);
    if (t.ring) { b.box(nwConc([0.62, 0.61, 0.57]), t.x, ty + 0.2, t.z, 2.2, 0.4, 2.2, { collide: false, c: 0.03 }); b.box(T.soil, t.x, ty + 0.41, t.z, 1.9, 0.04, 1.9, { collide: false }); }
  }
  for (const t of P.bamboo) if (ok(t.x, t.z, 0.6)) { F.bamboo(t.x, sy, t.z, rnd); stem(t.x, t.z, 0.5, 6); trunks++; }
  for (const [x, z] of P.banana) if (ok(x, z, 0.4)) { F.banana(x, sy(x, z), z, rnd); stem(x, z, 0.16, 1.9); trunks++; }
  for (const [x, z] of P.papaya) if (ok(x, z, 0.4)) { F.papaya(x, sy(x, z), z, rnd); stem(x, z, 0.12, 2.6); trunks++; }
  for (const [x, z] of P.shrub) if (ok(x, z, 0.5)) {
    const sy0 = sy(x, z), sr = 0.62 + rnd() * 0.35;
    F.shrub(x, sy0, z, sr, rnd);
    F.shrub(x + (rnd() - 0.5) * 0.9, sy0, z + (rnd() - 0.5) * 0.9, sr * 0.72, rnd, 0.85);
  }
  // vegetable plots: a raised bed 4.2 x 1.4 m on one level, 1.2 m from the houses and 2 m from the ways
  let plots = 0;
  const skipped = [];
  for (const p of P.plot) {
    const hx = p.ax === 'x' ? 2.4 : 1.1, hz = p.ax === 'x' ? 1.1 : 2.4;
    const ys = [[p.x - hx, p.z - hz], [p.x + hx, p.z - hz], [p.x - hx, p.z + hz], [p.x + hx, p.z + hz]].map(([a, c]) => g.heightAt(a, c));
    const flat = Math.max(...ys) - Math.min(...ys) <= 0.35;
    if (flat && clear(ob, p.x - hx, p.z - hz, p.x + hx, p.z + hz, { ...veg, house: 1.2, corridor: 2 })) { plot(b, F, T, M, p.x, y(p.x, p.z), p.z, p.ax, rnd); plots++; }
    else skipped.push('plot ' + p.x + ',' + p.z);
  }

  return { trunks, plots, skipped };
}
