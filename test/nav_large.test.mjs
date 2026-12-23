// Nav grid on the large maps: the tiled collider index matches the brute-force physics test, and the
// maxH / weight options behave.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadMaps } from './helpers/map_harness.mjs';
import { Nav, NAV_DIMS } from '../src/nav.js';
import { makeRng } from '../src/textures.js';

// A reference copy of the pre-early-out findPath: the A* loop, heap and string pulling are byte-for-byte
// what Nav.findPath ran before the connected-component early-out, so a reachable route must be identical.
const Heap = class {
  constructor() { this.a = []; this.size = 0; }
  push(n, f) {
    const a = this.a;
    let i = this.size++;
    const entry = a[i] || (a[i] = {});
    entry.n = n; entry.f = f;
    while (i > 0) { const p = (i - 1) >> 1; if (a[p].f <= a[i].f) break; const t = a[p]; a[p] = a[i]; a[i] = t; i = p; }
  }
  pop() {
    const a = this.a;
    const top = a[0], last = a[--this.size];
    a[this.size] = top;
    if (this.size) {
      a[0] = last;
      let i = 0;
      for (;;) {
        const l = i * 2 + 1, r = l + 1;
        let m = i;
        if (l < this.size && a[l].f < a[m].f) m = l;
        if (r < this.size && a[r].f < a[m].f) m = r;
        if (m === i) break;
        const t = a[m]; a[m] = a[i]; a[i] = t; i = m;
      }
    }
    return top;
  }
};
const refHeap = new Heap();
// the flat graph (src/nav_store.js) copied back into the old node objects, so the reference runs on them
const objectGraphs = new WeakMap();
function objectGraph(nav) {
  let N = objectGraphs.get(nav);
  if (N) return N;
  N = [];
  for (let id = 0; id < nav.count; id++) {
    const n = { id, x: nav.x(id), z: nav.z(id), h: nav.nodeH[id], links: [], costs: [] };
    for (let k = nav.linkLo[id]; k < nav.linkHi[id]; k++) { n.links.push(nav.linkTo[k]); n.costs.push(nav.linkCost(id, k)); }
    N.push(n);
  }
  objectGraphs.set(nav, N);
  return N;
}
const refRaw = [];
function findPathRef(nav, ax, ay, az, bx, by, bz, maxExpand) {
  const s = nav.nodeAt(ax, ay, az), e = nav.nodeAt(bx, by, bz);
  if (!s || !e) return null;
  const N = objectGraph(nav), g = nav.g, from = nav.from, stamp = nav.stamp, closed = nav.closed;
  const tick = ++nav.tick;
  const heap = refHeap;
  heap.size = 0;
  g[s.id] = 0; from[s.id] = -1; stamp[s.id] = tick;
  heap.push(s.id, 0);
  let found = false, expanded = 0;
  while (heap.size) {
    const cur = heap.pop().n;
    if (closed[cur] === tick) continue;
    closed[cur] = tick;
    if (++expanded > maxExpand) break;
    if (cur === e.id) { found = true; break; }
    const n = N[cur];
    for (let i = 0; i < n.links.length; i++) {
      const m = n.links[i];
      if (closed[m] === tick) continue;
      const ng = g[cur] + n.costs[i];
      if (stamp[m] !== tick || ng < g[m]) {
        g[m] = ng; from[m] = cur; stamp[m] = tick;
        const q = N[m];
        const hx = q.x - e.x, hz = q.z - e.z, hh = q.h - e.h;
        heap.push(m, ng + nav.weight * Math.sqrt(hx * hx + hz * hz + hh * hh));
      }
    }
  }
  if (!found) return null;
  const raw = refRaw;
  raw.length = 0;
  for (let c = e.id; c !== -1; c = from[c]) raw.push(N[c]);
  raw.reverse();
  const path = [], pool = path;
  let i = 0, count = 0, jump = false;
  while (true) {
    const n = raw[i], wp = pool[count] || (pool[count] = {});
    wp.x = n.x; wp.z = n.z; wp.h = n.h; wp.jump = jump;
    path[count++] = wp;
    if (i === raw.length - 1) break;
    let j = Math.min(raw.length - 1, i + 14);
    for (; j > i + 1; j--) { if (nav._clear(raw[i].id, raw[j].id)) break; }
    jump = j === i + 1 && raw[j].h - n.h > NAV_DIMS.WALK;
    i = j;
  }
  path.length = count;
  path.goal = e;
  return path;
}
const pathEq = (p, q) => {
  if (p === q) return true;
  if (!p || !q || p.length !== q.length || p.goal.id !== q.goal.id) return false;
  for (let i = 0; i < p.length; i++) if (p[i].x !== q[i].x || p[i].z !== q[i].z || p[i].h !== q[i].h || p[i].jump !== q[i].jump) return false;
  return true;
};

const H = await loadMaps();
const LARGE = H.MAP_ORDER.filter((k) => H.MAPS[k].large);
const built = new Map();
const get = (key) => { if (!built.has(key)) built.set(key, H.build(key)); return built.get(key); };

test('tiled _free agrees with Physics.boxFree on random boxes', () => {
  for (const key of LARGE) {
    const { physics, nav, map } = get(key), B = map.bounds, rnd = makeRng(7);
    nav._index();
    // hillside maps: the first 10 m are almost all solid ground, so sample their whole height range
    const top = map.nav.maxH > 30 ? map.nav.maxH + 2 : 10;
    let blocked = 0;
    for (let i = 0; i < 4000; i++) {
      const x = B.minX + rnd() * (B.maxX - B.minX), z = B.minZ + rnd() * (B.maxZ - B.minZ);
      const y = rnd() * top - 0.5, r = 0.1 + rnd() * 0.6, h = 0.2 + rnd() * 2;
      const a = nav._free(x, y, z, r, h), b = physics.boxFree(x, y, z, r, h);
      assert.equal(a, b, `${key} (${x.toFixed(2)}, ${y.toFixed(2)}, ${z.toFixed(2)}) r ${r.toFixed(2)} h ${h.toFixed(2)}`);
      if (!b) blocked++;
    }
    nav._tiles = null;
    assert.ok(blocked > 100 && blocked < 3900, `${key}: sample hits both free and blocked space (${blocked})`);
  }
});

test('maxH option: high platforms only carry nodes when it is raised', () => {
  const { physics, map, nav } = get('oceanpark');
  const low = new Nav(physics, map.bounds, 0.5, {});
  const hi = (n) => n.nodeH.subarray(0, n.count).reduce((m, q) => Math.max(m, q), 0);
  assert.ok(hi(low) < 5.2, `default cap ${hi(low)}`);
  assert.ok(hi(nav) > 8, `raised cap reaches the headland platforms (${hi(nav)})`);
});

test('weighted A* finds paths no more than 5% longer with fewer expansions', () => {
  const { physics, map } = get('town');
  const exact = new Nav(physics, map.bounds, 0.5, { maxH: map.nav.maxH });
  const fast = new Nav(physics, map.bounds, 0.5, map.nav);
  const rnd = makeRng(3), len = (p) => p.reduce((s, q, i) => (i ? s + Math.hypot(q.x - p[i - 1].x, q.z - p[i - 1].z) : 0), 0);
  let n = 0, worst = 1;
  for (let i = 0; i < 25; i++) {
    const a = exact.node(exact.mainList[(rnd() * exact.mainList.length) | 0]), b = exact.node(exact.mainList[(rnd() * exact.mainList.length) | 0]);
    const p0 = exact.findPath(a.x, a.h, a.z, b.x, b.h, b.z, 1e6), p1 = fast.findPath(a.x, a.h, a.z, b.x, b.h, b.z, 1e6);
    assert.ok(p0 && p1, 'both find a path');
    const l0 = len(p0), l1 = len(p1);
    if (l0 > 5) { worst = Math.max(worst, l1 / l0); n++; }
  }
  assert.ok(n > 10);
  assert.ok(worst < 1.05, `worst ratio ${worst.toFixed(3)}`);
});

test('oceanpark raises the A* expansion cap so dense-grid routes resolve (botstuck)', () => {
  const { map, nav } = get('oceanpark');
  // The terraced grid is ~95k nodes; the default 12k-expansion cap drops ~a quarter of long routes and
  // leaves a forward-respawned bot standing still. The map asks for a larger cap, which Nav honours.
  assert.ok(map.nav.expand > 12000, `oceanpark nav config raises the expand cap (${map.nav.expand})`);
  assert.equal(nav.expand, map.nav.expand, 'Nav reads the map cap');
  // Find a deterministic main-area pair whose route needs more than the old 12k cap but resolves under
  // the map's cap: the default findPath (this.expand) must find it where the old cap does not.
  const rnd = makeRng(11);
  let found = null;
  for (let i = 0; i < 600 && !found; i++) {
    const a = nav.node(nav.mainList[(rnd() * nav.mainList.length) | 0]);
    const b = nav.node(nav.mainList[(rnd() * nav.mainList.length) | 0]);
    const d = Math.hypot(a.x - b.x, a.z - b.z);
    if (d < 20 || d > 140) { i--; continue; }
    const p = nav.findPath(a.x, a.h, a.z, b.x, b.h, b.z);
    const small = nav.findPath(a.x, a.h, a.z, b.x, b.h, b.z, 12000);
    if (p && !small) found = { a, b, len: p.length };
  }
  assert.ok(found, 'some main-area route needs more than the old 12k cap');
  assert.ok(nav.findPath(found.a.x, found.a.h, found.a.z, found.b.x, found.b.h, found.b.z),
    'the map cap resolves the route');
});

test('every reachable path stays bit-identical to the old algorithm (oceanpark + pier)', () => {
  for (const key of ['oceanpark', 'pier']) {
    const { nav } = get(key);
    const rnd = makeRng(key === 'oceanpark' ? 5 : 6);
    let paths = 0, nulls = 0;
    for (let i = 0; i < 300; i++) {
      const a = nav.node(nav.mainList[(rnd() * nav.mainList.length) | 0]);
      const b = nav.node(nav.mainList[(rnd() * nav.mainList.length) | 0]);
      const p = nav.findPath(a.x, a.h, a.z, b.x, b.h, b.z, 1e6);
      const q = findPathRef(nav, a.x, a.h, a.z, b.x, b.h, b.z, 1e6);
      assert.equal(!!p, !!q, `${key} pair ${i}: reachability agrees`);
      if (p) { paths++; assert.ok(pathEq(p, q), `${key} pair ${i}: waypoints bit-identical`); }
      else nulls++;
    }
    // mainList is the strongly-connected main area: every such pair resolves, so no nulls here.
    assert.equal(nulls, 0, `${key}: every main-area pair resolves`);
    assert.equal(paths, 300, `${key}: 300 paths compared`);
  }
});

test('a detached-component target answers null with 0 expansions (oceanpark)', () => {
  const { nav } = get('oceanpark');
  const start = nav.node(nav.mainList[0]);
  const startComp = nav.comp[start.id];
  let end = null;
  for (let id = 0; id < nav.count && !end; id++) if (nav.comp[id] !== startComp) end = nav.node(id);
  assert.ok(end, 'oceanpark has a detached component');
  assert.notEqual(nav.comp[end.id], startComp);
  const tick = nav.tick;
  const t0 = performance.now();
  const p = nav.findPath(start.x, start.h, start.z, end.x, end.h, end.z);
  const ms = performance.now() - t0;
  assert.equal(p, null, 'no route into the detached component');
  assert.equal(nav.tick, tick, 'early-out answered before the A* loop ran (0 expansions)');
  assert.ok(ms < 1, `answered in O(1) (${ms.toFixed(3)} ms)`);
});

test('NavPatcher gates the early-out: off while patched, back on after restore', async () => {
  const { Physics } = await import('../src/physics.js');
  const { NavPatcher } = await import('../src/destruct_nav.js');
  const box = (minX, minY, minZ, maxX, maxY, maxZ) => ({ minX, minY, minZ, maxX, maxY, maxZ, surface: 'concrete' });
  // a crate on open ground (patched out below) and an 8 m pillar whose top is a fully detached node
  // (> DROP above the floor, so no jump or drop link either way).
  const phys = new Physics([box(-0.5, 0, -0.5, 0.5, 1.1, 0.5), box(6, 0, 6, 7, 8, 7)]);
  const nav = new Nav(phys, { minX: -10, maxX: 10, minZ: -10, maxZ: 10 }, 0.5, { maxH: 10 });
  const start = nav.nodeAt(-2, 0, 0), end = nav.nodeAt(6.5, 8, 6.5);
  assert.ok(start && end, 'both endpoints exist');
  assert.notEqual(nav.comp[start.id], nav.comp[end.id], 'pillar top is detached');

  assert.equal(nav.patched, false);
  let tick = nav.tick;
  assert.equal(nav.findPath(start.x, start.h, start.z, end.x, end.h, end.z), null);
  assert.equal(nav.tick, tick, '0 expansions before any patch');

  const patcher = new NavPatcher(nav);
  const crate = phys.solids[0];
  phys.solids.splice(0, 1);
  patcher.patch(crate, 1);
  assert.equal(nav.patched, true, 'a local relink disables the early-out');
  tick = nav.tick;
  assert.equal(nav.findPath(start.x, start.h, start.z, end.x, end.h, end.z), null);
  assert.ok(nav.tick > tick, 'full A* ran (no early-out) while patched');

  patcher.restore();
  assert.equal(nav.patched, false, 'restore re-enables the early-out');
  tick = nav.tick;
  assert.equal(nav.findPath(start.x, start.h, start.z, end.x, end.h, end.z), null);
  assert.equal(nav.tick, tick, '0 expansions again after restore');
});
