// Review of the effects and destruction pools: every pooled system must have a hard cap
// per quality tier, recycle the oldest entry first, allocate nothing in the per-frame path, and come back to
// exactly its built state between rounds and across map changes.
// The harness runs the real systems against the real three.js objects (only the canvas and the map are
// stubbed), because the bugs this is meant to catch live in the instance buffers, not in the logic.
import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import * as THREE from 'three';

const ASSET = /\.(glb|hdr|bin|jpe?g|png|webp)$/, BINARY = /\.(glb|hdr|bin)$/;
registerHooks({
  resolve: (spec, ctx, next) => (ASSET.test(spec) ? { url: 'stub:' + spec, shortCircuit: true } : next(spec, ctx)),
  load: (url, ctx, next) => (url.startsWith('stub:')
    ? { format: 'module', source: BINARY.test(url) ? 'export default new Uint8Array(0);' : 'export default ' + JSON.stringify(''), shortCircuit: true }
    : next(url, ctx)),
});
const noop = () => {};
const ctx2d = new Proxy({}, { get: (t, k) => (k in t ? t[k] : (typeof k === 'string' && k.startsWith('create') ? () => ({ addColorStop: noop }) : noop)), set: () => true });
globalThis.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => ctx2d }) };

const warn = console.warn;
console.warn = () => {}; // three.js complains about the inert textures
const { FX } = await import('../src/fx.js');
const { Particles } = await import('../src/fx_particles.js');
const { Casings } = await import('../src/fx_casings.js');
const { BulletHoles } = await import('../src/fx_decals.js');
const { Destructibles } = await import('../src/destruct.js');
const { PARTICLES, CASINGS, DECALS } = await import('../src/config_gunfeel.js');
const { DESTRUCT } = await import('../src/config_world.js');
const { FX_TABLET, tierValue } = await import('../src/config_fx_tablet.js');
console.warn = warn;

const PHYS = { solids: [], groundY: () => 0, boxFree: () => true, los: () => true, raycast: () => false };
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const COL = new THREE.Color(0.8, 0.8, 0.8);

function mkFx(quality = 'high') {
  const scene = new THREE.Scene();
  const game = { qualityLevel: quality, scene, physics: PHYS };
  const fx = new FX(scene, {}, {}, PHYS, game);
  return { fx, scene, game };
}

// Every object a pool owns, by identity: a pooled system that allocates while it runs grows this set.
function poolIds(objs) { return new Set(objs); }

test('particles: a full pool overwrites a victim in O(1) instead of scanning for the shortest life', () => {
  const { fx } = mkFx('medium');
  const b = fx.particles.normal;
  for (let i = 0; i < b.cap; i++) fx.particles.spawn({ pos: V(0, 1, 0), life: 1, size0: 0.1, color: COL });
  assert.equal(b.n, b.limit, 'pool full');
  let gets = 0;
  const real = b.parts;
  const spy = new Proxy(real, { get: (t, k) => { if (typeof k === 'string' && k.charCodeAt(0) >= 48 && k.charCodeAt(0) <= 57) gets++; return t[k]; } });
  b.parts = spy;
  try {
    fx.particles.spawn({ pos: V(0, 1, 0), life: 1, size0: 0.1, color: COL });
  } finally { b.parts = real; }
  assert.ok(gets <= 2, `a spawn into a full pool touched ${gets} particles (a scan would touch ${b.cap})`);
  // and it does not always hit the same slot (that would show one sprite instead of a burst)
  const before = new Set(real);
  const hit = new Set();
  for (let i = 0; i < 6; i++) { const p = fx.particles.spawn({ pos: V(0, 1, 0), life: 1, size0: 0.1, color: COL }); hit.add(real.indexOf(p)); }
  assert.equal(before.size, b.cap, 'the pool holds exactly cap objects');
  assert.ok(hit.size > 1, 'successive spawns overwrite different (oldest-first) particles');
});

test('particles: 60 s of worst-case fire allocates nothing and never exceeds the tier cap', () => {
  const { fx } = mkFx('tablet');
  const cap = tierValue(PARTICLES.cap, 'tablet', FX_TABLET.particles);
  const normal = fx.particles.normal, add = fx.particles.add;
  const ids = poolIds(normal.parts.concat(add.parts));
  const arrays = [normal.aPos, normal.aVel, normal.aCol, normal.aMisc, add.aPos, add.aCol].map((a) => a.array);
  let peak = 0;
  // one simulated minute at 60 Hz: two dirt impacts (the heaviest recipe: dust + spray + chips) and a
  // third-person shot with its casing, every frame - far beyond anything the gunplay can produce
  for (let f = 0; f < 3600; f++) {
    for (let k = 0; k < 2; k++) {
      fx.impact(V(1 + k, 1.5, 2), 0, 1, 0, 'dirt', false);
      fx.shot({ id: 2, weapon: 'rifle', muzzle: V(0, 1.4, 0), dir: V(0, 0, 1), vx: 0, vz: 0 });
      fx.casings.eject('rifle', V(0, 1.4, 0), V(1, 1, 0.3));
    }
    fx.update(1 / 60);
    peak = Math.max(peak, fx.particles.live);
  }
  assert.ok(fx.particles.live <= normal.limit + add.limit, 'live particles stay inside the tier cap');
  assert.equal(peak > 0, true, 'the effect actually ran');
  assert.equal(normal.parts.length, normal.cap, 'normal pool did not grow');
  assert.equal(add.parts.length, add.cap, 'additive pool did not grow');
  assert.equal(normal.cap + add.cap, Math.ceil(PARTICLES.cap.ultra * 1.6), 'pools stay allocated at their maximum');
  assert.ok(cap <= PARTICLES.cap.medium && cap >= PARTICLES.cap.low, 'tablet cap sits between low and medium');
  for (const p of normal.parts.concat(add.parts)) assert.ok(ids.has(p), 'no particle object was created after warm-up');
  assert.deepEqual([normal.aPos.array, add.aCol.array], [arrays[0], arrays[5]], 'instance buffers were not reallocated');
  for (const arr of arrays) for (let i = 0; i < arr.length; i++) assert.ok(Number.isFinite(arr[i]), 'no NaN reached the GPU buffers');
});

test('particles: a clear (new round / new map) leaves nothing alive and the pool whole', () => {
  const { fx } = mkFx('high');
  for (let i = 0; i < 400; i++) fx.particles.spawn({ pos: V(0, 1, 0), life: 3, size0: 0.2, color: COL });
  fx.update(1 / 60);
  assert.ok(fx.particles.live > 0);
  fx.particles.clear();
  assert.equal(fx.particles.live, 0, 'no particle survives the reset');
  assert.equal(fx.particles.normal.parts.length, fx.particles.normal.cap);
  assert.equal(fx.particles.normal.aCol.array[3], 0, 'the placeholder instance stays invisible');
  fx.particles.spawn({ pos: V(0, 1, 0), life: 1, size0: 0.1, color: COL });
  assert.equal(fx.particles.live, 1, 'the pool is usable again immediately');
});

test('casings: the pool is capped per tier and never grows over 60 s of fire', () => {
  const { fx } = mkFx('tablet');
  const pool = fx.casings.pool, ids = poolIds(pool);
  assert.equal(fx.casings.cap, tierValue(CASINGS.pool, 'tablet', FX_TABLET.casings), 'tablet asks for the tablet pool');
  assert.ok(fx.casings.cap < CASINGS.pool.high, 'a tablet must not fall through to the high pool');
  assert.ok(fx.casings.cap >= CASINGS.pool.low && fx.casings.cap <= CASINGS.pool.medium, 'and it sits between low and medium');
  let peak = 0;
  for (let f = 0; f < 3600; f++) {
    for (let k = 0; k < 3; k++) fx.casings.eject('rifle', V(0, 1.3, 0), V(1.2, 1.5, 0.4));
    fx.casings.update(1 / 60);
    let on = 0;
    for (const c of pool) if (c.on) on++;
    assert.ok(on <= fx.casings.cap, 'live cases never exceed the tier cap');
    peak = Math.max(peak, on);
  }
  assert.ok(peak > 0);
  assert.equal(pool.length, CASINGS.pool.ultra, 'the pool stays allocated at its maximum');
  for (const c of pool) assert.ok(ids.has(c), 'no casing object was created after warm-up');
  fx.casings.clear();
  assert.equal(fx.casings.live, 0);
});

test('casings: a case ejected over the void is dropped instead of living forever', () => {
  const { fx } = mkFx('high');
  fx.physics.raycast = () => false; // no floor anywhere under the shot
  fx.casings.eject('rifle', V(0, 2, 0), V(0.2, 0.5, 0));
  assert.equal(fx.casings.pool[0].on, true);
  for (let f = 0; f < 60 * 30; f++) fx.casings.update(1 / 60); // 30 s
  assert.equal(fx.casings.pool[0].on, false, 'a case falling past the last surface goes away');
  assert.equal(fx.casings.live, 0);
});

test('decals: holes recycle oldest-first, stay inside the tier cap and reset with the map', () => {
  const group = new THREE.Group();
  const holes = new BulletHoles(group);
  holes.setQuality('tablet');
  const cap = tierValue(DECALS.cap, 'tablet', FX_TABLET.decals);
  assert.equal(holes.cap, cap);
  const alloc = holes.sets.concrete.mesh.instanceMatrix.array;
  const solid = { minX: -1, minY: 0, minZ: -1, maxX: 1, maxY: 2, maxZ: 1 };
  for (let i = 0; i < cap * 3; i++) holes.add('concrete', V(0, 1, 0.99), 0, 0, 1, 0.1, solid);
  const set = holes.sets.concrete;
  assert.equal(set.used, cap, 'never more than the cap is drawn');
  assert.equal(set.next, cap * 3 % cap, 'the ring wrapped');
  assert.equal(set.mesh.instanceMatrix.array, alloc, 'the buffer was never reallocated');
  assert.equal(alloc.length, Math.max(...Object.values(DECALS.cap)) * 16);
  assert.equal(holes.live, cap);
  holes.off(solid);
  assert.ok(set.solids.every((s) => s === null), 'a broken collider takes its holes with it');
  assert.equal(holes.live, 0, 'and they no longer count as live');
  for (let i = 0; i < 5; i++) holes.add('metal', V(0, 1, 0), 0, 0, 1, 0.05, null);
  holes.clear();
  assert.equal(holes.live, 0, 'clear() (a new map) empties every material');
});

test('particles: worst-case fire at every tier keeps the cap and the buffers finite', () => {
  const { fx, game } = mkFx('ultra');
  for (const q of ['low', 'tablet', 'medium', 'high', 'ultra']) {
    game.qualityLevel = q; // the game's own preset drives FX.setQuality each frame (src/fx.js _env)
    fx.setQuality(q);
    for (let f = 0; f < 120; f++) {
      fx.impact(V(0, 1, 0), 0, 1, 0, 'dirt', true);
      fx.update(1 / 60);
      assert.ok(fx.particles.live <= fx.particles.normal.limit + fx.particles.add.limit, q + ': live inside the cap');
      assert.ok(fx.particles.normal.limit <= PARTICLES.cap[q], q + ': the limit follows the tier');
    }
  }
});

test('barrel heat: the tier budget bounds the wisp smoke of 24 hot shooters', () => {
  const { fx } = mkFx('tablet');
  fx.setQuality('tablet');
  const shots = fx.shots, P = fx.particles;
  for (let i = 0; i < shots.heat.length; i++) {
    const h = shots.heat[i];
    h.id = i; h.since = 1; h.x = 0; h.y = 1.4; h.z = 0; // every shooter tracked, all held at full heat
  }
  let spawned = 0;
  const real = P.spawn;
  P.spawn = (o) => { spawned++; return real.call(P, o); };
  try {
    for (let f = 0; f < 3600; f++) {
      for (const h of shots.heat) h.heat = 1; // the worst case: a minute of sustained fire by all of them
      shots.update(1 / 60);
    }
  } finally { P.spawn = real; }
  // 24 shooters at SMOKE.wispRate would ask for 24 * 14 puffs a second, far more than the whole tablet pool
  const budget = FX_TABLET.wisps.tablet * 60;
  assert.ok(spawned > budget * 0.5, `the budget is used (${spawned} of ${budget})`);
  assert.ok(spawned <= budget * 1.1, `${spawned} wisps in a minute, budget ${budget}`);
  fx.shots.clear();
  assert.ok(fx.shots.heat.every((h) => h.id === null && h.heat === 0), 'clear() forgets every hot shooter');
  assert.equal(fx.shots.tokens, 1, 'and refills the budget');
});

// ------------------------------------------------------------------ the destruction side
function mkGame() {
  const scene = new THREE.Scene();
  const debris = [];
  const defs = [];
  for (let i = 0; i < 6; i++) {
    defs.push({ kind: 'glass', axis: i % 2 ? 'x' : 'z', w: 1.2, h: 1.4, c: [i * 3, 1.6, 0],
      box: { breakable: true, minX: i * 3 - 0.05, minY: 0.9, minZ: -0.6, maxX: i * 3 + 0.05, maxY: 2.3, maxZ: 0.6 } });
  }
  const crate = { breakable: true, minX: 20, minY: 0, minZ: 0, maxX: 20.6, maxY: 0.6, maxZ: 0.6, surface: 'wood' };
  defs.push({ kind: 'crate', collider: crate, box: crate });
  const solids = [crate];
  const game = {
    scene, M: {}, nav: null, roster: null, state: 'live', qualityLevel: 'medium', audio: null,
    physics: { solids, groundY: () => 0, boxFree: () => true, los: () => true, raycast: () => false },
    world: { userData: { destruct: { finalize: () => defs, meshes: new Map() }, vehicles: [] } },
    fx: { debris, maxDebris: 220, addDebris: (p, v, s, c, life, floor) => debris.push([p.x, p.y, p.z, v.x, v.y, v.z, s.x, life, floor]) },
  };
  game.crate = crate; // what loadMap hands to a fresh Physics
  return game;
}

test('destruction: 20 map changes leak no scene objects, instanced meshes or state', () => {
  const game = mkGame();
  const d = new Destructibles(game);
  d.onMap();
  const children = d.fx.group.children.length, cap = d.fx.panes.instanceMatrix.count;
  const cracks = d.fx.cracks, holes = d.state.dmg.length;
  for (let round = 0; round < 20; round++) {
    d.reset(round);                                   // a new round: everything whole again
    d.damage(0, 999, V(0, 1.6, 0), V(0, 0, 1));       // and break something, so reset has work to undo
    d.damage(6, 999, V(20.3, 0.3, 0.3), V(0, 0, 1));
    game.physics.solids = [game.crate];                // what loadMap does: fresh colliders from the map
    d.onMap();                                        // then a map change
    assert.equal(d.fx.group.children.length, children, `round ${round}: the destruct group did not grow`);
    assert.equal(d.fx.panes.instanceMatrix.count, cap, `round ${round}: the shattered panes stay one buffer`);
    assert.equal(d.fx.cracks, cracks, `round ${round}: the crack ring is reused`);
    assert.equal(d.state.n, holes, `round ${round}: the object list is rebuilt, not appended`);
    assert.equal(d.fx.panes.count, 0, `round ${round}: nothing broken after a map change`);
    assert.equal(d.fx.rubble.count, 0);
    assert.equal(game.physics.solids.length, 1, `round ${round}: the crate collider is back`);
  }
  assert.equal(d.snapshot().length, 0, 'no damage state survives');
});

test('destruction: a round reset puts every pane and the whole solid list back', () => {
  const game = mkGame();
  const d = new Destructibles(game);
  d.onMap();
  const panes0 = d.state.snapshot();
  for (let i = 0; i < 6; i++) d.damage(i, 999, V(i * 3, 1.6, 0), V(0, 0, 1));
  d.damage(6, 999, V(20.3, 0.3, 0.3), V(0, 0, 1));
  assert.equal(d.snapshot().length / 2, 7, 'everything broke');
  assert.equal(game.physics.solids.length, 0, 'the broken crate left the solid list');
  d.reset(1);
  assert.deepEqual(d.snapshot(), panes0, 'the state is exactly as built');
  assert.equal(game.physics.solids.length, 1, 'and the crate collides again');
  assert.equal(d.fx.panes.count, 0, 'the shattered look is gone');
  assert.equal(d.fx.cracks.visible, false, 'the crack stars are gone');
});

test('destruction: hostile and stale dx messages are ignored, never thrown', () => {
  const game = mkGame();
  const d = new Destructibles(game);
  d.onMap();
  game.net = { hostId: 1, open: true };
  const bad = [
    null, undefined, 0, 'dx', [], {},
    { t: 'dx', r: 0 },                                        // no id
    { t: 'dx', r: 0, i: -1, s: 1 },                           // negative id
    { t: 'dx', r: 0, i: 1e9, s: 1 },                          // past the end
    { t: 'dx', r: 0, i: 0, s: 0 },                            // level 0 is not a change
    { t: 'dx', r: 0, i: 0, s: 99 },                           // level past the kind's maximum
    { t: 'dx', r: 0, i: 0.5, s: 1 },                          // non-integer id
    { t: 'dx', r: -1, i: 0, s: 1 },                           // no such round
    { t: 'dx', r: 0, i: 0, s: 1, p: [NaN, 1, 1] },            // NaN hit point
    { t: 'dx', r: 0, i: 0, s: 1, p: [1e6, 1, 1] },            // hit point far from the object
    { t: 'dx', r: 0, i: 6, s: 2 },                            // a crate has one level
    { t: 'dx', r: 0, a: [0, 1, 1] },                          // odd list
    { t: 'dx', r: 0, a: [0, 9] },                             // impossible level in the list
    { t: 'dx', r: 0, a: new Array(400).fill(0) },             // a list longer than the map
  ];
  for (const m of bad) assert.doesNotThrow(() => d.onNet(m, 1), 'message ' + JSON.stringify(m));
  assert.equal(d.snapshot().length, 0, 'a hostile message changed nothing');
  // unknown extra fields are ignored, a well-formed set is applied
  d.onNet({ t: 'dx', r: 0, a: [0, 1], junk: 'x' }, 1);
  assert.deepEqual(d.snapshot(), [0, 1], 'a well-formed set still works');
  d.reset(0);
  // a full set from somebody who is not the host is refused
  assert.doesNotThrow(() => d.onNet({ t: 'dx', r: 0, a: [0, 2] }, 2));
  assert.equal(d.snapshot().length, 0, 'a guest cannot dictate the whole set');
  // a message for a later round is kept, capped, and validated when that round starts
  for (let i = 0; i < 500; i++) d.onNet({ t: 'dx', r: 5, i: 1e9, s: 1 }, 1);
  assert.ok(d.pending.length <= 64, 'the pending list is capped');
  assert.doesNotThrow(() => d.reset(5), 'applying the pending set of the new round');
  assert.equal(d.snapshot().length, 0, 'its impossible ids were dropped');
  // and the good message still works afterwards
  d.onNet({ t: 'dx', r: 5, i: 0, s: 2, p: [0, 1.6, 0] }, 1);
  assert.deepEqual(d.snapshot(), [0, 2]);
});

test('destruction: the same message looks the same on every client (no Math.random in a replicated break)', () => {
  const run = (m) => {
    const game = mkGame();
    const d = new Destructibles(game);
    d.onMap();
    const rnd = Math.random;
    Math.random = () => { throw new Error('Math.random in a replicated outcome'); };
    try { d.onNet(m, 1); } finally { Math.random = rnd; }
    // a pane's pieces are in its own pool (src/destruct_shards.js), a crate's splinters in the shared one
    const sh = d.fx.glass.shards, pieces = sh ? Array.from(sh.blades.d).concat(Array.from(sh.dice.d)).filter((v) => v !== 0) : [];
    return { debris: game.fx.debris.slice().concat(pieces), shot: d.snapshot(), rubble: rubbleOf(d) };
  };
  const A = run({ t: 'dx', r: 0, i: 0, s: 2 });
  const B = run({ t: 'dx', r: 0, i: 0, s: 2 });
  assert.ok(A.debris.length > 0, 'the pane threw shards');
  assert.deepEqual(B.debris, A.debris, 'same shard positions on both clients');
  assert.deepEqual(B.shot, A.shot);
  assert.deepEqual(B.rubble, A.rubble, 'same planks left behind');
  const C = run({ t: 'dx', r: 0, i: 2, s: 2 });
  assert.notDeepEqual(C.debris, A.debris, 'another object gets another pattern');
  // the crate: splinters and the rubble under it
  const D = run({ t: 'dx', r: 0, i: 6, s: 1 });
  assert.ok(D.debris.length > 0 && D.rubble.length > 0, 'the crate broke and left planks');
  assert.deepEqual(run({ t: 'dx', r: 0, i: 6, s: 1 }).debris, D.debris, 'and the same splinters everywhere');
});

function rubbleOf(d) {
  const m = d.fx.rubble.instanceMatrix.array, out = [];
  for (let i = 0; i < d.fx.rubble.count * 16; i++) out.push(Math.round(m[i] * 1e6) / 1e6);
  return out;
}
