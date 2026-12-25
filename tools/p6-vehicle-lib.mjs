// Steps of tools/f4-vehicle-prep.mjs added in round 6 (all on a glTF-Transform document whose meshes already hold
// the vehicle at life size: nose to +x, wheels on y = 0, +z its right-hand side):
//   splitByTexel  triangles of a textured material whose picture is one kind of colour go to a material of their own
//   takeGlass     the window glass leaves the model and comes back as a list of panes (the game draws them, and
//                 breaks them: src/vehicle_model_panes.js); long glazing is cut into window-sized panes
//   doorLeaves    shut door leaves: a dark frame in the model, the glass as panes
//   addLiner      a dark lining inside the glass line, so a broken window shows a cabin and not the far side
//   paintLivery   the painted panels get a new picture laid on from the side (bands, lettering, road dirt)
// Pure geometry on plain arrays; `sharp` is passed in for the pictures.

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const triArea = (t) => len(cross(sub(t[1], t[0]), sub(t[2], t[0]))) / 2;

const buffer = (doc) => doc.getRoot().listBuffers()[0] || doc.createBuffer();
const prims = (doc) => doc.getRoot().listMeshes().flatMap((mesh) => mesh.listPrimitives().map((prim) => ({ mesh, prim })));
const indexOf = (prim) => (prim.getIndices() ? Array.from(prim.getIndices().getArray()) : [...Array(prim.getAttribute('POSITION').getCount()).keys()]);
const setIndex = (doc, prim, idx) => prim.setIndices(doc.createAccessor().setType('SCALAR').setArray(Uint32Array.from(idx)).setBuffer(buffer(doc)));
const pointsOf = (prim) => { const a = prim.getAttribute('POSITION'), out = []; for (let i = 0; i < a.getCount(); i++) out.push(a.getElement(i, [])); return out; };

// A new primitive of triangles given as corner lists: tris [[p0, p1, p2] ...], uv(p, n) -> [u, v].
export function addTriangles(doc, mesh, material, tris, uv = () => [0, 0]) {
  const P = [], N = [], U = [];
  for (const t of tris) {
    const n = cross(sub(t[1], t[0]), sub(t[2], t[0])), l = len(n) || 1, nn = [n[0] / l, n[1] / l, n[2] / l];
    for (const p of t) { P.push(...p); N.push(...nn); U.push(...uv(p, nn)); }
  }
  const acc = (type, arr) => doc.createAccessor().setType(type).setArray(Float32Array.from(arr)).setBuffer(buffer(doc));
  const prim = doc.createPrimitive().setMaterial(material).setAttribute('POSITION', acc('VEC3', P)).setAttribute('NORMAL', acc('VEC3', N)).setAttribute('TEXCOORD_0', acc('VEC2', U));
  setIndex(doc, prim, [...Array(P.length / 3).keys()]);
  mesh.addPrimitive(prim);
  return prim;
}

// the 12 triangles of a box [x0, y0, z0, x1, y1, z1], faces outward
export function boxTris([x0, y0, z0, x1, y1, z1]) {
  const c = [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]];
  const q = [[1, 0, 3, 2], [4, 5, 6, 7], [0, 4, 7, 3], [5, 1, 2, 6], [3, 7, 6, 2], [0, 1, 5, 4]];
  return q.flatMap(([a, b, d, e]) => [[c[a], c[b], c[d]], [c[a], c[d], c[e]]]);
}

// ---------------------------------------------------------------- triangles picked by their picture
// Triangles of material `from` whose base-colour picture passes test(r, g, b) at most of four sample points move to
// a new material `to` (a copy of the first, so it keeps picture and finish). Returns how many moved.
export async function splitByTexel(doc, sharp, from, to, test) {
  const src = doc.getRoot().listMaterials().find((m) => m.getName() === from), tex = src?.getBaseColorTexture();
  if (!tex) return 0;
  const img = await sharp(Buffer.from(tex.getImage())).removeAlpha().raw().toBuffer({ resolveWithObject: true }), W = img.info.width, H = img.info.height;
  const at = (u, v) => { const x = Math.min(W - 1, Math.max(0, Math.floor((u - Math.floor(u)) * W))), y = Math.min(H - 1, Math.max(0, Math.floor((v - Math.floor(v)) * H))), i = (y * W + x) * 3; return test(img.data[i], img.data[i + 1], img.data[i + 2]); };
  const dest = doc.getRoot().listMaterials().find((m) => m.getName() === to) || src.clone().setName(to);
  let moved = 0;
  for (const { mesh, prim } of prims(doc)) {
    if (prim.getMaterial() !== src) continue;
    const idx = indexOf(prim), uv = prim.getAttribute('TEXCOORD_0'), keep = [], take = [];
    for (let i = 0; i < idx.length; i += 3) {
      const a = uv.getElement(idx[i], []), b = uv.getElement(idx[i + 1], []), c = uv.getElement(idx[i + 2], []);
      const mid = [(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3], near = (p) => [p[0] * 0.8 + mid[0] * 0.2, p[1] * 0.8 + mid[1] * 0.2];
      const hits = [mid, near(a), near(b), near(c)].filter((p) => at(p[0], p[1])).length;
      (hits >= 3 ? take : keep).push(idx[i], idx[i + 1], idx[i + 2]);
    }
    if (!take.length) continue;
    moved += take.length / 3;
    setIndex(doc, prim, keep);
    const twin = prim.clone().setMaterial(dest);
    setIndex(doc, twin, take);
    mesh.addPrimitive(twin);
  }
  return moved;
}

// ---------------------------------------------------------------- glass
function components(P, idx) {
  const at = new Map(), parent = P.map((_, i) => i);
  const find = (a) => { while (parent[a] !== a) { parent[a] = parent[parent[a]]; a = parent[a]; } return a; };
  P.forEach((p, v) => { const k = p.map((c) => Math.round(c * 400)).join(','); if (!at.has(k)) at.set(k, v); parent[v] = at.get(k); });
  for (let i = 0; i < idx.length; i += 3) { const a = find(idx[i]); parent[find(idx[i + 1])] = a; parent[find(idx[i + 2])] = a; }
  const groups = new Map();
  for (let i = 0; i < idx.length; i += 3) { const r = find(idx[i]); if (!groups.has(r)) groups.set(r, []); groups.get(r).push(i); }
  return [...groups.values()];
}
const boundsOf = (tris) => { const b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]; for (const t of tris) for (const p of t) for (let k = 0; k < 3; k++) { b[k] = Math.min(b[k], p[k]); b[k + 3] = Math.max(b[k + 3], p[k]); } return b; };

// least-squares depth = a + b w + c y over the corners; returns the fit and the spread of what is left over
function planeFit(tris, w, d) {
  let n = 0, sw = 0, sy = 0, sd = 0, sww = 0, syy = 0, swy = 0, swd = 0, syd = 0;
  for (const t of tris) for (const p of t) { n++; sw += p[w]; sy += p[1]; sd += p[d]; sww += p[w] * p[w]; syy += p[1] * p[1]; swy += p[w] * p[1]; swd += p[w] * p[d]; syd += p[1] * p[d]; }
  const mw = sw / n, my = sy / n, md = sd / n, a11 = sww - n * mw * mw, a22 = syy - n * my * my, a12 = swy - n * mw * my, b1 = swd - n * mw * md, b2 = syd - n * my * md;
  const det = a11 * a22 - a12 * a12;
  const b = Math.abs(det) > 1e-9 ? (b1 * a22 - b2 * a12) / det : (a11 > 1e-9 ? b1 / a11 : 0), c = Math.abs(det) > 1e-9 ? (a11 * b2 - a12 * b1) / det : (a22 > 1e-9 && a11 <= 1e-9 ? b2 / a22 : 0);
  const at = (pw, py) => md + b * (pw - mw) + c * (py - my);
  let lo = Infinity, hi = -Infinity;
  for (const t of tris) for (const p of t) { const r = p[d] - at(p[w], p[1]); lo = Math.min(lo, r); hi = Math.max(hi, r); }
  return { at, spread: (hi - lo) / Math.hypot(1, b, c), tilt: Math.hypot(1, b, c), slopeY: c };
}

// a triangle cut to lo <= p[w] <= hi, as a fan of triangles
function clip(t, w, lo, hi) {
  let poly = t;
  for (const [edge, sign] of [[lo, 1], [hi, -1]]) {
    const out = [];
    for (let i = 0; i < poly.length; i++) {
      const p = poly[i], q = poly[(i + 1) % poly.length], dp = (p[w] - edge) * sign, dq = (q[w] - edge) * sign;
      if (dp >= 0) out.push(p);
      if ((dp >= 0) !== (dq >= 0)) { const k = dp / (dp - dq); out.push([p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k, p[2] + (q[2] - p[2]) * k]); }
    }
    poly = out;
    if (poly.length < 3) return [];
  }
  const fan = [];
  for (let i = 1; i + 1 < poly.length; i++) fan.push([poly[0], poly[i], poly[i + 1]]);
  return fan.filter((f) => triArea(f) > 1e-6);
}

// One connected sheet of glass as panes: cut across its length into pieces no longer than maxPane (and short
// enough to be flat), each a plain rectangle where the glass is one, otherwise its own triangles.
export function panesOf(tris, { maxPane = 1.5, gap = 0.03, flat = 0.05 } = {}) {
  let ax = 0, ay = 0, az = 0;
  for (const t of tris) { const n = cross(sub(t[1], t[0]), sub(t[2], t[0])); ax += Math.abs(n[0]); ay += Math.abs(n[1]); az += Math.abs(n[2]); }
  if (ay > ax && ay > az) return []; // a roof light: left in the model
  const side = az >= ax, w = side ? 0 : 2, d = side ? 2 : 0, b = boundsOf(tris), width = b[w + 3] - b[w];
  const fit = planeFit(tris, w, d);
  const n = Math.max(Math.ceil(width / maxPane), fit.spread > flat ? Math.ceil(Math.sqrt(fit.spread / (flat * 0.6))) : 1);
  const out = [];
  for (let i = 0; i < n; i++) {
    const lo = b[w] + (width * i) / n + (i ? gap / 2 : 0), hi = b[w] + (width * (i + 1)) / n - (i < n - 1 ? gap / 2 : 0);
    const piece = tris.flatMap((t) => clip(t, w, lo, hi));
    if (!piece.length) continue;
    const pb = boundsOf(piece), pf = planeFit(piece, w, d), area = piece.reduce((s, t) => s + triArea(t), 0);
    const rect = (pb[w + 3] - pb[w]) * (pb[4] - pb[1]) * Math.hypot(1, pf.slopeY);
    if (pf.spread < 0.012 && area / rect > 0.92 && area / rect < 1.15) {
      const c = (pw, py) => { const p = [0, py, 0]; p[w] = pw; p[d] = pf.at(pw, py); return p; };
      const q = [c(pb[w], pb[1]), c(pb[w + 3], pb[1]), c(pb[w + 3], pb[4]), c(pb[w], pb[4])];
      out.push({ side, tris: [[q[0], q[1], q[2]], [q[0], q[2], q[3]]] });
    } else out.push({ side, tris: piece });
  }
  return out;
}

// Takes the glass of the named materials out of the model. Pieces smaller than minArea (mirror glass, lamp lenses)
// stay; a second sheet lying on one already taken (inner and outer skin) is dropped. Returns the panes.
export function takeGlass(doc, { mats, minArea = 0.08, maxPane = 1.5, gap = 0.03, keep = () => false }) {
  const panes = [], taken = [];
  for (const { mesh, prim } of prims(doc)) {
    if (!mats.includes(prim.getMaterial()?.getName())) continue;
    const P = pointsOf(prim), idx = indexOf(prim), stay = [];
    for (const group of components(P, idx)) {
      const tris = group.map((i) => [P[idx[i]], P[idx[i + 1]], P[idx[i + 2]]]), area = tris.reduce((s, t) => s + triArea(t), 0), b = boundsOf(tris);
      if (area < minArea || keep(b)) { for (const i of group) stay.push(idx[i], idx[i + 1], idx[i + 2]); continue; }
      if (taken.some((o) => o.every((v, k) => Math.abs(v - b[k]) < 0.04))) continue;
      const made = panesOf(tris, { maxPane, gap });
      if (!made.length) { for (const i of group) stay.push(idx[i], idx[i + 1], idx[i + 2]); continue; }
      taken.push(b);
      panes.push(...made);
    }
    if (stay.length) setIndex(doc, prim, stay); else { mesh.removePrimitive(prim); prim.dispose(); }
  }
  return panes;
}

// Shut door leaves in a side opening { x0, x1, y0, y1, z (the outer face; its sign gives the side), leaves }: a dark
// frame, a kick panel and a rubber seal as triangles for the model, and the glass of each leaf as a pane.
export function doorLeaves({ x0, x1, y0, y1, z, leaves = 2, kick = 0.32, rail = 0.05 }) {
  const out = z < 0 ? -1 : 1, zi = z - out * 0.035, frame = [], panes = [];
  const slab = (a, b, c, e) => frame.push(...boxTris([a, b, Math.min(z, zi), c, e, Math.max(z, zi)]));
  const lw = (x1 - x0) / leaves;
  for (let i = 0; i < leaves; i++) {
    const a = x0 + lw * i, b = a + lw;
    slab(a, y0, b, y0 + kick); slab(a, y1 - rail, b, y1); slab(a, y0 + kick, a + rail, y1 - rail); slab(b - rail, y0 + kick, b, y1 - rail);
    const g = [[a + rail, y0 + kick, z - out * 0.012], [b - rail, y0 + kick, z - out * 0.012], [b - rail, y1 - rail, z - out * 0.012], [a + rail, y1 - rail, z - out * 0.012]];
    panes.push({ side: true, tris: [[g[0], g[1], g[2]], [g[0], g[2], g[3]]] });
  }
  return { frame, panes };
}

// ---------------------------------------------------------------- lining
// A dark closed shell just inside the glass: at each of `levels` heights its half width and its two ends are set
// in from the glass found at that height.
export function linerTris(panes, { inset = 0.07, levels = 7 } = {}) {
  const pts = (pick) => panes.filter(pick).flatMap((p) => p.tris.flat());
  const all = pts(() => true), sideP = pts((p) => p.side), endP = pts((p) => !p.side);
  if (!all.length) return [];
  const y0 = Math.min(...all.map((p) => p[1])) - 0.04, y1 = Math.max(...all.map((p) => p[1])) - 0.01, band = (y1 - y0) / (levels - 1);
  const xs = all.map((p) => p[0]), xMin = Math.min(...xs), xMax = Math.max(...xs), zAll = Math.max(...all.map((p) => Math.abs(p[2])));
  const rings = [];
  for (let i = 0; i < levels; i++) {
    const y = y0 + band * i, near = (p) => Math.abs(p[1] - y) <= band * 0.75;
    const s = sideP.filter(near).map((p) => Math.abs(p[2])), f = endP.filter((p) => near(p) && p[0] > 0).map((p) => p[0]), r = endP.filter((p) => near(p) && p[0] < 0).map((p) => p[0]);
    rings.push({ y, zh: s.length ? Math.min(...s) - inset : null, xf: f.length ? Math.min(...f) - inset : null, xr: r.length ? Math.max(...r) + inset : null });
  }
  const fill = (key, fallback) => { for (let i = 0; i < levels; i++) if (rings[i][key] == null) { const o = rings.slice().sort((a, b) => Math.abs(a.y - rings[i].y) - Math.abs(b.y - rings[i].y)).find((q) => q[key] != null); rings[i][key] = o ? o[key] : fallback; } };
  fill('zh', zAll - inset); fill('xf', xMax + 0.05); fill('xr', xMin - 0.05);
  const corner = (q) => [[q.xr, q.y, -q.zh], [q.xf, q.y, -q.zh], [q.xf, q.y, q.zh], [q.xr, q.y, q.zh]];
  const tris = [];
  for (let i = 0; i + 1 < levels; i++) {
    const a = corner(rings[i]), b = corner(rings[i + 1]);
    for (let k = 0; k < 4; k++) { const j = (k + 1) % 4; tris.push([a[k], b[k], b[j]], [a[k], b[j], a[j]]); }
  }
  const lo = corner(rings[0]), hi = corner(rings[levels - 1]);
  tris.push([lo[0], lo[1], lo[2]], [lo[0], lo[2], lo[3]], [hi[0], hi[2], hi[1]], [hi[0], hi[3], hi[2]]);
  return tris;
}

// ---------------------------------------------------------------- livery
// where each face of the body reads the picture (u): [start, width] of the two sides, the columns of the rear and of the rest
export const LIVERY_U = Object.freeze({ near: [0.002, 0.486], rear: 0.495, off: [0.502, 0.486], plain: 0.995 });
// The triangles of material `mat` get a new picture laid on from the side: the left half of the picture is the
// near side (the -z side, read from outside), the right half the off side, a plain strip at the right edge serves
// the ends, the roof and everything turned away. svg(W, H, L, T) draws it for a body L long and T tall.
export async function paintLivery(doc, sharp, { mat, svg, W = 4096, H = 512, finish = [0.34, 0.1] }) {
  const src = doc.getRoot().listMaterials().find((m) => m.getName() === mat);
  if (!src) return 0;
  const all = prims(doc).filter((q) => q.prim.getMaterial() === src);
  const P = all.flatMap(({ prim }) => { const p = pointsOf(prim), idx = indexOf(prim), t = []; for (let i = 0; i < idx.length; i += 3) t.push([p[idx[i]], p[idx[i + 1]], p[idx[i + 2]]]); return t; });
  if (!P.length) return 0;
  const b = boundsOf(P), L = b[3] - b[0], T = b[4];
  // several liveries: one row of the picture each, the geometry on the first (v within the top 1/count)
  const rows = Array.isArray(svg) ? svg : [svg], count = rows.length;
  const tiles = await Promise.all(rows.map((fn) => sharp(Buffer.from(fn(W, H, L, T, b))).png().toBuffer()));
  const png = count === 1 ? tiles[0] : await sharp({ create: { width: W, height: H * count, channels: 3, background: '#808080' } }).composite(tiles.map((input, i) => ({ input, left: 0, top: i * H }))).png().toBuffer();
  const tex = doc.createTexture('livery').setImage(new Uint8Array(png)).setMimeType('image/png');
  const paint = doc.createMaterial('livery').setBaseColorTexture(tex).setRoughnessFactor(finish[0]).setMetallicFactor(finish[1]);
  const uv = (p, n) => {
    const v = Math.min(0.996, Math.max(0.004, 1 - p[1] / T)) / count;
    if (Math.abs(n[2]) < 0.6) return [n[0] < -0.6 ? LIVERY_U.rear : LIVERY_U.plain, v];
    const k = Math.min(1, Math.max(0, (p[0] - b[0]) / L));
    return [n[2] < 0 ? LIVERY_U.near[0] + (1 - k) * LIVERY_U.near[1] : LIVERY_U.off[0] + k * LIVERY_U.off[1], v];
  };
  addTriangles(doc, all[0].mesh, paint, P, uv);
  for (const { mesh, prim } of all) { mesh.removePrimitive(prim); prim.dispose(); }
  return P.length;
}

// the panes as whole millimetres: [[x, y, z, x, y, z, ...] per pane]
export const paneRecord = (panes) => panes.map((p) => p.tris.flat(2).map((v) => Math.round(v * 1000)));
