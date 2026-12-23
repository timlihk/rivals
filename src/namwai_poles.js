// Overhead services carried on the street-lamp poles of the road: a crossarm with pin insulators and three
// sagging conductors from pole to pole, a lower bracket with a thick telephone bundle, a pole-mounted
// transformer on some, and service drops to the nearest houses. Drawn only, all of it above head height on
// poles that already have their collider.
import { boxGeo, cylGeo, place } from './geo.js';
import { Tris } from './namwai_backdrop.js';
import { NW_PROPS as P } from './namwai_props_tune.js';

// A hanging cable from a to b ([x, y, z]) as two crossed ribbons; sag in metres at mid span.
function cable(t, a, b, sag, th) {
  const O = P.pole, d = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1, nx = -(b[2] - a[2]) / d, nz = (b[0] - a[0]) / d;
  const at = (k) => { const u = k / O.seg; return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u - 4 * sag * u * (1 - u), a[2] + (b[2] - a[2]) * u]; };
  for (let k = 0; k < O.seg; k++) {
    const p = at(k), q = at(k + 1), up = (v) => [v[0], v[1] + th, v[2]], side = (v) => [v[0] + nx * th, v[1] + th / 2, v[2] + nz * th];
    t.quad([p, q, up(q), up(p)], [nx, 0, nz]); t.quad([q, p, up(p), up(q)], [-nx, 0, -nz]);
    t.quad([p, q, side(q), side(p)], [0, 1, 0]);
  }
}

// b: WorldBuilder; R: prop materials; L: layout; poles: [{ x, z, y }] the lamps that were placed, in table order.
export function dressPoles(b, R, L, poles) {
  const O = P.pole, wire = new Tris(), line = poles.slice(0, O.count).filter(Boolean);
  const arm = (p, h, len, n) => {
    b.add(R.pole, place(boxGeo(0.09, 0.09, len), p.x, p.y + h, p.z));
    b.add(R.pole, place(boxGeo(0.05, 0.5, 0.05), p.x + 0.07, p.y + h - 0.22, p.z)); // strap down the pole
    for (let i = 0; i < n; i++) {
      const z = p.z + (n === 1 ? 0 : (i / (n - 1) - 0.5) * (len - 0.16));
      b.add(R.white, place(cylGeo(0.03, 0.055, 0.13, 6), p.x, p.y + h + 0.11, z));
      b.add(R.dark, place(cylGeo(0.018, 0.018, 0.06, 5), p.x, p.y + h + 0.2, z));
    }
  };
  line.forEach((p, i) => {
    arm(p, O.high, O.arm, 3); arm(p, O.low, O.arm * 0.6, 2);
    if (O.transformer.includes(i)) {
      const y = p.y + O.low - 0.75, x = p.x - 0.36;
      b.add(R.galv, place(cylGeo(0.25, 0.25, 0.72, 10), x, y, p.z));
      b.add(R.dark, place(cylGeo(0.27, 0.27, 0.04, 10), x, y + 0.36, p.z));
      b.add(R.pole, place(boxGeo(0.3, 0.06, 0.3), p.x - 0.14, y - 0.3, p.z));
      for (const e of [-1, 1]) b.add(R.white, place(cylGeo(0.025, 0.045, 0.16, 6), x, y + 0.46, p.z + e * 0.11));
      cable(wire, [x, y + 0.54, p.z + 0.11], [p.x, p.y + O.high + 0.2, p.z + (O.arm - 0.16) / 2], -0.12, O.t);
    }
    const q = line[i + 1];
    if (q && Math.hypot(q.x - p.x, q.z - p.z) < O.span) {
      for (let k = 0; k < 3; k++) { const o = (k / 2 - 0.5) * (O.arm - 0.16); cable(wire, [p.x, p.y + O.high + 0.2, p.z + o], [q.x, q.y + O.high + 0.2, q.z + o], O.sag * (0.85 + 0.15 * k), O.t); }
      for (let k = 0; k < 2; k++) { const o = (k - 0.5) * (O.arm * 0.6 - 0.16); cable(wire, [p.x, p.y + O.low + 0.2, p.z + o], [q.x, q.y + O.low + 0.2, q.z + o], O.sag * 1.2, O.t); }
      cable(wire, [p.x, p.y + O.tel, p.z + 0.09], [q.x, q.y + O.tel, q.z + 0.09], O.sag * 1.7, O.t * 2.4);
    }
    // service drops to the houses within reach, ending inside the wall under the roof
    for (const h of L.houses) {
      const d = Math.hypot(h.cx - p.x, h.cz - p.z);
      if (d < O.drop) cable(wire, [p.x, p.y + O.low + 0.2, p.z], [h.cx, L.ground.heightAt(h.cx, h.cz) + O.eave, h.cz], d * 0.035, O.t);
    }
  });
  if (!wire.empty) b.add(R.dark, wire.geo());
}
