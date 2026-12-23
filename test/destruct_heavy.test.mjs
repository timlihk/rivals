// ROCKETDMG: a heavy blast (DESTRUCT.heavy.weapons: the rocket launcher and the rocket pod) wrecks a tier of
// the world that bullets and ordinary grenades leave whole (src/destruct_heavy.js, src/destruct_wreck.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { WorldBuilder } from '../src/geo.js';
import { beginWorld, registryOf } from '../src/destruct_registry.js';
import { crate } from '../src/world.js';
import { heavyProp, heavyBlast, crateKind, routeCritical } from '../src/destruct_heavy.js';
import { Destructibles } from '../src/destruct.js';
import { DestructState, cleanDx } from '../src/destruct_state.js';
import { NavPatcher } from '../src/destruct_nav.js';
import { PropShade } from '../src/destruct_shadow.js';
import { Cars } from '../src/destruct_cars.js';
import { CAR_TYPES } from '../src/vehicle_types.js';
import { Physics } from '../src/physics.js';
import { Nav } from '../src/nav.js';
import { PaneGrid } from '../src/destruct_panes.js';
import { DESTRUCT } from '../src/config_world.js';

const BOUNDS = { minX: -16, maxX: 16, minZ: -16, maxZ: 16 };
const ROCKET = { weapon: 'bazooka', big: true }, POD = { weapon: 'homing', big: true };
const FRAG = { weapon: 'grenade', frag: true }, STICKY = { weapon: 'sticky', big: false }, GL = { weapon: 'gl', big: true };
const v3 = (x, y, z) => new THREE.Vector3(x, y, z);
const bench = heavyProp('bench', (b, M, x, z) => {
  b.add(M.wood, new THREE.BoxGeometry(1.8, 0.08, 0.5).translate(x, 0.45, z));
  b.add(M.steel, new THREE.BoxGeometry(0.06, 0.45, 0.5).translate(x - 0.8, 0.22, z));
  b.collider(x - 0.9, 0, z - 0.25, x + 0.9, 0.5, z + 0.25, { surface: 'wood' });
});
// a shelter of two colliders (back wall and roof post) with its own glass
const shelter = heavyProp('shelter', (b, M, x, z) => {
  b.add(M.steel, new THREE.BoxGeometry(3, 0.1, 1.4).translate(x, 2.5, z));
  b.add(M.steel, new THREE.BoxGeometry(0.1, 2.5, 0.1).translate(x - 1.4, 1.25, z));
  b.collider(x - 1.5, 0, z + 0.6, x + 1.5, 2.5, z + 0.7, { surface: 'metal' });
  b.collider(x - 1.45, 0, z - 0.05, x - 1.35, 2.5, z + 0.05, { surface: 'metal' });
});

function mats() {
  const m = () => new THREE.MeshStandardMaterial();
  return { wood: m(), crateBoard: null, steel: m(), wall: m(), glass: m(), windowGlass: m() };
}

// a small world built like a map: o.extra(b, M) adds more
function world(o = {}) {
  const wb = new WorldBuilder(), M = mats();
  beginWorld(wb, M, BOUNDS);
  wb.collider(-30, -1, -30, 30, 0, 30, { surface: 'concrete' }); // the ground
  if (o.build) o.build(wb, M);
  const reg = registryOf(wb);
  const group = wb.build();
  const physics = new Physics(wb.colliders);
  const nav = new Nav(physics, BOUNDS, 0.5, {});
  return { wb, reg, group, physics, nav, M };
}

// a Destructibles over that world with the real heavy rules, nav patcher and car parts; effects stubbed
function client(w, vehicles = []) {
  const d = Object.create(Destructibles.prototype), sent = [], fxCalls = [];
  const game = {
    physics: w.physics, mp: true, net: { open: true, send: (m) => sent.push(m), hostId: 1 }, audio: null, state: 'live', roster: null,
    world: w.group, mapKey: 'test', nav: w.nav, fx: { holes: { off() {} } },
  };
  Object.assign(d, { game, epoch: 0, pending: [], byCollider: new Map() });
  d.fx = { crack() {}, clearCracks() {}, shatterPane() {}, shards() {}, reset() {}, rubble: null,
    breakProp: (box, seed, dir, silent, look) => fxCalls.push({ box, silent, look }), onMap() {} };
  const solids = w.physics.solids;
  d.solids = solids.slice();
  const base = w.reg.finalize(solids);
  d.cars = new Cars(vehicles, solids);
  d.defs = base.concat(d.cars.defs(base.length));
  return finish(d, w, sent, fxCalls);
}
async function finish(d, w, sent, fxCalls) {
  const { wreckDefs, indexParts } = await import('../src/destruct_wreck.js');
  const { HeavyBlasts } = await import('../src/destruct_heavy.js');
  d.defs = d.defs.concat(wreckDefs(d.cars, d.defs));
  indexParts(d.cars, d.defs);
  d.state = new DestructState(d.defs);
  d.defs.forEach((x, i) => { if (x.collider) d.byCollider.set(x.collider, i); });
  d.panes = new PaneGrid(d.defs);
  d.reg = w.reg;
  d.nav = new NavPatcher(w.nav);
  d.shade = new PropShade(); d.shade.onMap(w.group);
  d.heavy = new HeavyBlasts(d); d.heavy.onMap();
  return { d, sent, fxCalls };
}
const idOf = (d, kind, k = 0) => d.defs.map((x, i) => [x, i]).filter(([x]) => x.kind === kind)[k][1];
const centre = (b) => v3((b.minX + b.maxX) / 2, (b.minY + b.maxY) / 2, (b.minZ + b.maxZ) / 2);
const nodesAt = (nav, x, z, h) => nav.cellNodes(Math.floor((z - nav.minZ) / nav.cell) * nav.nx + Math.floor((x - nav.minX) / nav.cell))
  .filter((id) => !nav.dead[id] && Math.abs(nav.nodeH[id] - h) < 0.05).length;

test('which blasts are heavy and which crates are heavy come from DESTRUCT', () => {
  assert.ok(heavyBlast(ROCKET) && heavyBlast(POD));
  assert.ok(!heavyBlast(FRAG) && !heavyBlast(STICKY) && !heavyBlast(GL) && !heavyBlast(null));
  assert.equal(crateKind(1.0), 'crate');
  assert.equal(crateKind(1.4), 'heavyCrate');
  assert.equal(crateKind(1.4, 2.4), null, 'over heavy.crateMax on its longest side: map cover');
  assert.equal(crateKind(2.2), null);
});

test('a heavy crate survives bullets and a frag but breaks to a rocket; the nav cells under it open', async () => {
  const w = world({ build: (b, M) => crate(b, M, 0, 0, 1.4) });
  const { d, sent, fxCalls } = await client(w);
  const i = idOf(d, 'heavyCrate'), def = d.defs[i], col = def.collider, c = centre(def.box);
  assert.ok(nodesAt(w.nav, 0, 0, col.maxY) > 0 && nodesAt(w.nav, 0, 0, 0) === 0, 'a node on its top, none under it');
  // bullets: a hit on its collider, and a direct hit at any strength
  d.worldHit({ owner: 1, def: { dmg: 999 } }, col, c, 1, 0, 0);
  d.damage(i, 1e6, c, v3(1, 0, 0));
  // ordinary explosives right next to it
  for (const o of [FRAG, STICKY, GL]) d.blast(v3(0.9, 0.5, 0), 4.5, 140, 1, o);
  assert.equal(d.state.level[i], 0, 'still whole');
  assert.ok(w.physics.solids.includes(col));
  assert.equal(sent.length, 0);
  // a rocket on the ground beside it
  d.blast(v3(1.4, 0.3, 0), 4.5, 125, 1, ROCKET);
  assert.equal(d.state.level[i], 1, 'broken');
  assert.ok(!w.physics.solids.includes(col), 'its collider left the world');
  assert.ok(nodesAt(w.nav, 0, 0, 0) > 0, 'walkable ground under it now');
  assert.equal(nodesAt(w.nav, 0, 0, col.maxY), 0, 'no node left on its old top');
  assert.ok(fxCalls.length === 1 && !fxCalls[0].silent, 'debris and rubble');
  assert.ok(sent.some((m) => m.t === 'dx' && m.i === i && m.s === 1), 'reported by id');
  // its triangles in the wood twin batch collapse, and come back on reset
  const mesh = d._propMesh(def), [start, count] = def.range, idx = mesh.geometry.index.array;
  assert.ok(idx.subarray(start, start + count).every((v) => v === idx[start]));
  d.reset(1);
  assert.ok(w.physics.solids.includes(col), 'whole again on reset');
  assert.equal(d.state.level[i], 0);
  assert.ok(nodesAt(w.nav, 0, 0, col.maxY) > 0, 'nav as built');
});

test('a rocket on the floor breaks a heavy crate past a low lip (it sees the crate body, not only its foot)', async () => {
  const w = world({ build: (b, M) => { crate(b, M, 0, 0, 1.4); b.collider(1.0, 0, -1, 1.1, 0.3, 1, { surface: 'wood' }); } });
  const { d } = await client(w);
  const i = idOf(d, 'heavyCrate');
  d.blast(v3(1.6, 0.15, 0), 4.5, 125, 1, FRAG); // a frag in the same spot does not break it (not heavy)
  assert.equal(d.state.level[i], 0);
  d.blast(v3(1.6, 0.15, 0), 4.5, 125, 1, ROCKET);
  assert.equal(d.state.level[i], 1);
});

test('a rocket breaks a heavy prop only within its strength radius; the pod needs to be closer', async () => {
  const w = world({ build: (b, M) => { bench(b, M, 0, 0); bench(b, M, 0, 6); } });
  const { d } = await client(w);
  const a = idOf(d, 'bench', 0), b = idOf(d, 'bench', 1);
  d.blast(v3(0, 0.3, 4.2), 4.5, 125, 1, ROCKET); // 3.95 m from bench a: too far for its strength
  assert.equal(d.state.level[a], 0);
  d.blast(v3(0, 0.3, 4.6), 3.5, 80, 1, POD);     // 1.15 m from bench b
  assert.equal(d.state.level[b], 1);
});

test('the route rule: a prop that is the only way up to a ledge stays solid; one in the open does not', async () => {
  // a 2.0 m ledge (too high to jump), reached only by climbing a 1.0 m heavy crate beside it
  const w = world({ build: (b, M) => {
    // (cells of 0.5 m and a body radius of 0.36 m: placed so the nav links ground -> crate -> ledge)
    b.collider(2.12, 0, -2, 6, 2.0, 2, { surface: 'concrete' });
    crate(b, M, 1.34, 0, 1.4, { h: 1.0 });
    crate(b, M, -8, -8, 1.4, { h: 1.0 });
  } });
  const ledge = w.nav.nodeAt(4, 2.0, 0, 0.5);
  assert.ok(ledge && w.nav.main[ledge.id], 'the ledge is part of the walkable area while the crate stands');
  const { d } = await client(w);
  const step = idOf(d, 'heavyCrate', 0), open = idOf(d, 'heavyCrate', 1);
  assert.equal(d.defs[step].pinned, 'route');
  assert.ok(!d.defs[open].pinned);
  // the check itself leaves the world as it was
  assert.equal(w.physics.solids.length, d.solids.length);
  assert.ok(!w.nav.patched);
  // directly: removing the step disconnects, removing the other does not
  const p = new NavPatcher(w.nav);
  assert.ok(routeCritical(w.nav, p, w.physics.solids, [d.defs[step].collider]));
  assert.ok(!routeCritical(w.nav, p, w.physics.solids, [d.defs[open].collider]));
  d.blast(v3(1.34, 0.3, -1.2), 4.5, 125, 1, ROCKET);
  d.blast(v3(-8, 0.3, -9.2), 4.5, 125, 1, ROCKET);
  assert.equal(d.state.level[step], 0, 'the step survives a rocket');
  assert.equal(d.state.level[open], 1);
});

test('a load-bearing heavy prop stays solid (not even registered); a multi-collider prop goes with its glass', async () => {
  const w = world({ build: (b, M) => {
    crate(b, M, 0, 0, 1.4); crate(b, M, 0, 0, 0.8, { y: 1.4 }); // a light crate on a heavy one
    shelter(b, M, 6, 0);
    b.box(M.glass, 6, 1.2, 0.62, 2.8, 1.6, 0.02); // a glass wall inside the shelter (collides)
  } });
  const { d } = await client(w);
  assert.equal(d.defs.filter((x) => x.kind === 'heavyCrate').length, 0, 'the heavy crate carries a crate');
  const s = idOf(d, 'shelter'), def = d.defs[s];
  assert.equal(def.cols.length, 2);
  assert.ok(def.inside.length >= 1, 'its glass is inside it');
  const pane = def.inside[0], glassCol = d.defs[pane].glassCol;
  assert.ok(glassCol && w.physics.solids.includes(glassCol));
  d.blast(v3(6, 0.3, -1.2), 4.5, 125, 1, ROCKET);
  assert.equal(d.state.level[s], 1);
  for (const c of def.cols) assert.ok(!w.physics.solids.includes(c));
  assert.equal(d.state.level[pane], d.state.maxLevel(pane), 'its glass shattered');
  assert.ok(!w.physics.solids.includes(glassCol), 'and its glass wall is gone');
  d.reset(1);
  for (const c of [...def.cols, glassCol]) assert.ok(w.physics.solids.includes(c), 'all back on reset');
});

// a kit car at x, z (vehicle space x forward) with its collision box
function car(x, z) {
  const spec = CAR_TYPES.sedan, m = new THREE.Matrix4().makeTranslation(x, 0, z);
  const col = { minX: x - spec.L / 2, minY: 0, minZ: z - spec.W / 2, maxX: x + spec.L / 2, maxY: 1.45, maxZ: z + spec.W / 2, surface: 'metal' };
  return { v: { spec, vr: {}, matrix: m, x, z, ids: [] }, col };
}
async function carWorld() {
  const a = car(0, 0), b = car(0, 9);
  const w = world({ build: (wb) => { for (const c of [a, b]) wb.colliders.push(c.col); } });
  const r = await client(w, [a.v, b.v]);
  return { ...r, w, a, b };
}

test('cars: a rocket within half its radius wrecks a car (windows, tyres, lamps, char), one farther does not', async () => {
  const { d, sent, w, a } = await carWorld();
  const wa = idOf(d, 'wreck', 0), wb = idOf(d, 'wreck', 1), carA = d.defs[wa].car, carB = d.defs[wb].car;
  // a frag beside car A does not wreck it
  d.blast(v3(0, 0.3, -1.6), 4.5, 140, 1, FRAG);
  assert.equal(d.state.level[wa], 0);
  // rocket 1.5 m off car A's side (inside 2.25 m), 7.5 m from car B
  d.blast(v3(0, 0.5, -a.v.spec.W / 2 - 1.5), 4.5, 125, 1, ROCKET);
  assert.equal(d.state.level[wa], 1, 'car A wrecked');
  assert.equal(d.state.level[wb], 0, 'car B untouched');
  for (const id of carA.ids) assert.equal(d.state.level[id], d.state.maxLevel(id), `part ${d.defs[id].kind} at its top level`);
  assert.ok(carA.char > 0 && carB.char === 0, 'A charred');
  assert.ok(w.physics.solids.includes(carA.col), 'its collider and cover stay');
  // one message for the wreck (the parts are raised by it on every client)
  assert.equal(sent.filter((m) => m.i === wa).length, 1);
  d.reset(1);
  assert.equal(carA.char, 0);
  assert.equal(d.state.level[wa], 0);
});

test('a car within half the radius but behind a wall is not wrecked', async () => {
  const a = car(0, 0);
  const w = world({ build: (wb) => { wb.colliders.push(a.col); wb.collider(-4, 0, -1.6, 4, 3, -1.3, { surface: 'concrete' }); } });
  const { d } = await client(w, [a.v]);
  d.blast(v3(0, 0.5, -2.2), 4.5, 125, 1, ROCKET);
  assert.equal(d.state.level[idOf(d, 'wreck')], 0);
});

test('the shock wave shatters panes it sees within 1.6 x radius, not one behind a wall or farther out', async () => {
  const w = world({ build: (b, M) => {
    b.box(M.windowGlass, 0, 1.5, 6.5, 1.2, 1.2, 0.02, { collide: false });   // 6.5 m: beyond the radius, inside 1.6 x
    b.box(M.windowGlass, 4, 1.5, 6.5, 1.2, 1.2, 0.02, { collide: false });   // behind the wall below
    b.collider(1.5, 0, 5, 6, 3, 5.5, { surface: 'concrete' });
    b.box(M.windowGlass, -3, 1.5, 7.6, 1.2, 1.2, 0.02, { collide: false });  // 8.2 m: beyond 7.2 m
  } });
  const { d, sent } = await client(w);
  const panes = d.defs.map((x, i) => [x, i]).filter(([x]) => x.kind === 'glass').map(([x, i]) => [i, x.box.minX]);
  assert.equal(panes.length, 3);
  const at = (x) => panes.find(([, mx]) => Math.abs(mx - (x - 0.6)) < 0.01)[0];
  d.blast(v3(0, 1.5, 0), 4.5, 125, 1, ROCKET);
  assert.equal(d.state.level[at(0)], 2, 'in sight, inside 1.6 x radius: shattered');
  assert.equal(d.state.level[at(4)], 0, 'behind the wall: whole');
  assert.equal(d.state.level[at(-3)], 0, 'too far: whole');
  // a frag at the same spot reaches none of them
  d.reset(1);
  d.blast(v3(0, 1.5, 0), 4.5, 140, 1, FRAG);
  assert.ok(panes.every(([i]) => d.state.level[i] === 0));
  assert.ok(sent.every((m) => cleanDx({ ...m }, d.state)), 'every message valid');
});

test('round trip: state -> dx -> second client -> late joiner -> reset, for heavy props and charred cars', async () => {
  const build = () => { const a = car(0, 0); return { a, w: world({ build: (b, M) => { b.colliders.push(a.col); crate(b, M, 0, -4, 1.4); bench(b, M, 5, -4); } }) }; };
  const A = build(), B = build(), C = build();
  const ca = await client(A.w, [A.a.v]), cb = await client(B.w, [B.a.v]), cc = await client(C.w, [C.a.v]);
  assert.deepEqual(ca.d.defs.map((x) => x.kind), cb.d.defs.map((x) => x.kind), 'ids identical across builds');
  ca.d.blast(v3(0, 0.4, -2.9), 4.5, 125, 1, ROCKET);
  const snap = ca.d.snapshot();
  assert.ok(ca.d.state.count('heavyCrate') === 1 && ca.d.state.count('wreck') === 1, 'crate and car');
  for (const m of ca.sent) cb.d.onNet(m, 1);
  assert.deepEqual(cb.d.snapshot(), snap, 'second client has the same set');
  assert.ok(cb.d.defs[idOf(cb.d, 'wreck')].car.char > 0, 'and the car charred');
  assert.ok(!B.w.physics.solids.includes(cb.d.defs[idOf(cb.d, 'heavyCrate')].collider));
  // the host's full set to a late joiner
  cc.d.onNet({ t: 'dx', r: 0, a: snap }, 1);
  assert.deepEqual(cc.d.snapshot(), snap, 'late joiner has the full set');
  assert.ok(cc.d.defs[idOf(cc.d, 'wreck')].car.char > 0);
  assert.ok(cc.fxCalls.every((f) => f.silent), 'silently');
  for (const c of [ca, cb, cc]) { c.d.reset(1); assert.deepEqual(c.d.snapshot(), []); assert.equal(c.d.defs[idOf(c.d, 'wreck')].car.char, 0); }
});

// Light props on or in a heavy prop (MERGEFIX): a vending machine whose screen is a light prop drawn inside
// its builder, a fruit tray standing on it, another tray on the ground beside it.
const vending = heavyProp('vending', (b, M, x, z) => {
  const reg = registryOf(b);
  b.add(M.steel, new THREE.BoxGeometry(0.9, 1.9, 0.8).translate(x, 0.95, z));
  reg.decor('screen', reg.capture(() => b.add(M.wall, new THREE.BoxGeometry(0.7, 1.2, 0.02).translate(x, 1.1, z + 0.41))));
  b.collider(x - 0.45, 0, z - 0.4, x + 0.45, 1.9, z + 0.4, { surface: 'metal' });
});
const tray = (b, M, x, y, z) => { const reg = registryOf(b); reg.decor('fruitCrate', reg.capture(() => b.add(M.wood, new THREE.BoxGeometry(0.4, 0.12, 0.3).translate(x, y + 0.06, z)))); };
const carryWorld = () => world({ build: (b, M) => { vending(b, M, 0, 0); tray(b, M, 0.1, 1.9, 0); tray(b, M, 2.5, 0, 0); } });
const geoState = (group) => { const out = []; group.traverse((o) => { if (o.isMesh) out.push([o.geometry.index ? Array.from(o.geometry.index.array) : null, Array.from(o.geometry.attributes.position.array)]); }); return out; };
const rangeVals = (r) => Array.from((r.indexed ? r.geo.index.array : r.geo.attributes.position.array).subarray(r.at, r.at + r.len));

test('a heavy prop leaves out of its own triangle ranges the light props built into it (no range has two owners)', async () => {
  const w = carryWorld();
  const { d } = await client(w);
  const owners = new Map();
  d.defs.forEach((x, i) => { for (const r of [x.merged, ...(x.extra || [])].filter(Boolean)) {
    for (const [j, s] of owners.get(r.geo) || []) assert.ok(r.at >= s.at + s.len || s.at >= r.at + r.len, `${d.defs[j].kind} and ${x.kind} share triangles`);
    (owners.get(r.geo) || owners.set(r.geo, []).get(r.geo)).push([i, r]);
  } });
  const v = idOf(d, 'vending');
  assert.deepEqual(d.defs[v].carried.map((j) => d.defs[j].kind).sort(), ['fruitCrate', 'screen'], 'it carries its screen and the tray on it, not the tray beside it');
});

test('light props on or in a heavy prop break with it (on every client, from its id alone) and come back on reset', async () => {
  const w = carryWorld();
  const { d } = await client(w);
  const v = idOf(d, 'vending'), scr = idOf(d, 'screen'), top = idOf(d, 'fruitCrate', 0), side = idOf(d, 'fruitCrate', 1);
  const built = geoState(w.group);
  d.onNet({ t: 'dx', r: 0, i: v, s: 1 }, 1); // the heavy prop reported broken by the client that fired
  assert.deepEqual([d.state.level[v], d.state.level[scr], d.state.level[top], d.state.level[side]], [1, 1, 1, 0]);
  for (const j of [scr, top]) {
    const r = rangeVals(d.defs[j].merged);
    assert.ok(r.every((x) => x === r[0]), `${d.defs[j].kind}: no floating triangles left`);
  }
  assert.equal(d.firstPane(0, 1.1, 2, 0, 0, -1, 5, {}), false, 'no invisible screen stops a bullet');
  d.reset(1);
  assert.deepEqual(geoState(w.group), built, 'every index and vertex as built');
});

test('a screen broken before its vending machine (a blast takes lower ids first) is whole after a reset', async () => {
  const w = carryWorld();
  const { d } = await client(w);
  const v = idOf(d, 'vending'), scr = idOf(d, 'screen');
  const built = geoState(w.group);
  d.damage(scr, 1e6, null, null);
  d.blast(v3(0, 0.3, 1.2), 4.5, 125, 1, ROCKET);
  assert.equal(d.state.level[v], 1);
  d.reset(1);
  assert.deepEqual(geoState(w.group), built, 'screen indices and vertices restored');
  d.blast(v3(0, 0.3, 1.2), 4.5, 125, 1, ROCKET); // and again in the next round
  d.reset(2);
  assert.deepEqual(geoState(w.group), built);
});
