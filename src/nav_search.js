// The A* search of the navigation grid (src/nav.js), written so it can stop and go on later.
//
// One search costs about 0.2-0.4 us per closed node: a route across the largest map closes 50,000 nodes,
// 10 to 25 ms in a single frame. The same loop serves two callers:
//   Nav.findPath         runs it to the end on the grid's own scratch arrays (spawn checks, tools, tests)
//   Nav.findPathSliced   expands at most PATH_SLICE nodes a frame on a second set of scratch arrays and
//                        answers PATH_PENDING until the route is known (the bots, src/bot_move.js)
// Both give the route the old single loop gave, waypoint for waypoint: same order of expansion, same
// costs, same string pulling. A sliced search only delivers it some frames later.
//
// The open list is a binary heap in two typed arrays. Its comparisons and moves are those of the heap of
// {n, f} objects it replaced (test/nav_large.test.mjs keeps that one as the reference), so ties break the
// same way.
import { PLAYER } from './config.js';
import { LINK_DROP } from './nav_store.js';

const WALK = PLAYER.stepHeight;
export const PATH_PENDING = Object.freeze({ pending: true }); // findPathSliced: not known yet, ask again next frame
// Nodes the sliced searches expand per frame, all bots together: the default expansion cap (Nav's
// DEFAULT_EXPAND), about 3.5 ms. So a search on a map with the default cap still ends in the call that
// started it, when it is the frame's first; only a map that raises the cap (oceanpark) has longer ones.
export const PATH_SLICE = 12000;
export const PATH_STALE = 3;     // frames an unfinished search waits for its owner before another bot may take over
const FOUND = 1, FAILED = 0, PAUSED = -1;
const NO_LIMIT = 0x7fffffff;

export class NavHeap {
  constructor(cap = 1024) { this.n = new Int32Array(cap); this.f = new Float64Array(cap); this.size = 0; }

  push(n, f) {
    if (this.size === this.n.length) this._grow();
    const N = this.n, F = this.f;
    let i = this.size++;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (F[p] <= f) break;
      N[i] = N[p]; F[i] = F[p]; i = p;
    }
    N[i] = n; F[i] = f;
  }

  // the node with the lowest f (the caller has checked size > 0)
  pop() {
    const N = this.n, F = this.f, top = N[0], size = --this.size;
    if (size) {
      const n = N[size], f = F[size];
      let i = 0;
      for (;;) {
        const l = i * 2 + 1, r = l + 1;
        let m = i, mf = f;
        if (l < size && F[l] < mf) { m = l; mf = F[l]; }
        if (r < size && F[r] < mf) m = r;
        if (m === i) break;
        N[i] = N[m]; F[i] = F[m]; i = m;
      }
      N[i] = n; F[i] = f;
    }
    return top;
  }

  _grow() {
    const n = new Int32Array(this.n.length * 2), f = new Float64Array(n.length);
    n.set(this.n); f.set(this.f);
    this.n = n; this.f = f;
  }
}

// start a search from node s to node e on scratch S ({ g, from, stamp, closed, tick, heap })
export function beginSearch(S, s, e, maxExpand) {
  const tick = ++S.tick;
  const heap = S.heap || (S.heap = new NavHeap());
  heap.size = 0;
  S.g[s] = 0; S.from[s] = -1; S.stamp[s] = tick;
  heap.push(s, 0);
  S.goal = e; S.expanded = 0; S.maxExpand = maxExpand; S.used = 0;
}

// go on with the search of S for at most `budget` more expanded nodes: FOUND, FAILED (no route, or the
// expansion cap ran out: the AI just tries another goal) or PAUSED. S.used = the nodes this call expanded.
export function advanceSearch(nav, S, budget = NO_LIMIT) {
  const g = S.g, from = S.from, stamp = S.stamp, closed = S.closed, heap = S.heap;
  const tick = S.tick, e = S.goal, maxExpand = S.maxExpand;
  const IX = nav.nodeIx, IZ = nav.nodeIz, NH = nav.nodeH, lo = nav.linkLo, hi = nav.linkHi;
  const to = nav.linkTo, fl = nav.linkFlags, cb = nav.costBase, w = nav.weight, costMul = nav.nodeCostMul;
  const x0 = nav.minX, z0 = nav.minZ, cell = nav.cell;
  const ex = nav.x(e), ez = nav.z(e), eh = NH[e];
  const start = S.expanded, stop = budget >= NO_LIMIT ? NO_LIMIT : start + budget;
  let expanded = start, result = FAILED;
  while (heap.size) {
    if (expanded >= stop && expanded < maxExpand) { result = PAUSED; break; } // (cap used up: the next node ends it)
    const cur = heap.pop();
    if (closed[cur] === tick) continue;
    closed[cur] = tick;
    if (++expanded > maxExpand) break; // bounded cost per search
    if (cur === e) { result = FOUND; break; }
    const gc = g[cur], ch = NH[cur];
    for (let k = lo[cur], kEnd = hi[cur]; k < kEnd; k++) {
      const m = to[k];
      if (closed[m] === tick) continue;
      const f = fl[k];
      // the link cost exactly as the object graph stored it (NavStore.linkCost), weighted for wading nodes
      const baseCost = f & LINK_DROP ? cb[f] + Math.abs(NH[m] - ch) * 0.3 : cb[f];
      // (a node added by NavPatcher after the water was marked has no entry: dry. Without the guard its cost
      // was NaN, the heap lost its order and half the routes of a map with rubble ran out of expansions)
      const ng = gc + (costMul ? baseCost * (costMul[m] || 1) : baseCost);
      if (stamp[m] !== tick || ng < g[m]) {
        g[m] = ng; from[m] = cur; stamp[m] = tick;
        // node position as NavStore.x / z (Math.hypot boxes its result on V8)
        const hx = x0 + (IX[m] + 0.5) * cell - ex, hz = z0 + (IZ[m] + 0.5) * cell - ez, hh = NH[m] - eh;
        heap.push(m, ng + w * Math.sqrt(hx * hx + hz * hz + hh * hh));
      }
    }
  }
  S.expanded = expanded;
  S.used = expanded - start;
  return result;
}

// the waypoints of a found search: walk back from the goal, then string pulling (skip nodes when the
// straight line stays on walkable ground). Writes into reuse.path / reuse.pool when given.
export function pullPath(nav, S, reuse) {
  const NH = nav.nodeH, from = S.from, e = S.goal;
  const raw = nav.raw || (nav.raw = []);
  raw.length = 0;
  for (let c = e; c !== -1; c = from[c]) raw.push(c);
  raw.reverse();
  const path = reuse?.path || [], pool = reuse?.pool || path;
  let i = 0, count = 0, jump = false;
  while (true) {
    const n = raw[i], wp = pool[count] || (pool[count] = {});
    wp.x = nav.x(n); wp.z = nav.z(n); wp.h = NH[n]; wp.jump = jump;
    path[count++] = wp;
    if (i === raw.length - 1) break;
    let j = Math.min(raw.length - 1, i + 14);
    for (; j > i + 1; j--) { if (nav._clear(raw[i], raw[j])) break; }
    // _clear already walked every intermediate height on a skipped segment.
    // Only an original graph edge can still require a jump.
    jump = j === i + 1 && NH[raw[j]] - NH[n] > WALK;
    i = j;
  }
  path.length = count;
  path.goal = nav.node(e);
  return path;
}

export function searchToEnd(nav, S, s, e, maxExpand, reuse) {
  beginSearch(S, s, e, maxExpand);
  return advanceSearch(nav, S) === FOUND ? pullPath(nav, S, reuse) : null;
}

// ---- the sliced search: one at a time per grid, on its own scratch arrays ----

const newJob = () => ({
  active: false, owner: null, frame: NaN, left: 0, touched: 0, restarts: 0,
  bx: 0, by: 0, bz: 0, count: 0, linkTop: 0, patched: false,
  S: { g: null, from: null, stamp: null, closed: null, tick: 0, heap: null, goal: -1, expanded: 0, maxExpand: 0, used: 0 },
});

function scratchFor(nav, S) {
  const n = nav.g.length;
  if (S.g && S.g.length === n) return;
  S.g = new Float32Array(n); S.from = new Int32Array(n); S.stamp = new Int32Array(n); S.closed = new Int32Array(n);
  S.tick = 0;
}

// the grid changed under an unfinished search (a prop broke, src/destruct_nav.js appends nodes and links)
const sameGrid = (nav, J) => J.count === nav.count && J.linkTop === nav.linkTop && J.patched === nav.patched;

// is another owner's sliced search under way? (the caller waits a frame instead of spending its turn)
export function pathBusy(nav, owner, frame) {
  const J = nav._job;
  if (!J || !J.active || J.owner === owner) return false;
  if (!(frame - J.touched <= PATH_STALE) || frame < J.touched) { J.active = false; return false; } // its owner is gone
  return true;
}

// Nav.findPathSliced (see the head of this file). owner: the caller's reuse buffer, one per bot.
export function findPathSliced(nav, ax, ay, az, bx, by, bz, maxExpand, owner, frame) {
  const J = nav._job || (nav._job = newJob()), S = J.S;
  if (J.frame !== frame) { J.frame = frame; J.left = PATH_SLICE; }
  if (pathBusy(nav, owner, frame)) return PATH_PENDING;
  const going = J.active && J.owner === owner && J.bx === bx && J.by === by && J.bz === bz && sameGrid(nav, J);
  if (!going) {
    // An owner that changes its goal before the search ends starts again. A bot chasing a moving target
    // asks about three times a second, so at a low frame rate the longest searches would never end:
    // every such restart adds one more slice to the owner's frames until a search of its ends.
    J.restarts = J.active && J.owner === owner ? J.restarts + 1 : 0;
    J.active = false;
    const s = nav.nodeIdAt(ax, ay, az), e = nav.nodeIdAt(bx, by, bz);
    if (s < 0 || e < 0 || nav.noRoute(s, e)) return null;
    scratchFor(nav, S);
    beginSearch(S, s, e, maxExpand);
    J.active = true; J.owner = owner; J.bx = bx; J.by = by; J.bz = bz;
    J.count = nav.count; J.linkTop = nav.linkTop; J.patched = nav.patched;
  }
  J.touched = frame;
  const budget = J.left + J.restarts * PATH_SLICE;
  if (budget <= 0) return PATH_PENDING;
  const result = advanceSearch(nav, S, budget);
  J.left -= S.used;
  if (result === PAUSED) return PATH_PENDING;
  J.active = false; J.restarts = 0;
  return result === FOUND ? pullPath(nav, S, owner) : null;
}

// Is there a way from node s to node e at all? A plain flood from s, no costs: about a tenth of an A*
// search. Only the same answer as the bounded search when its cap cannot run out (Nav.canRoute checks).
export function floodReaches(nav, S, s, e) {
  if (s === e) return true;
  const closed = S.closed, lo = nav.linkLo, hi = nav.linkHi, to = nav.linkTo;
  const tick = ++S.tick;
  const stack = nav._flood && nav._flood.length >= closed.length ? nav._flood : (nav._flood = new Int32Array(closed.length));
  let top = 0;
  stack[top++] = s; closed[s] = tick;
  while (top) {
    const c = stack[--top];
    for (let k = lo[c], kEnd = hi[c]; k < kEnd; k++) {
      const m = to[k];
      if (closed[m] === tick) continue;
      if (m === e) return true;
      closed[m] = tick; stack[top++] = m;
    }
  }
  return false;
}
