// Central's cladding draws every wall of the city in one program, and most of that program is the shop-front kit
// (fascia, riser, shop interiors, the street in the shop glass), which only ever runs in the bottom storey of a
// ground-floor shop wall. On Apple GPUs the code costs every pixel that program draws, run or not (measured: the
// shop code compiled out halves Central's frame at high, tools/fastmat-page.js clnoshop). So the geometry is cut at
// the top of the shop band: below it, walls that can hold a shop keep the full program; everything else is drawn by
// the same program compiled without shop fronts (HK_PLAIN, src/hk_cladding.js). The shader decides per pixel from
// the wall's own attributes and position, so where the pieces join and which piece draws a pixel changes nothing.
import * as THREE from 'three';
import { HK_PRINCES, USE } from './hk_config.js';

export const SHOP_TOP = 4.6; // m: the shop storey (src/hk_cladding.js: shopY<4.6)

// The height below which a triangle with these `hk` values can draw a shop front; -Infinity if it never can.
// Mirrors the shader: shop = shopY in [0, 4.6) && base == 0 && style < 3 && (use < 4.5 || arcade).
export function shopTop(hx, hw) {
  const style = hx - 8 * Math.floor(hx / 8), use = Math.floor(hx / 8), arcade = use === USE.arcade;
  if (hw !== 0 || style >= 3 || !(use < 4.5 || arcade)) return -Infinity;
  return arcade ? HK_PRINCES.slab[1] + SHOP_TOP : SHOP_TOP;
}

// A vertex as one flat array of every attribute; the cut point on an edge is computed from the endpoints in a fixed
// order, so the two triangles sharing an edge get the same point.
function cut(a, b, top, py) {
  const [lo, hi] = a[py] < b[py] || (a[py] === b[py] && a[0] <= b[0]) ? [a, b] : [b, a];
  const t = (top - lo[py]) / (hi[py] - lo[py]);
  const v = lo.map((x, i) => x + (hi[i] - x) * t);
  v[py] = top;
  return v;
}
// Sutherland-Hodgman against y = top: the polygon below (keepBelow) or above it.
function clip(poly, top, py, keepBelow) {
  const inside = (v) => (keepBelow ? v[py] <= top : v[py] >= top);
  const out = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    if (inside(a)) out.push(a);
    if (inside(a) !== inside(b)) out.push(cut(a, b, top, py));
  }
  return out;
}

function geometryFrom(tris, layout) {
  if (!tris.length) return null;
  const g = new THREE.BufferGeometry();
  for (const { name, size, at } of layout) {
    const arr = new Float32Array(tris.length * 3 * size);
    let k = 0;
    for (const tri of tris) for (const v of tri) for (let c = 0; c < size; c++) arr[k++] = v[at + c];
    g.setAttribute(name, new THREE.BufferAttribute(arr, size));
  }
  return g;
}

// { band, rest }: the triangles (pieces) that can draw a shop front, and all the others. Either may be null.
export function splitShopBand(geo) {
  const layout = [];
  let n = 0;
  for (const [name, attr] of Object.entries(geo.attributes)) { layout.push({ name, size: attr.itemSize, at: n }); n += attr.itemSize; }
  const py = layout.find((l) => l.name === 'position').at + 1, hkAt = layout.find((l) => l.name === 'hk').at;
  const vert = (i) => { const v = new Array(n); for (const { name, size, at } of layout) { const a = geo.attributes[name]; for (let c = 0; c < size; c++) v[at + c] = a.array[i * size + c]; } return v; };
  const index = geo.index ? geo.index.array : null, count = index ? index.length : geo.attributes.position.count;
  const band = [], rest = [];
  const fan = (poly, into) => { for (let i = 1; i + 1 < poly.length; i++) into.push([poly[0], poly[i], poly[i + 1]]); };
  for (let t = 0; t < count; t += 3) {
    const tri = [0, 1, 2].map((k) => vert(index ? index[t + k] : t + k));
    const top = shopTop(tri[0][hkAt], tri[0][hkAt + 3]);
    const ys = tri.map((v) => v[py]);
    if (Math.min(...ys) >= top) { rest.push(tri); continue; }
    if (Math.max(...ys) <= top) { band.push(tri); continue; }
    fan(clip(tri, top, py, true), band);
    fan(clip(tri, top, py, false), rest);
  }
  return { band: geometryFrom(band, layout), rest: geometryFrom(rest, layout) };
}
