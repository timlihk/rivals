// Unit tests for src/bot_drone.js: scoutContact gating, launchScout, finisher rule and flyScout piloting.
import test from 'node:test';
import assert from 'node:assert/strict';
import { scoutContact, launchScout, finisher, flyScout, groundScout } from '../src/bot_drone.js';
import { AI_SPECIALS as T, DRONE } from '../src/config_specials.js';
import { createDrone } from '../src/special_drone.js';
import { createStock } from '../src/drone_stock.js';

function makeBot(over = {}) {
  const slot = { drone: createDrone(), droneDamage: 0 };
  const eventsLog = [];
  const informed = [];
  let keptPose = null;
  const game = {
    mode: 'tdm',
    time: 100,
    roster: {
      list: [],
      get(id) { return this.list.find((c) => c.id === id) || null; },
      teamOf(id) { return this.list.find((c) => c.id === id)?.team ?? -1; },
      hostile(a, b) { return a !== b; },
    },
    specials: {
      stock: createStock(),
      allowed: () => true,
      slot: () => slot,
      _floor: () => 0,
      _sweep: (pos, vel, dt) => ({ pos: { x: pos.x + vel.x * dt, y: pos.y + vel.y * dt, z: pos.z + vel.z * dt }, hit: null }),
      _unstick: (p) => p,
      _markTarget: () => null,
      _keepPose: (id, p) => { keptPose = { id, x: p.x, y: p.y, z: p.z }; },
      _droneEvents: (evs, id) => eventsLog.push({ evs, id }),
    },
  };
  const bot = {
    id: 2,
    team: 1,
    body: { x: 0, y: 0, z: 0, h: 1.7, onGround: true },
    scoutStart: -999,
    scoutTick: 0,
    piloting: false,
    droneReady: 0,
    switchCd: 5,
    brain: { thinkT: 2 },
    senses: {
      visible: false,
      hurtT: -999,
      mem: { valid: true, reached: false, x: 0, y: 0, z: -(T.scoutMin + 5), age: () => 2 },
      inform: (...args) => informed.push(args),
    },
    game,
    ...over,
  };
  game.roster.list.push({ id: bot.id, team: bot.team, ent: bot });
  return { bot, slot, eventsLog, informed, get keptPose() { return keptPose; } };
}

test('scoutContact checks memory validity, visibility, ground, hurt timer, repeat/team cooldown and range', () => {
  const { bot } = makeBot();
  assert.equal(scoutContact(bot), true);

  // no drone left this match (src/drone_stock.js): a bot does not pick the drone
  bot.game.specials.stock.set(bot.id, 0);
  assert.equal(scoutContact(bot), false);
  bot.game.specials.stock.reset();
  assert.equal(scoutContact(bot), true);

  // Invalid / reached / visible / stale memory / recent hurt / airborne
  bot.senses.mem.valid = false;
  assert.equal(scoutContact(bot), false);
  bot.senses.mem.valid = true;

  bot.senses.mem.reached = true;
  assert.equal(scoutContact(bot), false);
  bot.senses.mem.reached = false;

  bot.senses.visible = true;
  assert.equal(scoutContact(bot), false);
  bot.senses.visible = false;

  bot.senses.mem.age = () => T.scoutAge + 1;
  assert.equal(scoutContact(bot), false);
  bot.senses.mem.age = () => 1;

  bot.senses.hurtT = bot.game.time - (T.droneSafeTime * 0.5);
  assert.equal(scoutContact(bot), false);
  bot.senses.hurtT = -999;

  bot.body.onGround = false;
  assert.equal(scoutContact(bot), false);
  bot.body.onGround = true;

  // Repeat cooldown on self
  bot.scoutStart = bot.game.time - (T.droneRepeat - 1);
  assert.equal(scoutContact(bot), false);
  bot.scoutStart = -999;

  // Teammate gap cooldown
  const mate = { id: 3, team: 1, ent: { alive: true, body: { x: 2, y: 0, z: 0 }, scoutStart: bot.game.time - (T.droneTeamGap * 0.5) } };
  bot.game.roster.list.push(mate);
  assert.equal(scoutContact(bot), false);
  mate.ent.scoutStart = -999;
  assert.equal(scoutContact(bot), true);

  // Too close or beyond DRONE.maxRange
  bot.senses.mem.z = -(T.scoutMin * 0.5);
  assert.equal(scoutContact(bot), false);
  bot.senses.mem.z = -(DRONE.maxRange + 10);
  assert.equal(scoutContact(bot), false);
});

test('finisher (classic drone) triggers on low target HP or empty drone gun belt', () => {
  const g = {
    droneId: 'classic',
    roster: {
      get(id) {
        if (id === 1) return { ent: { hp: T.droneFinishHp } };
        if (id === 2) return { ent: { hp: 100 } };
        return null;
      },
    },
  };
  assert.equal(finisher(g, 1, { gun: { ammo: 10 } }), true);
  assert.equal(finisher(g, 2, { gun: { ammo: 10 } }), false);
  assert.equal(finisher(g, 2, { gun: { ammo: 0 } }), true);
  assert.equal(finisher(g, 99, { gun: { ammo: 10 } }), false, 'missing target treated as Infinity HP');
  assert.equal(finisher(g, 99, {}), true, 'missing gun triggers finisher');
});

test('launchScout deploys drone and flyScout throttles ticks, tracks targets, informs senses and cleans up on recall', () => {
  const { bot, slot, eventsLog, informed } = makeBot();
  launchScout(bot);
  assert.equal(bot.piloting, true);
  assert.equal(bot.scoutStart, 100);
  assert.equal(slot.drone.present, true);

  // Small dt below T.droneTick is accumulated without stepping
  const beforePos = { ...slot.drone.pos };
  flyScout(bot, T.droneTick * 0.5);
  assert.equal(bot.scoutTick, T.droneTick * 0.5);
  assert.deepEqual(slot.drone.pos, beforePos);

  // Step past deploy into flying phase
  bot.game.time += 1;
  flyScout(bot, Math.max(T.droneTick, DRONE.deployTime + 0.1));
  assert.equal(slot.drone.phase, 'flying');

  // Target sight updates scout coords and triggers mark -> senses.inform
  const targetHit = { id: 9, ally: false, x: 5, y: 1.2, z: -20, dist: 15 };
  bot.game.roster.list.push({ id: 9, team: 0, ent: { alive: true, hp: 100, body: { x: 5, y: 0, z: -20 } } });
  bot.game.specials._markTarget = () => targetHit;
  const markTicks = Math.ceil(DRONE.markTime / T.droneTick) + 4;
  for (let i = 0; i < markTicks; i++) {
    bot.game.time += T.droneTick;
    flyScout(bot, T.droneTick);
  }
  assert.equal(bot.scoutX, 5);
  assert.equal(bot.scoutZ, -20);
  assert.ok(eventsLog.length > 0);
  assert.ok(informed.length > 0, 'marked event informs bot senses');

  // Recall when taking damage after launch ends piloting and sets cooldown/timers
  bot.senses.hurtT = bot.scoutStart + 0.5;
  bot.game.time += T.droneTick;
  flyScout(bot, T.droneTick);
  assert.equal(bot.piloting, false);
  assert.equal(bot.switchCd, 0);
  assert.equal(bot.brain.thinkT, 0);
  assert.ok(bot.droneReady >= bot.game.time);
});

test('drones per match: a bot spends one when its drone is shot down or it dies at the controls, none on recall', () => {
  const { bot, slot } = makeBot();
  const st = bot.game.specials.stock, full = st.left(bot.id);
  launchScout(bot);
  assert.equal(bot.piloting, true);
  slot.droneDamage = DRONE.hp;
  flyScout(bot, T.droneTick);
  assert.equal(bot.piloting, false);
  assert.equal(st.left(bot.id), full - 1, 'shot down');

  slot.drone = createDrone(); // the cooldown over
  bot.scoutStart = -999; launchScout(bot);
  bot.senses.visible = true; // sees an enemy with its own eyes: recall
  flyScout(bot, T.droneTick);
  bot.senses.visible = false;
  assert.equal(bot.piloting, false);
  assert.equal(st.left(bot.id), full - 1, 'recall refunds');

  slot.drone = createDrone();
  bot.scoutStart = -999; launchScout(bot);
  assert.equal(slot.drone.phase, 'deploying');
  groundScout(bot);
  assert.equal(st.left(bot.id), full - 2, 'killed at the controls');

  st.set(bot.id, 0);
  slot.drone = createDrone();
  bot.scoutStart = -999; launchScout(bot);
  assert.equal(slot.drone.phase, 'idle', 'at 0 the reducer refuses even a forced launch');
});
