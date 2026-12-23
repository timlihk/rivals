// Procedural tyres for props_wheels.js (wheel frame: axle z, outer face +z). Near: a smooth sidewall
// leaving the rim lip over a rim-protector rib, bulging and rolling over a plain rounded shoulder onto
// a flat-ish crown; tread grooves are shading only (vertex colour on the crown band, sidewall uniform),
// so the silhouette stays a round section. Mid / far: plain sections. A vertex sits at the bottom so
// the tyre touches the ground at every lod; flat tyres sag (sagTyre) with their normals rebuilt.
import { vgeo, lin } from './vehicle_mesh.js';
import { revolve, polygon, ring, sagTyre } from './vehicle_wheel_geo.js';

export const TYRE_SEG = { near: 32, mid: 12, far: 10 };
const RUBBER = [0.17, 0.166, 0.158], GROOVE = [0.145, 0.141, 0.134], BOTTOM = -Math.PI / 2;

// Cross-section (outer bead over the tread to the inner bead) for outer radius r, width w, rim radius R.
export function tyreProfile(r, w, R, lod) {
  const rb = R * 1.065;
  if (lod === 'far') return [[rb, w * 0.42], [r, w * 0.4, true], [r, -w * 0.42]];
  if (lod === 'mid') return [[rb, w * 0.39], [r * 0.83, w * 0.5], [r * 0.985, w * 0.42], [r, -w * 0.36], [r * 0.86, -w * 0.49], [rb, -w * 0.43]];
  return [[rb, w * 0.385], [R * 1.17, w * 0.49, true], [r * 0.985, w * 0.41],
    [r, w * 0.27], [r, -w * 0.27], [r * 0.985, -w * 0.41], [rb, -w * 0.43]];
}

// Tyre geometry for ctx { r, w, R, dirt, drop } at lod, in the vehicle layout.
export function tyreGeo(ctx, lod) {
  const { r, w, R, dirt, drop } = ctx, seg = TYRE_SEG[lod];
  const g = revolve(tyreProfile(r, w, R, lod), seg, 1, BOTTOM, BOTTOM + Math.PI * 2);
  if (drop) sagTyre(g, r, w, drop);
  const dust = -(0.04 + 0.22 * dirt), out = [vgeo(g, lin(RUBBER), [0.86, 0, dust])];
  if (lod === 'near') tread(out[0], r, w, seg);
  if (lod === 'far') { // a flat back closes the far tyre
    const back = polygon(ring(r, seg, BOTTOM), -w * 0.42, -1);
    if (drop) sagTyre(back, r, w, drop);
    out.push(vgeo(back, lin(RUBBER), [0.9, 0, 0]));
  }
  return out;
}

// Tread shading only: every fourth crown vertex carries a slightly darker rubber tone, so the crown reads
// as a soft lateral groove pattern while the sidewall stays uniform. Geometry is never displaced.
function tread(g, r, w, seg) {
  const p = g.attributes.position, c = g.attributes.color, G = lin(GROOVE), cols = seg + 1;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), rho = Math.hypot(x, y);
    if (Math.abs(rho - r) > 1e-5 || Math.abs(z) > w * 0.28) continue; // crown band only
    if ((i % cols) % 4 === 0) c.setXYZ(i, ...G);
  }
}
