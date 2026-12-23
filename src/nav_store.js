// Flat storage of the AI's navigation graph (src/nav.js): typed arrays instead of one JS object per node.
// The big maps carry ~100k nodes and ~850k links; as objects with links / costs / jump arrays peak's grid
// held 59 MB in Chrome (98 MB in Node), as typed arrays 10 MB, and A* walks them without pointer chasing.
//
//   node i   nodeH[i] (m), nodeIx[i], nodeIz[i] (grid cell; x(i), z(i) give the cell centre, the node's
//            position, with the build's own arithmetic), dead[i] (1 = removed by a patch,
//            src/destruct_nav.js), step[i] (1 = on a steep stair tread), its links linkLo[i] .. linkHi[i] - 1 (a range of the link arrays)
//   link k   linkTo[k] (target node id), linkFlags[k] (LINK_UP / LINK_DROP / LINK_DIAG / LINK_SQRT2)
//   cell c   (c = iz * nx + ix) holds the nodes cellLo[c] .. cellHi[c] - 1: the nodes of a cell are always
//            made together, so a cell is a contiguous id range, as built and after a patch remakes it
//
// A link's cost is not stored: it is a pure function of its flags and the two heights, the same arithmetic
// the build used (see linkCost), so paths stay bit-identical. Callers that want a node as an object call
// node(id): a small {id, x, z, h} view, made on first use and kept, so the same id always gives the same
// object (bots compare and hold nodes). Patching appends nodes and links; restore() truncates back.
export const LINK_UP = 1;    // a step up between WALK and JUMP: a jump link (cost + 2.5)
export const LINK_DROP = 2;  // a drop of up to DROP m (cost + 1 + 0.3 per metre of fall)
export const LINK_DIAG = 4;  // a diagonal neighbour
export const LINK_SQRT2 = 8; // a diagonal made by NavPatcher, which measures it with Math.SQRT2
const DIAG_BUILD = 1.4142;   // the factor Nav._build has always used for a diagonal step
const GROW = 1.5, MIN_SPARE = 1024, SPARE_SHARE = 1 / 64;
const MAX_CELLS = 0xffff; // per side: cell indices are Uint16

class NavNode {
  constructor(id, x, z, h) { this.id = id; this.x = x; this.z = z; this.h = h; }
}

const grown = (a, size) => { const b = new a.constructor(size); b.set(a.length > size ? a.subarray(0, size) : a); return b; };

export class NavStore {
  // nodeCap / linkCap: first guesses of the sizes (the arrays grow as needed)
  // (the caller has set cell / minX / minZ / nx / nz first)
  _initStore(cell, cells, nodeCap, linkCap) {
    if (this.nx > MAX_CELLS || this.nz > MAX_CELLS) throw new Error(`nav grid ${this.nx} x ${this.nz} cells: nodeIx / nodeIz hold at most ${MAX_CELLS}`);
    this.count = 0;      // nodes in use
    this.linkTop = 0;    // link slots in use (patched nodes append theirs, so some may be stale)
    this.cellLo = new Int32Array(cells);
    this.cellHi = new Int32Array(cells);
    this._allocNodes(nodeCap);
    this.linkTo = new Int32Array(linkCap);
    this.linkFlags = new Uint8Array(linkCap);
    this._views = [];
    // cost of a link by its flags; a drop adds 0.3 per metre on top (linkCost)
    const base = new Float64Array(16);
    for (let f = 0; f < 16; f++) {
      const dist = f & LINK_DIAG ? (f & LINK_SQRT2 ? cell * Math.SQRT2 : cell * DIAG_BUILD) : cell;
      base[f] = f & LINK_UP ? dist + 2.5 : f & LINK_DROP ? dist + 1 : dist;
    }
    this.costBase = base;
  }

  _allocNodes(cap) {
    this.nodeH = new Float64Array(cap);
    this.nodeIx = new Uint16Array(cap); this.nodeIz = new Uint16Array(cap);
    this.linkLo = new Int32Array(cap); this.linkHi = new Int32Array(cap);
    this.dead = new Uint8Array(cap);
    this.step = new Uint8Array(cap); // 1 = on a steep stair tread (src/nav_steps.js)
  }

  _resizeNodes(cap) {
    for (const k of ['nodeH', 'nodeIx', 'nodeIz', 'linkLo', 'linkHi', 'dead', 'step']) this[k] = grown(this[k], cap);
  }

  _resizeLinks(cap) { this.linkTo = grown(this.linkTo, cap); this.linkFlags = grown(this.linkFlags, cap); }

  // a new node at height h in cell (ix, iz) (no links yet); returns its id
  addNode(h, ix, iz, step = 0) {
    const id = this.count;
    if (id === this.nodeH.length) this._resizeNodes(Math.ceil(id * GROW) + MIN_SPARE);
    this.nodeH[id] = h;
    this.nodeIx[id] = ix; this.nodeIz[id] = iz;
    this.linkLo[id] = this.linkHi[id] = this.linkTop;
    this.dead[id] = 0;
    this.step[id] = step;
    this.count = id + 1;
    return id;
  }

  // append one link at the end of the link arrays (the caller sets linkLo / linkHi around a node's run)
  addLink(to, flags) {
    const k = this.linkTop;
    if (k === this.linkTo.length) this._resizeLinks(Math.ceil(k * GROW) + MIN_SPARE);
    this.linkTo[k] = to; this.linkFlags[k] = flags;
    this.linkTop = k + 1;
  }

  // after the build: drop the growth slack, keep a small spare for patches
  _trim() {
    const spare = (n) => n + Math.max(MIN_SPARE, Math.ceil(n * SPARE_SHARE));
    if (this.nodeH.length > spare(this.count)) this._resizeNodes(spare(this.count));
    if (this.linkTo.length > spare(this.linkTop)) this._resizeLinks(spare(this.linkTop));
  }

  // back to `count` nodes and `linkTop` link slots (NavPatcher.restore); views of dropped ids go too
  truncate(count, linkTop) {
    this.count = count; this.linkTop = linkTop;
    if (this._views.length > count) this._views.length = count;
  }

  // a node's position: its cell centre, computed exactly as Nav._build placed it
  x(id) { return this.minX + (this.nodeIx[id] + 0.5) * this.cell; }
  z(id) { return this.minZ + (this.nodeIz[id] + 0.5) * this.cell; }

  // the node as a {id, x, z, h} object (the same object for the same id), or null for -1
  node(id) {
    if (id < 0) return null;
    const v = this._views[id];
    if (v !== undefined) return v;
    return (this._views[id] = new NavNode(id, this.x(id), this.z(id), this.nodeH[id]));
  }

  // cost of link k leaving node n (bit-identical to the cost the object graph stored)
  linkCost(n, k) {
    const f = this.linkFlags[k];
    return f & LINK_DROP ? this.costBase[f] + Math.abs(this.nodeH[this.linkTo[k]] - this.nodeH[n]) * 0.3 : this.costBase[f];
  }

  linkJump(k) { return (this.linkFlags[k] & LINK_UP) !== 0; }

  hasLink(n, m) {
    const to = this.linkTo;
    for (let k = this.linkLo[n], e = this.linkHi[n]; k < e; k++) if (to[k] === m) return true;
    return false;
  }

  linkCount() { let s = 0; for (let i = 0; i < this.count; i++) s += this.linkHi[i] - this.linkLo[i]; return s; }

  // convenience copies for tools and tests (they allocate: not for per-frame code)
  linksOf(n) { return Array.from(this.linkTo.subarray(this.linkLo[n], this.linkHi[n])); }
  cellNodes(c) { const out = []; for (let id = this.cellLo[c]; id < this.cellHi[c]; id++) out.push(id); return out; }
  // every node as a fresh {id, x, z, h, links, costs} object (debug tools only: about the old object graph's size)
  nodeObjects() {
    const out = [];
    for (let id = 0; id < this.count; id++) {
      const costs = [];
      for (let k = this.linkLo[id]; k < this.linkHi[id]; k++) costs.push(this.linkCost(id, k));
      out.push({ id, x: this.x(id), z: this.z(id), h: this.nodeH[id], links: this.linksOf(id), costs });
    }
    return out;
  }
}
