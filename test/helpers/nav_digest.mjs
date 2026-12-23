// Digests of a built nav grid and of seeded queries against it, for the golden test (test/nav_golden.test.mjs)
// and the fixture writer. Reads the graph through the public accessors of src/nav.js
// (count, node(id), lo/hi/to, linkCost, linkJump, cellLo/cellHi, dead), so the stored digests stay
// comparable across storage layouts.
import { createHash } from 'node:crypto';
import { makeRng } from '../../src/textures.js';
import { NavPatcher } from '../../src/destruct_nav.js';
import { routeCritical } from '../../src/destruct_heavy.js';

const QUERIES = 200, COVERS = 20, LEVELS = 20, PATCHES = 4, PATCH_QUERIES = 40, MARGIN = 0.6;

class Hasher {
  constructor() { this.h = createHash('sha256'); this.f = new Float64Array(256); this.n = 0; }
  num(v) { if (this.n === this.f.length) this.flush(); this.f[this.n++] = v; }
  flush() { this.h.update(new Uint8Array(this.f.buffer, 0, this.n * 8)); this.n = 0; }
  done() { this.flush(); return this.h.digest('hex').slice(0, 32); }
}

// The graph read through accessors: works on the flat layout (src/nav.js) and on the old object layout.
function view(nav) {
  if (Array.isArray(nav.nodes)) {
    return {
      count: () => nav.nodes.length,
      node: (i) => nav.nodes[i],
      dead: (i) => !!nav.nodes[i].dead,
      links: (i, out) => { const n = nav.nodes[i]; for (let k = 0; k < n.links.length; k++) out(n.links[k], n.costs[k], n.jump[k]); },
      cell: (k) => nav.cells[k],
    };
  }
  return {
    count: () => nav.count,
    node: (i) => nav.node(i),
    dead: (i) => !!nav.dead[i],
    links: (i, out) => { for (let k = nav.linkLo[i]; k < nav.linkHi[i]; k++) out(nav.linkTo[k], nav.linkCost(i, k), nav.linkJump(k)); },
    cell: (k) => nav.cellNodes(k),
  };
}

export function graphDigest(nav) {
  const V = view(nav), H = new Hasher(), L = new Hasher(), C = new Hasher();
  const n = V.count();
  let links = 0;
  for (let i = 0; i < n; i++) {
    const q = V.node(i);
    H.num(q.x); H.num(q.z); H.num(q.h); H.num(V.dead(i) ? 1 : 0);
    L.num(-1 - i);
    V.links(i, (m, cost, jump) => { L.num(m); L.num(cost); L.num(jump ? 1 : 0); links++; });
  }
  for (let k = 0; k < nav.nx * nav.nz; k++) { C.num(-1); for (const id of V.cell(k)) C.num(id); }
  const M = new Hasher();
  for (let i = 0; i < n; i++) { M.num(nav.main[i]); M.num(nav.fromMain[i] ?? -1); M.num(nav.toMain[i] ?? -1); M.num(nav.comp[i] ?? -1); }
  for (const id of nav.mainList) M.num(id);
  return { nodes: n, links, nComp: nav.nComp, mainList: nav.mainList.length, nodeHash: H.done(), linkHash: L.done(), cellHash: C.done(), compHash: M.done() };
}

const pick = (nav, rnd) => nav.mainList[(rnd() * nav.mainList.length) | 0];
const at = (nav, id) => { const q = view(nav).node(id); return [q.x, q.h, q.z]; };

function pathRecord(nav, H, p) {
  if (!p) { H.num(-1); return 0; }
  H.num(p.length); H.num(p.goal.id);
  for (const w of p) { H.num(w.x); H.num(w.z); H.num(w.h); H.num(w.jump ? 1 : 0); }
  // the raw A* node chain and its cost
  H.num(nav.g[p.goal.id]);
  let c = p.goal.id, steps = 0;
  for (; c !== -1 && steps < 1e6; c = nav.from[c], steps++) H.num(c);
  return 1;
}

// Seeded findPath queries: main-area pairs, short hops, and arbitrary points in the bounds (some miss).
export function queryDigest(nav, bounds, seed, count = QUERIES) {
  const rnd = makeRng(seed), H = new Hasher(), B = bounds;
  let found = 0;
  for (let i = 0; i < count; i++) {
    let a, b;
    const kind = i % 5;
    if (kind < 3) { a = at(nav, pick(nav, rnd)); b = at(nav, pick(nav, rnd)); }
    else if (kind === 3) { a = at(nav, pick(nav, rnd)); b = [a[0] + (rnd() - 0.5) * 30, a[1], a[2] + (rnd() - 0.5) * 30]; }
    else {
      a = [B.minX + rnd() * (B.maxX - B.minX), rnd() * 6, B.minZ + rnd() * (B.maxZ - B.minZ)];
      b = [B.minX + rnd() * (B.maxX - B.minX), rnd() * 6, B.minZ + rnd() * (B.maxZ - B.minZ)];
    }
    a[0] += (rnd() - 0.5) * 0.4; a[2] += (rnd() - 0.5) * 0.4;
    const p = nav.findPath(a[0], a[1], a[2], b[0], b[1], b[2]);
    found += pathRecord(nav, H, p);
  }
  return { queries: count, found, pathHash: H.done() };
}

// The other public queries: nodeAt / randomNear / randomSpot / levelsAt / findCover / findPeek.
export function apiDigest(nav, seed) {
  const rnd = makeRng(seed), H = new Hasher(), idOf = (n) => (n ? n.id : -1), out = {};
  const random = Math.random;
  Math.random = makeRng(seed + 7); // randomNear draws from Math.random
  try { apiQueries(nav, rnd, H, idOf, out); } finally { Math.random = random; }
  return H.done();
}

function apiQueries(nav, rnd, H, idOf, out) {
  for (let i = 0; i < COVERS; i++) {
    const a = at(nav, pick(nav, rnd)), t = at(nav, pick(nav, rnd));
    H.num(idOf(nav.nodeAt(a[0] + rnd() * 2 - 1, a[1] + 0.3, a[2] + rnd() * 2 - 1)));
    H.num(idOf(nav.randomNear(a[0], a[1], a[2], 2, 9, 12)));
    H.num(idOf(nav.randomSpot(rnd)));
    nav.findCover(a[0], a[1], a[2], t[0], t[1] + 1.5, t[2], 12, 1.6, 1.0, out, 24, rnd);
    H.num(idOf(out.node)); H.num(out.low ? 1 : 0); H.num(out.partial ? 1 : 0);
    H.num(idOf(nav.findPeek(a[0], a[1], a[2], t[0], t[1] + 1.2, t[2], 4, 1.6, 16, rnd)));
  }
  for (let i = 0; i < LEVELS; i++) {
    const a = at(nav, pick(nav, rnd));
    for (const n of nav.levelsAt(a[0], a[2])) H.num(n.id);
    H.num(-2);
  }
}

// Small solids broken one by one: the patched grid, queries on it, routeCritical, and restore().
export function patchDigest(nav, physics, bounds, seed) {
  const rnd = makeRng(seed), solids = physics.solids;
  const small = solids.filter((c) => c.maxX - c.minX < 2.5 && c.maxZ - c.minZ < 2.5 && c.maxY - c.minY < 1.6 && c.maxY - c.minY > 0.3);
  if (!small.length) return { none: true };
  const picks = [];
  for (let i = 0; i < PATCHES; i++) picks.push(small[(rnd() * small.length) | 0]);
  const patcher = new NavPatcher(nav), before = graphDigest(nav);
  const critical = picks.map((c) => routeCritical(nav, patcher, solids, [c], 4000));
  const afterRoute = graphDigest(nav);
  const keep = solids.slice();
  for (const c of picks) { const k = solids.indexOf(c); if (k >= 0) solids.splice(k, 1); }
  for (const c of picks) patcher.patch(c, MARGIN);
  const patched = graphDigest(nav), q = queryDigest(nav, bounds, seed + 1, PATCH_QUERIES);
  solids.length = 0; for (const c of keep) solids.push(c);
  patcher.restore();
  const restored = graphDigest(nav);
  return { critical, routeRestores: same(before, afterRoute), patched, patchedQueries: q, restores: same(before, restored) };
}

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

export function mapDigest(H, key) {
  const { map, physics, nav } = H.build(key);
  const seed = 1000 + H.MAP_ORDER.indexOf(key);
  return {
    graph: graphDigest(nav),
    queries: queryDigest(nav, map.bounds, seed),
    api: apiDigest(nav, seed + 50),
    patch: patchDigest(nav, physics, map.bounds, seed + 100),
  };
}
