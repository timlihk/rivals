// Roofs for the Hong Kong Central map: the roof:shape forms OpenStreetMap records (flat, gabled, hipped,
// pyramidal, cone, dome, skillion) over any footprint, drawn into the same FaçadeBatch as the walls
// (src/hk_facade.js). The roof takes the top roof:height metres of the mapped height; the gable ends and
// the side walls of a skillion are wall-coloured. Shapes OSM does not list here fall back to a flat roof.
import { STYLE } from './hk_config.js';

const DOME_RINGS = 4;

// Oriented bounding box along the longest edge: centre, unit axes (u along the longest edge) and half sizes.
export function obb(pts) {
  let best = null;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (L > 1e-6 && (!best || L > best.L)) best = { L, ux: (b[0] - a[0]) / L, uz: (b[1] - a[1]) / L };
  }
  if (!best) best = { ux: 1, uz: 0 };
  const { ux, uz } = best, vx = -uz, vz = ux;
  let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
  for (const [x, z] of pts) {
    const u = x * ux + z * uz, v = x * vx + z * vz;
    if (u < u0) u0 = u; if (u > u1) u1 = u; if (v < v0) v0 = v; if (v > v1) v1 = v;
  }
  const cu = (u0 + u1) / 2, cv = (v0 + v1) / 2;
  return { ux, uz, vx, vz, hu: (u1 - u0) / 2, hv: (v1 - v0) / 2, cx: cu * ux + cv * vx, cz: cu * uz + cv * vz };
}

// Compass bearing (0 = north, clockwise) -> unit vector in the map frame (+x east, +z south).
const bearing = (deg) => [Math.sin(deg * Math.PI / 180), -Math.cos(deg * Math.PI / 180)];

// Adds the roof of a building whose walls end at y. wallC / wallS: wall colour and hk attribute.
export function addRoof(batch, pts, y, look, wallC) {
  const R = look.roof, rs = [STYLE.roof, look.s[1], look.s[2], look.s[3]], h = R.h || 0, shape = R.shape;
  if (shape === 'flat' || h <= 0.05) { batch.cap(pts, y, true, R.colour, rs); return 'flat'; }
  const o = obb(pts), P = (u, v, yy) => [o.cx + u * o.ux + v * o.vx, yy, o.cz + u * o.uz + v * o.vz];
  const up = [0, 1, 0];
  const flatLedge = () => { // footprints that are not the box the roof is built over keep a flat ledge
    const a = pts.reduce((s, p, i) => { const q = pts[(i + 1) % pts.length]; return s + (p[0] * q[1] - q[0] * p[1]); }, 0) / 2;
    if (Math.abs(a) < 0.97 * 4 * o.hu * o.hv) batch.cap(pts, y, true, R.colour, rs);
  };
  if (shape === 'pyramidal' || shape === 'cone') {
    const apex = P(0, 0, y + h);
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      batch.face([[a[0], y, a[1]], [b[0], y, b[1]], apex], R.colour, rs, [a[0] - o.cx, 1, a[1] - o.cz]);
    }
    return shape;
  }
  if (shape === 'dome' || shape === 'onion' || shape === 'round' || shape === 'spherical') {
    const ring = (k) => { const t = (k / DOME_RINGS) * Math.PI / 2, s = Math.cos(t); return pts.map((p) => [o.cx + (p[0] - o.cx) * s, y + h * Math.sin(t), o.cz + (p[1] - o.cz) * s]); };
    let lo = pts.map((p) => [p[0], y, p[1]]);
    for (let k = 1; k <= DOME_RINGS; k++) {
      const hi = ring(k);
      for (let i = 0; i < pts.length; i++) {
        const j = (i + 1) % pts.length, out = [pts[i][0] - o.cx, 0.6 * Math.max(o.hu, o.hv), pts[i][1] - o.cz];
        if (k === DOME_RINGS) batch.face([lo[i], lo[j], hi[i]], R.colour, rs, out);
        else batch.face([lo[i], lo[j], hi[j], hi[i]], R.colour, rs, out);
      }
      lo = hi;
    }
    return 'dome';
  }
  if (shape === 'gabled' || shape === 'saltbox' || shape === 'gambrel' || shape === 'hipped') {
    // ridge along the longer side; a hipped roof shortens it by half the shorter side at both ends
    const long = o.hu >= o.hv, hu = long ? o.hu : o.hv, hv = long ? o.hv : o.hu;
    const A = long ? (u, v, yy) => P(u, v, yy) : (u, v, yy) => P(v, u, yy);
    const r = shape === 'hipped' ? Math.max(0, hu - hv) : hu, top = y + h;
    const outV = long ? [o.vx, 1, o.vz] : [o.ux, 1, o.uz], outU = long ? [o.ux, 0.3, o.uz] : [o.vx, 0.3, o.vz];
    batch.face([A(-hu, -hv, y), A(hu, -hv, y), A(r, 0, top), A(-r, 0, top)], R.colour, rs, [-outV[0], 1, -outV[2]]);
    batch.face([A(hu, hv, y), A(-hu, hv, y), A(-r, 0, top), A(r, 0, top)], R.colour, rs, outV);
    for (const s of [-1, 1]) batch.face([A(s * hu, -hv, y), A(s * hu, hv, y), A(s * r, 0, top)], shape === 'hipped' ? R.colour : wallC, shape === 'hipped' ? rs : [STYLE.roof, look.s[1], look.s[2], look.s[3]], [s * outU[0], 0.2, s * outU[2]]);
    flatLedge();
    return shape;
  }
  if (shape === 'skillion') {
    const d = R.dir !== null ? bearing(R.dir) : R.orientation === 'across' ? [o.vx, o.vz] : [o.ux, o.uz];
    let t0 = Infinity, t1 = -Infinity;
    const t = pts.map((p) => { const v = p[0] * d[0] + p[1] * d[1]; if (v < t0) t0 = v; if (v > t1) t1 = v; return v; });
    const ys = t.map((v) => y + h * (v - t0) / Math.max(1e-6, t1 - t0));
    const ws = [STYLE.roof, look.s[1], look.s[2], look.s[3]];
    for (let i = 0; i < pts.length; i++) {
      const j = (i + 1) % pts.length, a = pts[i], b = pts[j];
      batch.face([[a[0], y, a[1]], [b[0], y, b[1]], [b[0], ys[j], b[1]], [a[0], ys[i], a[1]]], wallC, ws, [a[0] - o.cx, 0, a[1] - o.cz]);
    }
    batch.capH(pts, ys, true, R.colour, rs);
    return 'skillion';
  }
  batch.cap(pts, y, true, R.colour, rs);
  return 'flat';
}
