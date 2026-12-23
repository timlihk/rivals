// Turns drone parts into one mesh (pure: no THREE): places every patch on the texture atlas, gives corners
// area-weighted normals (so a cut edge shades like a moulded radius), bakes the occlusion between the parts into
// the vertex colours and merges equal corners. Both teams share everything but the colours.
import { ATLAS, AO } from './config_drone_look.js';

const CREASE = Math.cos(50 * Math.PI / 180), PAD = 3; // px kept inside a cell, against bleeding in the small mips

const toLinear = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
export const linear = (hex) => [hex >> 16 & 255, hex >> 8 & 255, hex & 255].map((c) => toLinear(c / 255));

function turn(p, [rx = 0, ry = 0, rz = 0]) { // X, then Y, then Z
  let [x, y, z] = p;
  let c = Math.cos(rx), s = Math.sin(rx); [y, z] = [y * c - z * s, y * s + z * c];
  c = Math.cos(ry); s = Math.sin(ry); [x, z] = [x * c + z * s, -x * s + z * c];
  c = Math.cos(rz); s = Math.sin(rz); [x, y] = [x * c - y * s, x * s + y * c];
  return [x, y, z];
}

// Where each patch lies on the atlas: fitted to the cell, or by size at a spot that differs from patch to patch.
function placeUv(geo, cellName, fit, seed) {
  const cell = ATLAS.cells[cellName], [cx, cy, cw, ch] = cell.rect, W = cw - 2 * PAD, H = ch - 2 * PAD;
  const n = geo.patch.length * 3, out = new Float32Array(n * 2);
  const lim = Array.from({ length: geo.patches }, () => [Infinity, Infinity, -Infinity, -Infinity]);
  for (let i = 0; i < n; i++) {
    const b = lim[geo.patch[i / 3 | 0]], u = geo.uv[i * 2], v = geo.uv[i * 2 + 1];
    b[0] = Math.min(b[0], u); b[1] = Math.min(b[1], v); b[2] = Math.max(b[2], u); b[3] = Math.max(b[3], v);
  }
  const map = lim.map(([u0, v0, u1, v1], k) => {
    const du = Math.max(u1 - u0, 1e-6), dv = Math.max(v1 - v0, 1e-6);
    if (fit || !cell.px) return [u0, v0, W / du, H / dv, cx + PAD, cy + PAD];
    const s = Math.min(cell.px, W / du, H / dv), h1 = Math.sin((seed * 7.13 + k * 3.71) * 12.9898) * 43758.5453, h2 = Math.sin((seed * 5.37 + k * 9.17) * 78.233) * 43758.5453;
    return [u0, v0, s, s, cx + PAD + (h1 - Math.floor(h1)) * (W - du * s), cy + PAD + (h2 - Math.floor(h2)) * (H - dv * s)];
  });
  for (let i = 0; i < n; i++) {
    const [u0, v0, su, sv, ox, oy] = map[geo.patch[i / 3 | 0]];
    out[i * 2] = (ox + (geo.uv[i * 2] - u0) * su) / ATLAS.N;
    out[i * 2 + 1] = (oy + (geo.uv[i * 2 + 1] - v0) * sv) / ATLAS.N;
  }
  return out;
}

const key = (x, y, z) => Math.round(x * 2e5) + ',' + Math.round(y * 2e5) + ',' + Math.round(z * 2e5);

function normals(pos) {
  const n = pos.length / 9, face = new Float32Array(n * 3), len = new Float32Array(n), at = new Map(), out = new Float32Array(pos.length);
  for (let f = 0; f < n; f++) {
    const o = f * 9, ax = pos[o + 3] - pos[o], ay = pos[o + 4] - pos[o + 1], az = pos[o + 5] - pos[o + 2], bx = pos[o + 6] - pos[o], by = pos[o + 7] - pos[o + 1], bz = pos[o + 8] - pos[o + 2];
    const c = [ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx];
    face.set(c, f * 3); len[f] = Math.hypot(...c) || 1e-12;
    for (let k = 0; k < 3; k++) { const id = key(pos[o + k * 3], pos[o + k * 3 + 1], pos[o + k * 3 + 2]); const l = at.get(id); if (l) l.push(f); else at.set(id, [f]); }
  }
  for (let f = 0; f < n; f++) for (let k = 0; k < 3; k++) {
    const o = f * 9 + k * 3; let x = 0, y = 0, z = 0;
    for (const g of at.get(key(pos[o], pos[o + 1], pos[o + 2]))) {
      const d = (face[f * 3] * face[g * 3] + face[f * 3 + 1] * face[g * 3 + 1] + face[f * 3 + 2] * face[g * 3 + 2]) / (len[f] * len[g]);
      if (d > CREASE) { x += face[g * 3]; y += face[g * 3 + 1]; z += face[g * 3 + 2]; }
    }
    const l = Math.hypot(x, y, z) || 1;
    out[o] = x / l; out[o + 1] = y / l; out[o + 2] = z / l;
  }
  return out;
}

// Evenly spread directions (a Fibonacci sphere).
const DIRS = Array.from({ length: AO.rays * 2 }, (_, i) => {
  const y = 1 - (i + 0.5) / AO.rays, r = Math.sqrt(1 - y * y), a = i * 2.399963;
  return [Math.cos(a) * r, y, Math.sin(a) * r];
});

/** The surfaces of `pos` drawn into a grid; returns shade(x, y, z, nx, ny, nz) in floor..1. */
function occluder(pos) {
  const c = AO.cell, lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < pos.length; i++) { const a = i % 3; lo[a] = Math.min(lo[a], pos[i]); hi[a] = Math.max(hi[a], pos[i]); }
  const N = lo.map((v, a) => Math.ceil((hi[a] - v) / c) + 3), grid = new Uint8Array(N[0] * N[1] * N[2]);
  const cellOf = (x, y, z) => { const i = Math.floor((x - lo[0]) / c) + 1, j = Math.floor((y - lo[1]) / c) + 1, k = Math.floor((z - lo[2]) / c) + 1; return i < 0 || j < 0 || k < 0 || i >= N[0] || j >= N[1] || k >= N[2] ? -1 : (k * N[1] + j) * N[0] + i; };
  for (let o = 0; o < pos.length; o += 9) {
    const e = (a, b) => Math.hypot(pos[o + a] - pos[o + b], pos[o + a + 1] - pos[o + b + 1], pos[o + a + 2] - pos[o + b + 2]);
    const s = Math.max(1, Math.ceil(Math.max(e(0, 3), e(3, 6), e(6, 0)) / (c * 0.8)));
    for (let i = 0; i <= s; i++) for (let j = 0; i + j <= s; j++) {
      const u = i / s, v = j / s, w = 1 - u - v, q = (a) => pos[o + a] * w + pos[o + 3 + a] * u + pos[o + 6 + a] * v;
      const id = cellOf(q(0), q(1), q(2)); if (id >= 0) grid[id] = 1;
    }
  }
  const steps = Math.floor(AO.reach / c);
  return (x, y, z, nx, ny, nz) => {
    let open = 0, all = 0;
    for (const [dx, dy, dz] of DIRS) {
      const w = dx * nx + dy * ny + dz * nz;
      if (w < 0.15) continue;
      all += w;
      let seen = 1;
      for (let s = 1; s <= steps; s++) {
        const t = s * c, id = cellOf(x + nx * c * 1.6 + dx * t, y + ny * c * 1.6 + dy * t, z + nz * c * 1.6 + dz * t);
        if (id >= 0 && grid[id]) { seen = (s / steps) ** 2; break; }
      }
      open += w * seen;
    }
    return AO.floor + (1 - AO.floor) * open / (all || 1);
  };
}

/**
 * Bakes parts [{geo, cell, tint, fit?, edge?, team?, at?, rot?}] into {position, normal, uv, index, colors, triangles}.
 * tint: sRGB hex; edge: factor on the paint of cut edges; team: painted in the team's colour. colors: one array
 * per entry of `teams` (hex paint). around: extra corner positions that shade this mesh but are not part of it.
 */
export function bakeParts(parts, teams, around = []) {
  const P = [], U = [], base = [], team = [];
  parts.forEach((part, seed) => {
    const { geo, cell, tint = 0xffffff, fit = false, edge = 1, at = [0, 0, 0], rot = [0, 0, 0] } = part, uv = placeUv(geo, cell, fit, seed + 1), rgb = linear(tint);
    for (let i = 0; i < geo.pos.length / 3; i++) {
      const p = turn([geo.pos[i * 3], geo.pos[i * 3 + 1], geo.pos[i * 3 + 2]], rot);
      const k = geo.edge[i / 3 | 0] ? edge : 1;
      P.push(p[0] + at[0], p[1] + at[1], p[2] + at[2]);
      U.push(uv[i * 2], uv[i * 2 + 1]);
      base.push(rgb[0] * k, rgb[1] * k, rgb[2] * k); team.push(part.team ? k : 0);
    }
  });
  const pos = Float32Array.from(P), nor = normals(pos), shade = occluder([...P, ...around]);
  const seen = new Map(), index = [], keep = [], ao = [], shades = new Map();
  for (let i = 0; i < pos.length / 3; i++) {
    const o = i * 3, at = key(pos[o], pos[o + 1], pos[o + 2]) + '|' + [nor[o], nor[o + 1], nor[o + 2]].map((v) => Math.round(v * 200)).join();
    const id = at + '|' + Math.round(U[i * 2] * 16384) + ',' + Math.round(U[i * 2 + 1] * 16384) + '|' + base[o].toFixed(4) + base[o + 1].toFixed(4) + team[i];
    let v = seen.get(id);
    if (v === undefined) {
      seen.set(id, v = keep.length); keep.push(i);
      let a = shades.get(at);
      if (a === undefined) shades.set(at, a = shade(pos[o], pos[o + 1], pos[o + 2], nor[o], nor[o + 1], nor[o + 2]));
      ao.push(a);
    }
    index.push(v);
  }
  const pick = (src, n) => Float32Array.from(keep.flatMap((i) => Array.from({ length: n }, (_, k) => src[i * n + k])));
  const colors = teams.map((hex) => {
    const t = linear(hex);
    return Float32Array.from(keep.flatMap((i, v) => [0, 1, 2].map((k) => (team[i] ? t[k] * team[i] : base[i * 3 + k]) * ao[v])));
  });
  return { position: pick(pos, 3), normal: pick(nor, 3), uv: pick(U, 2), index: Uint16Array.from(index), colors, triangles: index.length / 3 };
}
