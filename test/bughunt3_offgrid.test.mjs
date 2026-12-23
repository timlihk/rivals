// Bughunt3: a bot whose feet are off the navigation grid walks to the grid instead of hopping at a ledge over its
// head. Ocean Park: in the 1 m slot between the terrace wall and the step stair the node nearest the body is a
// stair tread 1.3-3 m up; the bot took it as its route start and hopped against the stair's side (40 s in
// bughunt2's Hold soak). src/bot_offgrid.js starts the route from a level node in plain sight.
import test from 'node:test';
import assert from 'node:assert/strict';
import { build, simulation, seedRandom } from './helpers/bot_sim.mjs';

const { setPath, moveBot, unstick } = await import('../src/bot_move.js');
const { offGridStart } = await import('../src/bot_offgrid.js');
const world = build('oceanpark');

function drive(bot, g, target, secs) {
  const b = bot.body, dt = 1 / 30;
  for (let t = 0; t < secs; t += dt) {
    g.time += dt; g.squad._paths = 0;
    if (Math.hypot(b.x - target.x, b.z - target.z) < 1 && Math.abs(b.y - target.h) < 0.5) return t;
    if (!bot.path || bot.pi >= bot.path.length) setPath(bot, target);
    moveBot(bot, dt); unstick(bot, dt);
  }
  return Infinity;
}

for (const x of [-77, -75.5, -74.5, -73.8]) {
  test(`Ocean Park stair slot at x ${x}: the bot walks out and up to the terrace`, () => {
    seedRandom(7);
    const { g, bots } = simulation(world, 1);
    const bot = bots[0];
    Object.assign(bot.body, { x, y: 15, z: 1.66, vx: 0, vy: 0, vz: 0, onGround: true });
    bot.brain.speed = 5;
    const t = drive(bot, g, g.nav.nodeAt(-66, 18.5, 8), 20);
    assert.ok(t < 15, `reached the terrace after ${t} s`);
  });
}

test('a bot on the grid keeps the plain route start', () => {
  const { g } = simulation(world, 1);
  const n = g.nav.nodeAt(-66, 18.5, 8);
  assert.equal(offGridStart(g.nav, g.physics, { x: n.x, y: n.h, z: n.z }), null);
});

// Peak: the 1 m channel between the hairpin retaining slab and the Peak Garden terrace (floor 3.98, walls 3.3-4 m)
// has no nodes for 13 m; a bot in it hopped at a tread 4 m up for 8 s (bughunt3 soak) before it found the way west
test('Peak hairpin channel: the bot walks west out of it and back onto the grid', () => {
  const peak = build('peak');
  seedRandom(7);
  const { g, bots } = simulation(peak, 1);
  const bot = bots[0];
  Object.assign(bot.body, { x: -63.08, y: 3.98, z: 36.5, vx: 0, vy: 0, vz: 0, onGround: true });
  bot.brain.speed = 5;
  const start = offGridStart(g.nav, g.physics, bot.body);
  assert.ok(start && Math.abs(start.h - 3.98) < 0.5, 'a level node down the channel');
  const t = drive(bot, g, g.nav.nodeAt(-61, 8, 40), 30);
  assert.ok(t < 20, `reached the terrace after ${t} s`);
});
