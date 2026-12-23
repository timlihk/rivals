// Turns a builder's glass batches into breakable objects (src/destruct_registry.js calls it once, before
// the batches are merged, or from finalize() when a test never builds the world). Every geometry of a
// glass material (src/destruct_glass.js isGlassMat) is split into its connected pieces:
//   kind 'glass'      a flat pane, any orientation: { c, n, u, v, w, h, t, axis ('x' | 'z' | null), box }
//   kind 'glassware'  a small glass object that breaks as a whole (bottle, lamp globe, display case)
// A piece keeps the geometry it came from and its triangle range in it, so after the merge the range in the
// merged batch is known (geo.userData.dxPiece, src/geo.js) and a see-through pane or a broken glassware can
// drop exactly its own triangles. A glass box that collides (b.box without collide: false) keeps its collider:
// it stays in physics.solids for movement and nav; only bullets pass once the glass has gone.
// Pieces that are not handled are counted in `missed` by reason (tests and the audit).
import { DESTRUCT as D } from './config_world.js';
import { isGlassMat, glassSeeThrough, glassPieces } from './destruct_glass.js';

const ALIGN = 0.999;

export function scanGlass(batches, M, { forced = new WeakSet(), colliders = new WeakMap(), skip = new WeakSet() } = {}) {
  const items = [], missed = {};
  const miss = (why, n = 1) => { missed[why] = (missed[why] || 0) + n; };
  for (const [mat, geos] of batches) {
    const glassy = isGlassMat(mat, M);
    if (!glassy && !geos.some((g) => forced.has(g))) continue;
    const see = glassSeeThrough(mat);
    for (const g of geos) {
      if (skip.has(g) || (!glassy && !forced.has(g))) continue;
      const pieces = glassPieces(g);
      if (!pieces) { miss('too many triangles'); continue; }
      const col = pieces.length === 1 ? colliders.get(g) || null : null;
      for (const p of pieces) {
        if (!p) { miss('large curved shell'); continue; }
        if (!p.runs && (p.kind === 'ware' || !p.rect)) { miss('scattered triangles'); continue; }
        if (openingOf(mat, g, p)) { miss('open doorway'); continue; }
        const it = p.kind === 'pane' ? paneItem(p, g, mat, see, col) : wareItem(p, g, mat, col);
        // its triangles may be collapsed later: the batch must stay as merged (src/map_opt.js leaves it alone)
        if (it.seeThrough && mat.userData) mat.userData.dxPanes = true;
        items.push(it);
      }
    }
  }
  attachParts(batches, M, items.filter((it) => it.kind === 'glassware'));
  return { items, missed };
}

// A material can draw some of its quads as an opening with no glass in it (Nam Wai's window shader draws a
// doorway when the quad's v coordinate is above userData.glassOpenV): those pieces are not glass.
function openingOf(mat, g, p) {
  const lim = mat.userData && mat.userData.glassOpenV, uv = g.attributes && g.attributes.uv;
  if (lim === undefined || !uv) return false;
  const t = p.tri[0], v = g.index ? g.index.getX(t * 3) : t * 3;
  return uv.getY(v) > lim;
}

// The small non-glass pieces of a glassware (a bottle's cork, a jar's lid, a label band): every piece of
// another material that lies inside the glassware's box (DESTRUCT.wareParts margin) and is smaller than it
// goes with it, so nothing is left floating where the bottle stood.
const CELL = 1;
function attachParts(batches, M, wares) {
  if (!wares.length) return;
  const grid = new Map(), key = (x, z) => Math.floor(x / CELL) * 65536 + Math.floor(z / CELL);
  for (const w of wares) {
    const b = w.box;
    for (let x = Math.floor(b.minX / CELL); x <= Math.floor(b.maxX / CELL); x++) for (let z = Math.floor(b.minZ / CELL); z <= Math.floor(b.maxZ / CELL); z++) {
      const k = x * 65536 + z;
      if (!grid.has(k)) grid.set(k, []);
      grid.get(k).push(w);
    }
  }
  const e = D.wareParts, vol = (b) => (b.maxX - b.minX) * (b.maxY - b.minY) * (b.maxZ - b.minZ);
  for (const [mat, geos] of batches) {
    if (isGlassMat(mat, M) || (mat.userData && mat.userData.dxTwin)) continue;
    for (const g of geos) {
      const pos = g.attributes && g.attributes.position;
      if (!pos || pos.count > 4000) continue;
      if (!g.boundingBox) g.computeBoundingBox();
      const { min, max } = g.boundingBox;
      const list = grid.get(key((min.x + max.x) / 2, (min.z + max.z) / 2));
      if (!list) continue;
      const pb = { minX: min.x, minY: min.y, minZ: min.z, maxX: max.x, maxY: max.y, maxZ: max.z };
      const w = list.find((it) => { const b = it.box; return pb.minX >= b.minX - e && pb.maxX <= b.maxX + e && pb.minY >= b.minY - e && pb.maxY <= b.maxY + e &&
        pb.minZ >= b.minZ - e && pb.maxZ <= b.maxZ + e && vol(pb) < vol(b) * 0.5; });
      if (!w) continue;
      const n = Math.floor((g.index ? g.index.count : pos.count) / 3);
      (w.parts ||= []).push({ source: g, runs: [[0, n]], mat });
      if (mat.userData) mat.userData.dxPanes = true;
    }
  }
}

function paneItem(p, source, mat, see, collider) {
  const axis = Math.abs(p.n[0]) > ALIGN ? 'x' : Math.abs(p.n[2]) > ALIGN ? 'z' : null;
  const hole = !p.rect && !!mat && D.vehicleGlass.test(mat.name || '');
  // the card of an odd-shaped pane is shrunk to lie inside it (a circle's inscribed square: 0.8 * sqrt(pi / 4))
  const card = p.rect || hole ? 1 : 0.8 * Math.sqrt(p.fill);
  return {
    kind: 'glass', axis, rect: p.rect, card, w: p.w, h: p.h, t: p.t, c: p.c, n: p.n, u: p.u, v: p.v,
    // see-through glass, and odd-shaped vehicle glass (a car has a cabin behind it), opens a hole
    seeThrough: (see || hole) && !!p.runs, source, runs: p.runs, mat, glassCol: collider,
    box: { breakable: true, ...p.box },
  };
}

function wareItem(p, source, mat, collider) {
  return { kind: 'glassware', c: p.c, source, runs: p.runs, mat, glassCol: collider, seeThrough: true, box: { breakable: true, ...p.box } };
}

// glass beyond the play area by more than DESTRUCT.glassReach is backdrop: it stays as drawn
export function withinReach(it, bounds, reach = D.glassReach) {
  if (!bounds) return true;
  const [x, , z] = it.c;
  return x >= bounds.minX - reach && x <= bounds.maxX + reach && z >= bounds.minZ - reach && z <= bounds.maxZ + reach;
}

// the triangle ranges of a piece inside the merged batch, in the units destruct.js collapses:
// [{ geo, indexed, at, len }] (index entries when the batch is indexed, else vertices); [] before the merge
export function mergedRanges(it) {
  const piece = it.source && it.source.userData && it.source.userData.dxPiece;
  if (!piece || !it.runs) return [];
  return it.runs.map(([t0, n]) => (piece.indexed
    ? { geo: piece.geo, indexed: true, at: piece.iStart + t0 * 3, len: n * 3 }
    : { geo: piece.geo, indexed: false, at: piece.start + t0 * 3, len: n * 3 }));
}
