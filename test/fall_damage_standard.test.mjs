import assert from 'node:assert/strict';
import test from 'node:test';
import { COMBAT as C } from '../src/config_combat.js';
import { PLAYER } from '../src/config.js';
import { REAL_MOVE, MOVE } from '../src/config_move.js';
import { matchRules } from '../src/rules.js';
import { landingLoss } from '../src/landing.js';
import { fallDamage } from '../src/combat_response.js';
import { loadMaps } from './helpers/map_harness.mjs';
import { Player } from '../src/player.js';

const settings = { fov: 80, sens: 1 };
const dt = 1 / 60;

// Fall damage only begins above COMBAT.safeLanding (m/s). Ordinary Standard movement must never reach it:
// the highest jump lands no faster than its jump velocity, the tallest step a body walks down is
// PLAYER.stepHeight, and a vault lands at MOVE.exitSpeed.
test('the fall-damage threshold sits above every ordinary jump, step-down and vault', () => {
  const highestJump = Math.max(PLAYER.jumpVel, REAL_MOVE.jumpVel);
  const stepDrop = Math.sqrt(2 * REAL_MOVE.gravity * PLAYER.stepHeight);
  assert.ok(C.safeLanding > highestJump, `${C.safeLanding} m/s must exceed the jump velocity ${highestJump} m/s`);
  assert.ok(C.safeLanding > stepDrop, `${C.safeLanding} m/s must exceed the step-down fall speed ${stepDrop} m/s`);
  assert.ok(C.safeLanding > MOVE.exitSpeed, `${C.safeLanding} m/s must exceed the vault exit speed ${MOVE.exitSpeed} m/s`);
});

// A Standard landing is the original curve, read straight off fallDamage with no footing share.
test('Standard landingLoss is exactly the original fall curve', () => {
  const body = { x: 0, y: 0, z: 0, landSpeed: 20 };
  const game = { matchRules: matchRules('standard') };
  assert.equal(landingLoss(game, body), fallDamage(20));
  assert.equal(landingLoss(game, { ...body, landSpeed: 13 }), 0);
  assert.equal(landingLoss(game, { ...body, landSpeed: 27 }), 100);
});

// Spawn points are authored on their surface (the y is the feet height), so a fresh life or a respawn never
// begins a damaging fall. The school map has the most elevated spawns (court terrace y=4, teaching y=8): a
// player reset on every one of them settles with landSpeed far below the safe threshold and takes no damage.
const { build } = await loadMaps();
const { physics, map } = build('school');

test('a Standard spawn / respawn on every elevated school point never hurts', () => {
  const spawns = [...(map.spawnsA || []), ...(map.spawnsB || []),
    ...(map.teamSpawns?.A || []), ...(map.teamSpawns?.B || [])];
  assert.ok(spawns.length >= 8);
  for (const p of spawns) {
    const game = { physics, matchRules: matchRules('standard'), state: 'live', time: 0, noise() {},
      onPlayerHurt() {}, audio: { step() {}, land() {} } };
    const player = new Player(game);
    player.reset(p[0], p[1], p[2], 0);
    const input = { keys: new Set(), down: () => false, hit: () => false, mdx: 0, mdy: 0 };
    for (let f = 0; f < 120 && !player.body.onGround; f++) { game.time += dt; player.update(dt, input, settings); }
    assert.ok(player.body.onGround, `spawn ${JSON.stringify(p)} settles on the ground`);
    assert.ok(player.body.landSpeed < C.safeLanding, `spawn ${JSON.stringify(p)} lands at ${player.body.landSpeed} < ${C.safeLanding} m/s`);
    assert.equal(player.hp, PLAYER.hp, `spawn ${JSON.stringify(p)} takes no fall damage`);
  }
});
