// BREAKALL part 1: every piece of real glass breaks (src/destruct_glass.js, src/destruct_glass_scan.js,
// src/destruct_registry.js, src/destruct_panes.js, src/destruct.js): turned panes, glass that collides,
// glass made with b.add, small glassware; glass beyond DESTRUCT.glassReach stays as backdrop. The state of
// each object goes over the 'dx' message to a second client and comes back whole on reset; glass that
// collides keeps its collider (movement, nav) and only lets bullets through once shattered.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { WorldBuilder } from '../src/geo.js';
import { beginWorld, registryOf } from '../src/destruct_registry.js';
import { isGlassMat, glassPieces, paneSlab } from '../src/destruct_glass.js';
import { PaneGrid } from '../src/destruct_panes.js';
import { Destructibles } from '../src/destruct.js';
import { DestructState } from '../src/destruct_state.js';
import { Physics } from '../src/physics.js';
import { DESTRUCT } from '../src/config_world.js';
import { glassInventory } from './helpers/glass_audit.mjs';

const BOUNDS = { minX: -20, maxX: 40, minZ: -20, maxZ: 20 };
const glassMat = () => { const m = new THREE.MeshStandardMaterial({ color: 0x8899aa }); m.name = 'Test glass'; return m; };

// a small world with one of each kind of glass, built through the real registry and merge
function world() {
  const wb = new WorldBuilder(), glass = glassMat();
  const M = { glass };
  beginWorld(wb, M, BOUNDS);
  wb.box(glass, 0, 1.5, 0, 2, 1, 0.03, { collide: false, ry: 0.6 });            // 0 a turned pane
  wb.box(glass, 5, 1, 0, 2, 1, 0.03);                                           // 1 a pane that collides
  const shop = new THREE.MeshStandardMaterial({ transparent: true, opacity: 0.4 }); shop.name = 'Shop glazing';
  wb.add(shop, new THREE.PlaneGeometry(1.2, 0.8).rotateY(1.1).translate(10, 1.5, 0)); // 2 b.add, see-through
  wb.add(glass, new THREE.BoxGeometry(0.1, 0.25, 0.1).translate(15, 1, 0));    // 3 a bottle (glassware)
  const hull = new THREE.MeshStandardMaterial(); hull.name = 'fibreglass hull';
  wb.add(hull, new THREE.PlaneGeometry(1, 1).translate(20, 1, 0));              // not glass
  wb.box(glass, 500, 1, 0, 2, 1, 0.03, { collide: false });                      // backdrop: beyond reach
  const reg = registryOf(wb);
  wb.build();
  const physics = new Physics(wb.colliders);
  // ids follow the batches (glass material first); the tests address the objects by where they stand
  const defs = reg.finalize(physics.solids);
  const at = (x) => defs.findIndex((d) => Math.abs(d.c[0] - x) < 0.01);
  return { wb, reg, physics, defs, M, id: { turned: at(0), collides: at(5), shop: at(10), bottle: at(15) } };
}

test('isGlassMat: shared glass, flags and names; opt-out and fibreglass are not glass', () => {
  const M = { glass: {}, windowGlass: {} };
  assert.ok(isGlassMat(M.glass, M) && isGlassMat(M.windowGlass, M));
  assert.ok(isGlassMat({ name: 'town/storm glazing', userData: {} }));
  assert.ok(isGlassMat({ name: 'Pier glass', userData: {} }));
  assert.ok(isGlassMat({ name: '', userData: { glass: true } }));
  assert.ok(isGlassMat({ name: '', userData: { breakablePane: true } }));
  assert.ok(!isGlassMat({ name: 'Pier glass', userData: { glass: false } }));
  assert.ok(!isGlassMat({ name: 'fibreglass sheet', userData: {} }));
  assert.ok(!isGlassMat({ name: 'Central carPaneX', userData: {} }));
  assert.ok(!isGlassMat({ name: 'glass', userData: { dxTwin: true } }));
  assert.ok(!isGlassMat(null));
});

test('glassPieces: a turned pane gives its true size and normal; a box of panes splits into pieces', () => {
  const g = new THREE.BoxGeometry(2, 1, 0.03).rotateY(0.6).translate(3, 1, 2);
  const [p] = glassPieces(g);
  assert.equal(p.kind, 'pane');
  assert.ok(Math.abs(p.w - 2) < 1e-4 && Math.abs(p.h - 1) < 1e-4, `size ${p.w} x ${p.h}`);
  assert.ok(Math.abs(Math.abs(p.n[0]) - Math.sin(0.6)) < 1e-4 && Math.abs(Math.abs(p.n[2]) - Math.cos(0.6)) < 1e-4);
  assert.deepEqual(p.c.map((v) => +v.toFixed(4)), [3, 1, 2]);
  // two panes merged into one geometry are two pieces, each with its own triangle range
  const merged = mergeGeometries([new THREE.BoxGeometry(1, 1, 0.02), new THREE.BoxGeometry(1, 1, 0.02).translate(3, 0, 0)], false);
  const ps = glassPieces(merged);
  assert.equal(ps.length, 2);
  assert.ok(ps.every((x) => x.kind === 'pane' && x.contiguous));
  assert.deepEqual(ps.map((x) => x.tri), [[0, 12], [12, 12]]);
  // a horizontal canopy pane
  const [roof] = glassPieces(new THREE.BoxGeometry(3, 0.02, 1.5));
  assert.equal(roof.kind, 'pane');
  assert.ok(Math.abs(roof.n[1]) > 0.99);
});

test('registry finds turned, colliding, b.add and glassware glass; skips non-glass and backdrop', () => {
  const { defs, reg, id } = world();
  assert.equal(defs.length, 4);
  assert.deepEqual([id.turned, id.collides, id.shop, id.bottle].map((i) => defs[i].kind), ['glass', 'glass', 'glass', 'glassware']);
  assert.equal(defs[id.turned].axis, null, 'turned pane has no axis');
  assert.ok(defs[id.collides].glassCol, 'colliding pane keeps its collider');
  assert.ok(defs[id.shop].seeThrough && defs[id.shop].merged, 'transparent b.add pane opens a hole');
  assert.ok(!defs[id.turned].seeThrough, 'opaque pane keeps the card');
  assert.ok(defs[id.bottle].merged, 'glassware has its triangle range');
  assert.equal(reg.missed.backdrop, 1);
});

test('PaneGrid: a turned pane is hit inside its own box, not in the corners of its bounding box', () => {
  const { defs, id } = world();
  const grid = new PaneGrid(defs), pane = defs[id.turned];
  assert.equal(grid.count, 3, 'the colliding pane is left to physics');
  // straight through the middle of the turned pane
  const n = pane.n;
  const hits = grid.cast(-n[0] * 3, 1.5, -n[2] * 3, n[0], 0, n[2], 6);
  assert.ok(hits >= 1 && Array.from(grid.ids.slice(0, hits)).includes(id.turned));
  // down through the bounding box corner the turned pane does not reach
  const b = pane.box;
  const t = paneSlab(pane, b.maxX - 0.02, 3, b.maxZ - 0.02, 0, -1, 0, 3);
  assert.ok(paneSlab(pane, 0, 3, 0, 0, -1, 0, 3) > 0, 'the middle of the pane is glass');
  assert.equal(t, -1, 'the AABB corner is empty air');
});

// two clients built from the same world, the shooter's messages delivered to the other
function client(defs, physics, sent) {
  const d = Object.create(Destructibles.prototype);
  const fx = { crack() {}, clearCracks() {}, shatterPane() {}, shards() {}, breakProp() {}, reset() {} };
  Object.assign(d, {
    defs, epoch: 0, pending: [], solids: physics.solids.slice(), state: new DestructState(defs), byCollider: new Map(),
    cars: { reset() {} }, nav: null, fx, reg: null,
    game: { physics, mp: !!sent, net: { open: true, hostId: 1, send: (m) => sent && sent.push(m) }, audio: null, state: 'live', roster: null },
  });
  d.panes = new PaneGrid(defs);
  defs.forEach((x, i) => { if (x.glassCol) { d.byCollider.set(x.glassCol, i); x.colPass = !!x.glassCol.bulletPass; } });
  return d;
}

test('break -> level -> dx message -> second client applies the same -> reset restores', () => {
  const A = world(), B = world();
  assert.deepEqual(A.defs.map((d) => [d.kind, d.c.map((v) => v.toFixed(3))]), B.defs.map((d) => [d.kind, d.c.map((v) => v.toFixed(3))]), 'same ids on both');
  const sent = [], a = client(A.defs, A.physics, sent), b = client(B.defs, B.physics, null), id = A.id;
  const shop = A.defs[id.shop], p = new THREE.Vector3(...shop.c), dir = new THREE.Vector3(0, 0, 1);
  const buf = (d) => Array.from(d.merged.indexed ? d.merged.geo.index.array : d.merged.geo.attributes.position.array);
  const idxA = buf(shop);
  a.damage(id.shop, DESTRUCT.glass.shatter, p, dir);
  a.damage(id.bottle, DESTRUCT.glassware.break, new THREE.Vector3(...A.defs[id.bottle].c), dir);
  a.damage(id.collides, DESTRUCT.glass.shatter, new THREE.Vector3(5, 1, 0), dir);
  assert.equal(sent.length, 3);
  for (const m of sent) b.onNet(JSON.parse(JSON.stringify(m)), 1);
  assert.deepEqual(b.snapshot(), a.snapshot());
  const want = [[id.shop, 2], [id.bottle, 1], [id.collides, 2]].sort((x, y) => x[0] - y[0]).flat();
  assert.deepEqual(a.snapshot(), want);
  // the see-through pane and the glassware lost their triangles on the receiving client too
  const range = (d) => { const m = d.merged, arr = m.indexed ? m.geo.index.array : m.geo.attributes.position.array, w = m.indexed ? 1 : 3; return Array.from(arr.subarray(m.at * w, (m.at + m.len) * w)); };
  for (const d of [B.defs[id.shop], B.defs[id.bottle]]) { const r = range(d); assert.ok(r.every((v) => v === r[0]), 'triangles collapsed'); }
  assert.ok(B.defs[id.collides].glassCol.bulletPass, 'the colliding pane lets bullets through on the other client');
  // full set to a late joiner
  const c = client(world().defs, B.physics, null);
  c.onNet({ t: 'dx', r: 0, a: a.snapshot() }, 1);
  assert.deepEqual(c.snapshot(), a.snapshot());
  // reset: everything whole again
  a.reset(1);
  assert.deepEqual(a.snapshot(), []);
  assert.deepEqual(buf(shop), idxA, 'see-through pane restored exactly');
  assert.equal(A.defs[id.collides].glassCol.bulletPass, false, 'collider stops bullets again');
});

test('glass that collides: bullets stop at it while whole, pass once shattered; movement and nav keep it', () => {
  const { defs, physics, id } = world();
  const d = client(defs, physics, null), pane = defs[id.collides], col = pane.glassCol, hit = {};
  const ray = () => physics.raycast(5, 1, -2, 0, 0, 1, 4, hit) && hit.solid === col;
  assert.ok(ray(), 'whole: a bullet stops at the glass');
  assert.equal(physics.boxFree(5, 0.6, 0, 0.3, 0.8), false, 'whole: nobody walks through');
  // the bullet path: the collider hit becomes damage through worldHit
  d.worldHit({ owner: 0, def: { dmg: DESTRUCT.glass.shatter }, frac: 1, dmgMul: 1 }, col, new THREE.Vector3(5, 1, -0.015), 0, 0, 1);
  assert.equal(d.state.level[id.collides], 2, 'shattered by the bullet that hit its collider');
  assert.ok(physics.solids.includes(col), 'collider stays');
  assert.ok(!ray(), 'shattered: bullets pass the opening');
  assert.equal(physics.boxFree(5, 0.6, 0, 0.3, 0.8), false, 'shattered: movement still blocked');
  d.reset(1);
  assert.ok(ray(), 'reset: whole again');
});

test('every map: glass is registered above its floor and the object total is under the dx budget', async () => {
  const inv = await glassInventory();
  // floors: what BREAKALL registered (2026-12-18), a little under in case a map trims a window or two (hkcentral -1 pane after REALGEO removed bus shelter inside footbridge stair)
  const FLOOR = { pier: 80, bridge: 0, port: 26, town: 1400, hkcentral: 18, namwai: 850, oceanpark: 50, school: 110, peak: 280 };
  // (peak: 230 for one release, when the parked vehicles' panes were not breakable; back at 280 in round 6. The page
  // with packs places the vehicle models and their embedded panes instead: test/p6_vehicle_panes.test.mjs)
  // (r.owned: glass a light prop owns, a lamp fitting's globe: it breaks as that prop, not twice: MERGEFIX)
  for (const [key, r] of Object.entries(inv)) {
    assert.ok(r.panes + r.glassware + r.owned >= FLOOR[key], `${key}: ${r.panes} panes + ${r.glassware} glassware + ${r.owned} in light props under the floor ${FLOOR[key]}`);
    assert.ok(r.total <= DESTRUCT.maxObjects, `${key}: ${r.total} objects over the budget ${DESTRUCT.maxObjects}`);
  }
  // ids identical across two builds of the same map
  const again = await glassInventory(['town']);
  const sig = (defs) => defs.map((d) => d.kind + (d.c ? d.c.map((v) => v.toFixed(3)).join(',') : '')).join(';');
  assert.equal(sig(again.town.defs), sig(inv.town.defs));
});
