// Searching the other floors (BOTDUEL, peak): a bot that has seen nothing walks the levels it has not
// been on lately, visits the enemy spawn points on every level, and a team bot that has been quiet for a
// while takes its lane point on another floor. nav.levelsAt finds the floors stacked over one spot.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Physics } from '../src/physics.js';
import { Nav } from '../src/nav.js';
import { noteLevel, levelFor, levelKey } from '../src/bot_levels.js';
import { noteSpawn, searchGoal, spawnEnds } from '../src/bot_search.js';
import { SEARCH } from '../src/config_bot_team.js';

const box = (minX, minY, minZ, maxX, maxY, maxZ) => ({ minX, minY, minZ, maxX, maxY, maxZ, surface: 'concrete' });

// a yard with a 3 m deck over part of it, reached by a stair of 0.25 m steps, and an unreachable pillar top
function decked() {
  const solids = [box(0, 2.8, -4, 6, 3, 4), box(8, 0, 6, 9, 4, 7)];
  for (let i = 1; i <= 12; i++) solids.push(box(-6 + (i - 1) * 0.5, 0, -1, -6 + i * 0.5, i * 0.25, 1));
  const phys = new Physics(solids);
  return new Nav(phys, { minX: -10, maxX: 10, minZ: -10, maxZ: 10 }, 0.5);
}

test('nav.levelsAt lists one reachable node per floor over a spot, lowest first', () => {
  const nav = decked();
  const under = nav.levelsAt(3, 0, 1.5);
  assert.deepEqual(under.map((n) => n.h), [0, 3], 'the yard and the deck above it');
  for (const n of under) assert.equal(nav.main[n.id], 1);
  assert.deepEqual(nav.levelsAt(-8, 6, 1.5).map((n) => n.h), [0], 'open yard: one floor');
  assert.deepEqual(nav.levelsAt(8.5, 6.5, 0.6).map((n) => n.h), [], 'the pillar top is not reachable, so not a floor');
});

// a fake nav with floors given per spot: levels(x, z) -> heights
function fakeNav(levels = () => [0]) {
  const nodes = [], main = [];
  const mk = (x, z, h) => { const id = nodes.length; nodes.push({ id, x, z, h }); main.push(1); return nodes[id]; };
  const nodeAt = (x, y, z) => {
    const hs = levels(x, z);
    let h = hs[0];
    for (const v of hs) if (Math.abs(v - y) < Math.abs(h - y)) h = v;
    return mk(x, z, h);
  };
  return { nodes, main, nodeAt, levelsAt: (x, z) => levels(x, z).map((h) => mk(x, z, h)) };
}
const fakeBot = (map, nav, x = 0, y = 0, z = 0) =>
  ({ body: { x, y, z }, life: 1, role: null, style: { name: 'rusher', width: 0.45 }, game: { map, nav, time: 0 } });

test('levelFor picks the floor walked longest ago, the nearest one first when none was walked', () => {
  const nav = fakeNav(() => [0, 4, 8, 12]), bot = fakeBot({}, nav, 0, 8, 0);
  noteLevel(bot);
  assert.equal(levelFor(bot, nav, 0, 0), 4, 'unwalked floors first; the closer climb wins the tie');
  bot.game.time = 5; bot.body.y = 4; noteLevel(bot);
  bot.game.time = 9; bot.body.y = 12; noteLevel(bot);
  bot.game.time = 12; bot.body.y = 0; noteLevel(bot);
  assert.equal(levelFor(bot, nav, 0, 0), 8, 'the floor not seen since t = 0');
  assert.equal(levelFor(bot, fakeNav(() => [0]), 0, 0), 0, 'a single floor is simply that floor');
  assert.notEqual(levelKey(0), levelKey(4));
});

// the enemy spawn area spreads over three floors; one spawn point is far out on the low road
const MAP = {
  spawnsA: [[-40, 16, 0], [-40, 16, 10]],
  spawnsB: [[40, 16, -5], [40, 20, 5], [42, 8, 31]],
};
const floors = (x, z) => (x > 20 && z > 20 ? [8, 16] : x > 20 ? [12, 16, 20] : [16]);

test('the search visits every enemy spawn point on its own floor, the far ones too', () => {
  const nav = fakeNav(floors), bot = fakeBot(MAP, nav, -40, 16, 0);
  noteSpawn(bot, -40, 0);
  const visited = [];
  for (let i = 0; i < 40; i++) {
    const g = searchGoal(bot);
    assert.ok(g, 'a leg ' + i);
    visited.push([g.x, g.h, g.z]);
    bot.body.x = g.x; bot.body.y = g.h; bot.body.z = g.z; bot.game.time += 4;
  }
  assert.ok(visited.some(([x, h, z]) => Math.hypot(x - 42, z - 31) < SEARCH.sweepNear && h === 8),
    'the spawn point on the low road (y 8) is visited on its own floor');
  const hs = new Set(visited.filter(([x]) => x > 20).map(([, h]) => h));
  assert.ok(hs.size >= 3, `several floors of their end are searched (${[...hs].join(', ')})`);
});

test('a leg on another floor is not done by standing under or over it', () => {
  const nav = fakeNav(floors), bot = fakeBot(MAP, nav, -40, 16, 0);
  noteSpawn(bot, -40, 0);
  let g = searchGoal(bot);
  for (let i = 0; i < 30 && g.h === bot.body.y; i++) {
    bot.body.x = g.x; bot.body.y = g.h; bot.body.z = g.z; bot.game.time += 4;
    g = searchGoal(bot);
  }
  assert.notEqual(g.h, bot.body.y, 'some leg asks for another floor');
  const want = g;
  bot.body.x = want.x; bot.body.z = want.z; // right spot, wrong floor, still moving
  bot.game.time += 0.5;
  const again = searchGoal(bot);
  assert.equal(again.h, want.h, 'the same floor is still wanted');
  assert.ok(Math.hypot(again.x - want.x, again.z - want.z) < 1e-6, 'the same leg is kept');
});

test('the search plan still never reads the opponent', () => {
  const one = fakeBot(MAP, fakeNav(floors), -40, 16, 0), two = fakeBot(MAP, fakeNav(floors), -40, 16, 0);
  noteSpawn(one, -40, 0); noteSpawn(two, -40, 0);
  two.game.enemyAt = { x: 42, y: 8, z: 31 };
  const a = searchGoal(one), b = searchGoal(two);
  assert.deepEqual([a.x, a.h, a.z], [b.x, b.h, b.z]);
  assert.ok(spawnEnds(one).enemy);
});

test('a team bot keeps its own floor until it has been quiet for a while, then takes another', async () => {
  const { patrolY } = await import('../src/bot_levels.js');
  const nav = fakeNav(() => [0, 8]), bot = fakeBot({}, nav, 0, 8, 0);
  noteLevel(bot);
  assert.equal(patrolY(bot, nav, 0, 0, SEARCH.levelQuiet - 1), 8, 'recently in a fight: its own floor');
  assert.equal(patrolY(bot, nav, 0, 0, SEARCH.levelQuiet + 1), 0, 'quiet: the floor it has not walked');
});

test('a leg the bot keeps failing to reach (stuck at a stair, shuffling back and forth) is given up', () => {
  const nav = fakeNav(floors), bot = fakeBot(MAP, nav, -40, 16, 0);
  noteSpawn(bot, -40, 0);
  const first = searchGoal(bot);
  // it walks most of the way, then shuffles back and forth short of the goal
  bot.body.x = first.x - 15; bot.body.z = first.z; bot.game.time = 20;
  const again = searchGoal(bot);
  assert.ok(Math.hypot(again.x - first.x, again.z - first.z) < 1e-6, 'progress was made: the leg is kept');
  let leg = again;
  for (let t = 20.5; t < 20 + SEARCH.legGiveUp + 2; t += 0.5) {
    bot.body.x = first.x - 15 + ((t * 2) % 2 < 1 ? 0 : 1.5); bot.game.time = t;
    leg = searchGoal(bot);
  }
  assert.ok(Math.hypot(leg.x - first.x, leg.z - first.z) > 1e-6, 'no progress for legGiveUp s: the next leg');
});
