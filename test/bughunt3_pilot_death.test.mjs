// Bughunt3: a bot that dies while flying the scout drone grounds it at once. Before, `piloting` stayed true and the
// slot kept a flying drone until the bot respawned, so `dronePose` reported a drone with nobody flying it and the
// state message still carried it (src/bot_drone.js, found by reading the code in bughunt2). The local player
// already did this (src/specials_play.js prePlayer). A combatant that leaves the room loses its drone state too.
import test from 'node:test';
import assert from 'node:assert/strict';
import { MAP_ORDER, build, simulation } from './helpers/bot_sim.mjs';

const { Specials } = await import('../src/specials_play.js');
const { launchScout } = await import('../src/bot_drone.js');

function flyingBot() {
  const world = build(MAP_ORDER.includes('town') ? 'town' : MAP_ORDER[0]);
  const { g, bots } = simulation(world, 2);
  g.tdm = { rules: {} };
  g.specials = new Specials(g);
  const bot = bots[0], b = bot.body;
  bot.model.die = () => {};
  bot.current = 'drone';
  Object.assign(bot.senses.mem, { x: b.x + 30, y: b.y, z: b.z + 30 });
  g.specials.slot(bot).drone.cooldown = 0;
  launchScout(bot);
  return { g, bot };
}

test('a bot that is killed while piloting grounds its drone', () => {
  const { g, bot } = flyingBot();
  assert.equal(bot.piloting, true);
  assert.ok(g.specials.dronePose(bot.id), 'the drone is up before the kill');
  bot.die('ar', true, { x: 1, z: 0 });
  assert.equal(bot.piloting, false);
  assert.equal(g.specials.dronePose(bot.id), null);
  const out = {};
  g.specials.netFields(bot, out);
  assert.equal(out.sd, undefined, 'a dead bot sends no drone');
});

test('a bot killed while piloting keeps the drone cooldown, as a recall does', () => {
  const { g, bot } = flyingBot();
  g.time = 5;
  bot.die('ar', true, { x: 1, z: 0 });
  assert.ok(bot.droneReady > g.time, 'the next scout waits for the cooldown');
});

test('a combatant that leaves forgets its drone state', () => {
  const { g } = flyingBot();
  const sp = g.specials, id = 77;
  sp.remote.set(id, { sg: null, sd: { phase: 'flying', pos: { x: 1, y: 2, z: 3 }, marks: [] }, ss: null });
  assert.ok(sp.dronePose(id));
  sp.forget(id);
  assert.equal(sp.dronePose(id), null);
});
