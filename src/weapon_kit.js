// Weapon modelling kit (pure maths, no THREE scene): detail level, area-weighted vertex normals with
// hard-edge splits, finish-pattern coordinates, and the per-vertex gun data layout.
//
// Detail: builders run at 'lite' (start-up, third-person guns, menu pictures, low quality) unless the view
// model asks for 'hd' (first person at medium+, built lazily per equipped weapon). R(n) scales round-part
// segment counts; hd() lets a builder add parts that only matter within arm's reach (screws, knurled rings).
//
// Per-vertex gun data (attribute gd, vec3): x = edge wear (0..1), y = finish pattern id (FIN), z = baked
// ambient occlusion (1 = open). Attribute puv (vec2): pattern coordinates in metres on the surface.
let detail = 'lite';
export function setDetail(d) { const old = detail; detail = d === 'tablet' || d === 'hd' ? d : 'lite'; return old; }
export const hd = () => detail !== 'lite';
// Round-part segments: n at hd, ~55% (min 8, even) at lite.
export function R(n) { return detail === 'hd' ? n : Math.max(8, 2 * Math.round(n * (hd() ? 0.37 : 0.275))); }

// Finish patterns cut / moulded into a surface (shader: weapon_shader.js).
export const FIN = { none: 0, knurl: 1, checker: 2, stipple: 3, serrate: 4, ribs: 5 };

// Area-weighted normals for non-indexed triangles: each vertex averages the faces that share its position
// and lie within `crease` (radians) of its own face, weighted by face area, so large flat faces stay flat
// next to narrow bevels, round parts shade smoothly and sharp edges stay split. pos: Float32Array (xyz).
export function weightedNormals(pos, crease) {
  const nv = pos.length / 3, nt = nv / 3;
  const fa = new Float32Array(nt * 3), fu = new Float32Array(nt * 3);
  for (let t = 0; t < nt; t++) {
    const o = t * 9;
    const ux = pos[o + 3] - pos[o], uy = pos[o + 4] - pos[o + 1], uz = pos[o + 5] - pos[o + 2];
    const vx = pos[o + 6] - pos[o], vy = pos[o + 7] - pos[o + 1], vz = pos[o + 8] - pos[o + 2];
    const cx = uy * vz - uz * vy, cy = uz * vx - ux * vz, cz = ux * vy - uy * vx;
    const l = Math.hypot(cx, cy, cz);
    fa[t * 3] = cx; fa[t * 3 + 1] = cy; fa[t * 3 + 2] = cz;
    if (l > 1e-14) { fu[t * 3] = cx / l; fu[t * 3 + 1] = cy / l; fu[t * 3 + 2] = cz / l; }
  }
  const { start, list } = groupByPosition(pos);
  const cosC = Math.cos(crease), out = new Float32Array(nv * 3);
  for (let v = 0; v < nv; v++) {
    const f = (v / 3) | 0, g = list.grp[v];
    let x = 0, y = 0, z = 0;
    for (let k = start[g]; k < start[g + 1]; k++) {
      const h = (list.ids[k] / 3) | 0;
      if (h === f || fu[h * 3] * fu[f * 3] + fu[h * 3 + 1] * fu[f * 3 + 1] + fu[h * 3 + 2] * fu[f * 3 + 2] >= cosC) {
        x += fa[h * 3]; y += fa[h * 3 + 1]; z += fa[h * 3 + 2];
      }
    }
    let l = Math.hypot(x, y, z);
    if (l < 1e-20) { x = fu[f * 3]; y = fu[f * 3 + 1]; z = fu[f * 3 + 2]; l = 1; if (!x && !y && !z) y = 1; }
    out[v * 3] = x / l; out[v * 3 + 1] = y / l; out[v * 3 + 2] = z / l;
  }
  return out;
}

// Vertices grouped by (quantised) position: grp[v] = group id; ids sorted by group, start[g]..start[g+1].
export function groupByPosition(pos, q = 2e5) {
  const nv = pos.length / 3;
  let size = 16; while (size < nv * 2) size <<= 1;
  const mask = size - 1, tab = new Int32Array(size).fill(-1), key = new Int32Array(nv * 3), grp = new Int32Array(nv);
  let ng = 0;
  const rep = new Int32Array(nv); // representative vertex per group
  for (let v = 0; v < nv; v++) {
    const ix = Math.round(pos[v * 3] * q), iy = Math.round(pos[v * 3 + 1] * q), iz = Math.round(pos[v * 3 + 2] * q);
    key[v * 3] = ix; key[v * 3 + 1] = iy; key[v * 3 + 2] = iz;
    let h = (Math.imul(ix, 73856093) ^ Math.imul(iy, 19349663) ^ Math.imul(iz, 83492791)) & mask;
    for (;;) {
      const e = tab[h];
      if (e < 0) { tab[h] = ng; rep[ng] = v; grp[v] = ng++; break; }
      const r = rep[e];
      if (key[r * 3] === ix && key[r * 3 + 1] === iy && key[r * 3 + 2] === iz) { grp[v] = e; break; }
      h = (h + 1) & mask;
    }
  }
  const start = new Int32Array(ng + 1);
  for (let v = 0; v < nv; v++) start[grp[v] + 1]++;
  for (let g = 0; g < ng; g++) start[g + 1] += start[g];
  const fill = start.slice(0, ng), ids = new Int32Array(nv);
  for (let v = 0; v < nv; v++) ids[fill[grp[v]]++] = v;
  return { start, list: { ids, grp }, groups: ng };
}

// Pattern coordinates (metres) for non-indexed triangles. map: 'x' | 'y' | 'z' = cylindrical around that
// axis through the origin (u = arc length, v = along the axis); 'p' = planar, per triangle along its
// dominant normal axis. Returns Float32Array (uv per vertex).
export function patternUV(pos, map) {
  const nv = pos.length / 3, out = new Float32Array(nv * 2);
  if (map === 'p') {
    for (let t = 0; t < nv / 3; t++) {
      const o = t * 9;
      const ux = pos[o + 3] - pos[o], uy = pos[o + 4] - pos[o + 1], uz = pos[o + 5] - pos[o + 2];
      const vx = pos[o + 6] - pos[o], vy = pos[o + 7] - pos[o + 1], vz = pos[o + 8] - pos[o + 2];
      const ax = Math.abs(uy * vz - uz * vy), ay = Math.abs(uz * vx - ux * vz), az = Math.abs(ux * vy - uy * vx);
      const [a, b] = ax >= ay && ax >= az ? [2, 1] : ay >= az ? [0, 2] : [0, 1];
      for (let k = 0; k < 3; k++) { const i = t * 3 + k; out[i * 2] = pos[i * 3 + a]; out[i * 2 + 1] = pos[i * 3 + b]; }
    }
    return out;
  }
  const ai = map === 'x' ? 0 : map === 'y' ? 1 : 2, bi = (ai + 1) % 3, ci = (ai + 2) % 3;
  for (let t = 0; t < nv / 3; t++) {
    // unwrap per triangle so a face straddling the seam does not smear across the whole circumference
    const ang = [0, 0, 0];
    for (let k = 0; k < 3; k++) { const i = (t * 3 + k) * 3; ang[k] = Math.atan2(pos[i + ci], pos[i + bi]); }
    for (let k = 1; k < 3; k++) { if (ang[k] - ang[0] > Math.PI) ang[k] -= 2 * Math.PI; else if (ang[0] - ang[k] > Math.PI) ang[k] += 2 * Math.PI; }
    for (let k = 0; k < 3; k++) {
      const i = t * 3 + k, r = Math.hypot(pos[i * 3 + bi], pos[i * 3 + ci]);
      out[i * 2] = ang[k] * r; out[i * 2 + 1] = pos[i * 3 + ai];
    }
  }
  return out;
}
