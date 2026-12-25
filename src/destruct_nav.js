// Keeps the AI's navigation grid (src/nav.js) in step with broken props. patch(box) recomputes the
// walkable nodes of the cells around a box from the current colliders (a prop that broke has left
// physics.solids, so its top node goes and the ground under it opens up) and relinks them and their
// neighbours, with the same rules as Nav._build. The first patch of a cell saves what it replaced;
// restore() puts the grid back exactly as it was built (a new round restores every prop). Pure (no THREE).
import { Physics } from './physics.js';
import { NAV_DIMS } from './nav.js';
import { NAV_STEP, onStepMiddle, stepBelow, walkRise } from './nav_steps.js';
import { LINK_UP, LINK_DROP, LINK_DIAG, LINK_SQRT2 } from './nav_store.js';

const { WALK, JUMP, DROP, R, H } = NAV_DIMS;

// a node's own capsule test (tall: up to this far above h), as Nav._free makes it: low steep treads stay out
function nodeFree(solids, x, h, z, r, tall = H) {
  const y0 = h + WALK, y1 = h + tall;
  for (const c of solids) {
    if (c.navStep && stepBelow(c, h)) continue;
    if (!(x + r <= c.minX || x - r >= c.maxX || y1 <= c.minY || y0 >= c.maxY || z + r <= c.minZ || z - r >= c.maxZ)) return false;
  }
  return true;
}

export class NavPatcher {
  constructor(nav) {
    this.nav = nav;
    this.nearby = new Physics([]);
    this.base = nav.count;
    this.linkBase = nav.linkTop;
    this.cells = new Map(); // cell index -> original [first id, end id)
    this.links = new Map(); // node id -> original [first link, end link)
    this.mainSaved = new Map();
    this.originalMain = nav.mainList.slice();
    this.slot = new Uint32Array(this.base); // one-based offset in the random-spawn list
    this._indexMain();
    this.dirty = false;
  }

  // recompute the grid within `margin` m of box { minX, minZ, maxX, maxZ }
  patch(box, margin) {
    const N = this.nav, c = N.cell;
    // Rebuild and relink only this neighbourhood. Include the second ring used by drop links.
    const reach = margin + 3 * c + R;
    const local = this.nearby.solids;
    local.length = 0;
    for (const solid of N.physics.solids) {
      if (solid.maxX >= box.minX - reach && solid.minX <= box.maxX + reach &&
          solid.maxZ >= box.minZ - reach && solid.minZ <= box.maxZ + reach) local.push(solid);
    }
    const ix0 = this._ix(box.minX - margin), ix1 = this._ix(box.maxX + margin);
    const iz0 = this._iz(box.minZ - margin), iz1 = this._iz(box.maxZ + margin);
    for (let iz = iz0; iz <= iz1; iz++) for (let ix = ix0; ix <= ix1; ix++) this._remake(ix, iz, c);
    for (let iz = iz0 - 1; iz <= iz1 + 1; iz++) for (let ix = ix0 - 1; ix <= ix1 + 1; ix++) this._relinkCell(ix, iz);
    this._grow();
    this._mainFor(ix0 - 1, ix1 + 1, iz0 - 1, iz1 + 1);
    this.dirty = true;
    N.patched = true; // relinking can join build-time components: disable findPath's O(1) early-out
  }

  restore() {
    if (!this.dirty) return;
    const N = this.nav;
    for (const [k, r] of this.cells) { N.cellLo[k] = r[0]; N.cellHi[k] = r[1]; }
    for (const [id, r] of this.links) { N.linkLo[id] = r[0]; N.linkHi[id] = r[1]; N.dead[id] = 0; }
    for (const [id, v] of this.mainSaved) N.main[id] = v;
    N.main.fill(0, this.base); // these appended node IDs are reused after a rematch
    N.truncate(this.base, this.linkBase);
    this.cells.clear(); this.links.clear(); this.mainSaved.clear();
    N.mainList = this.originalMain.slice();
    this.slot.fill(0);
    this._indexMain();
    this.dirty = false;
    N.patched = false; // grid is back to as-built: the component ids are valid again
  }

  _ix(x) { const N = this.nav; return Math.max(0, Math.min(N.nx - 1, Math.floor((x - N.minX) / N.cell))); }
  _iz(z) { const N = this.nav; return Math.max(0, Math.min(N.nz - 1, Math.floor((z - N.minZ) / N.cell))); }
  _saveLinks(id) { if (id < this.base && !this.links.has(id)) this.links.set(id, [this.nav.linkLo[id], this.nav.linkHi[id]]); }
  _saveMain(id) { if (id < this.base && !this.mainSaved.has(id)) this.mainSaved.set(id, this.nav.main[id]); }

  // the nodes of one cell from the colliders as they are now
  _remake(ix, iz, cell) {
    const N = this.nav, k = iz * N.nx + ix, phys = this.nearby;
    if (!this.cells.has(k)) this.cells.set(k, [N.cellLo[k], N.cellHi[k]]);
    for (let id = N.cellLo[k]; id < N.cellHi[k]; id++) { this._saveLinks(id); this._setMain(id, false); N.dead[id] = 1; N.linkHi[id] = N.linkLo[id]; }
    const x = N.minX + (ix + 0.5) * cell, z = N.minZ + (iz + 0.5) * cell, cand = [0], steps = [], treads = [];
    for (const c of phys.solids) {
      if (!(x > c.minX && x < c.maxX && z > c.minZ && z < c.maxZ && c.maxY < N.maxH && c.maxY > 0.01)) continue;
      cand.push(c.maxY);
      if (c.navStep) treads.push(c.maxY);
      if (onStepMiddle(c, x, z)) steps.push(c.maxY);
    }
    cand.sort((a, b) => a - b);
    const first = N.count;
    let last = -99;
    for (const h of cand) {
      const step = steps.includes(h) ? 1 : 0;
      if (!step && treads.includes(h)) continue; // the end of a steep tread: no node at the flight's edge
      if (h - last < 0.05 || !nodeFree(phys.solids, x, h, z, step ? NAV_STEP.r : R)) continue;
      last = h;
      N.addNode(h, ix, iz, step);
    }
    N.cellLo[k] = first; N.cellHi[k] = N.count;
  }

  _near(ix, iz, h) {
    const N = this.nav;
    if (ix < 0 || iz < 0 || ix >= N.nx || iz >= N.nz) return false;
    const c = iz * N.nx + ix;
    for (let id = N.cellLo[c]; id < N.cellHi[c]; id++) if (Math.abs(N.nodeH[id] - h) <= WALK) return true;
    return false;
  }

  // links of every node in a cell, as Nav._build makes them
  _relinkCell(ix, iz) {
    const N = this.nav;
    if (ix < 0 || iz < 0 || ix >= N.nx || iz >= N.nz) return;
    const c = iz * N.nx + ix;
    for (let id = N.cellLo[c]; id < N.cellHi[c]; id++) this._link(id);
  }
  // a node's new links go at the end of the link arrays (restore() drops them); a diagonal here is measured
  // with Math.SQRT2 (LINK_SQRT2), a drop or jump costs as in the build (NavStore.linkCost)
  _link(n) {
    const N = this.nav, phys = this.nearby, NH = N.nodeH;
    const nix = N.nodeIx[n], niz = N.nodeIz[n], nh = NH[n];
    this._saveLinks(n);
    N.linkLo[n] = N.linkTop;
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dz) continue;
      const ix = nix + dx, iz = niz + dz;
      if (ix < 0 || iz < 0 || ix >= N.nx || iz >= N.nz) continue;
      const diag = dx !== 0 && dz !== 0;
      const shut = diag && !(this._near(nix + dx, niz, nh) && this._near(nix, niz + dz, nh));
      if (shut && !N.step[n]) continue;
      const kind = diag ? LINK_DIAG | LINK_SQRT2 : 0, c = iz * N.nx + ix;
      for (let m = N.cellLo[c]; m < N.cellHi[c]; m++) {
        if (shut && !N.step[m]) continue;
        const dh = NH[m] - nh;
        let f;
        if (walkRise(dh, WALK, N.step[n], N.step[m])) f = kind;
        else if (dh > 0 && dh <= JUMP) { if (!phys.boxFree(N.x(n), nh + H, N.z(n), R, dh + 0.1)) continue; f = kind | LINK_UP; }
        else if (dh < 0 && dh >= -DROP) { if (!nodeFree(phys.solids, N.x(m), NH[m], N.z(m), R, -dh + H)) continue; f = kind | LINK_DROP; }
        else continue;
        N.addLink(m, f);
      }
    }
    N.linkHi[n] = N.linkTop;
  }

  // search buffers sized for the new node count
  _grow() {
    const N = this.nav, n = N.count;
    // the wading cost of markWater() covers the nodes of the build: the new ones count as dry ground
    if (N.nodeCostMul && N.nodeCostMul.length < n) { const b = new Float32Array(Math.ceil(n * 1.1)).fill(1); b.set(N.nodeCostMul); N.nodeCostMul = b; }
    if (N.g.length >= n) return;
    const size = Math.ceil(n * 1.1);
    const grow = (a, T) => { const b = new T(size); b.set(a); return b; };
    N.g = grow(N.g, Float32Array); N.from = grow(N.from, Int32Array); N.stamp = grow(N.stamp, Int32Array); N.closed = grow(N.closed, Int32Array);
    N.main = grow(N.main, Uint8Array);
    this.slot = grow(this.slot, Uint32Array);
  }

  // a new node belongs to the main walkable area when it links into it
  _mainFor(ix0, ix1, iz0, iz1) {
    const N = this.nav;
    for (let pass = 0; pass < 2; pass++) {
      for (let iz = Math.max(0, iz0); iz <= Math.min(N.nz - 1, iz1); iz++) for (let ix = Math.max(0, ix0); ix <= Math.min(N.nx - 1, ix1); ix++) {
        const c = iz * N.nx + ix;
        for (let id = N.cellLo[c]; id < N.cellHi[c]; id++) {
          if (N.main[id]) continue;
          for (let k = N.linkLo[id]; k < N.linkHi[id]; k++) {
            const m = N.linkTo[k];
            if (N.main[m] && N.hasLink(m, id)) { this._setMain(id, true); break; }
          }
        }
      }
    }
  }

  _indexMain() {
    const list = this.nav.mainList;
    for (let i = 0; i < list.length; i++) this.slot[list[i]] = i + 1;
  }

  // A broken crate changes a handful of cells. Update randomSpot's dense membership list
  // locally instead of walking every node in town on each break.
  _setMain(id, on) {
    const nav = this.nav, list = nav.mainList;
    if (!!nav.main[id] === on) return;
    this._saveMain(id);
    nav.main[id] = on ? 1 : 0;
    if (on) {
      this.slot[id] = list.push(id);
    } else {
      const pos = this.slot[id] - 1, last = list.pop();
      if (pos < list.length) { list[pos] = last; this.slot[last] = pos + 1; }
      this.slot[id] = 0;
    }
  }
}
