// Looking for a fight without contact (BOTDUEL): a lone bot's search plan and the high-ground spot picker.
import test from 'node:test';
import assert from 'node:assert/strict';
import { noteSpawn, spawnEnds, searchGoal, searching, highSpotNear } from '../src/bot_search.js';
import { SEARCH } from '../src/config_bot_team.js';

// A nav grid whose nodes sit on the ground, with the height given by a function of x and z (a terrace, a
// roof deck): nodeAt answers with a node exactly where it was asked.
function fakeNav(height = () => 0) {
  const nodes = [], main = [];
  const mk = (x, z, h) => { const id = nodes.length; nodes.push({ id, x, z, h }); main.push(1); return nodes[id]; };
  return { nodes, main, nodeAt: (x, y, z) => mk(x, z, height(x, z)) };
}

// A bare bot: only what bot_search reads (game.map, game.nav, body, life, role, style) plus a roster-less game.
function fakeBot(map, nav, x = 0, z = 0) {
  return { body: { x, y: 0, z }, life: 1, role: null, style: { name: 'rusher', width: 0.45 }, game: { map, nav, time: 0 } };
}

const MAP = {
  spawnsA: [[-40, 0, 20], [-20, 0, 40]],
  spawnsB: [[40, 0, 20], [20, 0, 40]],
};

test('noteSpawn tells the two ends of the round apart from the spawn the bot got', () => {
  const a = fakeBot(MAP, fakeNav(), -30, 30), b = fakeBot(MAP, fakeNav(), 30, 30);
  noteSpawn(a, -30, 30); noteSpawn(b, 30, 30);
  assert.deepEqual(spawnEnds(a).own, { x: -30, z: 30 });
  assert.deepEqual(spawnEnds(a).enemy, { x: 30, z: 30 });
  assert.deepEqual(spawnEnds(b).own, { x: 30, z: 30 });
  assert.deepEqual(spawnEnds(b).enemy, { x: -30, z: 30 });
});

test('noteSpawn reads the compact duel lists while they are the map lists (the swap window)', () => {
  // the compact ends of Nam Wai: A near x -29, B near x +28 (the wide lists are at -48 / +46)
  const map = { spawnsA: [[-32, 0, 28], [-24, 0, 18]], spawnsB: [[24, 0, 32], [32, 0, 19]] };
  const bot = fakeBot(map, fakeNav(), -32, 28);
  noteSpawn(bot, -32, 28);
  assert.deepEqual(spawnEnds(bot).enemy, { x: 28, z: 25.5 });
});

test('a lone bot searches towards the enemy end first, then sweeps the ground between the ends', () => {
  const nav = fakeNav(), bot = fakeBot(MAP, nav);
  noteSpawn(bot, -40, 20);
  assert.equal(searching(bot), true);
  const first = searchGoal(bot);
  assert.ok(first, 'a first leg exists');
  // the first leg is the enemy spawn area, offset across the spawn line by the style width
  assert.ok(Math.abs(first.x - spawnEnds(bot).enemy.x) <= SEARCH.closeSide + 1, 'first leg heads for the enemy end');
  assert.ok(Math.abs(first.z - spawnEnds(bot).enemy.z) <= SEARCH.closeSide + 1);
  // once there, the plan turns into a sweep between the two ends
  bot.body.x = spawnEnds(bot).enemy.x; bot.body.z = spawnEnds(bot).enemy.z;
  const sweep = searchGoal(bot);
  assert.ok(sweep, 'a sweep leg exists');
  const span = Math.abs(MAP.spawnsB[0][0] - MAP.spawnsA[0][0]);
  assert.ok(Math.abs(sweep.x) < span, 'the sweep stays between the two ends');
  // arriving at a sweep goal moves the leg on: the bot walks the band between the ends, both ways
  const seen = new Set();
  let leg = sweep;
  for (let i = 0; i < 10; i++) {
    bot.body.x = leg.x; bot.body.z = leg.z;
    leg = searchGoal(bot);
    assert.ok(leg, 'a sweep leg after arrival ' + i);
    seen.add(leg.x > 0 ? 'east' : 'west');
  }
  assert.equal(seen.size, 2, 'the sweep covers both halves of the map');
});

test('after crossing, the bot walks to their spawn points, then round their area, then sweeps the band', () => {
  const nav = fakeNav(), bot = fakeBot(MAP, nav);
  noteSpawn(bot, -40, 20);
  const E = spawnEnds(bot).enemy;
  bot.body.x = E.x; bot.body.z = E.z; // it has crossed to their end
  // the points first, the nearer one first: a round starts with the opponent standing on one of them
  const pts = [];
  for (let i = 0; i < MAP.spawnsB.length; i++) {
    const g = searchGoal(bot);
    pts.push([g.x, g.z].join());
    bot.body.x = g.x; bot.body.z = g.z; bot.game.time += 1;
  }
  assert.deepEqual(pts.slice().sort(), MAP.spawnsB.map((p) => [p[0], p[2]].join()).sort(), 'every spawn point of their end is walked to');
  const angles = [];
  for (let i = 0; i < SEARCH.clearLegs; i++) {
    const g = searchGoal(bot);
    const d = Math.hypot(g.x - E.x, g.z - E.z);
    assert.ok(d > SEARCH.clearRing[0] - 3 && d < SEARCH.clearRing[1] + 3, `clearing leg ${i} sits ${d.toFixed(1)} m out`);
    angles.push(Math.atan2(g.z - E.z, g.x - E.x));
    bot.body.x = g.x; bot.body.z = g.z; bot.game.time += 1; // stand on the leg, then look again
  }
  assert.equal(new Set(angles.map((a) => a.toFixed(1))).size, SEARCH.clearLegs, 'each leg is a new angle round it');
  // then it sweeps the band, walking away from their end a leg at a time
  let leg = searchGoal(bot), d0 = Math.hypot(leg.x - E.x, leg.z - E.z);
  for (let i = 0; i < 3; i++) {
    bot.body.x = leg.x; bot.body.z = leg.z; bot.game.time += 1;
    leg = searchGoal(bot);
  }
  const d1 = Math.hypot(leg.x - E.x, leg.z - E.z);
  assert.ok(d1 > SEARCH.clearRing[0], 'the sweep is not still circling their spawn');
  assert.ok(d1 > d0 + 8, `the sweep walks away from their end (${d0.toFixed(1)} -> ${d1.toFixed(1)} m)`);
});

test('a leg that cannot be walked is given up instead of retried forever', () => {
  const bot = fakeBot(MAP, fakeNav());
  noteSpawn(bot, -40, 20);
  const first = searchGoal(bot);
  bot.game.time = SEARCH.legStall + 0.5; // the bot never moves: the path is blocked
  const second = searchGoal(bot);
  assert.notEqual(`${second.x.toFixed(1)},${second.z.toFixed(1)}`, `${first.x.toFixed(1)},${first.z.toFixed(1)}`,
    'a stalled leg moves on to the next one');
});

test('the search never reads the opponent: it depends on the spawn ends only', () => {
  const nav = fakeNav();
  const one = fakeBot(MAP, nav), two = fakeBot(MAP, nav);
  noteSpawn(one, -40, 20); noteSpawn(two, -40, 20);
  two.game.enemyAt = { x: 0, z: 0 }; // nothing in bot_search may look at this
  assert.deepEqual(
    { x: searchGoal(one).x, z: searchGoal(one).z },
    { x: searchGoal(two).x, z: searchGoal(two).z },
  );
});

test('searching is off with a lane role or a team of three', () => {
  const bot = fakeBot(MAP, fakeNav());
  noteSpawn(bot, -40, 20);
  assert.equal(searching(bot), true);
  bot.role = 'hold';
  assert.equal(searching(bot), false);
  bot.role = null;
  bot.game.roster = { list: [
    { team: 0, id: 1, kind: 'bot', ent: { alive: true, body: { x: 0, y: 0, z: 0 } } },
    { team: 0, id: 2, kind: 'bot', ent: { alive: true, body: { x: 1, y: 0, z: 1 } } },
    { team: 0, id: 3, kind: 'bot', ent: { alive: true, body: { x: 2, y: 0, z: 2 } } },
  ] };
  bot.team = 0;
  assert.equal(searching(bot), false, 'a team patrols its lane instead');
});

test('highSpotNear returns a walkable spot above the ground, and nothing on flat ground', () => {
  assert.equal(highSpotNear(fakeNav(), 0, 0, 0, 12, SEARCH.highUp), null);
  // a deck east of the point (4.2 m up) and a terrace step west (3.1 m up)
  const deck = fakeNav((x) => (x > 6 ? 4.2 : x < -6 ? 3.1 : 0));
  const n = highSpotNear(deck, 0, 0, 0, 12, SEARCH.highUp);
  assert.ok(n && n.h >= SEARCH.highUp, 'found a raised node');
  assert.equal(n.h, 4.2, 'the highest one wins');
  // nothing high enough to be worth the walk
  assert.equal(highSpotNear(fakeNav((x) => (x > 6 ? 1.1 : 0)), 0, 0, 0, 12, SEARCH.highUp), null);
});
