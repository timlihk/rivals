// A dent pressed into one corrugated container side (src/props_container.js corrPanel, already placed in the
// world). The panel is a strip of columns with a bottom and a top vertex each; only the columns over the dent are
// cut into rows, and the columns either side of it carry no displacement, so the strip stays closed. The dented
// vertices get normals from the bowl's slope (the rest of the panel keeps its flat normals).
import * as THREE from 'three';
import { dentAt } from './port_containers.js';

const ROWS = [-1, -0.6, -0.25, 0, 0.25, 0.6, 1]; // row heights over the dent, in dent radii from its centre

function columns(geo) {
  const p = geo.attributes.position.array, uv = geo.attributes.uv.array, n = p.length / 6, cols = [];
  for (let i = 0; i < n; i++) {
    cols.push({ b: [p[6 * i], p[6 * i + 1], p[6 * i + 2]], t: [p[6 * i + 3], p[6 * i + 4], p[6 * i + 5]],
      ub: [uv[4 * i], uv[4 * i + 1]], ut: [uv[4 * i + 2], uv[4 * i + 3]] });
  }
  return cols;
}

const lerp = (a, b, f) => a.map((v, i) => v + (b[i] - v) * f);

// geo: the placed panel; d: { u (0..1 along the side), y (m above the panel's bottom), depth, radius }.
export function dentPanel(geo, d) {
  const cols = columns(geo), n0 = Array.from(geo.attributes.normal.array.slice(0, 3));
  const first = cols[0].b, last = cols[cols.length - 1].b;
  const tl = Math.hypot(last[0] - first[0], last[2] - first[2]) || 1, t = [(last[0] - first[0]) / tl, 0, (last[2] - first[2]) / tl];
  const yb = first[1], yt = cols[0].t[1], r = d.radius;
  const s = cols.map((c) => (c.b[0] - first[0]) * t[0] + (c.b[2] - first[2]) * t[2]);
  const uc = Math.min(tl - r, Math.max(r, d.u * tl)), yc = Math.min(yt - r - 0.05, Math.max(yb + r + 0.05, yb + d.y));
  const hit = s.map((v) => Math.abs(v - uc) < r);
  const inside = hit.map((h, i) => h || hit[i - 1] || hit[i + 1]);
  const pos = [], nor = [], uv = [], idx = [], starts = [];
  const dz = (du, dy) => dentAt(du, dy, d), e = 0.01;
  cols.forEach((c, i) => {
    starts.push(pos.length / 3);
    const ys = inside[i] ? [yb, ...ROWS.map((k) => yc + k * r), yt] : [yb, yt];
    for (const y of ys) {
      const f = (y - yb) / (yt - yb), du = s[i] - uc, dy = y - yc, depth = inside[i] ? dz(du, dy) : 0;
      const p = lerp(c.b, c.t, f);
      pos.push(p[0] - n0[0] * depth, p[1], p[2] - n0[2] * depth);
      const gu = inside[i] ? (dz(du + e, dy) - dz(du - e, dy)) / (2 * e) : 0;
      const gy = inside[i] ? (dz(du, dy + e) - dz(du, dy - e)) / (2 * e) : 0;
      const nv = [n0[0] + gu * t[0], n0[1] + gy, n0[2] + gu * t[2]], nl = Math.hypot(...nv);
      nor.push(nv[0] / nl, nv[1] / nl, nv[2] / nl);
      uv.push(...lerp(c.ub, c.ut, f));
    }
  });
  for (let i = 1; i < cols.length; i++) {
    const a = starts[i - 1], b = starts[i], na = inside[i - 1] ? ROWS.length + 2 : 2, nb = inside[i] ? ROWS.length + 2 : 2;
    if (na === nb && na > 2) {
      for (let k = 0; k < na - 1; k++) idx.push(a + k, b + k, a + k + 1, a + k + 1, b + k, b + k + 1);
    } else {
      idx.push(a, b, a + na - 1, a + na - 1, b, b + nb - 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.userData = { ...geo.userData };
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  geo.dispose();
  return g;
}
