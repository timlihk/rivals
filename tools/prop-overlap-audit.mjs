// Headless prop placement audit for RIVALS maps.
// Builds maps in plain Node (reusing the same asset-stub approach as test/helpers/map_harness.mjs)
// and reports per-map:
//   - overlaps: distinct placed objects interpenetrating > 5 cm on X, Y and Z (stacking is fine)
//   - floats:   grounded objects whose base sits > 5 cm above the surface beneath them
//   - sinks:    grounded objects whose base sits > 10 cm below the surface beneath them
//   - oob:      playable-area props placed outside map.bounds
//
// CLI: node tools/prop-overlap-audit.mjs [--map=namwai] [--json] [--all]
import { registerHooks } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import * as THREE from 'three';

export const THRESHOLDS = {
  overlap: 0.05,
  float: 0.05,
  sink: 0.10,
  oobMargin: 0.15,
};

// Object-builder functions wrapped at module-load time so every geometry & collider emitted inside
// a call is grouped into one logical placed object (nested calls roll up into the outer object).
const WRAP_FNS = {
  'world.js': ['crate', 'barrel', 'barrier', 'block', 'pallet', 'tyres', 'cone', 'reel', 'catwalk', 'stairs', 'lampPost', 'groundLine'],
  'props_container.js': ['container'],
  'props_industrial.js': ['gantryCrane', 'shed'],
  'prefabs.js': ['woodRail', 'bollard', 'hut', 'boat', 'car', 'guardrail', 'truss', 'cable', 'pylon', 'stoneWall', 'awning'],
  'prefabs_large.js': ['wallRun', 'solidStairs', 'ramp', 'sandbags', 'boulder', 'fence'],
  'props_port.js': ['cargoShed', 'quayEdge', 'ship', 'cargoBlock'],
  'props_town.js': ['house', 'closedBlock', 'church', 'fountain', 'rowFronts'],
  'props_street.js': ['kerb', 'bench', 'bin', 'planter', 'signPost'],
  'props_site.js': ['tyreStack'],
  'props_bridge.js': ['deckDetail', 'riverBanks', 'officeBlock'],
  'props_decals.js': ['stain', 'tyreMarks', 'grate', 'bayNumber'],
  'props_wind.js': ['addFlags'],
  'props_wind_fabric.js': ['cargo', 'awningCloth'],
  'vehicle_real_hook.js': ['boxTruckSmart', 'placeVehicleSmart'],
  'hk_props.js': ['guardrail', 'waterBarriers', 'hoarding', 'streetLamp', 'bollard', 'litterBin'],
  'hk_trees.js': ['tree'],
  'hk_signs.js': ['signPost', 'roadText'],
  'hk_vehicles.js': ['taxi', 'tram', 'bus'],
  'hk_furniture.js': ['busShelter'],
  'hk_square.js': ['shelter', 'pool', 'bed', 'station'],
  'hk_bridge.js': ['footbridge'],
  'namwai_props.js': ['park', 'stop', 'sign', 'toilet', 'rack', 'addCover', 'addBikes', 'addPots'],
  'namwai_plants.js': ['bamboo', 'banana', 'papaya', 'shrub', 'plot'],
  'school_props.js': ['scPlanter', 'scBench', 'scVending', 'scNotice', 'scStore', 'scHoop', 'scBus', 'scPavilion', 'scCanopy'],
  'school_furniture.js': ['scDesk', 'scLabBench', 'scLockers', 'scCanteenTable', 'scBookcase', 'scTable', 'scBlock'],
  'peak_tram.js': ['tramCar'],
  'peak_walk.js': ['bench', 'banyanTree'],
  'peak_road.js': ['pavilion', 'doubleDeckBus', 'hkTaxi', 'minibus', 'busShelter'],
  'peak_cover.js': ['planterBox', 'infoKiosk', 'flagpole', 'orientationDial'],
  'peak_signs.js': ['streetSignPost'],
};

// Backdrop / scenery wrapper functions: objects created inside these are marked `scenery: true`.
const SCENERY_FNS = {
  'map_pier.js': ['farShore'],
  'map_port.js': ['landside'],
  'map_town.js': ['skyline'],
  'namwai_backdrop.js': ['buildBackdrop'],
  'school_backdrop.js': ['buildBackdrop'],
  'peak_backdrop.js': ['buildBackdrop'],
  'namwai_edges.js': ['buildEdges'],
  'hk_edges.js': ['buildEdges'],
  'props_wind.js': ['addFlags'],
};

// Approximate dimensions for GLB-only props stubbed in Node (half-extents + height) so placeProp()
// calls without procedural fallbacks are still audited.
const GLB_PROP_SIZE = {
  jerrycan: [0.34, 0.46, 0.18],
  cement_bag: [0.68, 0.18, 0.44],
  lifebuoy: [0.76, 0.76, 0.14],
  buoy: [1.4, 2.8, 1.4],
  weed_a: [0.22, 0.25, 0.22],
  weed_b: [0.22, 0.25, 0.22],
  weed_c: [0.22, 0.25, 0.22],
  weed_d: [0.22, 0.25, 0.22],
  weed_e: [0.22, 0.25, 0.22],
  shrub: [0.6, 0.5, 0.6],
  trashbag: [0.55, 0.6, 0.55],
  rock: [0.3, 0.18, 0.3],
};

// Kinds that are surfaces / decals / sky / boundary / intentional backdrops (exempt from certain checks).
const DECAL_KINDS = new Set(['groundLine', 'stain', 'tyreMarks', 'grate', 'bayNumber', 'roadText', 'deckDetail', 'pool']);
const SURFACE_KINDS = new Set(['terrace', 'slopeRamp', 'screeApron', 'spoilSlope', 'kerb', 'sidewalk', 'ground', 'platform']);
const AIRBORNE_KINDS = new Set([
  'cable', 'truss', 'conveyor', 'footbridge', 'catwalk', 'rack', 'cargo', 'awningCloth',
  'addFlags', 'lifebuoy', 'signFace', 'signal', 'overhead',
]);
const WATER_KINDS = new Set(['boat', 'ship', 'buoy', 'quayEdge', 'pylon']);
const SCENERY_KINDS = new Set([
  'shed', 'officeBlock', 'riverBanks', 'rowFronts', 'cargoBlock', 'arcade', 'tiers',
  'farShore', 'landside', 'skyline', 'rim', 'buildBackdrop', 'buildEdges', 'addFlags',
]);

let hooksInstalled = false;
let mapEnv = null;

function installHooks() {
  if (hooksInstalled) return;
  hooksInstalled = true;
  const ASSET = /\.(glb|hdr|bin|jpe?g|png|webp)$/, BINARY = /\.(glb|hdr|bin)$/;
  registerHooks({
    resolve(spec, ctx, next) {
      if (ASSET.test(spec)) return { url: 'stub:' + spec, shortCircuit: true };
      return next(spec, ctx);
    },
    load(url, ctx, next) {
      if (url.startsWith('stub:')) {
        return { format: 'module', source: BINARY.test(url) ? 'export default new Uint8Array(0);' : 'export default "";', shortCircuit: true };
      }
      const res = next(url, ctx);
      if (!url.startsWith('file://') || !res || !res.source) return res;
      const base = path.basename(fileURLToPath(url));
      const fns = WRAP_FNS[base];
      const scFns = SCENERY_FNS[base];
      if (!fns && !scFns && base !== 'assets_props.js') return res;
      let src = typeof res.source === 'string' ? res.source : Buffer.from(res.source).toString('utf8');
      if (fns) {
        for (const fn of fns) {
          const re = new RegExp(`^(export\\s+)?function\\s+${fn}\\s*\\(`, 'm');
          src = src.replace(re, (_, exp) =>
            `${exp || ''}function ${fn}(...__a){return globalThis.__auditScope?globalThis.__auditScope(${JSON.stringify(fn)},${JSON.stringify(base)},__a,()=>__aud_${fn}(...__a)):__aud_${fn}(...__a);}function __aud_${fn}(`);
        }
      }
      if (scFns) {
        for (const fn of scFns) {
          if (fns && fns.includes(fn)) continue;
          const re = new RegExp(`^(export\\s+)?function\\s+${fn}\\s*\\(`, 'm');
          src = src.replace(re, (_, exp) =>
            `${exp || ''}function ${fn}(...__a){return globalThis.__auditScenery?globalThis.__auditScenery(${JSON.stringify(fn)},()=>__auds_${fn}(...__a)):__auds_${fn}(...__a);}function __auds_${fn}(`);
        }
      }
      if (base === 'assets_props.js') {
        src = src.replace(
          /^export\s+function\s+placeProp\s*\(/m,
          'export function placeProp(...__a){if(globalThis.__auditPlaceProp)globalThis.__auditPlaceProp(...__a);return __aud_placeProp(...__a);}function __aud_placeProp('
        );
      }
      return { ...res, source: src };
    },
  });
}

function setupDomStub() {
  const noop = () => {};
  const ctx2d = new Proxy({}, {
    get: (t, k) => (k in t ? t[k] : (typeof k === 'string' && k.startsWith('create') ? () => ({ addColorStop: noop }) : noop)),
    set: () => true,
  });
  globalThis.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => ctx2d }) };
}

function fakeMaterials() {
  const cache = new Map();
  const mat = (key) => {
    if (!cache.has(key)) {
      const f = () => mat(key + '()');
      f.userData = {};
      f.clone = () => mat(key + '+');
      f.color = { multiplyScalar: noop, setRGB: noop, copy: noop };
      f.emissive = { setRGB: noop };
      cache.set(key, f);
    }
    return cache.get(key);
  };
  const noop = () => {};
  return new Proxy({}, { get: (t, k) => (k === 'tick' ? noop : mat(String(k))) });
}

function boxFromGeo(geo) {
  if (!geo || !geo.attributes || !geo.attributes.position) return null;
  geo.computeBoundingBox();
  const bb = geo.boundingBox;
  if (!bb || !isFinite(bb.min.x)) return null;
  return { minX: bb.min.x, minY: bb.min.y, minZ: bb.min.z, maxX: bb.max.x, maxY: bb.max.y, maxZ: bb.max.z };
}

function emptyBox() {
  return { minX: Infinity, minY: Infinity, minZ: Infinity, maxX: -Infinity, maxY: -Infinity, maxZ: -Infinity };
}

function unionBox(dst, b) {
  if (!b) return;
  if (b.minX < dst.minX) dst.minX = b.minX;
  if (b.minY < dst.minY) dst.minY = b.minY;
  if (b.minZ < dst.minZ) dst.minZ = b.minZ;
  if (b.maxX > dst.maxX) dst.maxX = b.maxX;
  if (b.maxY > dst.maxY) dst.maxY = b.maxY;
  if (b.maxZ > dst.maxZ) dst.maxZ = b.maxZ;
}

function overlap3D(a, b) {
  const ox = Math.min(a.maxX, b.maxX) - Math.max(a.minX, b.minX);
  if (ox <= 0) return null;
  const oz = Math.min(a.maxZ, b.maxZ) - Math.max(a.minZ, b.minZ);
  if (oz <= 0) return null;
  const oy = Math.min(a.maxY, b.maxY) - Math.max(a.minY, b.minY);
  if (oy <= 0) return null;
  return { ox, oy, oz, min: Math.min(ox, oy, oz) };
}

function isStacked(a, b, tol = 0.055) {
  return a.minY >= b.maxY - tol || b.minY >= a.maxY - tol;
}

async function ensureEnv() {
  if (mapEnv) return mapEnv;
  installHooks();
  setupDomStub();
  const { MAPS, MAP_ORDER } = await import('../src/maps.js');
  const { WorldBuilder } = await import('../src/geo.js');
  const { villageLayout } = await import('../src/namwai_layout.js');
  const { hkData } = await import('../src/hk_data.js');
  const { Tris } = await import('../src/namwai_backdrop.js');
  mapEnv = { MAPS, MAP_ORDER, WorldBuilder, villageLayout, hkData, Tris };
  return mapEnv;
}

// Record all objects placed during a map build.
async function collectMap(mapKey) {
  const { MAPS, WorldBuilder, villageLayout, Tris } = await ensureEnv();
  const map = MAPS[mapKey];
  if (!map) throw new Error(`Unknown map: ${mapKey}`);

  const objects = [];
  const allColliders = [];
  const scopeStack = [];
  let sceneryDepth = 0;
  let nextId = 1;

  const currentObj = () => (scopeStack.length ? scopeStack[scopeStack.length - 1] : null);
  const MULTI_CONTAINER = new Set(['addCover', 'addBikes', 'addPots']);

  const origTrisBox = Tris.prototype.box;
  Tris.prototype.box = function (cx, cz, w, d, y0, y1, ry = 0) {
    const obj = currentObj();
    if (obj && (obj.kind === 'addBikes' || obj.kind === 'addPots')) {
      const c = Math.abs(Math.cos(ry)), s = Math.abs(Math.sin(ry));
      const hx = (w * c + d * s) / 2, hz = (w * s + d * c) / 2;
      obj.trisBoxes.push({ minX: cx - hx, minY: y0, minZ: cz - hz, maxX: cx + hx, maxY: y1, maxZ: cz + hz, cx, cz });
    }
    return origTrisBox.call(this, cx, cz, w, d, y0, y1, ry);
  };

  globalThis.__auditScenery = (fn, run) => {
    sceneryDepth++;
    try { return run(); } finally { sceneryDepth--; }
  };

  globalThis.__auditScope = (kind, file, args, run) => {
    const isFar = kind === 'container' && args[4] && args[4].far;
    const isSkylineClosed = kind === 'closedBlock' && args[9] === false;
    const parent = currentObj();
    if (parent && !MULTI_CONTAINER.has(parent.kind)) {
      return run();
    }
    const obj = {
      id: nextId++,
      kind,
      file,
      scenery: sceneryDepth > 0 || SCENERY_KINDS.has(kind) || !!isFar || !!isSkylineClosed,
      decal: DECAL_KINDS.has(kind),
      surface: SURFACE_KINDS.has(kind),
      airborne: AIRBORNE_KINDS.has(kind),
      water: WATER_KINDS.has(kind),
      box: emptyBox(),
      pieces: [],
      colliders: [],
      hasCollider: false,
      trisBoxes: [],
    };
    scopeStack.push(obj);
    try {
      return run();
    } finally {
      scopeStack.pop();
      if (kind === 'addBikes' || kind === 'addPots') {
        const dist = kind === 'addBikes' ? 1.3 : 0.75;
        const subKind = kind === 'addBikes' ? 'bike' : 'potCluster';
        const clusters = [];
        for (const tb of obj.trisBoxes) {
          let target = clusters.find((m) => Math.hypot(m.seedX - tb.cx, m.seedZ - tb.cz) <= dist);
          if (!target) {
            target = { seedX: tb.cx, seedZ: tb.cz, box: emptyBox(), pieces: [] };
            clusters.push(target);
          }
          unionBox(target.box, tb);
          target.pieces.push(tb);
        }
        for (const c of clusters) {
          objects.push({
            id: nextId++, kind: subKind, file, scenery: false, decal: false, surface: false,
            airborne: false, water: false, box: c.box, pieces: c.pieces, colliders: [], hasCollider: false,
          });
        }
      } else if (kind === 'addCover') {
        for (const col of obj.colliders) {
          const cx = (col.minX + col.maxX) / 2, cz = (col.minZ + col.maxZ) / 2;
          const sub = {
            id: nextId++, kind: 'nwCover', file, scenery: false, decal: false, surface: false,
            airborne: false, water: false, box: { ...col }, pieces: [{ ...col }], colliders: [col], hasCollider: true,
          };
          for (const p of obj.pieces) {
            const px = (p.minX + p.maxX) / 2, pz = (p.minZ + p.maxZ) / 2;
            if (Math.hypot(px - cx, pz - cz) < 2.2) { unionBox(sub.box, p); sub.pieces.push(p); }
          }
          objects.push(sub);
        }
      } else if (isFinite(obj.box.minX)) {
        delete obj.trisBoxes;
        // Map-specific backdrop classification:
        const B = map.bounds;
        const cx = (obj.box.minX + obj.box.maxX) / 2, cz = (obj.box.minZ + obj.box.maxZ) / 2;
        if (kind === 'gantryCrane' && (cx < B.minX - 5 || cx > B.maxX + 5)) obj.scenery = true;
        if (mapKey === 'bridge' && kind === 'truss') obj.scenery = true;
        objects.push(obj);
      }
    }
  };

  globalThis.__auditPlaceProp = (b, key, x, y, z, o = {}) => {
    const def = GLB_PROP_SIZE[key];
    if (!def) return;
    const fit = o.fit;
    const s = o.s || 1;
    const w = fit ? fit[0] : def[0] * s;
    const h = fit ? fit[1] : def[1] * s;
    const d = fit ? fit[2] : def[2] * s;
    const ry = o.ry || 0;
    const c = Math.abs(Math.cos(ry)), sn = Math.abs(Math.sin(ry));
    const hx = (w * c + d * sn) / 2, hz = (w * sn + d * c) / 2;
    const box = { minX: x - hx, minY: y, minZ: z - hz, maxX: x + hx, maxY: y + h, maxZ: z + hz };
    const parent = currentObj();
    if (parent && !MULTI_CONTAINER.has(parent.kind)) {
      unionBox(parent.box, box);
      parent.pieces.push(box);
      return;
    }
    objects.push({
      id: nextId++,
      kind: 'prop:' + key,
      file: 'placeProp',
      scenery: sceneryDepth > 0 || key === 'buoy' || key === 'lifebuoy',
      decal: false,
      surface: false,
      airborne: key === 'lifebuoy',
      water: key === 'buoy',
      box,
      pieces: [box],
      colliders: [],
      hasCollider: false,
    });
  };

  const origAdd = WorldBuilder.prototype.add;
  const origCollider = WorldBuilder.prototype.collider;
  const origBox = WorldBuilder.prototype.box;

  // Track which WorldBuilder instances are active for this map build (handles hkcentral's scratch builder).
  const activeBuilders = new Set();
  const unclaimedBoxes = [];
  const unclaimedColliders = [];

  let boxHasCol = false;
  WorldBuilder.prototype.box = function (mat, x, y, z, w, h, d, o = {}) {
    const prev = boxHasCol;
    boxHasCol = o.collide !== false;
    try { return origBox.call(this, mat, x, y, z, w, h, d, o); } finally { boxHasCol = prev; }
  };

  WorldBuilder.prototype.add = function (mat, geo) {
    activeBuilders.add(this);
    if (geo?.userData?.lightSkirt) return origAdd.call(this, mat, geo);
    const obj = currentObj();
    const bb = boxFromGeo(geo);
    if (bb) {
      bb._col = boxHasCol;
      if (obj) {
        if (obj.kind !== 'addBikes' && obj.kind !== 'addPots') {
          unionBox(obj.box, bb);
          obj.pieces.push(bb);
        }
      } else {
        unclaimedBoxes.push({ box: bb, scenery: sceneryDepth > 0 });
      }
    }
    return origAdd.call(this, mat, geo);
  };

  WorldBuilder.prototype.collider = function (minX, minY, minZ, maxX, maxY, maxZ, o = {}) {
    const col = origCollider.call(this, minX, minY, minZ, maxX, maxY, maxZ, o);
    allColliders.push(col);
    const obj = currentObj();
    if (obj) {
      obj.colliders.push(col);
      obj.hasCollider = true;
      unionBox(obj.box, col);
    } else {
      unclaimedColliders.push(col);
    }
    return col;
  };

  // Run build with fresh fake materials (busts hkcentral's WeakMap cache per run!).
  const wb = new WorldBuilder();
  const M = fakeMaterials();
  const warn = console.warn;
  console.warn = () => {};
  try {
    map.build(wb, M, new Proxy({}, { get: () => null }));
  } finally {
    console.warn = warn;
    WorldBuilder.prototype.add = origAdd;
    WorldBuilder.prototype.collider = origCollider;
    WorldBuilder.prototype.box = origBox;
    Tris.prototype.box = origTrisBox;
    delete globalThis.__auditScope;
    delete globalThis.__auditScenery;
    delete globalThis.__auditPlaceProp;
  }

  // Classify unclaimed colliders (ground slabs, boundary walls, perimeter walls, bridge sidewalks,
  // namwai houses, hkcentral buildings/podium/kerbs, etc.).
  const B = map.bounds;
  const structures = [];
  const groundColliders = [];
  const plantStems = objects.filter((o) => o.kind === 'bamboo' || o.kind === 'banana' || o.kind === 'papaya');
  for (const c of unclaimedColliders) {
    // Attach Nam Wai plant stem() colliders (added immediately after bamboo/banana/papaya) to their plant.
    if (mapKey === 'namwai' && c.surface === 'wood') {
      const cx = (c.minX + c.maxX) / 2, cz = (c.minZ + c.maxZ) / 2;
      const owner = plantStems.find((p) => {
        const px = (p.box.minX + p.box.maxX) / 2, pz = (p.box.minZ + p.box.maxZ) / 2;
        return Math.hypot(cx - px, cz - pz) < 0.8;
      });
      if (owner) {
        owner.colliders.push(c);
        owner.hasCollider = true;
        continue;
      }
    }
    const w = c.maxX - c.minX, h = c.maxY - c.minY, d = c.maxZ - c.minZ;
    // Boundary wall (bulletPass, outside bounds edge)
    const isBoundary = c.bulletPass && h >= 4 && (w < 1 || d < 1);
    if (isBoundary) continue;
    // Flat ground slab or terrain cell collider (maxY <= 0.02 and minY < -0.5, or namwai terrain boxes)
    const isBaseFloor = c.minY <= -0.5 && c.maxY <= 0.02 && w * d > 100;
    const isNamwaiTerrain = mapKey === 'namwai' && c.minY <= -1.0 && c.maxY <= 25 && (c.surface === 'grass' || c.surface === 'asphalt' || c.surface === 'gravel' || (c.surface === 'concrete' && h > 1.5 && c.maxY < 10 && w * d >= 0.25));
    // Bridge sidewalk or HK Central kerb (low flat walkable strip)
    const isSidewalk = h <= 0.22 && c.minY >= -0.05 && c.maxY <= 0.22 && (w > 4 || d > 4);
    if (isBaseFloor || isNamwaiTerrain) {
      groundColliders.push(c);
      continue;
    }
    if (isSidewalk) {
      groundColliders.push(c);
      objects.push({
        id: nextId++, kind: 'sidewalk', file: 'unclaimed', scenery: false, decal: false, surface: true,
        airborne: false, water: false, box: { ...c }, pieces: [{ ...c }], colliders: [c], hasCollider: true,
      });
      continue;
    }
    // Tall/solid structure collider (building, house, wall, column, cabinet, stair, plinth, etc.)
    structures.push({
      id: nextId++, kind: 'structure', file: 'unclaimed', scenery: false, decal: false, surface: false,
      airborne: false, water: false, box: { ...c }, pieces: [{ ...c }], colliders: [c], hasCollider: true,
    });
  }

  // Extra visual supporting surfaces (wall copings, nullah footbridge kerbs).
  const extraSurfaces = unclaimedBoxes.filter((u) => !u.scenery).map((u) => u.box);
  let groundHeightAt = () => 0;
  if (mapKey === 'namwai') {
    const L = villageLayout();
    groundHeightAt = (x, z) => L.ground.heightAt(x, z);
    const N = L.nullah;
    if (N && N.bridges) {
      const halfB = (N.bridgeW || 2.8) / 2;
      for (const bz of N.bridges) {
        const yDeck = Math.max(L.ground.heightAt(N.x0 - 0.5, bz), L.ground.heightAt(N.x1 + 0.5, bz)) + 0.05;
        const bx0 = N.x0 - 0.7, bx1 = N.x1 + 0.7, bz0 = bz - halfB, bz1 = bz + halfB;
        extraSurfaces.push({ minX: bx0, minY: yDeck, minZ: bz0, maxX: bx1, maxY: yDeck + 0.14, maxZ: bz0 + 0.16 });
        extraSurfaces.push({ minX: bx0, minY: yDeck, minZ: bz1 - 0.16, maxX: bx1, maxY: yDeck + 0.14, maxZ: bz1 });
      }
    }
  }

  return { map, mapKey, bounds: B, objects, structures, groundColliders, allColliders, extraSurfaces, groundHeightAt };
}

// Compute supporting surface Y beneath an object's base footprint (for floats) and at its center (for sinks).
function supportingSurfaceY(ctx, obj) {
  const myCols = new Set(obj.colliders);
  // Visual base minY (excludes collider y-0.05 padding on sloped terrain)
  let visMinY = Infinity;
  for (const p of obj.pieces) if (p.minY < visMinY) visMinY = p.minY;
  if (!isFinite(visMinY)) visMinY = obj.box.minY;
  // For stairs/watchtower, diagonal stair stringers dip ~0.3m below y0; use a 0.35m band for base pieces
  const band = (obj.kind === 'stairs' || obj.kind === 'watchtower') ? 0.38 : 0.18;
  const basePieces = obj.pieces.filter((p) => p.minY <= visMinY + band);
  const baseBox = emptyBox();
  for (const p of (basePieces.length ? basePieces : [obj.box])) unionBox(baseBox, p);
  const cx = (baseBox.minX + baseBox.maxX) / 2;
  const cz = (baseBox.minZ + baseBox.maxZ) / 2;
  const ix = (baseBox.maxX - baseBox.minX) * 0.42;
  const iz = (baseBox.maxZ - baseBox.minZ) * 0.42;
  const pts = [[cx, cz], [cx - ix, cz], [cx + ix, cz], [cx, cz - iz], [cx, cz + iz], [cx - ix, cz - iz], [cx + ix, cz + iz]];

  const surfaceAtPt = (px, pz, allowLowAbove) => {
    let surf = ctx.groundHeightAt(px, pz);
    for (const c of ctx.allColliders) {
      if (myCols.has(c) || c.bulletPass) continue;
      if (px < c.minX - 0.04 || px > c.maxX + 0.04 || pz < c.minZ - 0.04 || pz > c.maxZ + 0.04) continue;
      const ch = c.maxY - c.minY;
      const isLowSurface = allowLowAbove && ch <= 0.35 && c.maxY <= obj.box.maxY - 0.05;
      const isBelowBase = c.maxY <= visMinY + (obj.kind === 'stairs' || obj.kind === 'watchtower' ? 0.35 : 0.08);
      if ((isBelowBase || isLowSurface) && c.maxY > surf) surf = c.maxY;
    }
    for (const s of ctx.extraSurfaces) {
      if (px < s.minX - 0.04 || px > s.maxX + 0.04 || pz < s.minZ - 0.04 || pz > s.maxZ + 0.04) continue;
      if (s.maxY <= visMinY + 0.08 && s.maxY > surf) surf = s.maxY;
    }
    for (const other of ctx.objects) {
      if (other.id === obj.id || other.decal || other.airborne || other.hasCollider) continue;
      const b = other.box;
      if (px < b.minX - 0.04 || px > b.maxX + 0.04 || pz < b.minZ - 0.04 || pz > b.maxZ + 0.04) continue;
      if (b.maxY <= visMinY + 0.08 && b.maxY > surf) surf = b.maxY;
    }
    return surf;
  };

  let bestSupport = -Infinity;
  for (const [px, pz] of pts) {
    const s = surfaceAtPt(px, pz, false);
    if (s > bestSupport) bestSupport = s;
  }
  const centerSurf = surfaceAtPt(cx, cz, true);
  return { visMinY, bestSupport: isFinite(bestSupport) ? bestSupport : centerSurf, centerSurf };
}

// Check if two objects are an intentionally paired fixture (e.g. fence on wall, crane on crane rails,
// lamp pool under lamp, kerb against road, building detail).
function isIntentionalPair(a, b, mapKey) {
  const pair = [a.kind, b.kind].sort().join('+');
  // Stairs meeting catwalk, ramp meeting terrace/spoilSlope, scree meeting terrace
  if (pair === 'catwalk+stairs' || pair === 'slopeRamp+terrace' || pair === 'screeApron+terrace') return true;
  if (pair === 'slopeRamp+spoilSlope' || pair === 'spoilSlope+spoilSlope') return true;
  // Ramp meeting container (stairs onto a container roof)
  if (pair === 'container+stairs' || pair === 'catwalk+container') return true;
  // Guardrail mounted on top of garden wall in Nam Wai
  if (pair === 'guardrail+wallRun') return true;
  // Bus shelter / tram stop canopy + tram signPost sharing pole in HK Central
  if (mapKey === 'hkcentral' && (a.kind === 'signPost' || b.kind === 'signPost') && (a.kind === 'structure' || b.kind === 'structure')) {
    const sp = a.kind === 'signPost' ? a : b;
    // Combined tram/bus stop at x = 57.8
    if (Math.abs((sp.box.minX + sp.box.maxX) / 2 - 57.8) < 0.5) return true;
  }
  // Pier railing at deck edge next to bollards/boundary
  if (pair === 'woodRail+woodRail' || pair === 'fence+fence' || pair === 'guardrail+guardrail') return true;
  if (pair === 'kerb+kerb' || pair === 'stoneWall+stoneWall' || pair === 'tWalls+tWalls') return true;
  if (pair === 'conveyor+crusher' || pair === 'conveyor+spoilSlope' || pair === 'conveyor+terrace') return true;
  if (pair === 'terrace+terrace' || pair === 'terrace+watchtower') return true;
  // Port gantry crane visual rails / legs vs crane leg colliders added in craneRow()
  if (mapKey === 'port' && (a.kind === 'gantryCrane' || b.kind === 'gantryCrane') && (a.kind === 'structure' || b.kind === 'structure')) return true;
  // Town house stairs/walls or closedBlock meeting house? No, keep checking closedBlock+house!
  // HK Central Prince's building columns / slabs / stairs / parapets / footbridges vs structures
  if (mapKey === 'hkcentral' && (a.kind === 'footbridge' || b.kind === 'footbridge')) return true;
  return false;
}

// Compute maximum sub-piece 3D penetration between two objects.
function pieceOverlap(a, b, tol) {
  const ov = overlap3D(a.box, b.box);
  if (!ov || ov.min <= tol) return null;
  if (isStacked(a.box, b.box, tol)) return null;
  const bothTrees = a.kind === 'tree' && b.kind === 'tree';
  let best = null;
  const pa = a.pieces.length ? a.pieces : [a.box];
  const pb = b.pieces.length ? b.pieces : [b.box];
  for (const x of pa) {
    // Allow tree crowns to interleave with neighbouring tree crowns; trunks/planters still check.
    if (bothTrees && x.minY > a.box.minY + 1.8) continue;
    for (const y of pb) {
      if (bothTrees && y.minY > b.box.minY + 1.8) continue;
      const o = overlap3D(x, y);
      if (!o || o.min <= tol) continue;
      if (isStacked(x, y, tol)) continue;
      if (!best || o.min > best.min) best = { ...o, boxA: x, boxB: y };
    }
  }
  return best;
}

function fmtPt(box) {
  const f = (v) => (Math.abs(v) < 0.005 ? 0 : v).toFixed(2);
  return `(${f((box.minX + box.maxX) / 2)}, ${f(box.minY)}, ${f((box.minZ + box.maxZ) / 2)})`;
}

export function issueKey(type, item) {
  if (type === 'overlap') return 'overlap:' + [item.a.kind + item.a.pt, item.b.kind + item.b.pt].sort().join('<->');
  return `${type}:${item.kind}${item.pt}`;
}

export async function auditMap(mapKey) {
  const ctx = await collectMap(mapKey);
  const { bounds: B, objects, structures } = ctx;
  const overlaps = [];
  const floats = [];
  const sinks = [];
  const oob = [];

  // Active non-scenery, non-decal objects for overlap testing
  const active = objects.filter((o) => !o.scenery && !o.decal && !o.water);

  // 1. Pairwise prop-vs-prop overlaps
  for (let i = 0; i < active.length; i++) {
    const a = active[i];
    if (a.kind === 'cable') continue; // diagonal suspension cable AABBs are hollow
    for (let j = i + 1; j < active.length; j++) {
      const b = active[j];
      if (b.kind === 'cable') continue;
      if (a.surface && b.surface) continue;
      if (isIntentionalPair(a, b, mapKey)) continue;
      const ov = pieceOverlap(a, b, THRESHOLDS.overlap);
      if (!ov) continue;
      const pieceAHasCol = a.hasCollider && (ov.boxA._col || a.colliders.some((c) => overlap3D(c, ov.boxA)));
      const pieceBHasCol = b.hasCollider && (ov.boxB._col || b.colliders.some((c) => overlap3D(c, ov.boxB)));
      overlaps.push({
        map: mapKey,
        a: { kind: a.kind, file: a.file, collider: a.hasCollider, pieceCol: !!pieceAHasCol, box: a.box, pt: fmtPt(a.box) },
        b: { kind: b.kind, file: b.file, collider: b.hasCollider, pieceCol: !!pieceBHasCol, box: b.box, pt: fmtPt(b.box) },
        pen: +ov.min.toFixed(3),
        ox: +ov.ox.toFixed(3), oy: +ov.oy.toFixed(3), oz: +ov.oz.toFixed(3),
        fixableNoCollider: !a.hasCollider || !b.hasCollider || !pieceAHasCol || !pieceBHasCol,
      });
    }
  }

  // 2. Active prop-vs-structure overlaps (houses, buildings, perimeter walls, etc.)
  for (const a of active) {
    if (a.surface || a.kind === 'cable' || a.kind === 'house' || a.kind === 'closedBlock' || a.kind === 'church' || a.kind === 'cargoShed') continue;
    for (const s of structures) {
      if (isIntentionalPair(a, s, mapKey)) continue;
      const ov = pieceOverlap(a, s, THRESHOLDS.overlap);
      if (!ov) continue;
      const pieceAHasCol = a.hasCollider && (ov.boxA._col || a.colliders.some((c) => overlap3D(c, ov.boxA)));
      overlaps.push({
        map: mapKey,
        a: { kind: a.kind, file: a.file, collider: a.hasCollider, pieceCol: !!pieceAHasCol, box: a.box, pt: fmtPt(a.box) },
        b: { kind: s.kind, file: s.file, collider: true, pieceCol: true, box: s.box, pt: fmtPt(s.box) },
        pen: +ov.min.toFixed(3),
        ox: +ov.ox.toFixed(3), oy: +ov.oy.toFixed(3), oz: +ov.oz.toFixed(3),
        fixableNoCollider: !a.hasCollider || !pieceAHasCol,
      });
    }
  }

  // 3. Floating & sunk base checks + OOB checks
  for (const o of active) {
    const cx = (o.box.minX + o.box.maxX) / 2;
    const cz = (o.box.minZ + o.box.maxZ) / 2;
    const isEdgeKind = o.surface || o.kind === 'fence' || o.kind === 'guardrail' || o.kind === 'hoarding' || o.kind === 'waterBarriers' || o.kind === 'woodRail' || o.kind === 'stoneWall' || o.kind === 'tree' || o.kind === 'tram' || o.kind === 'bus' || o.kind === 'footbridge' || o.kind === 'cable';
    if (!isEdgeKind && (cx < B.minX - THRESHOLDS.oobMargin || cx > B.maxX + THRESHOLDS.oobMargin || cz < B.minZ - THRESHOLDS.oobMargin || cz > B.maxZ + THRESHOLDS.oobMargin)) {
      oob.push({
        map: mapKey, kind: o.kind, file: o.file, collider: o.hasCollider, box: o.box, pt: fmtPt(o.box),
        fixableNoCollider: !o.hasCollider,
      });
    }

    if (o.airborne || o.surface) continue;
    if (o.kind === 'house' || o.kind === 'closedBlock' || o.kind === 'church' || o.kind === 'cargoShed' || o.kind === 'stoneWall') continue;

    const { visMinY, bestSupport, centerSurf } = supportingSurfaceY(ctx, o);
    const baseY = (o.kind === 'stairs' || o.kind === 'watchtower') ? Math.max(visMinY, o.colliders.length ? Math.min(...o.colliders.map((c) => c.minY)) : visMinY) : visMinY;
    const gap = baseY - bestSupport;
    if (gap > THRESHOLDS.float + 1e-3) {
      floats.push({
        map: mapKey, kind: o.kind, file: o.file, collider: o.hasCollider, box: o.box, pt: fmtPt(o.box),
        surfY: +bestSupport.toFixed(3), minY: +baseY.toFixed(3), gap: +gap.toFixed(3),
        fixableNoCollider: !o.hasCollider,
      });
    } else if (o.kind !== 'shrub' && centerSurf - baseY > THRESHOLDS.sink + 1e-3) {
      const sinkDepth = centerSurf - baseY;
      sinks.push({
        map: mapKey, kind: o.kind, file: o.file, collider: o.hasCollider, box: o.box, pt: fmtPt(o.box),
        surfY: +centerSurf.toFixed(3), minY: +baseY.toFixed(3), depth: +sinkDepth.toFixed(3),
        fixableNoCollider: !o.hasCollider,
      });
    }
  }

  overlaps.sort((a, b) => b.pen - a.pen);
  floats.sort((a, b) => b.gap - a.gap);
  sinks.sort((a, b) => b.depth - a.depth);
  return { map: mapKey, counts: { objects: active.length, overlaps: overlaps.length, floats: floats.length, sinks: sinks.length, oob: oob.length }, overlaps, floats, sinks, oob };
}

export async function auditAllMaps(opts = {}) {
  const { MAP_ORDER } = await ensureEnv();
  const keys = opts.maps || MAP_ORDER;
  const results = {};
  for (const k of keys) results[k] = await auditMap(k);
  return results;
}

// CLI entry point
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const opt = (k) => { const a = args.find((x) => x.startsWith('--' + k + '=')); return a ? a.slice(k.length + 3) : null; };
  const mapArg = opt('map');
  const asJson = args.includes('--json');
  const showAll = args.includes('--all');
  const res = mapArg ? { [mapArg]: await auditMap(mapArg) } : await auditAllMaps();
  if (asJson) {
    console.log(JSON.stringify(res, null, 2));
  } else {
    for (const [k, r] of Object.entries(res)) {
      const c = r.counts;
      const fixOv = r.overlaps.filter((x) => x.fixableNoCollider).length;
      const fixFl = r.floats.filter((x) => x.fixableNoCollider).length;
      const fixSk = r.sinks.filter((x) => x.fixableNoCollider).length;
      console.log(`\n=== ${k.toUpperCase()} (${c.objects} props) === overlaps: ${c.overlaps} (${fixOv} no-col) | floats: ${c.floats} (${fixFl} no-col) | sinks: ${c.sinks} (${fixSk} no-col) | oob: ${c.oob}`);
      const limit = showAll ? 999 : 8;
      if (r.overlaps.length) {
        console.log('  [OVERLAPS]');
        for (const x of r.overlaps.slice(0, limit)) {
          const tag = x.fixableNoCollider ? 'NO-COL' : 'COL   ';
          console.log(`    [${tag}] ${x.a.kind}${x.a.pt}${x.a.collider ? '*' : ''} <-> ${x.b.kind}${x.b.pt}${x.b.collider ? '*' : ''} | pen=${x.pen}m (${x.ox}x${x.oy}x${x.oz})`);
        }
      }
      if (r.floats.length) {
        console.log('  [FLOATS]');
        for (const x of r.floats.slice(0, limit)) {
          const tag = x.fixableNoCollider ? 'NO-COL' : 'COL   ';
          console.log(`    [${tag}] ${x.kind}${x.pt}${x.collider ? '*' : ''} | minY=${x.minY} surfY=${x.surfY} gap=+${x.gap}m`);
        }
      }
      if (r.sinks.length) {
        console.log('  [SINKS]');
        for (const x of r.sinks.slice(0, limit)) {
          const tag = x.fixableNoCollider ? 'NO-COL' : 'COL   ';
          console.log(`    [${tag}] ${x.kind}${x.pt}${x.collider ? '*' : ''} | minY=${x.minY} surfY=${x.surfY} sink=-${x.depth}m`);
        }
      }
      if (r.oob.length) {
        console.log('  [OOB]');
        for (const x of r.oob.slice(0, limit)) {
          const tag = x.fixableNoCollider ? 'NO-COL' : 'COL   ';
          console.log(`    [${tag}] ${x.kind}${x.pt}${x.collider ? '*' : ''}`);
        }
      }
    }
  }
}
