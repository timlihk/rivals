// Navigation grid for the AI: multi-level walkable nodes generated from the collision boxes, plus A*.
// The graph lives in typed arrays (src/nav_store.js); queries that hand a node to the AI return node(id) views.
import { PLAYER } from './config.js';
import { RAY } from './physics.js';
import { NavStore, LINK_UP, LINK_DROP, LINK_DIAG } from './nav_store.js';
import { wadeQuery, wadePathCostMul } from './wade.js';
import { NAV_STEP, addBridges, onStepMiddle, stepBelow, walkRise } from './nav_steps.js';

const _wadeOut = { depth: 0, kind: 'none', surfaceY: 0, mul: 1 };

class Heap {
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

// WALK is the body's own step height (PLAYER.stepHeight): a rise the navigation calls walkable is one
// the legs can step. Anything higher up to JUMP is a jump link, and moveBot (src/bot_move.js follow)
// jumps every waypoint flagged that way, so a 0.36-1.05 m riser is never a walk it cannot walk.
const WALK = PLAYER.stepHeight, JUMP = 1.05, DROP = 6;
const R = 0.36, H = 1.8;
const MAX_H = 5.2;  // m, default height cap for walkable surfaces
const TILE = 4;     // m, bucket size of the collider index used while building the grid
export const NAV_DIMS = { WALK, JUMP, DROP, R, H }; // for src/destruct_nav.js (patches the grid where a prop broke)
export const DEFAULT_EXPAND = 12000; // A* node-expansion cap (maps raise it via nav.expand, see oceanpark_config.js)

export class Nav extends NavStore {
  // o.maxH: highest surface (m) that can carry nodes (tall maps with towers and terraces raise it).
  // o.weight: A* heuristic weight; > 1 trades a little path length for far fewer expansions on big grids.
  constructor(physics, bounds, cell = 0.5, o = {}) {
    super();
    this.physics = physics;
    this.cell = cell;
    this.maxH = o.maxH || MAX_H;
    this.weight = o.weight || 1;
    this.expand = o.expand || DEFAULT_EXPAND; // A* node-expansion cap (a dense large map may need more)
    this.minX = bounds.minX; this.minZ = bounds.minZ;
    this.nx = Math.ceil((bounds.maxX - bounds.minX) / cell);
    this.nz = Math.ceil((bounds.maxZ - bounds.minZ) / cell);
    this._initStore(cell, this.nx * this.nz, this.nx * this.nz + 1024, 0);
    this._build();
    const n = this.count;
    this.g = new Float32Array(n);
    this.from = new Int32Array(n);
    this.stamp = new Int32Array(n);
    this.closed = new Int32Array(n);
    this.tick = 0;
    this.patched = false; // set by NavPatcher (src/destruct_nav.js) once the grid is locally relinked
    this.nodeCostMul = null; // optional Float32Array set by markWater() for maps with walkable ankle/knee water
    this.main = this._mainComponent();
    this.mainList = [];
    for (let i = 0; i < n; i++) if (this.main[i]) this.mainList.push(i);
  }

  // Mark walkable nodes lying in ankle/knee water with a mild A* cost penalty so bots prefer dry paths.
  markWater(water, mapKey = '', grid = null) {
    this.nodeCostMul = null;
    if (!water || !(water.highest > -Infinity)) return 0;
    const n = this.count, NH = this.nodeH;
    let wet = 0, mul = null;
    for (let i = 0; i < n; i++) {
      const y = NH[i];
      if (y > water.highest + 0.25) continue;
      const w = wadeQuery(water, mapKey, grid, this.x(i), y, this.z(i), _wadeOut);
      if (w.kind === 'ankle' || w.kind === 'knee') {
        if (!mul) { mul = new Float32Array(n); mul.fill(1); }
        mul[i] = wadePathCostMul(w.kind);
        wet++;
      }
    }
    this.nodeCostMul = mul;
    return wet;
  }

  // Nodes that can both reach and be reached from the largest open ground area (1 = yes). Spots the AI
  // picks at random come from here, so A* is never asked for an unreachable goal.
  _mainComponent() {
    const n = this.count, fwd = new Uint8Array(n), back = new Uint8Array(n);
    if (!n) { this.comp = new Int32Array(0); return fwd; }
    const NH = this.nodeH, lo = this.linkLo, hi = this.linkHi, to = this.linkTo;
    let seed = 0, bs = -1;
    // seed: open ground near the middle (stacked pallets or drop links must not make a ledge win)
    for (let i = 0; i < n; i++) { const s = Math.min(8, hi[i] - lo[i]) * 4 - Math.hypot(this.x(i), this.z(i)) * 0.05 - NH[i] * 4; if (s > bs) { bs = s; seed = i; } }
    // reverse links as a second CSR (revLo[m] .. revLo[m + 1] - 1 in rev: the nodes linking to m)
    const revLo = new Int32Array(n + 1);
    for (let i = 0; i < n; i++) for (let k = lo[i]; k < hi[i]; k++) revLo[to[k] + 1]++;
    for (let i = 0; i < n; i++) revLo[i + 1] += revLo[i];
    const rev = new Int32Array(revLo[n]), fill = revLo.slice(0, n);
    for (let i = 0; i < n; i++) for (let k = lo[i]; k < hi[i]; k++) rev[fill[to[k]]++] = i;
    const st = new Int32Array(n);
    const flood = (mark, L, a, b) => {
      let top = 0;
      st[top++] = seed; mark[seed] = 1;
      while (top) {
        const c = st[--top];
        for (let k = a[c], e = b(c); k < e; k++) { const m = L[k]; if (!mark[m]) { mark[m] = 1; st[top++] = m; } }
      }
    };
    flood(fwd, to, lo, (c) => hi[c]);
    flood(back, rev, revLo, (c) => revLo[c + 1]);
    // Keep the two directions for rejecting impossible respawn routes. A
    // ledge may be reachable in just one direction. Do not infer that any
    // route succeeds, since the bounded search may still run out of work.
    this.fromMain = fwd;
    this.toMain = back;
    const main = new Uint8Array(n);
    for (let i = 0; i < n; i++) main[i] = fwd[i] & back[i];
    // Same-current-graph partition so a call that relinks nodes (see the directed-reachability test) also
    // refreshes the component ids, keeping findPath's early-out sound.
    this.comp = this._components();
    return main;
  }

  // Weakly connected components (edges treated as undirected). Two nodes in different components can
  // never reach each other in either direction, so findPath can answer null in O(1) instead of flooding
  // the whole component first. Directional edges (one-way jumps and drops) are ignored on purpose: the
  // partition stays a superset of reachability, so a pair A* could join is always in one component.
  _components() {
    const n = this.count, lo = this.linkLo, hi = this.linkHi, to = this.linkTo;
    const parent = new Int32Array(n), size = new Int32Array(n);
    for (let i = 0; i < n; i++) { parent[i] = i; size[i] = 1; }
    const find = (x) => { let r = x; while (parent[r] !== r) r = parent[r]; while (parent[x] !== r) { const p = parent[x]; parent[x] = r; x = p; } return r; };
    for (let i = 0; i < n; i++) {
      for (let k = lo[i]; k < hi[i]; k++) {
        let a = find(i), b = find(to[k]);
        if (a === b) continue;
        if (size[a] < size[b]) { const t = a; a = b; b = t; }
        parent[b] = a; size[a] += size[b];
      }
    }
    const comp = new Int32Array(n), ids = new Int32Array(n).fill(-1);
    let next = 0;
    for (let i = 0; i < n; i++) {
      const r = find(i);
      let c = ids[r];
      if (c < 0) c = ids[r] = next++;
      comp[i] = c;
    }
    this.nComp = next;
    return next <= 0xffff ? Uint16Array.from(comp) : comp; // a component id per node, in 2 bytes when they fit
  }

  // If a route existed, the main component could also reach every
  // destination reachable from s, and s could reach everything beyond e.
  // The caller must use the original graph, before any local patch.
  routeExcluded(s, e) {
    if (!s || !e || !this.fromMain) return false;
    return !!((this.fromMain[s.id] && !this.fromMain[e.id]) ||
      (this.toMain[e.id] && !this.toMain[s.id]));
  }

  // Colliders bucketed into TILE-metre columns, so building the grid only tests nearby boxes
  // (the cost stays proportional to the area, not area x collider count, on large maps).
  _index() {
    const tw = Math.ceil(this.nx * this.cell / TILE) + 1, th = Math.ceil(this.nz * this.cell / TILE) + 1;
    const tiles = new Array(tw * th);
    for (let i = 0; i < tiles.length; i++) tiles[i] = [];
    const tx = (x) => Math.max(0, Math.min(tw - 1, Math.floor((x - this.minX) / TILE)));
    const tz = (z) => Math.max(0, Math.min(th - 1, Math.floor((z - this.minZ) / TILE)));
    for (const c of this.physics.solids) {
      for (let j = tz(c.minZ); j <= tz(c.maxZ); j++) for (let i = tx(c.minX); i <= tx(c.maxX); i++) tiles[j * tw + i].push(c);
    }
    this._tiles = { tiles, tw, tx, tz };
  }

  // Same test as Physics.boxFree, against the indexed colliders only. floor: the node height when the test is
  // a node's own capsule (low steep treads then stay out of it, src/nav_steps.js)
  _free(x, y, z, r, h, floor = NaN) {
    const { tiles, tw, tx, tz } = this._tiles;
    const x0 = x - r, x1 = x + r, y1 = y + h, z0 = z - r, z1 = z + r;
    for (let j = tz(z0); j <= tz(z1); j++) for (let i = tx(x0); i <= tx(x1); i++) {
      const l = tiles[j * tw + i];
      for (let k = 0; k < l.length; k++) {
        const c = l[k];
        if (c.navStep && stepBelow(c, floor)) continue;
        if (!(x1 <= c.minX || x0 >= c.maxX || y1 <= c.minY || y >= c.maxY || z1 <= c.minZ || z0 >= c.maxZ)) return false;
      }
    }
    return true;
  }

  // Nodes straight into the flat arrays: a cell's nodes get consecutive ids, then every node's links.
  _build() {
    const cell = this.cell, nx = this.nx;
    this._index();
    const { tiles, tw, tx, tz } = this._tiles;
    for (let iz = 0; iz < this.nz; iz++) {
      for (let ix = 0; ix < nx; ix++) {
        const x = this.minX + (ix + 0.5) * cell, z = this.minZ + (iz + 0.5) * cell;
        const cand = [0], steps = [], treads = [], solids = tiles[tz(z) * tw + tx(x)];
        for (let i = 0; i < solids.length; i++) {
          const c = solids[i];
          if (!(x > c.minX && x < c.maxX && z > c.minZ && z < c.maxZ && c.maxY < this.maxH && c.maxY > 0.01)) continue;
          cand.push(c.maxY);
          if (c.navStep) treads.push(c.maxY);
          if (onStepMiddle(c, x, z)) steps.push(c.maxY);
        }
        cand.sort((a, b) => a - b);
        const k = iz * nx + ix;
        this.cellLo[k] = this.count;
        let last = -99;
        for (const h of cand) {
          if (h - last < 0.05) continue;
          const step = steps.includes(h) ? 1 : 0;
          if (!step && treads.includes(h)) continue; // the end of a steep tread: no node at the flight's edge
          if (!this._free(x, h + WALK, z, step ? NAV_STEP.r : R, H - WALK, h)) continue;
          last = h;
          this.addNode(h, ix, iz, step);
        }
        this.cellHi[k] = this.count;
      }
    }
    this._linkAll();
    addBridges(this, this.physics.solids);
    this._tiles = null;
    this._trim();
  }

  _linkAll() {
    const n = this.count, cell = this.cell, nx = this.nx, nz = this.nz;
    const NH = this.nodeH, IX = this.nodeIx, IZ = this.nodeIz, ST = this.step, x0 = this.minX, z0 = this.minZ;
    const cLo = this.cellLo, cHi = this.cellHi;
    if (this.linkTo.length < n * 8) this._resizeLinks(n * 8 + 1024);
    const near = (ix, iz, h) => {
      if (ix < 0 || iz < 0 || ix >= nx || iz >= nz) return false;
      const c = iz * nx + ix;
      for (let id = cLo[c]; id < cHi[c]; id++) if (Math.abs(NH[id] - h) <= WALK) return true;
      return false;
    };
    for (let i = 0; i < n; i++) {
      const nix = IX[i], niz = IZ[i], nh = NH[i];
      this.linkLo[i] = this.linkTop;
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dz) continue;
        const ix = nix + dx, iz = niz + dz;
        if (ix < 0 || iz < 0 || ix >= nx || iz >= nz) continue;
        const diag = dx !== 0 && dz !== 0;
        // a diagonal must not cut a corner; a steep flight's own diagonal (where its middle line shifts a cell) may
        const shut = diag && !(near(nix + dx, niz, nh) && near(nix, niz + dz, nh));
        if (shut && !ST[i]) continue;
        const kind = diag ? LINK_DIAG : 0, c = iz * nx + ix;
        for (let m = cLo[c]; m < cHi[c]; m++) {
          if (shut && !ST[m]) continue;
          const dh = NH[m] - nh;
          let f;
          if (walkRise(dh, WALK, ST[i], ST[m])) f = kind;
          else if (dh > 0 && dh <= JUMP) {
            if (!this._free(x0 + (nix + 0.5) * cell, nh + H, z0 + (niz + 0.5) * cell, R, dh + 0.1)) continue;
            f = kind | LINK_UP;
          } else if (dh < 0 && dh >= -DROP) {
            // the fall must be clear all the way down (no dropping through a roof or a floor)
            if (!this._free(x0 + (ix + 0.5) * cell, NH[m] + WALK, z0 + (iz + 0.5) * cell, R, -dh + H - WALK, NH[m])) continue;
            f = kind | LINK_DROP;
          }
          else continue;
          this.addLink(m, f);
        }
      }
      this.linkHi[i] = this.linkTop;
    }
  }

  // id of the node nearest (x, y, z) within maxR cells (height counts 1.5x), or -1
  nodeIdAt(x, y, z, maxR = 3) {
    const ix = Math.floor((x - this.minX) / this.cell), iz = Math.floor((z - this.minZ) / this.cell);
    const NH = this.nodeH, cLo = this.cellLo, cHi = this.cellHi, cell = this.cell;
    let best = -1, bd = Infinity;
    for (let r = 0; r <= maxR; r++) {
      for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
        const jx = ix + dx, jz = iz + dz;
        if (jx < 0 || jz < 0 || jx >= this.nx || jz >= this.nz) continue;
        // every node of a cell sits at the cell centre (NavStore.x / z)
        const c = jz * this.nx + jx, cx = this.minX + (jx + 0.5) * cell, cz = this.minZ + (jz + 0.5) * cell;
        const dxz = Math.hypot(cx - x, cz - z);
        for (let id = cLo[c]; id < cHi[c]; id++) {
          const d = dxz + Math.abs(NH[id] - y) * 1.5;
          if (d < bd) { bd = d; best = id; }
        }
      }
      if (best >= 0 && bd < (r + 1) * this.cell) break;
    }
    return best;
  }

  nodeAt(x, y, z, maxR = 3) { return this.node(this.nodeIdAt(x, y, z, maxR)); }

  // One main-area node per floor within r m of (x, z), lowest first: the road, the terrace over it, a roof
  // deck. Heights within `gap` m of a floor's lowest node count as that floor; each floor's node is the one
  // closest to (x, z). Used to send a searching bot to the floors it has not walked (src/bot_levels.js).
  levelsAt(x, z, r = 2, gap = 2.5) {
    const c = this.cell, k = Math.ceil(r / c);
    const ix = Math.floor((x - this.minX) / c), iz = Math.floor((z - this.minZ) / c);
    const NH = this.nodeH;
    const found = [];
    for (let jz = iz - k; jz <= iz + k; jz++) for (let jx = ix - k; jx <= ix + k; jx++) {
      if (jx < 0 || jz < 0 || jx >= this.nx || jz >= this.nz) continue;
      const cc = jz * this.nx + jx, d = Math.hypot(this.minX + (jx + 0.5) * c - x, this.minZ + (jz + 0.5) * c - z);
      for (let id = this.cellLo[cc]; id < this.cellHi[cc]; id++) {
        if (this.main[id] && d <= r) found.push({ id, h: NH[id], d });
      }
    }
    found.sort((a, b) => a.h - b.h);
    const floors = [];
    for (const f of found) {
      const top = floors[floors.length - 1];
      if (!top || f.h - top.base > gap) floors.push({ base: f.h, id: f.id, d: f.d });
      else if (f.d < top.d) { top.id = f.id; top.d = f.d; }
    }
    return floors.map((f) => this.node(f.id));
  }

  // A* from one point to another. Returns an array of {x, z, h, jump} or null.
  findPath(ax, ay, az, bx, by, bz, maxExpand = this.expand, reuse = null) {
    const s = this.nodeIdAt(ax, ay, az), e = this.nodeIdAt(bx, by, bz);
    if (s < 0 || e < 0) return null;
    // Different weakly-connected components can never join: answer immediately instead of flooding the
    // whole start component. After a prop breaks (NavPatcher.patch) the grid is locally relinked, which
    // can join components, so the build-time ids go stale; skip the early-out for the rest of the round.
    if (!this.patched && this.comp && this.comp[s] !== this.comp[e]) return null;
    const g = this.g, from = this.from, stamp = this.stamp, closed = this.closed;
    const IX = this.nodeIx, IZ = this.nodeIz, NH = this.nodeH, lo = this.linkLo, hi = this.linkHi;
    const to = this.linkTo, fl = this.linkFlags, cb = this.costBase, w = this.weight, costMul = this.nodeCostMul;
    const x0 = this.minX, z0 = this.minZ, cell = this.cell;
    const ex = this.x(e), ez = this.z(e), eh = NH[e];
    const tick = ++this.tick;
    const heap = this.heap || (this.heap = new Heap());
    heap.size = 0;
    g[s] = 0; from[s] = -1; stamp[s] = tick;
    heap.push(s, 0);
    let found = false, expanded = 0;
    while (heap.size) {
      const cur = heap.pop().n;
      if (closed[cur] === tick) continue;
      closed[cur] = tick;
      if (++expanded > maxExpand) break; // bounded cost per call (the AI just tries another goal)
      if (cur === e) { found = true; break; }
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
    if (!found) return null;
    const raw = this.raw || (this.raw = []);
    raw.length = 0;
    for (let c = e; c !== -1; c = from[c]) raw.push(c);
    raw.reverse();
    // string pulling: skip nodes when the straight line stays on walkable ground
    const path = reuse?.path || [], pool = reuse?.pool || path;
    let i = 0, count = 0, jump = false;
    while (true) {
      const n = raw[i], wp = pool[count] || (pool[count] = {});
      wp.x = this.x(n); wp.z = this.z(n); wp.h = NH[n]; wp.jump = jump;
      path[count++] = wp;
      if (i === raw.length - 1) break;
      let j = Math.min(raw.length - 1, i + 14);
      for (; j > i + 1; j--) { if (this._clear(raw[i], raw[j])) break; }
      // _clear already walked every intermediate height on a skipped segment.
      // Only an original graph edge can still require a jump.
      jump = j === i + 1 && NH[raw[j]] - NH[n] > WALK;
      i = j;
    }
    path.length = count;
    path.goal = this.node(e);
    return path;
  }

  // can a body walk the straight line from node a to node b (ids) over walkable ground?
  _clear(a, b) {
    const NH = this.nodeH, cLo = this.cellLo, cHi = this.cellHi;
    const ax = this.x(a), az = this.z(a), dx = this.x(b) - ax, dz = this.z(b) - az;
    const len = Math.sqrt(dx * dx + dz * dz);
    const steps = Math.ceil(len / 0.22);
    let ph = NH[a];
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const x = ax + dx * t, z = az + dz * t;
      const ix = Math.floor((x - this.minX) / this.cell), iz = Math.floor((z - this.minZ) / this.cell);
      const c = iz * this.nx + ix;
      let ok = false;
      for (let id = cLo[c], e = cHi[c]; id < e; id++) {
        const h = NH[id];
        if (Math.abs(h - ph) <= WALK) { ph = h; ok = true; break; }
      }
      if (!ok) return false;
    }
    return Math.abs(ph - NH[b]) <= WALK;
  }

  // random walkable point within [rMin, rMax] of a position
  randomNear(x, y, z, rMin, rMax, tries = 12) {
    for (let i = 0; i < tries; i++) {
      const a = Math.random() * Math.PI * 2, r = rMin + Math.random() * (rMax - rMin);
      const n = this.nodeIdAt(x + Math.cos(a) * r, y, z + Math.sin(a) * r, 1);
      if (n >= 0 && Math.hypot(this.x(n) - x, this.z(n) - z) <= rMax + 0.5) return this.node(n);
    }
    return this.nodeAt(x, y, z, 6);
  }

  // A random node of the main walkable area (rnd() in [0,1)).
  randomSpot(rnd = Math.random) {
    const L = this.mainList;
    return L.length ? this.node(L[Math.floor(rnd() * L.length)]) : null;
  }

  // Best nearby hiding spot from a threat eye at (tx, ty, tz). Samples `samples` nodes on rings out to
  // rMax around (x, y, z). Full cover hides a standing eye; low cover hides only a crouched eye, partial
  // cover (a waist-high barrier) only a crouched chest - the bot must crouch at both. Prefers full cover
  // and close spots that do not lead toward the threat. Fills out {node, low, partial}.
  findCover(x, y, z, tx, ty, tz, rMax, eyeStand, eyeCrouch, out, samples = 24, rnd = Math.random) {
    const phys = this.physics, ray = phys.ray, dT0 = Math.hypot(x - tx, z - tz);
    const NH = this.nodeH;
    // the threat eye goes in the ray scratch once; every probe below then passes no double argument
    ray[RAY.OX] = tx; ray[RAY.OY] = ty; ray[RAY.OZ] = tz;
    let best = -1, bs = -Infinity, bestLow = false, bestPart = false;
    for (let i = 0; i < samples; i++) {
      const a = (i / samples) * Math.PI * 2 + rnd() * 0.4, r = 1 + rnd() * (rMax - 1);
      const n = i === 0 ? this.nodeIdAt(x, y, z, 1) : this.nodeIdAt(x + Math.cos(a) * r, y, z + Math.sin(a) * r, 1);
      if (n < 0 || Math.abs(NH[n] - y) > 1.6 || !this.main[n]) continue;
      const nx = this.x(n), nz = this.z(n), nh = NH[n];
      const dT = Math.hypot(nx - tx, nz - tz);
      if (dT < 3) continue;
      let low = false, part = false;
      ray[RAY.TX] = nx; ray[RAY.TY] = nh + eyeStand; ray[RAY.TZ] = nz;
      if (phys.losRay()) {
        low = true;
        ray[RAY.TY] = nh + eyeCrouch;
        if (phys.losRay()) {
          ray[RAY.TY] = nh + eyeCrouch - 0.2;
          if (phys.losRay()) continue;
          part = true;
        }
      }
      const s = -Math.hypot(nx - x, nz - z) - (part ? 3.5 : low ? 1.5 : 0) - Math.max(0, dT0 - dT) * 1.5 + Math.min(dT, 20) * 0.05;
      if (s > bs) { bs = s; best = n; bestLow = low; bestPart = part; }
    }
    out.node = this.node(best); out.low = bestLow; out.partial = bestPart;
    return out.node;
  }

  // Nearest node within rMax of (x, y, z) whose eye at height `eye` sees the point (tx, ty, tz).
  findPeek(x, y, z, tx, ty, tz, rMax, eye, samples = 16, rnd = Math.random) {
    const phys = this.physics, ray = phys.ray, NH = this.nodeH;
    let best = -1, bd = Infinity;
    for (let i = 0; i < samples; i++) {
      const a = (i / samples) * Math.PI * 2 + rnd() * 0.3, r = 0.6 + (i % 4) / 3 * (rMax - 0.6);
      const n = this.nodeIdAt(x + Math.cos(a) * r, y, z + Math.sin(a) * r, 1);
      if (n < 0 || Math.abs(NH[n] - y) > 1.2 || !this.main[n]) continue;
      const d = Math.hypot(this.x(n) - x, this.z(n) - z);
      if (d >= bd) continue;
      ray[RAY.OX] = this.x(n); ray[RAY.OY] = NH[n] + eye; ray[RAY.OZ] = this.z(n);
      ray[RAY.TX] = tx; ray[RAY.TY] = ty; ray[RAY.TZ] = tz;
      if (phys.losRay()) { bd = d; best = n; }
    }
    return this.node(best);
  }
}
