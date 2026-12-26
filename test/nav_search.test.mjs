// The navigation search in slices (src/nav_search.js): the typed heap orders like the object heap it
// replaced, a search spread over frames gives findPath's route, one search runs at a time, and the
// no-search answers (noRoute, canRoute) agree with the full search.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadMaps } from './helpers/map_harness.mjs';
import { Nav } from '../src/nav.js';
import { Physics } from '../src/physics.js';
import { NavHeap, PATH_PENDING, PATH_SLICE, PATH_STALE } from '../src/nav_search.js';
import { makeRng } from '../src/textures.js';

// the heap of {n, f} objects Nav.findPath used before (the same copy as test/nav_large.test.mjs)
class RefHeap {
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
}

const pathEq = (p, q) => {
  if (!p || !q) return p === q;
  if (p.length !== q.length || p.goal.id !== q.goal.id) return false;
  for (let i = 0; i < p.length; i++) if (p[i].x !== q[i].x || p[i].z !== q[i].z || p[i].h !== q[i].h || p[i].jump !== q[i].jump) return false;
  return true;
};
const copy = (p) => (p ? Object.assign(p.map((w) => ({ ...w })), { goal: p.goal }) : p);
const buffer = () => ({ nodes: [], path: [], pool: [] });
const at = (nav, id) => [nav.x(id), nav.nodeH[id], nav.z(id)];

const H = await loadMaps();
const built = new Map();
const get = (key) => { if (!built.has(key)) built.set(key, H.build(key)); return built.get(key); };

// the pair of a sample whose search closes the most nodes: several slices long on oceanpark
const longPairs = new WeakMap();
function longPair(nav) {
  if (longPairs.has(nav)) return longPairs.get(nav);
  const rnd = makeRng(2), pick = () => nav.mainList[Math.floor(rnd() * nav.mainList.length)];
  let best = null;
  for (let i = 0; i < 80; i++) {
    const a = at(nav, pick()), b = at(nav, pick());
    if (!nav.findPath(...a, ...b)) continue;
    let closed = 0;
    for (let k = 0; k < nav.count; k++) if (nav.closed[k] === nav.tick) closed++;
    if (!best || closed > best.closed) best = { a, b, closed };
  }
  assert.ok(best.closed > PATH_SLICE * 3, `a long search exists (${best.closed} nodes closed)`);
  longPairs.set(nav, best);
  return best;
}

// an open 30 x 30 m floor with one wall: every search is short
function smallNav() {
  const box = (minX, minY, minZ, maxX, maxY, maxZ) => ({ minX, minY, minZ, maxX, maxY, maxZ, surface: 'concrete' });
  return new Nav(new Physics([box(-1, 0, -10, 1, 3, 10)]), { minX: -15, maxX: 15, minZ: -15, maxZ: 15 }, 0.5, {});
}

test('the typed heap pops in the order of the object heap, ties included', () => {
  const rnd = makeRng(3), a = new NavHeap(4), b = new RefHeap();
  for (let round = 0; round < 40; round++) {
    for (let i = 0; i < 300; i++) {
      const n = Math.floor(rnd() * 1e6), f = Math.floor(rnd() * 40) / 4; // few distinct keys: many ties
      a.push(n, f); b.push(n, f);
    }
    for (let i = 0; i < 250; i++) assert.equal(a.pop(), b.pop().n);
    assert.equal(a.size, b.size);
  }
  while (a.size) assert.equal(a.pop(), b.pop().n);
});

test('a search spread over frames gives the route of findPath (oceanpark, long routes)', () => {
  const { nav } = get('oceanpark');
  const rnd = makeRng(21), pick = () => nav.mainList[Math.floor(rnd() * nav.mainList.length)];
  const owner = buffer();
  let frame = 100, longest = 0, sliced = 0;
  for (let i = 0; i < 60; i++) {
    const a = at(nav, pick()), b = at(nav, pick());
    const want = copy(nav.findPath(...a, ...b));
    let got, frames = 0;
    do {
      frame++; frames++;
      assert.equal(nav.pathBusy(owner, frame), false, 'never busy for its own search');
      got = nav.findPathSliced(...a, ...b, undefined, owner, frame);
      assert.ok(nav._job.S.used <= PATH_SLICE, `one slice: ${nav._job.S.used} nodes`);
      // a search of another kind in between (a spawn check) must not disturb the paused one
      if (got === PATH_PENDING) nav.findPath(...at(nav, pick()), ...at(nav, pick()));
    } while (got === PATH_PENDING && frames < 200);
    assert.ok(pathEq(got, want), `pair ${i}: waypoints bit-identical after ${frames} frames`);
    longest = Math.max(longest, frames);
    if (frames > 1) sliced++;
  }
  assert.ok(sliced > 5, `some routes needed more than one frame (${sliced})`);
  assert.ok(longest <= Math.ceil(nav.count * 1.5 / PATH_SLICE) + 1, `longest ${longest} frames`);
});

test('a search within one slice answers in the same call: default-cap maps are not delayed', () => {
  const { nav } = get('hkcentral');
  const rnd = makeRng(8), pick = () => nav.mainList[Math.floor(rnd() * nav.mainList.length)];
  const owner = buffer();
  let pending = 0, worst = 0;
  for (let i = 0; i < 200; i++) {
    const a = at(nav, pick()), b = at(nav, pick());
    const want = copy(nav.findPath(...a, ...b));
    let got = nav.findPathSliced(...a, ...b, undefined, owner, i), frames = 1;
    if (got === PATH_PENDING) pending++;
    while (got === PATH_PENDING && frames < 10) got = nav.findPathSliced(...a, ...b, undefined, owner, i + frames++ / 16);
    worst = Math.max(worst, frames);
    assert.ok(pathEq(got, want), `pair ${i} after ${frames} frames`);
  }
  assert.equal(pending, 0, `${pending} of 200 needed more than one frame, the worst ${worst}`);
});

test('one sliced search at a time: others wait, a vanished owner is dropped', () => {
  const { nav } = get('oceanpark');
  const A = buffer(), B = buffer();
  const { a, b } = longPair(nav);
  assert.equal(nav.findPathSliced(...a, ...b, undefined, A, 1), PATH_PENDING, 'a long search pauses');
  assert.equal(nav.pathBusy(B, 1), true);
  assert.equal(nav.pathBusy(A, 1), false);
  assert.equal(nav.findPathSliced(...b, ...a, undefined, B, 1), PATH_PENDING, 'B waits');
  assert.equal(nav._job.owner, A, 'and A keeps its search');
  // A goes on a frame later and B still waits
  const again = nav.findPathSliced(...a, ...b, undefined, A, 2);
  assert.equal(nav.pathBusy(B, 2), again === PATH_PENDING);
  // A stops asking: after PATH_STALE frames B may start
  let f = 2;
  while (nav.findPathSliced(...a, ...b, undefined, A, f) !== PATH_PENDING) f += 1; // a fresh long search of A
  assert.equal(nav.pathBusy(B, f + PATH_STALE), true, 'still inside the grace period');
  assert.equal(nav.pathBusy(B, f + PATH_STALE + 1), false, 'the owner is gone');
  const got = nav.findPathSliced(...b, ...a, undefined, B, f + PATH_STALE + 1);
  assert.equal(nav._job.owner, B);
  assert.ok(got === PATH_PENDING || Array.isArray(got));
});

test('a new goal or a changed grid starts the search again; repeated restarts get more budget', () => {
  const { nav } = get('oceanpark');
  const A = buffer();
  const { a, b } = longPair(nav), b2 = [b[0] + nav.cell, b[1], b[2]];
  const want = copy(nav.findPath(...a, ...b));
  assert.equal(nav.findPathSliced(...a, ...b, undefined, A, 1000), PATH_PENDING);
  const tick = nav._job.S.tick;
  assert.equal(nav.findPathSliced(...a, ...b, undefined, A, 1001), PATH_PENDING);
  assert.equal(nav._job.S.tick, tick, 'the same goal goes on');
  nav.findPathSliced(...a, ...b2, undefined, A, 1002);
  assert.equal(nav._job.S.tick, tick + 1, 'another goal starts again');
  assert.equal(nav._job.restarts, 1);
  nav.findPathSliced(...a, ...b, undefined, A, 1003);
  assert.equal(nav._job.restarts, 2);
  assert.ok(nav._job.S.used > PATH_SLICE, 'a restarted owner gets the extra slices');
  // the grid changes under the search (what NavPatcher does): the search starts again and still ends right
  const t2 = nav._job.S.tick;
  nav.linkTop += 1;
  let got = nav.findPathSliced(...a, ...b, undefined, A, 1004);
  assert.equal(nav._job.S.tick, t2 + 1, 'a changed grid starts again');
  nav.linkTop -= 1;
  let f = 1005;
  while ((got = nav.findPathSliced(...a, ...b, undefined, A, f++)) === PATH_PENDING && f < 1300);
  assert.ok(pathEq(got, want));
  assert.equal(nav._job.restarts, 0, 'a finished search clears the count');
  assert.equal(nav._job.active, false);
});

test('unknown points and impossible routes answer null at once', () => {
  const nav = smallNav(), A = buffer();
  assert.equal(nav.findPathSliced(0, 0, 0, 500, 0, 500, undefined, A, 1), null);
  assert.equal(nav._job.active, false);
  const p = nav.findPathSliced(-5, 0, 0, 5, 0, 0, undefined, A, 2);
  assert.ok(Array.isArray(p) && p.length >= 2, 'round the wall in one call');
  assert.equal(p, A.path, 'written into the owner\'s buffer');
});

test('noRoute never denies a route the search finds; canRoute answers as findPath does', () => {
  for (const key of ['oceanpark', 'hkcentral', 'school']) {
    const { nav } = get(key);
    const rnd = makeRng(17), n = nav.count, any = () => Math.floor(rnd() * n);
    let denied = 0, routes = 0;
    for (let i = 0; i < 500; i++) {
      const s = any(), e = i % 4 ? any() : nav.mainList[Math.floor(rnd() * nav.mainList.length)];
      const a = at(nav, s), b = at(nav, e);
      const quick = nav.findPath(...a, ...b), can = nav.canRoute(...a, ...b);
      const sure = nav.noRoute(nav.nodeIdAt(...a), nav.nodeIdAt(...b));
      nav.patched = true; // no early answers: the full bounded search
      const full = nav.findPath(...a, ...b), canFull = nav.canRoute(...a, ...b);
      nav.patched = false;
      assert.equal(!!quick, !!full, `${key} pair ${i}: findPath with and without the early answers`);
      assert.equal(can, !!full, `${key} pair ${i}: canRoute`);
      assert.equal(canFull, !!full, `${key} pair ${i}: canRoute on a patched grid`);
      if (sure) { denied++; assert.equal(full, null); }
      if (full) routes++;
    }
    assert.ok(routes > 100, `${key}: ${routes} routes`);
    assert.ok(denied > 0, `${key}: ${denied} pairs answered without a search`);
  }
});
