// Shared OpenStreetMap helpers for the Hong Kong Central data pipeline (tools/hk-map-build.mjs and
// tools/hk-map-plot.mjs): projection of lat / lon into the map's frame, ring assembly for multipolygon
// relations, height rules and polygon simplification. Pure functions, no I/O.

// Frame: local equirectangular metres around ORIGIN, turned by ROT so Des Voeux Road Central / Chater
// Road (bearing ~74 deg) run along +x, then shifted so the play area is centred on (0, 0). +z is south.
export const ORIGIN = { lat: 22.2805, lon: 114.1595 };
export const ROT = 16 * Math.PI / 180;
export const SHIFT = { x: 21.5, z: 53.5 };
const R_EARTH = 6378137;
const KX = Math.cos(ORIGIN.lat * Math.PI / 180) * Math.PI / 180 * R_EARTH, KZ = Math.PI / 180 * R_EARTH;
const C = Math.cos(ROT), S = Math.sin(ROT);

export function project(lat, lon) {
  const x = (lon - ORIGIN.lon) * KX, z = -(lat - ORIGIN.lat) * KZ;
  return [x * C + z * S + SHIFT.x, -x * S + z * C + SHIFT.z];
}

export function indexElements(data) {
  const nodes = new Map(), ways = new Map(), rels = [];
  // the recursion (`>; out skel`) repeats members without tags: keep the tagged copy
  const put = (m, e) => { const old = m.get(e.id); if (!old || (!old.tags && e.tags)) m.set(e.id, e); };
  for (const e of data.elements) {
    if (e.type === 'node') put(nodes, e);
    else if (e.type === 'way') put(ways, e);
    else if (e.type === 'relation') rels.push(e);
  }
  return { nodes, ways, rels };
}

export const wayPoints = (w, nodes) => w.nodes.map((id) => nodes.get(id)).filter(Boolean).map((n) => project(n.lat, n.lon));
export const isClosed = (w) => w.nodes.length > 3 && w.nodes[0] === w.nodes[w.nodes.length - 1];

// Outer rings of a multipolygon relation: closed member ways as they are, open ones joined end to end.
export function outerRings(rel, ways, nodes) {
  const parts = rel.members.filter((m) => m.type === 'way' && (m.role === 'outer' || m.role === '')).map((m) => ways.get(m.ref)).filter(Boolean);
  const rings = [], open = [];
  for (const w of parts) (isClosed(w) ? rings.push(w.nodes.slice()) : open.push(w.nodes.slice()));
  while (open.length) {
    let ring = open.shift(), grew = true;
    while (grew && ring[0] !== ring[ring.length - 1]) {
      grew = false;
      for (let i = 0; i < open.length; i++) {
        const o = open[i], a = ring[ring.length - 1];
        if (o[0] === a) ring = ring.concat(o.slice(1));
        else if (o[o.length - 1] === a) ring = ring.concat(o.slice(0, -1).reverse());
        else continue;
        open.splice(i, 1); grew = true; break;
      }
    }
    if (ring[0] === ring[ring.length - 1]) rings.push(ring);
  }
  return rings.map((ids) => ids.map((id) => nodes.get(id)).filter(Boolean).map((n) => project(n.lat, n.lon)));
}

export const num = (v) => { const f = parseFloat(String(v || '').replace(',', '.')); return Number.isFinite(f) ? f : null; };

export function area(p) {
  let a = 0;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) a += (p[j][0] + p[i][0]) * (p[j][1] - p[i][1]);
  return Math.abs(a / 2);
}
export function centroid(p) {
  let x = 0, z = 0;
  for (const q of p) { x += q[0]; z += q[1]; }
  return [x / p.length, z / p.length];
}
export function pointIn(p, x, z) {
  let c = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const [xi, zi] = p[i], [xj, zj] = p[j];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c;
  }
  return c;
}

// Height rules (m): `height`, else levels x LEVEL_H, else a default by footprint size. `assumed` marks the
// defaults (reported as invented). min: min_height or building:min_level x LEVEL_H.
export const LEVEL_H = 3.6;
export function heightOf(t, a) {
  const h = num(t.height), lv = num(t['building:levels']);
  const min = num(t.min_height) ?? (num(t['building:min_level']) != null ? num(t['building:min_level']) * LEVEL_H : 0);
  if (h != null) return { h, min, assumed: false };
  if (lv != null) return { h: Math.max(3, lv * LEVEL_H), min, assumed: false };
  if (t.building === 'roof') return { h: 4.5, min: 0, assumed: true };
  const d = a > 2500 ? 70 : a > 1200 ? 55 : a > 500 ? 38 : a > 150 ? 24 : 10;
  return { h: d, min, assumed: true };
}

// Share of an outline's footprint that its parts stand on (sampled, because parts may overlap each other).
export function shareCovered(pts, inner) {
  const e = pts.reduce((s, [x, z]) => [Math.min(s[0], x), Math.max(s[1], x), Math.min(s[2], z), Math.max(s[3], z)], [Infinity, -Infinity, Infinity, -Infinity]);
  const step = Math.max(1, Math.sqrt(area(pts)) / 40);
  let n = 0, c = 0;
  for (let x = e[0] + step / 2; x < e[1]; x += step) for (let z = e[2] + step / 2; z < e[3]; z += step) {
    if (!pointIn(pts, x, z)) continue;
    n++;
    if (inner.some((s) => pointIn(s.pts, x, z))) c++;
  }
  return c / Math.max(1, n);
}

// Simple 3D Buildings: what becomes of a building outline that has parts standing on it. The parts replace
// the outline; the outline goes only when they cover all of it and reach the ground. Otherwise it stays as
// the podium (the map draws only the wall runs the parts leave free) or, when every part starts above the
// ground, as the base up to the lowest of them. A podium never rises above the lowest roof of its parts: an
// outline tagged with the whole building's height, or with no height at all (assumed), must not bury the
// real massing. The one rule tools/hk-map-build.mjs, tools/hk-map-plot.mjs and the roof check all apply.
//   own: heightOf() of the outline, pts: its points, inner: the parts standing on it [{ pts, tags }]
//   returns null (not drawn) or { h, min, assumed, podium: true, base }
export function planOutline(own, pts, inner) {
  const hs = inner.map((s) => heightOf(s.tags, area(s.pts)));
  const lowestMin = Math.min(...hs.map((h) => h.min)), lowestTop = Math.min(...hs.map((h) => h.h)), tallest = Math.max(...hs.map((h) => h.h));
  if (shareCovered(pts, inner) >= 0.98) {
    if (lowestMin <= 0.5) return null;
    return { ...own, h: Math.min(own.h, lowestMin), podium: true, base: true };
  }
  const h = own.assumed || own.h > tallest + 0.5 ? Math.min(own.h, Math.max(0, lowestTop - 0.5)) : own.h;
  return { ...own, h, podium: true, base: false };
}

// Two polygons with the same footprint and the same height range are one building mapped twice; drawn
// together their roofs and walls z-fight. Keeps the one with more appearance tags.
//   items: [{ pts, tags, h, min }] -> Set of the indices to leave out
const APPEARANCE = ['building:colour', 'building:material', 'building:facade:material', 'roof:shape', 'roof:colour', 'roof:material', 'roof:height',
  'building:levels', 'building:architecture', 'start_date', 'amenity', 'shop', 'tourism'];
export function findDuplicates(items) {
  const drop = new Set();
  const score = (t) => APPEARANCE.filter((k) => t[k] !== undefined && t[k] !== '').length;
  const box = (p) => p.reduce((s, [x, z]) => [Math.min(s[0], x), Math.max(s[1], x), Math.min(s[2], z), Math.max(s[3], z)], [Infinity, -Infinity, Infinity, -Infinity]);
  const boxes = items.map((it) => box(it.pts));
  for (let i = 0; i < items.length; i++) {
    if (drop.has(i)) continue;
    const a = items[i];
    for (let j = i + 1; j < items.length; j++) {
      if (drop.has(j)) continue;
      const b = items[j], ea = boxes[i], eb = boxes[j];
      if (Math.abs(a.h - b.h) > 0.3 || Math.abs(a.min - b.min) > 0.3 || ea[1] < eb[0] || eb[1] < ea[0] || ea[3] < eb[2] || eb[3] < ea[2]) continue;
      if (shareCovered(a.pts, [b]) < 0.98 || shareCovered(b.pts, [a]) < 0.98) continue;
      if (score(a.tags) >= score(b.tags)) drop.add(j);
      else { drop.add(i); break; }
    }
  }
  return drop;
}

// A polygon inside another one's footprint whose top is level with the other's would z-fight with it (two
// roofs on one plane, often in different colours). The container's top drops 0.3 m per level of nesting, so
// the inner polygon, the more specific mapping, stays on top.
//   items: [{ pts, tags, h, min }] -> Map index -> number of levels to drop (0.3 m each)
export function levelTops(items) {
  const box = (p) => p.reduce((s, [x, z]) => [Math.min(s[0], x), Math.max(s[1], x), Math.min(s[2], z), Math.max(s[3], z)], [Infinity, -Infinity, Infinity, -Infinity]);
  const boxes = items.map((it) => box(it.pts));
  const over = items.map(() => []); // i -> the polygons i lies in with a level top
  for (let i = 0; i < items.length; i++) for (let j = 0; j < items.length; j++) {
    if (i === j || Math.abs(items[i].h - items[j].h) > 0.3) continue;
    const ea = boxes[i], eb = boxes[j];
    if (ea[1] < eb[0] || eb[1] < ea[0] || ea[3] < eb[2] || eb[3] < ea[2]) continue;
    if (shareCovered(items[i].pts, [items[j]]) >= 0.98) over[i].push(j);
  }
  const depth = new Map(), of = (i, seen) => {
    if (depth.has(i)) return depth.get(i);
    if (seen.has(i)) return 0; // a cycle cannot happen with equal tops and strict containment, but never loop
    seen.add(i);
    const d = over[i].length ? 1 + Math.max(...over[i].map((j) => of(j, seen))) : 0;
    depth.set(i, d);
    return d;
  };
  const dep = items.map((_, i) => of(i, new Set()));
  // The container is the one that goes down: by the deepest chain of polygons lying in it, so the innermost
  // polygon, the most specific mapping, stays at the mapped height and each container sits 0.3 m below the
  // one inside it. (Dropping the inner polygons instead would hide them under the container's roof.)
  const under = items.map(() => []); // i -> the polygons that lie in i with a level top
  for (let i = 0; i < items.length; i++) for (const j of over[i]) under[j].push(i);
  const drop = new Map();
  for (let i = 0; i < items.length; i++) {
    const d = under[i].length ? Math.max(...under[i].map((j) => dep[j] - dep[i])) : 0;
    if (d > 0) drop.set(i, d);
  }
  return drop;
}

// Debug colours for the roof comparison:
// the roof:colour tag as written, else one fixed colour per roof:material, else magenta for "no roof tag".
// Both pictures use this one function, so any difference between them is a difference in the geometry.
export const ROOF_MATERIAL_COLOURS = {
  concrete: '#b9b6ae', grass: '#4caf50', glass: '#35c4e0', metal: '#8fa3b5', stone: '#c9b28a', tiles: '#c8553a', slate: '#4a4a55', wood: '#8a5a33', thatch: '#b89b4a',
};
const CSS_COLOURS = { white: '#ffffff', black: '#000000', silver: '#c0c0c0', grey: '#808080', gray: '#808080', red: '#b03020', brown: '#7a5a3a', beige: '#d8ccb0', blue: '#3a5a9a', green: '#3a7a4a', yellow: '#d8c040', cream: '#eee6cc' };
export function roofDebug(tags) {
  const c = tags['roof:colour'];
  if (c) {
    const v = (CSS_COLOURS[c.toLowerCase()] || c).toLowerCase();
    if (/^#[0-9a-f]{6}$/.test(v)) return { colour: v, src: 'colour' };
    if (/^#[0-9a-f]{3}$/.test(v)) return { colour: '#' + v.slice(1).split('').map((d) => d + d).join(''), src: 'colour' };
  }
  const m = tags['roof:material'];
  if (m && ROOF_MATERIAL_COLOURS[m]) return { colour: ROOF_MATERIAL_COLOURS[m], src: 'material' };
  return { colour: '#ff00ff', src: 'none' };
}

// Douglas-Peucker on a closed ring / open line (tolerance m).
export function simplify(pts, tol) {
  if (pts.length < 4) return pts;
  const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1;
  const st = [[0, pts.length - 1]];
  while (st.length) {
    const [a, b] = st.pop();
    const [ax, az] = pts[a], [bx, bz] = pts[b], dx = bx - ax, dz = bz - az, L = Math.hypot(dx, dz) || 1e-9;
    let md = -1, mi = -1;
    for (let i = a + 1; i < b; i++) {
      const d = Math.abs((pts[i][0] - ax) * dz - (pts[i][1] - az) * dx) / L;
      if (d > md) { md = d; mi = i; }
    }
    if (md > tol) { keep[mi] = 1; st.push([a, mi], [mi, b]); }
  }
  return pts.filter((_, i) => keep[i]);
}

// Douglas-Peucker for a closed ring given without the repeated first point: split at the vertex
// farthest from the first so neither half has coincident ends.
export function simplifyRing(ring, tol) {
  if (ring.length < 5) return ring;
  let k = 0, md = -1;
  for (let i = 1; i < ring.length; i++) { const d = Math.hypot(ring[i][0] - ring[0][0], ring[i][1] - ring[0][1]); if (d > md) { md = d; k = i; } }
  const a = simplify(ring.slice(0, k + 1), tol), b = simplify([...ring.slice(k), ring[0]], tol);
  return [...a.slice(0, -1), ...b.slice(0, -1)];
}
