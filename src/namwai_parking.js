// The parking verge of the road: a cast concrete apron under each row of parked vehicles, draped on the
// ground, with worn painted bay lines. Drawn only (a few centimetres above the ground it lies on).
import { Tris } from './namwai_backdrop.js';
import { nwConc } from './namwai_mats.js';
import { NW_PROPS as P } from './namwai_props_tune.js';

// A strip from (x0, z0) to (x1, z1) laid on the ground in steps, lifted by `lift`.
function drape(t, g, x0, z0, x1, z1, lift) {
  const A = P.parking, nx = Math.max(1, Math.ceil((x1 - x0) / A.step)), nz = Math.max(1, Math.ceil((z1 - z0) / A.step));
  const at = (i, j) => { const x = x0 + (x1 - x0) * i / nx, z = z0 + (z1 - z0) * j / nz; return [x, g.heightAt(x, z) + lift, z]; };
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) t.quad([at(i, j), at(i, j + 1), at(i + 1, j + 1), at(i + 1, j)], [0, 1, 0]);
}

// b: WorldBuilder; g: the ground; bays: [{ x, z, ex, ez }] the vehicles parked along the road (half extents).
export function layParking(b, g, bays) {
  const A = P.parking, slab = new Tris(), paint = new Tris(), rows = [];
  for (const v of [...bays].sort((p, q) => p.x - q.x)) {
    const r = rows[rows.length - 1];
    if (r && v.x - v.ex - (r[r.length - 1].x + r[r.length - 1].ex) < A.gap) r.push(v); else rows.push([v]);
  }
  for (const r of rows) {
    const z0 = Math.min(...r.map((v) => v.z - v.ez)) - A.pad, z1 = Math.max(...r.map((v) => v.z + v.ez)) + A.pad;
    const x0 = r[0].x - r[0].ex - A.end, x1 = r[r.length - 1].x + r[r.length - 1].ex + A.end;
    drape(slab, g, x0, z0, x1, z1, A.lift);
    const cuts = [x0 + A.line, ...r.slice(1).map((v, i) => (v.x - v.ex + r[i].x + r[i].ex) / 2), x1 - A.line];
    for (const x of cuts) drape(paint, g, x - A.line / 2, z0 + 0.15, x + A.line / 2, z1 - 0.15, A.lift + 0.012);
  }
  if (!slab.empty) { b.add(nwConc(A.slab, 1.8), slab.geo()); b.add(nwConc(A.paint, 2.2), paint.geo()); }
}
