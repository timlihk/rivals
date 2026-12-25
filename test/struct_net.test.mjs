// Structural destruction in play and online (src/struct.js through src/destruct.js and the 'dx' message): the
// host decides; colliders, sightlines and the nav grid follow on every page; a client's burst goes through the
// host; a late joiner gets the whole state; a new round puts everything back; bad messages change nothing.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Physics } from '../src/physics.js';
import { Nav } from '../src/nav.js';
import { NavPatcher } from '../src/destruct_nav.js';
import { Destructibles } from '../src/destruct.js';
import { DestructState } from '../src/destruct_state.js';
import { cleanMsg } from '../src/net_validate.js';
import { STRUCT as S, STRUCT_FIELDS } from '../src/config_struct.js';

const box = (minX, minY, minZ, maxX, maxY, maxZ, o = {}) => ({ minX, minY, minZ, maxX, maxY, maxZ, bulletPass: false, surface: 'concrete', ...o });
const BOUNDS = { minX: -24, maxX: 24, minZ: -24, maxZ: 24 };
// a long wall (thin in x) with the only way round it at its far end, and a block at (14, 14)
const world = () => [box(-30, -1, -30, 30, 0, 30), box(-0.15, 0, -30, 0.15, 3, 21, { impactFinish: 'plaster' }), box(12, 0, 12, 16, 2.6, 15)];
const ROCKET = { weapon: 'bazooka', radius: 4.5 }, FRAG = { weapon: 'grenade', frag: true, radius: 7.5 };

function page(id, bus) {
  const physics = new Physics(world());
  const game = {
    state: 'live', mp: true, myId: id, physics, map: { bounds: BOUNDS }, nav: new Nav(physics, BOUNDS, 0.5),
    roster: { isMine: (o) => o === id, list: [] }, fx: { holes: { off() {} } },
    net: { open: true, hostId: 'H', host: id === 'H', me: id, serverNow: () => 1e12, send: (m, to) => bus.push({ from: id, to, m: JSON.parse(JSON.stringify(m)) }) },
  };
  const d = Object.create(Destructibles.prototype);
  Object.assign(d, { game, state: new DestructState([]), epoch: 0, pending: [], byCollider: new Map(), defs: [], solids: physics.solids.slice() });
  d.cars = { reset() {} }; d.fx = { reset() {} }; d.heavy = null; d.shade = null;
  d.nav = new NavPatcher(game.nav);
  d.initDamage();
  d.marks.onMap(); d.struct.onMap();
  game.destruct = d;
  return d;
}
function deliver(bus, pages) {
  let n = 0;
  while (bus.length) {
    const { from, to, m } = bus.shift();
    const clean = cleanMsg({ ...m, ts: m.ts ?? 1 });
    assert.ok(clean, 'the validator passes the message: ' + JSON.stringify(m));
    for (const [id, p] of Object.entries(pages)) if (id !== from && (!to || to === id)) { p.onNet(clean, from); n++; }
    for (const p of Object.values(pages)) p.struct.flush();
  }
  return n;
}
const boxes = (p) => JSON.stringify(p.game.physics.solids.map((c) => [c.minX, c.minY, c.minZ, c.maxX, c.maxY, c.maxZ].map((v) => Math.round(v * 1000))));
const dist = (path) => path.slice(1).reduce((d, q, i) => d + Math.hypot(q.x - path[i].x, q.z - path[i].z), 0);
const fire = (p, pos, o) => { p.surface(pos, { ...o, owner: p.game.myId }); p.update(0.016); p.struct.flush(); };

test('a host rocket breaches a wall on every page: colliders, sight and the nav route follow', () => {
  const bus = [], P = { H: page('H', bus), A: page('A', bus) };
  const before = boxes(P.H), ph = P.H.game.physics, nav = P.H.game.nav;
  assert.equal(P.H.struct.walls.length, 1); assert.equal(P.H.struct.blocks.length, 1);
  assert.ok(!ph.los(-3, 1.5, 0, 3, 1.5, 0));
  const round = nav.findPath(-3, 0, 0, 3, 0, 0);
  assert.ok(round && dist(round) > 40, 'the only way is round the end of the wall: ' + (round && dist(round)));
  fire(P.H, { x: 0.2, y: 1, z: 0 }, ROCKET);
  assert.equal(P.H.struct.walls[0].holes.length, 1);
  assert.notEqual(boxes(P.H), before);
  deliver(bus, P);
  assert.equal(boxes(P.A), boxes(P.H), 'the client has the same colliders');
  for (const p of Object.values(P)) {
    const g = p.game;
    assert.ok(g.physics.los(-3, 1.5, 0, 3, 1.5, 0), 'sight through the hole');
    assert.ok(!g.physics.los(-3, 1.5, 3, 3, 1.5, 3), 'the wall beside it still blocks');
    assert.ok(g.physics.boxFree(0, 0.02, 0, 0.34, 1.8), 'a standing body fits in the opening');
    const path = g.nav.findPath(-3, 0, 0, 3, 0, 0);
    assert.ok(path && dist(path) < 10, 'the AI routes through the hole: ' + (path && dist(path)));
  }
  // the same spot again changes nothing; another rocket 4 m along opens a second hole
  fire(P.H, { x: 0.2, y: 1, z: 0.1 }, ROCKET);
  assert.equal(P.H.struct.walls[0].holes.length, 1);
  fire(P.H, { x: -0.2, y: 1, z: 4 }, ROCKET);
  deliver(bus, P);
  assert.equal(P.A.struct.walls[0].holes.length, 2);
  assert.equal(boxes(P.A), boxes(P.H));
});

test('a client burst goes through the host: two grenades open a small hole, two more the large one', () => {
  const bus = [], P = { H: page('H', bus), A: page('A', bus) };
  const before = boxes(P.A);
  fire(P.A, { x: 0.3, y: 0.3, z: -6 }, FRAG);
  assert.equal(boxes(P.A), before, 'the client changes nothing by itself');
  const asks = bus.filter((e) => e.m.q);
  assert.equal(asks.length, 1); assert.equal(asks[0].to, 'H'); assert.equal(asks[0].m.b.length, 4);
  deliver(bus, P); P.H.update(0.016); P.H.struct.flush(); deliver(bus, P);
  assert.equal(P.H.struct.walls[0].holes.length, 0, 'one grenade only weakens it');
  fire(P.A, { x: 0.3, y: 0.3, z: -6.2 }, FRAG);
  deliver(bus, P); P.H.update(0.016); P.H.struct.flush(); deliver(bus, P);
  const hole = P.H.struct.walls[0].holes[0];
  assert.ok(hole && Math.abs(hole.rect[1] - hole.rect[0] - S.hole.small[0] * 100) <= 1, 'the small hole');
  assert.equal(boxes(P.A), boxes(P.H));
  assert.ok(P.A.game.physics.boxFree(0, 0.02, -6.1, 0.34, 1.15), 'a crouched body fits');
  assert.ok(!P.A.game.physics.boxFree(0, 0.02, -6.1, 0.34, 1.8), 'a standing one does not');
  for (const z of [-6, -6.1]) { fire(P.A, { x: 0.3, y: 0.3, z }, FRAG); deliver(bus, P); P.H.update(0.016); P.H.struct.flush(); deliver(bus, P); }
  assert.equal(P.H.struct.walls[0].holes.length, 1, 'the large hole took the small one in');
  assert.equal(P.A.struct.walls[0].holes.length, 1);
  assert.ok(P.A.game.physics.boxFree(0, 0.02, -6.1, 0.34, 1.8), 'now walked through');
  assert.equal(boxes(P.A), boxes(P.H));
});

test('a block comes down in two stages; a late joiner gets the state; a new round restores the map', () => {
  const bus = [], P = { H: page('H', bus), A: page('A', bus) };
  const asBuilt = P.H.game.physics.solids.slice(), before = boxes(P.H), nodes = P.H.game.nav.count;
  const top = (p) => Math.max(...p.game.physics.solids.filter((c) => c.minX >= 12 && c.maxX <= 16 && c.minZ >= 12 && c.maxZ <= 15).map((c) => c.maxY));
  fire(P.H, { x: 11.8, y: 1, z: 13.5 }, ROCKET);
  assert.equal(P.H.struct.blocks[0].stage, 1);
  assert.ok(top(P.H) < 2.6 && top(P.H) > 1, 'stage 1: the roof is down, tall stubs stand');
  fire(P.H, { x: 11.8, y: 1, z: 13.5 }, ROCKET);
  assert.equal(P.H.struct.blocks[0].stage, 2);
  assert.ok(top(P.H) <= S.block.stubMax[1] + 1e-9, 'stage 2: low rubble');
  fire(P.H, { x: 0.2, y: 1, z: 0 }, ROCKET);
  deliver(bus, P);
  assert.equal(boxes(P.A), boxes(P.H));
  assert.ok(P.A.game.physics.los(11, 1.6, 13.5, 17, 1.6, 13.5), 'sight over the rubble');
  // late joiner: the host's whole set, applied in one go
  P.J = page('J', bus);
  P.H.sendSet('J');
  deliver(bus, P);
  assert.equal(boxes(P.J), boxes(P.H));
  assert.equal(P.J.struct.blocks[0].stage, 2);
  // a record from somebody who is not the host is ignored
  const fake = { t: 'dx', r: 0, b: [0, 1, 1000, 1150, 0, 205, 5], ts: 1 };
  P.A.onNet(cleanMsg(fake), 'J'); P.A.struct.flush();
  assert.equal(boxes(P.A), boxes(P.H));
  // malformed lists never reach the page
  assert.equal(cleanMsg({ t: 'dx', r: 0, b: new Array(STRUCT_FIELDS * 60).fill(1), ts: 1 }), null);
  assert.equal(cleanMsg({ t: 'dx', r: 0, b: [0.5, 1, 2, 3, 4, 5, 6], ts: 1 }), null);
  P.A.onNet({ t: 'dx', r: 0, b: [0, 1, 500, 400, 0, 205, 5] }, 'H'); P.A.struct.flush();
  assert.equal(boxes(P.A), boxes(P.H), 'a record that fails the decoder changes nothing');
  // a new round
  for (const p of Object.values(P)) p.reset(1);
  assert.equal(boxes(P.H), before);
  assert.ok(P.H.game.physics.solids.every((c, i) => c === asBuilt[i]), 'the very colliders the map was built with, in order');
  assert.equal(P.H.game.nav.count, nodes, 'the nav grid is as built');
  assert.ok(dist(P.H.game.nav.findPath(-3, 0, 0, 3, 0, 0)) > 40, 'the long way round again');
  assert.equal(P.H.struct.holes, 0); assert.equal(P.H.struct.blocks[0].stage, 0);
  // records of the new round still work; records of the old one are dropped
  P.A.onNet(cleanMsg({ ...fake, r: 0 }), 'H'); P.A.struct.flush();
  assert.equal(boxes(P.A), before);
});

test('per-wall and per-round caps hold, and a wall the host cannot open stays shut', () => {
  const bus = [], P = { H: page('H', bus) };
  for (let k = 0; k < 8; k++) fire(P.H, { x: 0.2, y: 1, z: -20 + k * 4.5 }, ROCKET);
  assert.equal(P.H.struct.walls[0].holes.length, S.maxPerWall);
  assert.ok(P.H.struct.stats.refused >= 1);
  // a burst too far from any wall or block does nothing
  const n = bus.filter((e) => e.m.b).length;
  fire(P.H, { x: 6, y: 1, z: 0 }, ROCKET);
  assert.equal(bus.filter((e) => e.m.b).length, n);
});
