// Heavy props and heavy blasts. A rocket (DESTRUCT.heavy.weapons) wrecks a tier of the world that bullets,
// beams and ordinary grenades leave whole: crates above DESTRUCT.maxCrateSize up to heavy.crateMax, and large
// non-structural props that a map registers with heavyProp(kind, build) (benches, planters, vending
// machines, booths, carts, shelters, water barriers: DESTRUCT.heavy.props). A heavy prop is drawn in the
// shared twin batches like a light prop (src/destruct_registry.js light), so it costs no draw call of its own;
// breaking one removes all of its colliders, patches the nav grid, leaves rubble and is synchronised by id
// like a crate (src/destruct.js, the 'dx' message); a reset makes it whole.
// Some stay solid for good (def.pinned), decided at map load identically on every client:
//   load-bearing   another box rests on any of its colliders (finalize() already drops a prop whose main
//                  collider carries something), or a wind-cloth cargo wrap lies on it (WIND_PROPS.cargo);
//   a route        removing it would cut walkable cells off from each other (routeCritical: the only way up
//                  to a ledge, something players stand on to reach a place).
// A heavy blast also wrecks cars near it (src/destruct_wreck.js) and its shock wave shatters every pane it
// sees within heavy.shock x its radius.
import * as THREE from 'three';
import { DESTRUCT as D, WIND_PROPS } from './config_world.js';
import { registryOf } from './destruct_registry.js';
import { wreckCars, applyWreck, boxDist2, seesPoint } from './destruct_wreck.js';

const H = D.heavy;
export const isHeavyKind = (kind) => !!H.props[kind] || kind === 'wreck';
// the blast options of src/blast.js: a heavy blast is one fired by a heavy weapon (never a frag)
export const heavyBlast = (o) => !!o && !o.frag && H.weapons.includes(o.weapon);
// the kind of a crate of side s and height h: a light crate, a heavy one, or none (map cover, stays solid)
export function crateKind(s, h = s) {
  if (s <= D.maxCrateSize) return 'crate';
  return Math.max(s, h) <= H.crateMax ? 'heavyCrate' : null;
}

const union = (cols) => cols.reduce((u, c) => ({
  minX: Math.min(u.minX, c.minX), minY: Math.min(u.minY, c.minY), minZ: Math.min(u.minZ, c.minZ),
  maxX: Math.max(u.maxX, c.maxX), maxY: Math.max(u.maxY, c.maxY), maxZ: Math.max(u.maxZ, c.maxZ),
}), { minX: Infinity, minY: Infinity, minZ: Infinity, maxX: -Infinity, maxY: -Infinity, maxZ: -Infinity });

// A prop builder (b, ...args) wrapped so that what it draws and every collider it makes become one heavy prop
// of `kind`: a map registers it with one line, its drawing code stays as it was.
export function heavyProp(kind, build) {
  return function (b, ...args) {
    const reg = registryOf(b);
    if (!reg || reg.heavyOpen) return build(b, ...args); // a bench inside a shelter is part of the shelter
    const collider = b.collider, cols = [], n0 = reg.items.length;
    let out, geos;
    reg.heavyOpen = true;
    b.collider = function (...c) { const r = collider.apply(this, c); cols.push(r); return r; };
    try { geos = reg.capture(() => { out = build(b, ...args); }); } finally { b.collider = collider; reg.heavyOpen = false; }
    // light props registered while it was drawn (a vending machine's screens) keep their own triangles: the
    // heavy prop's ranges leave them out (two objects saving and restoring the same range would restore a
    // collapsed one after a reset), and it carries them (HeavyBlasts.onMap: they break with it)
    const nested = reg.items.slice(n0), theirs = new Set(nested.flatMap((it) => it.sources || []));
    const own = theirs.size ? geos.filter((g) => !theirs.has(g)) : geos;
    if (!cols.length || !own.length) return out;
    const n = reg.items.length;
    reg.light(kind, cols[0], own);
    const it = reg.items[n];
    if (it) {
      if (cols.length > 1) { it.cols = cols; it.box = union(cols); for (const c of cols) c.breakable = true; }
      if (nested.length) it.nested = nested;
    }
    return out;
  };
}

// The light props a heavy prop d carries, as ids of defs: those registered while it was drawn (d.nested: a
// vending machine's screens) and every collider-less light prop (a fruit tray, a jerrycan, a lamp fitting)
// whose box centre lies over d's footprint with its base inside d's box or on its top (H.carryGap). A light
// prop with a collider on d needs no rule: it makes d load-bearing (pinned), so d never breaks.
export function carried(defs, d) {
  const b = d.box, pad = H.carryPad, out = [], nested = new Set(d.nested || []);
  defs.forEach((q, j) => {
    if (nested.has(q)) { out.push(j); return; }
    if (q === d || q.heavy || q.collider || !q.boxHit || q.kind === 'glass' || q.kind === 'glassware' || q.coneIdx !== undefined) return;
    const x = (q.box.minX + q.box.maxX) / 2, z = (q.box.minZ + q.box.maxZ) / 2;
    if (x > b.minX - pad && x < b.maxX + pad && z > b.minZ - pad && z < b.maxZ + pad && q.box.minY > b.minY - pad && q.box.minY < b.maxY + H.carryGap) out.push(j);
  });
  return out;
}

// ------------------------------------------------------------------ the route rule
// Would removing colliders `cols` disconnect walkable cells that were connected? The nodes on top of the
// prop (T) go; every other node linked to or from them (A) must still reach, and be reached from, the
// others once the prop is gone (the grid patched as when it breaks). A search that visits more than
// `limit` nodes without joining them counts as disconnected, so a doubtful prop stays solid.
export function routeCritical(nav, patcher, solids, cols, limit = H.routeSearch) {
  const N = nav, T = topNodes(N, cols);
  if (!T.size) return false;
  const A = neighbours(N, T, cols);
  if (!A.length) return false;
  const keep = solids.slice();
  for (const c of cols) { const k = solids.indexOf(c); if (k >= 0) solids.splice(k, 1); }
  try {
    for (const c of cols) patcher.patch(c, D.navMargin);
    const ids = A.map((a) => alive(N, a));
    if (ids.some((id) => id < 0)) return true;
    return !joins(N, ids, limit, false) || !joins(N, ids, limit, true);
  } finally {
    solids.length = 0;
    for (const c of keep) solids.push(c);
    patcher.restore();
  }
}
const cellRange = (N, c) => [
  Math.max(0, Math.floor((c.minX - N.minX) / N.cell)), Math.min(N.nx - 1, Math.floor((c.maxX - N.minX) / N.cell)),
  Math.max(0, Math.floor((c.minZ - N.minZ) / N.cell)), Math.min(N.nz - 1, Math.floor((c.maxZ - N.minZ) / N.cell)),
];
function topNodes(N, cols) {
  const T = new Set();
  for (const c of cols) {
    const [x0, x1, z0, z1] = cellRange(N, c);
    for (let iz = z0; iz <= z1; iz++) for (let ix = x0; ix <= x1; ix++) {
      const k = iz * N.nx + ix;
      for (let id = N.cellLo[k]; id < N.cellHi[k]; id++) {
        const x = N.x(id), z = N.z(id);
        if (x > c.minX && x < c.maxX && z > c.minZ && z < c.maxZ && Math.abs(N.nodeH[id] - c.maxY) < 0.05) T.add(id);
      }
    }
  }
  return T;
}
// nodes off the prop linked to or from its top: as { ix, iz, h } (their ids change when the cells are remade)
function neighbours(N, T, cols) {
  const out = new Map(), add = (id) => { if (!T.has(id)) out.set(id, { ix: N.nodeIx[id], iz: N.nodeIz[id], h: N.nodeH[id] }); };
  for (const t of T) for (let k = N.linkLo[t]; k < N.linkHi[t]; k++) add(N.linkTo[k]);
  for (const c of cols) {
    const [x0, x1, z0, z1] = cellRange(N, c);
    for (let iz = Math.max(0, z0 - 1); iz <= Math.min(N.nz - 1, z1 + 1); iz++) for (let ix = Math.max(0, x0 - 1); ix <= Math.min(N.nx - 1, x1 + 1); ix++) {
      const k = iz * N.nx + ix;
      for (let id = N.cellLo[k]; id < N.cellHi[k]; id++) if (!T.has(id) && linksInto(N, id, T)) add(id);
    }
  }
  return [...out.values()];
}
function linksInto(N, id, T) {
  for (let k = N.linkLo[id]; k < N.linkHi[id]; k++) if (T.has(N.linkTo[k])) return true;
  return false;
}
function alive(N, a) {
  const k = a.iz * N.nx + a.ix;
  for (let id = N.cellLo[k]; id < N.cellHi[k]; id++) if (!N.dead[id] && Math.abs(N.nodeH[id] - a.h) < 0.06) return id;
  return -1;
}
function preds(N, id, out) {
  const cx = N.nodeIx[id], cz = N.nodeIz[id];
  out.length = 0;
  for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
    const ix = cx + dx, iz = cz + dz;
    if (ix < 0 || iz < 0 || ix >= N.nx || iz >= N.nz) continue;
    const k = iz * N.nx + ix;
    for (let m = N.cellLo[k]; m < N.cellHi[k]; m++) if (!N.dead[m] && N.hasLink(m, id)) out.push(m);
  }
  return out;
}
function succs(N, id, out) {
  out.length = 0;
  for (let k = N.linkLo[id]; k < N.linkHi[id]; k++) out.push(N.linkTo[k]);
  return out;
}
// does a search from ids[0] (along the links, or against them) reach every other id within `limit` visits?
function joins(N, ids, limit, back) {
  const want = new Set(ids.slice(1)), seen = new Set([ids[0]]), q = [ids[0]], tmp = [];
  want.delete(ids[0]);
  for (let k = 0; k < q.length && want.size && seen.size <= limit; k++) {
    const next = back ? preds(N, q[k], tmp) : succs(N, q[k], tmp);
    for (const m of next) {
      if (seen.has(m) || N.dead[m]) continue;
      seen.add(m); want.delete(m); q.push(m);
    }
  }
  return want.size === 0;
}

// ------------------------------------------------------------------ at runtime (one per Destructibles)
export class HeavyBlasts {
  constructor(dx) { this.dx = dx; this.open = false; this.force = -1; this.pinned = { load: 0, cargo: 0, route: 0 }; }

  // after the map's objects exist (src/destruct.js onMap): mark heavy objects, pin the ones that must stay
  onMap() {
    const dx = this.dx, g = dx.game, defs = dx.defs, solids = g.physics.solids;
    this.pinned = { load: 0, cargo: 0, route: 0 };
    this.any = false;
    const glass = defs.map((d, i) => i).filter((i) => defs[i].kind === 'glass' || defs[i].kind === 'glassware');
    for (const d of defs) {
      if (!isHeavyKind(d.kind)) continue;
      d.heavy = true;
      if (d.kind === 'wreck') continue;
      this.any = true;
      // bullets do nothing to it: no hit dispatch, bots keep it as solid cover (src/bot_hooks.js), and bullet
      // holes stay on it (they are taken off when it breaks)
      for (const c of d.cols || [d.collider]) { dx.byCollider.delete(c); c.breakable = false; }
      d.pinned = this._pin(d, solids, g);
      if (d.pinned) this.pinned[d.pinned]++;
      // glass set into the prop (a shelter's panes) goes with it
      const b = d.box;
      d.inside = glass.filter((i) => { const q = defs[i].box, cx = (q.minX + q.maxX) / 2, cy = (q.minY + q.maxY) / 2, cz = (q.minZ + q.maxZ) / 2;
        return cx > b.minX - 0.05 && cx < b.maxX + 0.05 && cy > b.minY - 0.05 && cy < b.maxY + 0.05 && cz > b.minZ - 0.05 && cz < b.maxZ + 0.05; });
      d.carried = carried(defs, d);
    }
    if (this.any && dx.nav) {
      for (const d of defs) {
        if (!d.heavy || d.pinned || d.kind === 'wreck') continue;
        if (routeCritical(dx.nav.nav, dx.nav, solids, d.cols || [d.collider])) { d.pinned = 'route'; this.pinned.route++; }
      }
    }
  }
  _pin(d, solids, g) {
    const cols = d.cols || [d.collider];
    for (const c of cols) for (const o of solids) {
      if (cols.includes(o) || Math.abs(o.minY - c.maxY) > D.supportGap) continue;
      const ox = Math.min(o.maxX, c.maxX) - Math.max(o.minX, c.minX), oz = Math.min(o.maxZ, c.maxZ) - Math.max(o.minZ, c.minZ);
      if (ox > 0.02 && oz > 0.02) return 'load';
    }
    const b = d.box, pad = H.pinPad;
    for (const [x, z, y] of WIND_PROPS.cargo[g.mapKey] || []) for (const s of [1, -1]) {
      const px = x * s, pz = z * s;
      if (px > b.minX - pad && px < b.maxX + pad && pz > b.minZ - pad && pz < b.maxZ + pad && Math.abs(b.maxY - y) < 0.15) return 'cargo';
    }
    return null;
  }

  // a new round: rubble clears in DxVisuals.reset (src/destruct.js reset)
  reset() {
    const r = this.dx.fx && this.dx.fx.rubble;
    if (r && r.instanceColor) { r.instanceColor.array.fill(1); r.instanceColor.needsUpdate = true; }
  }

  // a heavy object reached its level on this client (src/destruct.js _apply)
  apply(i, def, level, p, dir, silent) {
    const dx = this.dx;
    if (def.kind === 'wreck') applyWreck(dx, i, def, silent);
    else this._break(i, def, dir, silent);
    const a = dx.game.audio, snd = H.props[def.kind] && H.props[def.kind].sound;
    if (silent || !snd || !a || typeof a.destruct !== 'function') return;
    const b = def.box;
    a.destruct(snd, 1, p || { x: (b.minX + b.maxX) / 2, y: (b.minY + b.maxY) / 2, z: (b.minZ + b.maxZ) / 2 }, dx.game);
  }
  _break(i, def, dir, silent) {
    const dx = this.dx, g = dx.game, s = g.physics.solids, cols = (def.cols || [def.collider]).slice();
    dx._showProp(def, false);
    if (def.merged) dx._showPane(def, false);
    // glass set into it shatters and its glass walls go
    for (const j of def.inside || []) {
      dx._raise(j, dx.state.maxLevel(j), null, dir, silent);
      if (dx.defs[j].glassCol) cols.push(dx.defs[j].glassCol);
    }
    // light props built into it or standing on it break with it (raised locally on every client, like the glass)
    for (const j of def.carried || []) dx._raise(j, dx.state.maxLevel(j), null, dir, silent);
    for (const c of cols) { const k = s.indexOf(c); if (k >= 0) s.splice(k, 1); g.fx?.holes?.off(c); }
    if (dx.nav) for (const c of cols) dx.nav.patch(c, D.navMargin);
    dx.shade.prop(def, false, dx._propMesh(def));
    const look = H.props[def.kind] && H.props[def.kind].look;
    const surface = (def.collider || (def.cols && def.cols[0]))?.surface || null;
    dx.fx.breakProp(def.box, dx._seed(i, 1), dir, silent, look || null, surface);
  }

  // may object i take damage now? (heavy props only inside a heavy blast, a wreck only when forced)
  allows(i) {
    const d = this.dx.defs[i];
    if (!d || !d.heavy) return true;
    if (d.kind === 'wreck') return this.force === i;
    return this.open && !d.pinned;
  }

  // a heavy blast: the ordinary falloff (falloff(), with heavy props open to it), then cars and the shock wave
  blast(pos, radius, falloff) {
    this.open = true;
    try { falloff(); } finally { this.open = false; }
    wreckCars(this, pos, radius);
    this.shock(pos, radius);
  }
  // the blast sees the object's body (the point of its box nearest the blast at half its height), not only
  // its nearest point, which for a blast on the floor runs along the floor and any lip in it
  seesBody(pos, b) {
    const x = Math.max(b.minX, Math.min(b.maxX, pos.x)), z = Math.max(b.minZ, Math.min(b.maxZ, pos.z)), y = (b.minY + b.maxY) / 2;
    const l = Math.hypot(x - pos.x, y - pos.y, z - pos.z), back = Math.min(0.15, l * 0.5) / Math.max(l, 1e-3);
    return this.dx.game.physics.los(pos.x, pos.y, pos.z, x + (pos.x - x) * back, y + (pos.y - y) * back, z + (pos.z - z) * back);
  }
  // every pane (window glass and car glass) the blast sees within heavy.shock x radius shatters
  shock(pos, radius) {
    const dx = this.dx, ph = dx.game.physics, r2 = (radius * H.shock) ** 2, q = { x: 0, y: 0, z: 0 };
    for (let i = 0; i < dx.defs.length; i++) {
      const d = dx.defs[i];
      if ((d.kind !== 'glass' && d.kind !== 'vglass') || dx.state.level[i] >= dx.state.maxLevel(i)) continue;
      if (boxDist2(d.box, pos, q) >= r2) continue;
      // car glass is seen through the car's own box (its collider would hide it)
      if (d.car && d.car.col) boxDist2(d.car.col, pos, q);
      if (!seesPoint(ph, pos, q)) continue;
      const p = { x: q.x, y: q.y, z: q.z }, l = Math.hypot(q.x - pos.x, q.y - pos.y, q.z - pos.z) || 1;
      dx.damage(i, H.shockDmg, p, { x: (q.x - pos.x) / l, y: (q.y - pos.y) / l, z: (q.z - pos.z) / l });
    }
  }
  // force damage into object i (a wreck), bypassing the gate once
  forceDamage(i, amount, p, dir) {
    this.force = i;
    try { this.dx.damage(i, amount, p, dir); } finally { this.force = -1; }
  }
}
