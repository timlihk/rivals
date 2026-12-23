// Collects a map's breakable objects while it is built (maps.js calls beginWorld(b, M, bounds) first):
//   glass         every piece of every glass batch (src/destruct_glass_scan.js): flat panes in any
//                 orientation and small glassware, found when the batches are merged, so no map file changes;
//                 a glass box that collides keeps its collider (movement and nav never change);
//   light props   crates up to DESTRUCT.maxCrateSize and pallets (world.js) register their collider and
//                 put their geometry in a twin of the wood material (its own batch), so one prop's
//                 triangles are a known index range of that batch and can be collapsed when it breaks.
// finalize() keeps only props that carry nothing (a box resting on a prop makes it load-bearing: solid)
// and returns the object list (destruct_state.js defs) in build order, identical on every client.
// After the world is built, meshes whose material asks for it get a custom shadow material (wind sway)
// or leave the ambient-occlusion pass (userData.noAOMesh).
import * as THREE from 'three';
import { DESTRUCT as D } from './config_world.js';
import { isGlassMat } from './destruct_glass.js';
import { scanGlass, withinReach, mergedRanges } from './destruct_glass_scan.js';
import { tintable, rustTint, plainTint } from './map_opt.js';

const REG = new WeakMap();

export function registryOf(b) {
  while (b) {
    const r = REG.get(b);
    if (r) return r;
    b = b.base;
  }
  return null;
}
// A pane whose material is transparent glass with open space or a visible room behind it: when it shatters
// its own triangles are collapsed and no opaque shattered-window card is drawn. Decided from the material
// (userData.seeThroughPane, set by src/peak_arch_mats.js glazing()), never from the map id; opaque facade
// glass (M.glass, M.windowGlass, town M.sash) keeps the old shattered card because a closed wall stands behind it.
export function paneSeeThrough(mat) { return !!(mat && mat.userData && mat.userData.seeThroughPane === true); }
// A smoke or steam source for the atmosphere (src/weather_atmos.js); a no-op on a builder without a registry.
export function registerSmoke(b, x, y, z, steam = false) { const r = REG.get(b); if (r) r.smokes.push({ x, y, z, steam: !!steam }); }

export function beginWorld(b, M, bounds = null) {
  if (REG.has(b)) return REG.get(b);
  const r = new Registry(b, M);
  r.bounds = bounds;
  REG.set(b, r);
  const box = b.box, build = b.build;
  // a glass box that collides: remember its collider (it stays for movement; bullets pass once it is broken)
  b.box = function (mat, x, y, z, w, h, d, o = {}) {
    const n = this.colliders ? this.colliders.length : 0;
    const g = box.call(this, mat, x, y, z, w, h, d, o);
    if (g && o.collide !== false && this.colliders && this.colliders.length > n && isGlassMat(mat, M)) r.glassCols.set(g, this.colliders[this.colliders.length - 1]);
    // what the registry found before BREAKALL (a thin, level, non-colliding box of the shared glass): audit only
    if (g && o.collide === false && !o.ry && mat && (mat === M.glass || mat === M.windowGlass || mat.userData?.breakablePane) && (w <= 0.1 || d <= 0.1) && h > 0.1) r.legacy.add(g);
    return g;
  };
  b.build = function () {
    if (r.sliced) return build.call(this); // inside buildAsync: its wrapper below does the before/after
    r.beforeBuild();
    const group = build.call(this);
    r.afterBuild(group);
    return group;
  };
  // the sliced build used at match start must register the same panes, props and wind shadows
  const buildAsync = b.buildAsync;
  if (buildAsync) b.buildAsync = async function (...args) {
    r.beforeBuild();
    r.sliced = true;
    let group;
    try { group = await buildAsync.apply(this, args); } finally { r.sliced = false; }
    r.afterBuild(group);
    return group;
  };
  return r;
}

// the twin of a material for breakable props (same look, its own batch); M.wood -> one shared twin
const TWINS = new WeakMap();
// A prop builder (b, ...args) wrapped so that what it draws and the one collider it makes become a light prop
// of `kind` (DESTRUCT[kind]): a map registers its bins with one line, its drawing code stays as it was.
export function lightProp(kind, build) {
  return function (b, ...args) {
    const reg = registryOf(b);
    if (!reg) return build(b, ...args);
    const root = reg.b, collider = root.collider, cols = [];
    let out;
    root.collider = function (...c) { const r = collider.apply(this, c); cols.push(r); return r; };
    try { var geos = reg.capture(() => { out = build(b, ...args); }); } finally { root.collider = collider; }
    if (cols.length === 1 && cols[0]) reg.light(kind, cols[0], geos);
    return out;
  };
}

// A non-colliding light prop builder (b, ...args): its drawn geometries become a breakable box-hit prop of `kind`.
export function lightDecor(kind, build) {
  return function (b, ...args) {
    const reg = registryOf(b);
    if (!reg) return build(b, ...args);
    let out;
    const geos = reg.capture(() => { out = build(b, ...args); });
    reg.decor(kind, geos);
    return out;
  };
}

function geosBox(geos) {
  let minX = Infinity, minY = Infinity, minZ = Infinity, maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  for (const g of geos) {
    if (!g || !g.attributes || !g.attributes.position) continue;
    if (!g.boundingBox) g.computeBoundingBox();
    const b = g.boundingBox;
    if (!b || b.isEmpty()) continue;
    if (b.min.x < minX) minX = b.min.x; if (b.min.y < minY) minY = b.min.y; if (b.min.z < minZ) minZ = b.min.z;
    if (b.max.x > maxX) maxX = b.max.x; if (b.max.y > maxY) maxY = b.max.y; if (b.max.z > maxZ) maxZ = b.max.z;
  }
  return Number.isFinite(minX) ? { minX, minY, minZ, maxX, maxY, maxZ } : null;
}

function fillColor(geo, rgb, rust) {
  const n = geo.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[3 * i] = rgb[0]; a[3 * i + 1] = rgb[1]; a[3 * i + 2] = rgb[2]; }
  geo.setAttribute('color', new THREE.BufferAttribute(a, 3));
  if (rust !== undefined) { const r = new Float32Array(n).fill(rust); geo.setAttribute('aRust', new THREE.BufferAttribute(r, 1)); }
}

const triCount = (g) => Math.floor((g.index ? g.index.count : g.attributes.position.count) / 3);

export function twinMaterial(mat) {
  if (!mat || typeof mat.clone !== 'function') return mat;
  if (TWINS.has(mat)) return TWINS.get(mat);
  const t = mat.clone();
  if (mat.userData && mat.userData.wxK) t.userData.wxK = mat.userData.wxK; // share the wetness response
  t.userData.dxTwin = true;
  TWINS.set(mat, t);
  return t;
}

// Three drops shader callbacks when cloning. Procedural timber uses the same shader on both batches.
export function breakableFinish(mat) {
  const twin = twinMaterial(mat);
  twin.onBeforeCompile = mat.onBeforeCompile;
  twin.customProgramCacheKey = mat.customProgramCacheKey;
  return mat;
}

class Registry {
  constructor(b, M) {
    this.b = b; this.M = M;
    this.items = []; // { kind, box, ... } in build order
    this.props = [];
    this.drips = [];
    this.smokes = []; // chimneys, funnels, vents: [{ x, y, z, steam }]
    this.defs = null;
    this.mesh = null; // the merged mesh of the prop twin material (after build)
    this.glassCols = new WeakMap(); // glass geometry -> its collider
    this.forced = new WeakSet();    // geometry registered as glass by pane() although its material is not glass
    this.legacy = new WeakSet();    // glass boxes the registry already found before BREAKALL (tests, audit)
    this.glass = null;              // the scanned glass items (scanGlass)
    this.missed = {};
  }
  // a geometry that is glass although its material does not say so (the scan finds it with the rest)
  pane(x, y, z, w, h, d, mat, source) { if (source) this.forced.add(source); }
  // every glass piece of the batches, once (before the merge; or from finalize() if the world is never built)
  scanGlass() {
    if (this.glass) return this.glass;
    const { items, missed } = scanGlass(this.b.batches, this.M, { forced: this.forced, colliders: this.glassCols });
    for (const it of items) if (this.legacy.has(it.source) || this.forced.has(it.source)) it.legacy = true;
    this.missed = missed;
    this.glass = items;
    return items;
  }
  // Everything fn() adds to the builder (any material; a placed model's parts too), as a list of geometries.
  // Read from the batches themselves (what was there before and after), since a tint wrapper round b.add
  // may put a different geometry or material in the batch than the one passed in. A builder only appends to
  // its batches while a map is drawn, so each batch's length before fn() marks where the new ones start (a
  // map builds hundreds of light props: a copy of every geometry per capture cost ~30% of school's build);
  // a batch array that fn() replaced is compared in full.
  capture(fn) {
    const before = new Map();
    for (const [mat, geos] of this.b.batches) before.set(mat, [geos, geos.length]);
    fn();
    const got = [];
    for (const [mat, geos] of this.b.batches) {
      const was = before.get(mat);
      if (!was) { for (const g of geos) got.push(g); continue; }
      const [arr, n] = was;
      if (arr === geos) { for (let k = n; k < geos.length; k++) got.push(geos[k]); continue; }
      const old = new Set(arr.slice(0, n));
      for (const g of geos) if (!old.has(g)) got.push(g);
    }
    return got;
  }
  // a light prop drawn with any materials (bin, tyre stack): before the merge its geometries move to twin
  // batches (beforeBuild); it breaks by dropping its own triangles there (geo.userData.dxPiece, like glassware)
  light(kind, collider, geos) {
    if (!collider || !geos.length) return;
    const it = { kind, collider, box: collider, geos: [], sources: geos, breakable: true };
    collider.breakable = true;
    this.items.push(it);
    this.props.push(it);
  }
  // a light prop: its collider, the material its geometry went into (a twin) and those geometries
  prop(kind, collider, mat, geos) {
    const it = { kind, collider, mat, geos, box: collider, breakable: true };
    collider.breakable = true; // impact decals stay off it (src/impact_material.js)
    this.items.push(it);
    this.props.push(it);
  }
  // a non-colliding light prop (pot, crockery, chair, screen, lamp fitting): hit via PaneGrid, triangles collapse
  decor(kind, geos) {
    if (!geos || !geos.length) return;
    const box = geosBox(geos);
    if (!box) return;
    const it = { kind, box, geos: [], sources: geos, boxHit: true, seeThrough: true, breakable: true };
    this.items.push(it);
    this.props.push(it);
  }
  // an instanced traffic cone in LooseCones (zero extra draw calls; broken instance scales to zero)
  cone(coneIdx, x, z) {
    const it = { kind: 'cone', coneIdx, geos: [], box: { minX: x - 0.18, minY: 0, minZ: z - 0.18, maxX: x + 0.18, maxY: 0.52, maxZ: z + 0.18 }, boxHit: true, breakable: true };
    this.items.push(it);
    this.props.push(it);
  }

  // which props carry another box (then they stay solid), and the object list
  finalize(colliders) {
    if (this.defs) return this.defs;
    for (const p of this.props) {
      const c = p.collider;
      if (!c) {
        if (this.bounds && p.box && !withinReach({ c: [(p.box.minX + p.box.maxX) / 2, (p.box.minY + p.box.maxY) / 2, (p.box.minZ + p.box.maxZ) / 2] }, this.bounds)) p.breakable = false;
        continue;
      }
      for (const o of colliders) {
        if (o === c || Math.abs(o.minY - c.maxY) > D.supportGap) continue;
        const ox = Math.min(o.maxX, c.maxX) - Math.max(o.minX, c.minX), oz = Math.min(o.maxZ, c.maxZ) - Math.max(o.minZ, c.minZ);
        if (ox > 0.02 && oz > 0.02) { p.breakable = false; break; }
      }
      if (!p.breakable) c.breakable = false;
    }
    // a piece of glass that a light prop already owns (a lamp fitting's globe) breaks with that prop only: two
    // objects saving and restoring the same triangles would restore one of them collapsed after a reset
    const owned = new Set(this.props.flatMap((p) => p.sources || []));
    const glass = this.scanGlass().filter((it) => {
      if (owned.has(it.source)) { this.missed.owned = (this.missed.owned || 0) + 1; return false; }
      const keep = withinReach(it, this.bounds);
      if (!keep) this.missed.backdrop = (this.missed.backdrop || 0) + 1;
      return keep;
    });
    this.defs = this.items.filter((it) => it.breakable).concat(glass);
    for (const it of this.defs) if (it.sources) {
      const ranges = [].concat(...it.sources.map((g) => mergedRanges({ source: g, runs: [[0, triCount(g)]] })));
      it.merged = ranges[0] || null;
      if (ranges.length > 1) it.extra = ranges.slice(1);
      delete it.sources;
    }
    for (const it of glass) {
      // triangle ranges of this piece in the merged batch (src/geo.js dxPiece), and a glassware's cork, lid, label
      const ranges = mergedRanges(it).concat(...(it.parts || []).map(mergedRanges));
      it.merged = ranges[0] || null;
      if (ranges.length > 1) it.extra = ranges.slice(1);
      delete it.source; delete it.parts;
    }
    return this.defs;
  }

  // index ranges of the prop geometries inside the twin batch, before WorldBuilder merges it
  beforeBuild() {
    this.scanGlass();
    // a light prop's triangles move to a twin of their material (one extra batch per material, which no
    // later merge touches: src/map_opt.js, src/render_static_batches.js skip dxTwin), so they can be dropped
    const light = new Set();
    for (const p of this.props) if (p.sources) for (const g of p.sources) { g.userData = { ...g.userData }; light.add(g); }
    if (light.size) {
      // Coalesce multiple shared paint-rust or plain-steel light-prop materials into one vertex-tinted twin each
      // so maps without map-wide tint redirects stay within the <= +2 draw-call budget.
      const entries = [...this.b.batches].map(([mat, geos]) => {
        if (mat.userData && mat.userData.dxTwin) return null;
        const moving = geos.filter((g) => light.has(g));
        if (!moving.length) return null;
        const rest = geos.filter((g) => !light.has(g));
        return { mat, moving, rest };
      }).filter(Boolean);
      const rustShared = entries.filter((e) => e.rest.length && !e.mat.vertexColors && e.mat.userData?.aoKey === 'paint-rust' && e.moving.every(tintable));
      const steelShared = entries.filter((e) => e.rest.length && !e.mat.vertexColors && !e.mat.map && !e.mat.normalMap && e.mat.userData?.aoKey?.startsWith('simple') && e.mat.metalness > 0 && e.moving.every(tintable));
      let rustBatch = null, steelBatch = null;
      for (const { mat, moving, rest } of entries) {
        if (rest.length && (mat.alphaTest > 0 || mat.transparent || mat.userData?.noShadow || (mat.emissiveIntensity > 0.5 && !mat.map && mat.userData?.aoKey === 'simple'))) {
          if (mat.userData) { mat.userData.dxPanes = true; mat.userData.noAOMesh = true; mat.userData.noShadow = true; }
          continue; // stay in existing batch (+0 draw calls)
        }
        if (rustShared.length > 1 && rustShared.includes(entries.find((x) => x.mat === mat))) {
          if (!rustBatch) { rustBatch = rustTint(mat); rustBatch.userData.dxTwin = true; }
          const rgb = [mat.color.r, mat.color.g, mat.color.b];
          for (const g of moving) fillColor(g, rgb, 0.85);
          this.b.batches.set(mat, rest);
          this.b.batches.set(rustBatch, (this.b.batches.get(rustBatch) || []).concat(moving));
          continue;
        }
        if (steelShared.length > 1 && steelShared.includes(entries.find((x) => x.mat === mat))) {
          if (!steelBatch) { steelBatch = plainTint(mat); steelBatch.userData.dxTwin = true; }
          const rgb = [mat.color.r, mat.color.g, mat.color.b];
          for (const g of moving) fillColor(g, rgb);
          this.b.batches.set(mat, rest);
          this.b.batches.set(steelBatch, (this.b.batches.get(steelBatch) || []).concat(moving));
          continue;
        }
        const twin = twinMaterial(mat);
        if (twin === mat) continue; // a stand-in material that cannot be cloned (tests): stays where it is
        breakableFinish(mat);
        if (rest.length) this.b.batches.set(mat, rest); else this.b.batches.delete(mat);
        const into = this.b.batches.get(twin) || [];
        this.b.batches.set(twin, into.concat(moving));
      }
    }
    const twins = new Set(this.props.map((p) => p.mat));
    this.ranges = new Map();
    for (const mat of twins) {
      const geos = this.b.batches.get(mat);
      if (!geos) continue;
      const indexed = geos.every((g) => g.index);
      let at = 0;
      for (const g of geos) {
        const n = indexed ? g.index.count : (g.index ? g.index.count : g.attributes.position.count);
        this.ranges.set(g, [at, n, indexed]);
        at += n;
      }
    }
    for (const p of this.props) {
      const rs = p.geos.map((g) => this.ranges.get(g)).filter(Boolean);
      if (!rs.length) { p.range = null; continue; }
      const start = Math.min(...rs.map((x) => x[0])), end = Math.max(...rs.map((x) => x[0] + x[1]));
      p.range = [start, end - start, rs[0][2]];
    }
  }
  afterBuild(group) {
    this.meshes = new Map();
    for (const o of group.children) {
      if (!o.isMesh) continue;
      const m = o.material;
      if (m.userData.dxTwin) this.meshes.set(m, o);
      if (m.userData.windDepth) { o.customDepthMaterial = m.userData.windDepth; o.castShadow = true; }
      if (m.userData.noAOMesh) o.userData.noAO = true;
      if (m.userData.noCast) o.castShadow = false;
      if (m.userData.noCull) o.frustumCulled = false; // vertex-animated (flags): the batch bounds do not cover the motion
    }
    group.userData.destruct = this;
  }
}
