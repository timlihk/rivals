// Geometry primitives for the road wheels (props_wheels.js), all in a wheel frame: axle along z, the
// outer face towards +z, centred on the hub. Every primitive sets analytic vertex normals first and
// then winds each triangle to agree with them, so outer faces always face out.
//   revolve:    a profile [[rho, z, crease?]...] turned about the axle (tyre, rim lip and barrel, disc);
//   holedFace:  a wheel face (spokes, pressed steel, plastic trim) with see-through holes, dished by
//               z(rho) and given walls of real depth round every hole;
//   prism:      a small n-sided nut or stud; fan: a flat disc; arcBlock: a curved block (caliper).
import * as THREE from 'three';

// Indexed BufferGeometry from flat arrays, triangles wound to agree with the vertex normals.
export function mkGeo(pos, nor, idx) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setIndex(windToNormals(pos, nor, idx));
  return g;
}

// Swaps any triangle whose face normal points against the sum of its vertex normals.
export function windToNormals(pos, nor, idx) {
  const out = idx.slice();
  for (let t = 0; t < out.length; t += 3) {
    const [a, b, c] = [out[t] * 3, out[t + 1] * 3, out[t + 2] * 3];
    const u = [pos[b] - pos[a], pos[b + 1] - pos[a + 1], pos[b + 2] - pos[a + 2]];
    const v = [pos[c] - pos[a], pos[c + 1] - pos[a + 1], pos[c + 2] - pos[a + 2]];
    const f = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    let d = 0;
    for (const k of [a, b, c]) d += f[0] * nor[k] + f[1] * nor[k + 1] + f[2] * nor[k + 2];
    if (d < 0) { const s = out[t + 1]; out[t + 1] = out[t + 2]; out[t + 2] = s; }
  }
  return out;
}

const norm2 = (x, y) => { const l = Math.hypot(x, y) || 1; return [x / l, y / l]; };

// Profile normals in (rho, z): segment (drho, dz) faces (-dz, drho) * side; a vertex averages its two
// segments unless it is a crease (third element true), which splits it into two vertices.
function profileRings(profile, side) {
  const segN = [];
  for (let i = 0; i < profile.length - 1; i++) {
    const [r0, z0] = profile[i], [r1, z1] = profile[i + 1];
    segN.push(norm2(-(z1 - z0) * side, (r1 - r0) * side));
  }
  const rings = []; // { rho, z, n: [nr, nz], seg: index of the segment that starts here (or -1) }
  profile.forEach(([rho, z, crease], i) => {
    const a = segN[i - 1], b = segN[i];
    if (crease && a && b) { rings.push({ rho, z, n: a, end: true }); rings.push({ rho, z, n: b }); return; }
    const n = a && b ? norm2(a[0] + b[0], a[1] + b[1]) : (a || b);
    rings.push({ rho, z, n });
  });
  return rings;
}

// Profile turned about the axle with `seg` segments over [a0, a1] (a full turn by default).
export function revolve(profile, seg, side = 1, a0 = 0, a1 = Math.PI * 2) {
  const rings = profileRings(profile, side), pos = [], nor = [], idx = [], cols = seg + 1;
  for (const { rho, z, n } of rings) for (let j = 0; j <= seg; j++) {
    const a = a0 + (a1 - a0) * (j / seg), c = Math.cos(a), s = Math.sin(a);
    pos.push(rho * c, rho * s, z); nor.push(n[0] * c, n[0] * s, n[1]);
  }
  for (let i = 0; i < rings.length - 1; i++) {
    if (rings[i].end) continue; // the two copies of a crease are not joined
    for (let j = 0; j < seg; j++) {
      const p = i * cols + j, q = p + cols;
      if (rings[i].rho > 1e-9 || rings[i + 1].rho > 1e-9) idx.push(p, q, q + 1, p, q + 1, p + 1);
    }
  }
  return mkGeo(pos, nor, dropDegenerate(pos, idx));
}

function dropDegenerate(pos, idx) {
  const out = [];
  for (let t = 0; t < idx.length; t += 3) {
    const [a, b, c] = [idx[t] * 3, idx[t + 1] * 3, idx[t + 2] * 3];
    const u = [pos[b] - pos[a], pos[b + 1] - pos[a + 1], pos[b + 2] - pos[a + 2]];
    const v = [pos[c] - pos[a], pos[c + 1] - pos[a + 1], pos[c + 2] - pos[a + 2]];
    const f = Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]);
    if (f > 1e-12) out.push(idx[t], idx[t + 1], idx[t + 2]);
  }
  return out;
}

// Polygon helpers in the face plane ([x, y] lists).
export function ring(rad, n, a0 = 0) {
  const out = [];
  for (let k = 0; k < n; k++) { const a = a0 + (k / n) * Math.PI * 2; out.push([Math.cos(a) * rad, Math.sin(a) * rad]); }
  return out;
}
// An ellipse of radial half-size hr and tangential half-size ht centred at polar (rho, a), n points.
export function ellipseAt(rho, a, hr, ht, n) {
  const c = Math.cos(a), s = Math.sin(a), out = [];
  for (let k = 0; k < n; k++) {
    const t = (k / n) * Math.PI * 2, u = Math.cos(t) * hr, v = Math.sin(t) * ht;
    out.push([(rho + u) * c - v * s, (rho + u) * s + v * c]);
  }
  return out;
}
// A window between two spoke centrelines (angles pa < pb): its sides run hw(rho) from each centreline,
// from rIn to rOut, nSide points a side plus an outer and an inner arc point (rounded ends).
export function spokeWindow(pa, pb, rIn, rOut, hw, nSide) {
  const side = [], out = [];
  for (let k = 0; k < nSide; k++) side.push(rIn + (rOut - rIn) * (0.08 + 0.84 * (nSide === 1 ? 0.5 : k / (nSide - 1))));
  const at = (rho, a) => [Math.cos(a) * rho, Math.sin(a) * rho];
  for (const rho of side) out.push(at(rho, pa + Math.asin(Math.min(0.95, hw(rho) / rho))));
  out.push(at(rOut, (pa + pb) / 2));
  for (const rho of side.slice().reverse()) out.push(at(rho, pb - Math.asin(Math.min(0.95, hw(rho) / rho))));
  out.push(at(rIn, (pa + pb) / 2));
  return out;
}

// Face normal of the height field z(x, y) by central differences.
function fieldNormal(zf, x, y) {
  const e = 1e-4, dx = (zf(x + e, y) - zf(x - e, y)) / (2 * e), dy = (zf(x, y + e) - zf(x, y - e)) / (2 * e);
  const l = Math.hypot(dx, dy, 1);
  return [-dx / l, -dy / l, 1 / l];
}

// Wheel face: the disc of `outer` (an [x, y] polygon) minus `holes`, lifted to z = zf(x, y); every
// hole gets a wall `depth` deep whose top edge is shaded round (normal half way to the face). With
// hub = [n, radius] the centre is a separate fan, so no long triangle cuts across a dished centre.
// Returns { face, walls } geometries.
export function holedFace(outer, holes, zf, depth, hub = null) {
  const inner = hub ? ring(hub[1], hub[0], Math.PI / hub[0]) : null, cut = inner ? [...holes, inner] : holes;
  const tris = THREE.ShapeUtils.triangulateShape(outer.map((p) => new THREE.Vector2(p[0], p[1])), cut.map((h) => h.map((p) => new THREE.Vector2(p[0], p[1]))));
  const all = outer.concat(...cut), pos = [], nor = [], idx = tris.flat();
  for (const [x, y] of all) { pos.push(x, y, zf(x, y)); nor.push(...fieldNormal(zf, x, y)); }
  if (inner) {
    const c = pos.length / 3, first = all.length - inner.length;
    pos.push(0, 0, zf(0, 0)); nor.push(0, 0, 1);
    for (let k = 0; k < inner.length; k++) idx.push(c, first + k, first + ((k + 1) % inner.length));
  }
  return { face: mkGeo(pos, nor, idx), walls: holeWalls(holes, zf, depth) };
}

function holeWalls(holes, zf, depth) {
  const pos = [], nor = [], idx = [];
  for (const h of holes) {
    const cx = h.reduce((s, p) => s + p[0], 0) / h.length, cy = h.reduce((s, p) => s + p[1], 0) / h.length;
    h.forEach((a, k) => {
      const b = h[(k + 1) % h.length];
      let [nx, ny] = norm2(b[1] - a[1], -(b[0] - a[0]));
      const mx = (a[0] + b[0]) / 2 - cx, my = (a[1] + b[1]) / 2 - cy;
      if (nx * mx + ny * my > 0) { nx = -nx; ny = -ny; } // the wall faces into the hole
      const v = pos.length / 3;
      for (const p of [a, b]) {
        const z = zf(p[0], p[1]), fn = fieldNormal(zf, p[0], p[1]), t = [nx + fn[0], ny + fn[1], fn[2]], l = Math.hypot(...t);
        pos.push(p[0], p[1], z, p[0], p[1], z - depth);
        nor.push(t[0] / l, t[1] / l, t[2] / l, nx, ny, 0);
      }
      idx.push(v, v + 1, v + 3, v, v + 3, v + 2);
    });
  }
  return mkGeo(pos, nor, idx);
}

// Flat disc (fan) of n sides at depth z facing +z (or -z with back = true).
export function fan(rad, n, z, back = false, a0 = 0) {
  const pos = [0, 0, z], nor = [0, 0, back ? -1 : 1], idx = [];
  for (const [x, y] of ring(rad, n, a0)) { pos.push(x, y, z); nor.push(0, 0, back ? -1 : 1); }
  for (let k = 0; k < n; k++) idx.push(0, 1 + k, 1 + ((k + 1) % n));
  return mkGeo(pos, nor, idx);
}
// Convex polygon (n-2 triangles) at depth z facing +z (nz = -1: facing -z).
export function polygon(pts, z, nz = 1) {
  const pos = [], nor = [], idx = [];
  for (const [x, y] of pts) { pos.push(x, y, z); nor.push(0, 0, nz); }
  for (let k = 1; k < pts.length - 1; k++) idx.push(0, k, k + 1);
  return mkGeo(pos, nor, idx);
}

// n-sided prism of circumradius rad standing on the face at (x, y, z) up to z + h, flat-shaded sides and
// a top (no bottom); taper < 1 narrows the top (a conical nut seat). 2n + (n - 2) triangles.
export function prism(x, y, z, rad, h, n = 6, taper = 0.85, a0 = 0) {
  const pos = [], nor = [], idx = [];
  for (let k = 0; k < n; k++) {
    const a = a0 + (k / n) * Math.PI * 2, b = a0 + ((k + 1) / n) * Math.PI * 2, m = (a + b) / 2, v = pos.length / 3;
    for (const [ang, rr, zz] of [[a, rad, z], [b, rad, z], [b, rad * taper, z + h], [a, rad * taper, z + h]]) {
      pos.push(x + Math.cos(ang) * rr, y + Math.sin(ang) * rr, zz); nor.push(Math.cos(m), Math.sin(m), 0.15);
    }
    idx.push(v, v + 1, v + 2, v, v + 2, v + 3);
  }
  const t = pos.length / 3;
  for (let k = 0; k < n; k++) {
    const a = a0 + (k / n) * Math.PI * 2;
    pos.push(x + Math.cos(a) * rad * taper, y + Math.sin(a) * rad * taper, z + h); nor.push(0, 0, 1);
  }
  for (let k = 1; k < n - 1; k++) idx.push(t, t + k, t + k + 1);
  return mkGeo(pos, nor, idx);
}

// Curved block between radii r0..r1, angles a0..a1, depths z0..z1: inner, front and outer faces plus
// the two ends (the back faces the hub carrier and is left open). A brake caliper.
export function arcBlock(r0, r1, a0, a1, z0, z1, n) {
  const shell = revolve([[r0, z0], [r0, z1, true], [r1, z1, true], [r1, z0]], n, 1, a0, a1);
  const ends = [];
  for (const [a, s] of [[a0, -1], [a1, 1]]) {
    const c = Math.cos(a), si = Math.sin(a), nx = -si * s, ny = c * s, pos = [], nor = [];
    for (const [rr, zz] of [[r0, z0], [r1, z0], [r1, z1], [r0, z1]]) { pos.push(rr * c, rr * si, zz); nor.push(nx, ny, 0); }
    ends.push(mkGeo(pos, nor, [0, 1, 2, 0, 2, 3]));
  }
  return [shell, ...ends];
}

// Flat-tyre sag of a tyre geometry (wheel frame, centre at the origin, radius r, width w): everything
// drops by `drop`, the part pushed below the ground (y < -r) is squashed onto it and the walls bulge
// out near the contact patch. Positions only; returns the geometry.
export function sagTyre(g, r, w, drop) {
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    let y = p.getY(i) - drop, z = p.getZ(i);
    const under = Math.max(0, -r - y), low = Math.max(0, -y / r);
    if (under > 0) y = -r;
    const wall = Math.min(1, Math.abs(z) / (w * 0.3));
    z += Math.sign(z) * wall * (under * 0.55 + w * 0.12 * low * low * low);
    p.setXYZ(i, p.getX(i) * (1 + under * 0.4 / r), y, z);
  }
  p.needsUpdate = true;
  g.computeVertexNormals(); // the squashed patch lies flat: normals follow the new shape
  g.setIndex(windToNormals(p.array, g.attributes.normal.array, Array.from(g.index.array))); // folds on the ground
  return g;
}

export function triCount(geos) { return geos.reduce((s, g) => s + g.index.count / 3, 0); }
