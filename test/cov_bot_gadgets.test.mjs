// Unit tests for src/bot_gadgets.js: round-2 fire gates, shot dispatch, lock-on progress, safe charge detonation and remoteArc.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  initBotGadgets, resetBotGadgets, botCanFireGadget, botGadgetShot, updateBotGadgets, remoteArc,
} from '../src/bot_gadgets.js';
import { AI_SPECIAL, DIFFICULTY, STICKY, WEAPONS } from '../src/config.js';

function makeBot(over = {}) {
  const calls = { arcs: [], hits: [], stickies: [], spawned: [], fxShots: [], detonated: [] };
  const foe = {
    id: 1,
    alive: true,
    body: { x: 0, y: 0, z: -12 },
    chest: (out) => out.set(0, 1.1, -12),
    head: (out) => out.set(0, 1.6, -12),
  };
  const game = {
    state: 'live',
    physics: {
      los: () => true,
      raycast: () => false,
    },
    roster: {
      rayHit: () => null,
      targetsOf: () => [{ id: 1, ent: foe }],
    },
    gadgets: {
      arcs: { draw: (...a) => calls.arcs.push(a) },
      stickies: {
        list: [],
        count: (id) => game.gadgets.stickies.list.filter((c) => c.owner === id).length,
        spawn: (...a) => calls.stickies.push(a),
        detonate: (id) => calls.detonated.push(id),
      },
    },
    fx: { shot: (o) => calls.fxShots.push(o) },
    hit: (...a) => calls.hits.push(a),
    spawnProjectile: (...a) => calls.spawned.push(a),
  };
  const bot = {
    id: 2,
    alive: true,
    current: 'homing',
    yaw: 0,
    pitch: 0,
    diff: DIFFICULTY.normal,
    body: { x: 0, y: 0, z: 0, vx: 0, vz: 0 },
    foe,
    foeId: 1,
    gun: { tracking: true },
    senses: { visible: true, focus: { ent: foe }, mem: { x: 0, y: 0, z: -12 } },
    model: { muzzleWorld: (out) => out.set(0, 1.2, -0.5) },
    eye: (out) => out.set(0, 1.5, 0),
    game,
    ...over,
  };
  initBotGadgets(bot);
  resetBotGadgets(bot);
  return { bot, game, foe, calls };
}

test('botCanFireGadget checks arc range, homing lock+muzzleClear, charge range+cap, disc LOS and returns undefined for regular guns', () => {
  const { bot, game } = makeBot();
  const eye = new THREE.Vector3(0, 1.5, 0);
  const aim = new THREE.Vector3(0, 0, -1);

  // Regular gun -> undefined
  assert.equal(botCanFireGadget(bot, WEAPONS.ar, 10, eye, aim), undefined);

  // Arc gun
  const arcDef = WEAPONS.tesla || { id: 'tesla', arc: { range: 20 } };
  assert.equal(botCanFireGadget(bot, arcDef, arcDef.arc.range * AI_SPECIAL.teslaKeep - 0.1, eye, aim), true);
  assert.equal(botCanFireGadget(bot, arcDef, arcDef.arc.range * AI_SPECIAL.teslaKeep + 1, eye, aim), false);

  // Homing needs lock + clear muzzle LOS
  const homingDef = { id: 'homing', projectile: 'homing' };
  assert.equal(botCanFireGadget(bot, homingDef, 15, eye, aim), false);
  for (let i = 0; i < 40; i++) updateBotGadgets(bot, 0.1);
  assert.equal(bot.lock.locked, true);
  assert.equal(botCanFireGadget(bot, homingDef, 15, eye, aim), true);
  game.physics.los = () => false;
  assert.equal(botCanFireGadget(bot, homingDef, 15, eye, aim), false);
  game.physics.los = () => true;

  // Charge needs mid-range and count < STICKY.maxOut
  const chargeDef = { id: 'charge', projectile: 'charge' };
  const mid = (AI_SPECIAL.chargeMin + AI_SPECIAL.chargeMax) / 2;
  assert.equal(botCanFireGadget(bot, chargeDef, mid, eye, aim), true);
  assert.equal(botCanFireGadget(bot, chargeDef, AI_SPECIAL.chargeMin - 1, eye, aim), false);
  assert.equal(botCanFireGadget(bot, chargeDef, AI_SPECIAL.chargeMax + 1, eye, aim), false);
  game.gadgets.stickies.list = Array.from({ length: STICKY.maxOut }, () => ({ owner: bot.id }));
  assert.equal(botCanFireGadget(bot, chargeDef, mid, eye, aim), false);

  // Disc needs clear raycast
  const discDef = { id: 'disc', projectile: 'disc' };
  assert.equal(botCanFireGadget(bot, discDef, 10, eye, aim), true);
  game.physics.raycast = () => true;
  assert.equal(botCanFireGadget(bot, discDef, 10, eye, aim), false);
});

test('botGadgetShot handles arc, charge, homing/disc/frost and returns false for non-gadget weapons', () => {
  const { bot, game, calls } = makeBot();
  const eye = new THREE.Vector3(0, 1.5, 0);
  const dir = new THREE.Vector3(0, 0, -1);
  const muz = new THREE.Vector3(0, 1.2, -0.5);

  assert.equal(botGadgetShot(bot, WEAPONS.ar, eye, dir, muz), false);

  // Arc shot hits target when roster targetsOf has a foe inside cone and range
  const arcDef = { id: 'tesla', interval: 0.1, dmg: 15, arc: { range: 20, cone: 25 } };
  assert.equal(botGadgetShot(bot, arcDef, eye, dir, muz), true);
  assert.equal(calls.arcs.length, 1);
  assert.equal(calls.hits.length, 1);
  assert.equal(bot.arcT, 0.25);

  // Charge lob spawns sticky (both with foe and fallback without foe)
  const chargeDef = { id: 'charge', projectile: 'charge', speed: 18, gravity: 15 };
  assert.equal(botGadgetShot(bot, chargeDef, eye, dir, muz), true);
  bot.foe = null;
  assert.equal(botGadgetShot(bot, chargeDef, eye, dir, muz), true);
  assert.equal(calls.stickies.length, 2);

  // Homing resets lock and spawns projectile with target; disc spawns without target
  for (let i = 0; i < 40; i++) bot.lock.update(0.1, true, 1);
  assert.equal(botGadgetShot(bot, { id: 'homing', projectile: 'homing', speed: 30 }, eye, dir, muz), true);
  assert.equal(bot.lock.locked, false);
  assert.equal(calls.spawned[0][5], 1);
  assert.equal(botGadgetShot(bot, { id: 'disc', projectile: 'disc', speed: 35 }, eye, dir, muz), true);
  assert.equal(calls.spawned[1][5], null);
  assert.equal(calls.fxShots.length, 2);
});

test('updateBotGadgets detonates armed charges only when enemy is close and bot itself is safe', () => {
  const { bot, game, calls } = makeBot();
  const chargeDef = { radius: 4 };

  // Armed charge near enemy (0,0,-12) and far from bot (0,0,0) -> detonates
  game.gadgets.stickies.list = [
    { owner: bot.id, age: STICKY.arm + 0.5, pos: { x: 0, y: 1, z: -12 }, def: chargeDef },
  ];
  updateBotGadgets(bot, 0.05);
  assert.deepEqual(calls.detonated, [bot.id]);

  // If another owned armed charge is too close to the bot, detonation is aborted for self-safety
  calls.detonated.length = 0;
  game.gadgets.stickies.list.push({
    owner: bot.id, age: STICKY.arm + 0.5, pos: { x: 0, y: 1, z: -1 }, def: chargeDef,
  });
  updateBotGadgets(bot, 0.05);
  assert.deepEqual(calls.detonated, []);
});

test('remoteArc draws puppet lightning on fx bit 8 and decays arcT otherwise', () => {
  const { bot, calls } = makeBot();
  const arcDef = { id: 'tesla', interval: 0.1, dmg: 15, arc: { range: 20, cone: 25 } };

  remoteArc(bot, 0.05, 8, arcDef);
  assert.equal(calls.arcs.length, 1);
  assert.equal(bot.arcT, 0.25);

  // Throttled by arcAcc
  remoteArc(bot, 0.02, 8, arcDef);
  assert.equal(calls.arcs.length, 1);

  // Without bit 8, arcT decays
  remoteArc(bot, 0.1, 0, arcDef);
  assert.ok(bot.arcT < 0.25);
});
