// The flame-thrower's liquid jet (src/fx_jet.js) and the fire it leaves where it lands (src/fx_burn.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { FlameJets, jetReach, jetTime, jetPoint } from '../src/fx_jet.js';
import { BurnPatches } from '../src/fx_burn.js';
import { FLAME_JET as J, GROUND_FIRE as G } from '../src/fx_look.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const camera = { position: V(0, 1.6, 8) };
// a flat floor at y = 0 and nothing else
const floor = { raycast(x, y, z, dx, dy, dz, max, out) {
  if (!(dy < 0) || y <= 0) return false;
  const t = -y / dy;
  if (t > max) return false;
  out.t = t; out.nx = 0; out.ny = 1; out.nz = 0;
  return true;
} };
const run = (jets, seconds, each) => { for (let i = 0, n = Math.round(seconds * 60); i < n; i++) { if (each) each(i); jets.update(1 / 60, camera); } };

test('jetReach and jetTime are each other\'s inverse, and the stream never passes speed / drag', () => {
  for (const len of [0.5, 3, 9, 14]) assert.ok(Math.abs(jetReach(jetTime(len, 18), 18) - len) < 1e-9);
  assert.equal(jetTime(18 / J.drag + 1, 18), Infinity);
  assert.ok(jetReach(100, 18) <= 18 / J.drag);
  assert.equal(jetReach(0, 18), 0);
});

test('jetPoint: fuel flies along its aim and droops with the square of its age', () => {
  const n = { ox: 1, oy: 2, oz: 3, dx: 0, dy: 0, dz: -1 }, p = jetPoint(n, 0.5, 18, V(0, 0, 0));
  assert.ok(Math.abs(p.z - (3 - jetReach(0.5, 18))) < 1e-9);
  assert.ok(Math.abs(p.y - (2 - 0.5 * J.gravity * 0.25)) < 1e-9);
  assert.equal(p.x, 1);
});

test('a fed stream draws one joined ribbon from the nozzle through its fuel, and stops drawing when it is spent', () => {
  const jets = new FlameJets({});
  const m = V(0, 1.4, 0), d = V(0, 0, -1);
  run(jets, 0.5, (i) => { if (i % 4 === 0) jets.feed(m, d, 18, 40, null); });
  assert.ok(jets.live >= 6, 'several nodes in flight');
  assert.equal(jets.jets.filter((j) => j.on).length, 1, 'one stream, not one per tick');
  assert.equal(jets.mesh.visible, true);
  // nozzle + nodes, two vertices each, six indices a segment
  assert.equal(jets.mesh.geometry.drawRange.count, jets.live * 6);
  for (let i = 0; i < jets.mesh.geometry.drawRange.count; i++) assert.ok(jets.index.array[i] < (jets.live + 1) * 2);
  for (let i = 0; i < (jets.live + 1) * 6; i++) assert.ok(Number.isFinite(jets.pos.array[i]));
  run(jets, J.life + J.join + 0.2);
  assert.equal(jets.live, 0);
  assert.equal(jets.mesh.visible, false);
  assert.equal(jets.jets.some((j) => j.on), false);
});

test('fuel that meets a wall reports the place it lands, with the wall\'s side', () => {
  const jets = new FlameJets({}), hits = [];
  jets.onLand = (p, n) => hits.push([p.clone(), n.nz]);
  jets.feed(V(0, 1.4, 0), V(0, 0, -1), 18, 3, null);
  run(jets, 0.5);
  assert.equal(hits.length, 1);
  assert.ok(Math.abs(hits[0][0].z + 3) < 1e-6, 'at the wall, 3 m out');
  assert.equal(hits[0][1], 1, 'the normal faces back up the stream');
});

test('fuel aimed level droops to the ground, and what burns out in the air rains down under it', () => {
  const jets = new FlameJets({}), hits = [];
  jets.onLand = (p) => hits.push(p.clone());
  jets.feed(V(0, 0.4, 0), V(0, 0, -1), 18, 40, floor); // low: reaches the ground on its arc
  jets.feed(V(20, 1.5, 0), V(0, 0, -1), 18, 40, floor); // higher: burns out in the air first
  run(jets, J.life + 0.1);
  assert.equal(hits.length, 2);
  for (const p of hits) assert.ok(Math.abs(p.y) < 0.05, `on the floor (${p.y})`);
  assert.ok(hits.some((p) => Math.abs(p.x) < 1e-6) && hits.some((p) => Math.abs(p.x - 20) <= J.splash + 1e-6));
});

test('two shooters get two streams; a nozzle that jumps starts a new one; follow moves only a near nozzle', () => {
  const jets = new FlameJets({});
  jets.feed(V(0, 1, 0), V(0, 0, -1), 18, 40, null);
  jets.feed(V(30, 1, 0), V(0, 0, -1), 18, 40, null);
  assert.equal(jets.jets.filter((j) => j.on).length, 2);
  jets.follow(V(0.2, 1, 0));
  assert.ok(jets.jets.some((j) => j.on && j.hx === 0.2));
  jets.follow(V(9, 1, 0)); // a teleport: nobody's nozzle
  assert.equal(jets.jets.some((j) => j.hx === 9), false);
  for (let i = 0; i < 12; i++) jets.feed(V(60 + i * 5, 1, 0), V(0, 0, -1), 18, 40, null);
  assert.equal(jets.jets.filter((j) => j.on).length, J.pool, 'the pool is the cap');
  jets.clear();
  assert.equal(jets.live, 0);
  jets.feed(V(NaN, 1, 0), V(0, 0, -1), 18, 40, null);
  assert.equal(jets.live, 0, 'bad input is ignored');
});

function fakeFx(quality = 'high') {
  const fx = { quality, cards: 0, smoke: [], scorch: 0, S: { smoke: null, billow: null }, TILE: {},
    fireballs: { ready: true, spawn: () => { fx.cards++; } },
    particles: { spawn: (o) => { fx.smoke.push(o.color.r); } }, spawn: () => {},
    scorchFloor: () => { fx.scorch++; }, blastFloor: () => 'stone' };
  return fx;
}

test('ground fire: fuel landing close together feeds one patch, the pool is the tier\'s cap', () => {
  const fx = fakeFx('high'), burns = new BurnPatches(fx), up = { nx: 0, ny: 1, nz: 0 };
  const a = burns.feed(V(0, 0, 0), up), b = burns.feed(V(G.merge * 0.5, 0, 0), up);
  assert.equal(a, b);
  assert.equal(fx.scorch, 1, 'one scorch mark for the patch');
  for (let i = 1; i < 40; i++) burns.feed(V(i * 3, 0, 0), up);
  assert.equal(burns.list.filter((p) => p.on).length, G.pool.high);
  assert.equal(new BurnPatches(fakeFx('tablet')).feed(V(NaN, 0, 0), up), null);
  const small = new BurnPatches(fakeFx('low'));
  for (let i = 0; i < 40; i++) small.feed(V(i * 3, 0, 0), up);
  assert.equal(small.list.filter((p) => p.on).length, G.pool.low);
});

test('ground fire burns, dies down to pale smoke, then goes out; fuel on a wall leaves no floor scorch', () => {
  const fx = fakeFx('high'), burns = new BurnPatches(fx);
  burns.feed(V(0, 0, 0), { nx: 0, ny: 1, nz: 0 });
  burns.feed(V(9, 1, 0), { nx: 1, ny: 0, nz: 0 });
  assert.equal(fx.scorch, 1);
  for (let i = 0; i < 60; i++) burns.update(1 / 60);
  assert.ok(fx.cards > 4, 'flames while there is fuel');
  const during = fx.cards;
  for (let i = 0; i < 60 * (G.perHit * 2 + 0.5); i++) burns.update(1 / 60);
  const burnt = fx.cards; fx.smoke.length = 0;
  for (let i = 0; i < 60; i++) burns.update(1 / 60);
  assert.equal(fx.cards, burnt, 'no flames once the fuel is gone');
  assert.ok(burnt > during);
  assert.ok(fx.smoke.length > 0 && fx.smoke.every((r) => r === G.pale[0]), 'pale smoke afterwards');
  for (let i = 0; i < 60 * (G.smoulder + 1); i++) burns.update(1 / 60);
  assert.equal(burns.list.some((p) => p.on), false);
  burns.feed(V(0, 0, 0), { nx: 0, ny: 1, nz: 0 }); burns.clear();
  assert.equal(burns.list.some((p) => p.on), false);
});

test('ground flames: quads only for patches that still have fuel, strength falling as it runs out', async () => {
  const { BurnFlames } = await import('../src/fx_burn_flames.js');
  const flames = new BurnFlames(4), cam = { position: V(0, 1.6, 6) }, per = G.flames.per;
  const list = [{ on: true, x: 0, y: 0, z: 0, seed: 1, k: 1 }, { on: true, x: 3, y: 0, z: 0, seed: 2, k: 0 }, { on: false, x: 6, y: 0, z: 0, seed: 3, k: 1 }];
  flames.update(1 / 60, list, (b) => b.k, cam);
  assert.equal(flames.quads, per + 1, 'the tongues and the pool they stand in');
  assert.equal(flames.mesh.geometry.drawRange.count, (per + 1) * 6);
  assert.ok(flames.att.array[1] < -0.5 && Math.abs(flames.pos.array[1] - flames.pos.array[10]) < 1e-9, 'the first quad is the pool, flat on the ground');
  assert.equal(flames.att.array[3], 1, 'strength rides in the attribute');
  for (let i = 0; i < (per + 1) * 12; i++) assert.ok(Number.isFinite(flames.pos.array[i]));
  assert.ok(flames.pos.array[22] > 0.3, 'a tongue quad stands up from the ground');
  flames.update(1 / 60, list, () => 0, cam);
  assert.equal(flames.mesh.visible, false);
  const many = Array.from({ length: 9 }, (_, i) => ({ on: true, x: i, y: 0, z: 0, seed: i }));
  flames.update(1 / 60, many, () => 1, cam);
  assert.equal(flames.quads, 4 * (per + 1), 'never more than the pool');
});

test('wall flames: licks lie in the wall plane and climb it, with no pool, and the wall keeps a soot smear', async () => {
  const { BurnFlames } = await import('../src/fx_burn_flames.js');
  const W = G.flames.wall, flames = new BurnFlames(4), cam = { position: V(0, 1.6, 6) };
  // a wall facing +x at x = 2
  flames.update(1 / 60, [{ on: true, x: 2, y: 1.2, z: 0, nx: 1, ny: 0, nz: 0, seed: 3 }], () => 1, cam);
  assert.equal(flames.quads, W.per, 'licks only');
  const P = flames.pos.array, A = flames.att.array;
  for (let v = 0; v < W.per * 4; v++) {
    assert.ok(A[v * 4 + 1] >= 0, 'no pool quad');
    assert.ok(P[v * 3] >= 2 && P[v * 3] < 2 + W.off + 0.05, `every vertex just off the wall (${P[v * 3]})`);
  }
  let top = -Infinity, low = Infinity, zmin = Infinity, zmax = -Infinity;
  for (let v = 0; v < W.per * 4; v++) { top = Math.max(top, P[v * 3 + 1]); low = Math.min(low, P[v * 3 + 1]); zmin = Math.min(zmin, P[v * 3 + 2]); zmax = Math.max(zmax, P[v * 3 + 2]); }
  assert.ok(top - low > 0.9 && top > 1.9, 'they climb the wall');
  assert.ok(zmax - zmin > 0.8 && zmax - zmin < 2.6, 'spread along it');
  const marks = [];
  const fx = { quality: 'high', particles: { spawn() {} }, decal: (p, nx, ny, nz, size, tex) => marks.push({ nx, ny, size, tex }), soot: 'soot', scorchFloor: () => marks.push({ floor: true }), blastFloor: () => null };
  const burns = new BurnPatches(fx);
  burns.smear = 'smear'; // the texture needs a canvas: drawn in the page only
  burns.feed(V(2, 1.2, 0), { nx: 1, ny: 0, nz: 0 });
  assert.equal(marks.length, 1);
  assert.ok(marks[0].nx === 1 && marks[0].tex === 'smear' && marks[0].size > 1.5 && marks[0].size < 3);
  burns.feed(V(2, 1.3, 0.1), { nx: 1, ny: 0, nz: 0 });
  assert.equal(marks.length, 1, 'a patch that is fed again leaves no second smear');
  burns.feed(V(9, 0, 0), { nx: 0, ny: 1, nz: 0 });
  assert.equal(marks[1].floor, true);
});
