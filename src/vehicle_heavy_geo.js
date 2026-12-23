// Geometry primitives for the heavy vehicles (pure, no materials): a rounded and subdivided box, a
// flat-plate sweep along x, a ring loft that splits into paint / inset glass / rubber seal, bent tubes
// and subdivided quads. The subdivision gives the per-vertex weathering (vehicle_heavy_wear.js)
// something to interpolate; every piece carries an `edge` attribute (0 on a flat panel, 1 on an
// edge or corner) that the weathering turns into chipped paint.
import * as THREE from 'three';
import { gridGeo } from './vehicle_mesh.js';
import { boxGeo } from './geo.js';

const V3 = (a) => new THREE.Vector3(a[0], a[1], a[2]);
function geom(pos, nor, idx, edge) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  if (edge) g.setAttribute('edge', new THREE.Float32BufferAttribute(edge, 1));
  g.setIndex(idx);
  return g;
}
// Grid line coordinates across a length: the bevel band at each end, then `den` lines per metre.
function lines(len, r, den) {
  const h = len / 2, n = Math.max(1, Math.round((len - 2 * r) * den)), out = [];
  if (r > 0) out.push(-h);
  for (let k = 0; k <= n; k++) out.push(-h + r + (len - 2 * r) * k / n);
  if (r > 0) out.push(h);
  return out;
}

// Box w x h x d centred at (x, y, z) with rounded edges of radius r and about `den` grid lines per
// metre on each face. Outward winding, smooth normals across the rounded edges.
// den = 0 with r > 0 gives a plain chamfered box (44 triangles) for small fittings.
export function rbox(w, h, d, x = 0, y = 0, z = 0, r = 0.02, den = 2) {
  if (den === 0 && r > 0 && Math.min(w, h, d) < 0.03) r = 0; // thin plates: a plain box
  if (den === 0 && r > 0) {
    const g = boxGeo(w + 2 * r, h + 2 * r, d + 2 * r, r); g.deleteAttribute('uv'); g.translate(x, y, z); // boxGeo sets its faces c in
    g.setAttribute('edge', new THREE.Float32BufferAttribute(new Array(g.attributes.position.count).fill(0.35), 1)); // fade, no chips
    return g;
  }
  const half = [w / 2, h / 2, d / 2], L = [lines(w, r, den), lines(h, r, den), lines(d, r, den)];
  r = Math.min(r, half[0] * 0.49, half[1] * 0.49, half[2] * 0.49);
  const pos = [], nor = [], edge = [], idx = [];
  for (let a = 0; a < 3; a++) for (const s of [-1, 1]) {
    const b = (a + 1) % 3, c = (a + 2) % 3, U = L[b], W = L[c], base = pos.length / 3;
    for (const u of U) for (const v of W) {
      const p = [0, 0, 0]; p[a] = s * half[a]; p[b] = u; p[c] = v;
      const q = p.map((t, k) => Math.max(-(half[k] - r), Math.min(half[k] - r, t)));
      const dv = p.map((t, k) => t - q[k]), dl = Math.hypot(...dv);
      let n = [0, 0, 0]; n[a] = s;
      if (r > 0 && dl > 1e-9) { n = dv.map((t) => t / dl); for (let k = 0; k < 3; k++) p[k] = q[k] + n[k] * r; }
      const e = r > 0 ? Math.min(1, Math.max(0, (dl / r - 1) / 0.414))
        : (Math.abs(Math.abs(u) - half[b]) < 1e-6 || Math.abs(Math.abs(v) - half[c]) < 1e-6 ? (den > 0 ? 1 : 0.3) : 0); // unsplit faces: no chips
      pos.push(p[0] + x, p[1] + y, p[2] + z); nor.push(...n); edge.push(e);
    }
    const nw = W.length;
    for (let i = 0; i < U.length - 1; i++) for (let j = 0; j < nw - 1; j++) {
      const k0 = base + i * nw + j, k1 = k0 + nw, k2 = k1 + 1, k3 = k0 + 1;
      // (b, c, a) is right-handed: u x v points along +a, so s > 0 keeps the order
      if (s > 0) idx.push(k0, k1, k2, k0, k2, k3); else idx.push(k0, k2, k1, k0, k3, k2);
    }
  }
  return geom(pos, nor, idx, edge);
}

// Polygon (z, y) signed area; positive = counter-clockwise seen from +x.
export function area2(p) { let a = 0; for (let i = 0; i < p.length; i++) { const q = p[(i + 1) % p.length]; a += p[i][0] * q[1] - q[0] * p[i][1]; } return a / 2; }

// Sweep of a closed polygon section ([[z, y]...], same point count for every row) along x through
// stations xs, as flat plates: each section edge is its own strip, split every 1 / den metres, with a
// hard crease at the section corners. Ends capped. edge = 1 at section corners sharper than ~25 deg
// (a light 0.25 on the end rows and caps).
export function plateSweep(xs, section, den = 2.5) {
  const secs = xs.map((x, i) => section(i)), R = secs[0].length, ccw = area2(secs[0]) > 0;
  const pos = [], nor = [], edge = [], idx = [];
  const sharp = (j) => {
    const s = secs[0], a = s[(j + R - 1) % R], b = s[j], c = s[(j + 1) % R];
    const u = [b[0] - a[0], b[1] - a[1]], v = [c[0] - b[0], c[1] - b[1]];
    const cos = (u[0] * v[0] + u[1] * v[1]) / (Math.hypot(...u) * Math.hypot(...v) || 1);
    return cos < 0.9 ? 1 : 0;
  };
  for (let j = 0; j < R; j++) {
    const j1 = (j + 1) % R, len = Math.hypot(secs[0][j1][0] - secs[0][j][0], secs[0][j1][1] - secs[0][j][1]);
    const base = pos.length / 3, e0 = sharp(j), e1 = sharp(j1), n = Math.max(1, Math.round(len * den));
    // an extra line 4 cm in from a sharp corner keeps the edge wear to a narrow band
    const ts = [...Array(n + 1).keys()].map((k) => k / n), bw = 0.04 / len;
    if (den > 0.5 && len > 0.2) { if (e0) ts.splice(1, 0, bw); if (e1) ts.splice(ts.length - 1, 0, 1 - bw); }
    const m = ts.length - 1;
    for (let i = 0; i < xs.length; i++) for (let k = 0; k <= m; k++) {
      const t = ts[k], a = secs[i][j], b = secs[i][j1];
      pos.push(xs[i], a[1] + (b[1] - a[1]) * t, a[0] + (b[0] - a[0]) * t);
      nor.push(0, 0, 0);
      const ends = i === 0 || i === xs.length - 1 ? 0.25 : 0; // below the chipping threshold: stations are far apart
      edge.push(Math.min(den > 0.5 ? 1 : 0.3, Math.max(ends, k === 0 ? e0 : k === m ? e1 : 0))); // coarse shells: no chips
    }
    for (let i = 0; i < xs.length - 1; i++) for (let k = 0; k < m; k++) {
      const a = base + i * (m + 1) + k, b = a + m + 1, c = b + 1, d = a + 1;
      // (b - a) runs along +x, (d - a) along the section: x cross t faces out for a CCW (z, y) section
      if (ccw) idx.push(a, b, c, a, c, d); else idx.push(a, d, c, a, c, b);
    }
  }
  const g = geom(pos, nor, idx, edge);
  g.computeVertexNormals();
  const out = [g];
  for (const [i, sgn] of [[0, -1], [xs.length - 1, 1]]) {
    const pts = secs[i].map((p) => new THREE.Vector2(p[0], p[1])), cp = [], ci = [], cn = [], ce = [];
    for (const p of secs[i]) { cp.push(xs[i], p[1], p[0]); cn.push(sgn, 0, 0); ce.push(0.25); }
    for (const t of THREE.ShapeUtils.triangulateShape(pts, [])) {
      const tccw = area2(t.map((k) => [pts[k].x, pts[k].y])) > 0;
      if (tccw === (sgn < 0)) ci.push(t[0], t[1], t[2]); else ci.push(t[0], t[2], t[1]); // CCW in (z, y) faces -x
    }
    out.push(geom(cp, cn, ci, ce));
  }
  return out;
}

// Ring loft up a stack of levels: rings[i] = [[x, y, z]...] (same count, any order: winding is
// fixed outward). cls(i, j) names the material of the cell between levels i, i + 1 and ring points
// j, j + 1 ('paint', 'glass', null = hole). Glass cells sink by `inset` along the normal and get
// rubber walls to their neighbours ('seal'). The last ring is closed by a flat fan (`cap` class).
// Returns { cls: BufferGeometry } with smooth normals per class and an `edge` attribute of 0.
export function ringLoft(rings, cls, inset = 0.02, cap = 'paint') {
  const S = rings.length, R = rings[0].length, flat = rings.flat();
  const tmp = new THREE.BufferGeometry(), tidx = [];
  tmp.setAttribute('position', new THREE.Float32BufferAttribute(flat.flat(), 3));
  for (let i = 0; i < S - 1; i++) for (let j = 0; j < R; j++) {
    const a = i * R + j, b = (i + 1) * R + j, c = (i + 1) * R + (j + 1) % R, d = i * R + (j + 1) % R;
    tidx.push(a, b, c, a, c, d);
  }
  tmp.setIndex(tidx); tmp.computeVertexNormals();
  // outward test against the ring centroids
  let s = 0; const nA = tmp.attributes.normal;
  rings.forEach((r, i) => { const c = r.reduce((m, p) => [m[0] + p[0] / R, m[1] + p[2] / R], [0, 0]); r.forEach((p, j) => { s += nA.getX(i * R + j) * (p[0] - c[0]) + nA.getZ(i * R + j) * (p[2] - c[1]); }); });
  const fl = s < 0, N = (k) => { const v = [nA.getX(k), nA.getY(k), nA.getZ(k)]; return fl ? v.map((t) => -t) : v; };
  const P = (k) => flat[k], out = {};
  const B = (c) => out[c] || (out[c] = { pos: [], nor: [], idx: [], map: new Map() });
  const vert = (b, k, d) => {
    const key = k * 2 + (d ? 1 : 0);
    if (b.map.has(key)) return b.map.get(key);
    const p = P(k), n = N(k), v = b.pos.length / 3;
    b.pos.push(p[0] - n[0] * d, p[1] - n[1] * d, p[2] - n[2] * d); b.nor.push(...n); b.map.set(key, v);
    return v;
  };
  const C = (i, j) => (i < 0 || i >= S - 1 ? null : cls(i, ((j % R) + R) % R));
  for (let i = 0; i < S - 1; i++) for (let j = 0; j < R; j++) {
    const c = C(i, j);
    if (!c) continue;
    const b = B(c), d = c === 'glass' ? inset : 0;
    const k = [i * R + j, (i + 1) * R + j, (i + 1) * R + (j + 1) % R, i * R + (j + 1) % R].map((q) => vert(b, q, d));
    if (fl) b.idx.push(k[0], k[2], k[1], k[0], k[3], k[2]); else b.idx.push(k[0], k[1], k[2], k[0], k[2], k[3]);
    if (!d) continue;
    const sides = [[C(i - 1, j), i * R + j, i * R + (j + 1) % R], [C(i + 1, j), (i + 1) * R + j, (i + 1) * R + (j + 1) % R],
      [C(i, j - 1), i * R + j, (i + 1) * R + j], [C(i, j + 1), i * R + (j + 1) % R, (i + 1) * R + (j + 1) % R]];
    for (const [o, k0, k1] of sides) if (o !== 'glass') wall(B('seal'), P(k0), P(k1), N(k0), N(k1), d);
  }
  if (cap) {
    const r = rings[S - 1], c = r.reduce((m, p) => m.map((t, q) => t + p[q] / R), [0, 0, 0]), b = B(cap), v0 = b.pos.length / 3;
    b.pos.push(...c); b.nor.push(0, 1, 0);
    for (const p of r) { b.pos.push(...p); b.nor.push(0, 1, 0); }
    for (let j = 0; j < R; j++) b.idx.push(v0, v0 + 1 + (j + 1) % R, v0 + 1 + j);
    if (triN(b.pos, b.idx.slice(-3))[1] < 0) for (let t = b.idx.length - 3 * R; t < b.idx.length; t += 3) { const q = b.idx[t + 1]; b.idx[t + 1] = b.idx[t + 2]; b.idx[t + 2] = q; }
  }
  const res = {};
  for (const [c, b] of Object.entries(out)) res[c] = geom(b.pos, b.nor, b.idx, new Array(b.pos.length / 3).fill(0));
  return res;
}
function triN(pos, t) {
  const p = t.map((k) => V3(pos.slice(k * 3, k * 3 + 3)));
  return p[1].clone().sub(p[0]).cross(p[2].clone().sub(p[0])).toArray();
}
// Seal wall from the outer edge p0-p1 down to the inset edge, facing the cell it borders.
function wall(b, p0, p1, n0, n1, d) {
  const q0 = p0.map((t, k) => t - n0[k] * d), q1 = p1.map((t, k) => t - n1[k] * d), v = b.pos.length / 3;
  const e = V3(p1).sub(V3(p0)), n = V3(n0).add(V3(n1)).normalize(), w = e.clone().cross(n).normalize();
  for (const p of [p0, p1, q1, q0]) { b.pos.push(...p); b.nor.push(w.x, w.y, w.z); }
  const f = V3(triN([...p0, ...p1, ...q1], [0, 1, 2]));
  if (f.dot(w) >= 0) b.idx.push(v, v + 1, v + 2, v, v + 2, v + 3); else b.idx.push(v, v + 2, v + 1, v, v + 3, v + 2);
  // both orientations: the seal is seen from outside the window and from the cab
  b.idx.push(v, v + 2, v + 1, v, v + 3, v + 2);
}

// Tube of radius r along a polyline (parallel-transport frames), seg sides, capped.
export function tube(path, r, seg = 8, caps = true) {
  const P = path.map(V3), rows = [];
  let nrm = null;
  for (let i = 0; i < P.length; i++) {
    const t = P[Math.min(P.length - 1, i + 1)].clone().sub(P[Math.max(0, i - 1)]).normalize();
    if (!nrm) { nrm = Math.abs(t.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0); }
    nrm = nrm.clone().sub(t.clone().multiplyScalar(nrm.dot(t))).normalize();
    const bn = t.clone().cross(nrm), row = [];
    for (let k = 0; k < seg; k++) { const a = k / seg * Math.PI * 2; row.push(P[i].clone().addScaledVector(nrm, Math.cos(a) * r).addScaledVector(bn, Math.sin(a) * r).toArray()); }
    rows.push(row);
  }
  return gridGeo(rows, true, caps);
}
// Polyline through corner points with the corners rounded (radius rad, n points per bend).
export function bend(pts, rad, n = 4) {
  const out = [pts[0]];
  for (let i = 1; i < pts.length - 1; i++) {
    const p = V3(pts[i]), a = V3(pts[i - 1]).sub(p), b = V3(pts[i + 1]).sub(p);
    const la = a.length(), lb = b.length(); a.normalize(); b.normalize();
    const rr = Math.min(rad, la * 0.45, lb * 0.45), s = p.clone().addScaledVector(a, rr), e = p.clone().addScaledVector(b, rr);
    for (let k = 0; k <= n; k++) { // quadratic Bezier through the corner
      const t = k / n, q = s.clone().multiplyScalar((1 - t) ** 2).addScaledVector(p, 2 * t * (1 - t)).addScaledVector(e, t * t);
      out.push(q.toArray());
    }
  }
  out.push(pts[pts.length - 1]);
  return out;
}

// Planar quad p00 p10 p11 p01 split nu x nv, facing (p10 - p00) x (p01 - p00).
export function quad(p00, p10, p11, p01, nu = 1, nv = 1) {
  const pos = [], nor = [], idx = [], edge = [];
  const n = V3(p10).sub(V3(p00)).cross(V3(p01).sub(V3(p00))).normalize();
  for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) {
    const u = i / nu, v = j / nv;
    for (let k = 0; k < 3; k++) pos.push((1 - u) * (1 - v) * p00[k] + u * (1 - v) * p10[k] + u * v * p11[k] + (1 - u) * v * p01[k]);
    nor.push(n.x, n.y, n.z); edge.push(i === 0 || j === 0 || i === nu || j === nv ? 1 : 0);
  }
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
    const a = i * (nv + 1) + j, b = a + nv + 1;
    idx.push(a, b, b + 1, a, b + 1, a + 1);
  }
  return geom(pos, nor, idx, edge);
}

// Edge attribute from the normals of a smooth loft: 1 where the normal is diagonal (a rounded corner).
export function edgeFromNormals(g, gain = 3) {
  const n = g.attributes.normal, e = new Float32Array(n.count);
  for (let i = 0; i < n.count; i++) e[i] = Math.min(1, (1 - Math.max(Math.abs(n.getX(i)), Math.abs(n.getY(i)), Math.abs(n.getZ(i)))) * gain);
  g.setAttribute('edge', new THREE.BufferAttribute(e, 1));
  return g;
}

// Mudguard / arch flare round an axle along z: a closed plate of thickness t (inner and outer skins,
// edges and end caps, so it shows from both sides) on radius r, width w across z, from angle a0 to a1
// (0 = +x, PI / 2 = up), n segments, an optional lip `lip` turned down on the outer edge.
export function archGuard(r, w, a0, a1, t = 0.012, n = 10) {
  const rows = [];
  for (let k = 0; k <= n; k++) {
    const a = a0 + (a1 - a0) * k / n, c = Math.cos(a), s = Math.sin(a);
    rows.push([[c * r, s * r, -w / 2], [c * r, s * r, w / 2], [c * (r + t), s * (r + t), w / 2], [c * (r + t), s * (r + t), -w / 2]]);
  }
  return gridGeo(rows, true, true);
}
