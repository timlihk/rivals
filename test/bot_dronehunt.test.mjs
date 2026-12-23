// Unit tests for src/bot_dronehunt.js with a stub game: sight through the cone and line of sight only, the
// visible-soldier priority, the two-bot cap per team, the off switch, the sound and hit cues.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { huntUpdate, huntAim, huntHear, huntHurt, huntEngaged } from '../src/bot_dronehunt.js';
import { DRONEHUNT } from '../src/config_bot_dronehunt.js';
import { DIFFICULTY, WEAPONS } from '../src/config.js';
import { Memory } from '../src/bot_memory.js';

function makeGame({ drone = { x: 0, y: 6, z: -25 }, los = () => true } = {}) {
  const list = [{ id: 1, team: 0, kind: 'local', ent: { alive: true } }];
  const g = {
    time: 0, list,
    roster: {
      list, get: (id) => list.find((c) => c.id === id),
      hostile: (a, b) => a !== b && list.find((c) => c.id === a)?.team !== list.find((c) => c.id === b)?.team,
    },
    specials: { dronePose: (id) => (id === 1 && g.drone ? g.drone : null) },
    physics: { los: (...a) => los(...a) },
    drone,
  };
  return g;
}

function addBot(g, id, team = 1, diff = DIFFICULTY.normal) {
  const bot = {
    id, team, diff, game: g, alive: true, yaw: 0, pitch: 0, piloting: false, current: 'ar',
    weapons: { ar: { def: WEAPONS.ar } },
    body: { x: (id % 10) * 0.5, y: 0, z: 0, vx: 0, vz: 0 },
    eye(out) { return out.set(this.body.x, 1.6, this.body.z); },
    senses: {
      alertT: -1e9, visible: false, focus: { fightT: -1e9 }, suppression: 0, unseenYaw: 0,
      tracks: new Map([[1, { visible: false, mem: new Memory() }]]),
    },
  };
  g.list.push({ id, team, kind: 'bot', ent: bot });
  return bot;
}

function run(g, bots, secs) {
  for (let i = 0; i < secs * 60; i++) { g.time += 1 / 60; for (const b of bots) huntUpdate(b, 1 / 60); }
}

test('a bot facing a drone in the open notices it and engages it', () => {
  const g = makeGame(), bot = addBot(g, 100);
  run(g, [bot], 0.2);
  assert.equal(huntEngaged(bot), false, 'noticing takes time');
  run(g, [bot], 2);
  assert.equal(huntEngaged(bot), true);
  const out = { y: 0, p: 0 };
  assert.equal(huntAim(bot, 1 / 60, new THREE.Vector3(bot.body.x, 1.6, 0), out), true);
  assert.ok(out.p > 0.1, 'it looks up at it');
});

test('a drone behind a wall is never noticed (no position from game state)', () => {
  const g = makeGame({ los: () => false }), bot = addBot(g, 100);
  run(g, [bot], 5);
  assert.equal(huntEngaged(bot), false);
  assert.equal(bot.dh.known.get(1)?.notice ?? 0, 0, "nothing noticed, and nothing kept");
});

test('a drone behind the bot is not seen', () => {
  const g = makeGame({ drone: { x: 0, y: 2, z: 25 } }), bot = addBot(g, 100);
  run(g, [bot], 5);
  assert.equal(huntEngaged(bot), false);
});

test('a visible enemy soldier comes first', () => {
  const g = makeGame(), bot = addBot(g, 100);
  run(g, [bot], 3);
  assert.equal(huntEngaged(bot), true);
  bot.senses.visible = true; bot.senses.focus.fightT = g.time;
  run(g, [bot], 0.3);
  assert.equal(huntEngaged(bot), false);
});

test('at most two bots of a team engage one drone', () => {
  const g = makeGame(), bots = [addBot(g, 100), addBot(g, 101), addBot(g, 102)];
  run(g, bots, 3);
  assert.equal(bots.filter(huntEngaged).length, DRONEHUNT.teamCap);
  const other = addBot(g, 200, 2); // another team has its own places
  run(g, [...bots, other], 3);
  assert.equal(huntEngaged(other), true);
  assert.equal(bots.filter(huntEngaged).length, DRONEHUNT.teamCap);
});

test('teammates of the pilot never engage its drone', () => {
  const g = makeGame(), mate = addBot(g, 100, 0);
  run(g, [mate], 3);
  assert.equal(huntEngaged(mate), false);
});

test('the switch off: nothing is noticed, heard or engaged', (t) => {
  DRONEHUNT.enabled = false;
  t.after(() => { DRONEHUNT.enabled = true; });
  const g = makeGame(), bot = addBot(g, 100);
  run(g, [bot], 3);
  huntHear(bot, 0, 6, -25, 1);
  huntHurt(bot, 1, 'dronegun');
  assert.equal(huntEngaged(bot), false);
  assert.ok(!bot.dh || bot.dh.known.size === 0);
});

test('drone gunfire turns the eyes up there; other gunfire of the pilot does not', () => {
  const g = makeGame({ los: () => false }), bot = addBot(g, 100);
  run(g, [bot], 0.1);
  huntHear(bot, 5, 0, 5, 1); // the pilot's body, not the drone
  assert.equal(bot.dh.cueUntil, -Infinity);
  huntHear(bot, 0, 6, -25, 1);
  assert.ok(bot.dh.cueUntil > g.time, 'a cue to look toward the drone');
  assert.ok(bot.senses.alertT === g.time);
});

test('hit by the drone gun: the shooter is remembered up where the drone is (cover from above)', () => {
  const g = makeGame({ drone: { x: 0, y: 8, z: -10 }, los: () => false }), bot = addBot(g, 100);
  run(g, [bot], 0.1);
  huntHurt(bot, 1, 'ar');
  assert.equal(bot.senses.tracks.get(1).mem.valid, false, 'not a drone weapon: nothing');
  huntHurt(bot, 1, 'dronegun');
  const m = bot.senses.tracks.get(1).mem;
  assert.equal(m.valid, true);
  assert.ok(Math.abs(m.y + 1.5 - 8) < 1e-9, 'the threat point (m.y + 1.5) is the drone height');
  assert.ok(bot.dh.known.get(1).notice > 0.5, 'half noticed');
});
