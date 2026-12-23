import assert from 'node:assert/strict';
import test from 'node:test';
import { loadMaps } from './helpers/map_harness.mjs';
import { Player } from '../src/player.js';
import { PLAYER } from '../src/config.js';
import { station } from '../src/stair_motion.js';
import { blastResponse, hitResponse } from '../src/combat_response.js';

const { build } = await loadMaps();
const { physics } = build('school');
const settings = { fov: 80, sens: 1 };
const dt = 1 / 60;

test('School exposes all twelve authored flights to player physics', () => {
  assert.equal(physics.flights.length, 12);
});

for (const [index, flight] of physics.flights.entries()) {
  for (const sprint of [false, true]) {
    test(`School flight ${index + 1}: ${sprint ? 'sprint' : 'walk'} down to the lower landing`, () => {
      for (const disturbed of [false, true]) {
        const game = { physics, time: 0, state: 'live', noise() {}, onPlayerHurt: assert.fail,
          audio: { step() {}, land: assert.fail } };
        const player = new Player(game);
        const keys = new Set();
        const input = { keys, down: key => keys.has(key), hit: () => false, mdx: 0, mdy: 0 };
        const top = flight.length + 0.85;
        // The lower two terrace levels have a newel across the middle of each opening.
        // Use the clear lane between that post and the side rail.
        const offset = flight.y < 8 ? (flight.halfWidth / 2 + 0.5) * Math.sign(flight.x || 1) : 0;
        player.reset(flight.x + top * flight.dx + offset, flight.y + flight.length * flight.grade,
          flight.z + top * flight.dz, Math.atan2(flight.dx, flight.dz));
        const b = player.body;
        player.update(dt, input, settings);
        assert.ok(b.onGround);
        keys.add('KeyW');
        if (sprint) keys.add('ShiftLeft');

        let crossed = false, onTread = false, applied = false;
        for (let frame = 0; frame < 360; frame++) {
          const s = station(flight, b.x, b.z);
          if (disturbed && !applied && s <= flight.length / 2) {
            // A hit slows the walk. A horizontal shove consumes the same collision step.
            hitResponse(player, 40, 'limb', true, false);
            blastResponse(player, { x: b.x + flight.dx, z: b.z + flight.dz }, 1, false);
            assert.ok(player.hurtSlow > 0 && player.concussion > 0);
            applied = true;
          }
          game.time += dt;
          player.update(dt, input, settings);
          onTread ||= b.support?.stair === flight;
          assert.ok(b.onGround);
          assert.equal(player.sprinting, sprint);
          assert.equal(b.landSpeed, 0);
          assert.equal(player.landSettle, 0);
          assert.equal(player.landSlow, 0);
          assert.equal(player.hp, PLAYER.hp);
          if (station(flight, b.x, b.z) <= -0.65) { crossed = true; break; }
        }
        assert.ok(crossed && onTread, 'traversed the actual flight and cleared its last tread');
        assert.equal(applied, disturbed);
        assert.ok(Math.abs(b.y - flight.y) < 0.01);
      }
    });
  }
}

import { matchRules } from '../src/rules.js';

for (const rp of ['standard','realistic']) test(rp + ' School stair fall staggers, with the preset injury', () => {
  const f = physics.flights[0];
  const game = { physics, matchRules:matchRules(rp), state: 'live', time: 0, noise() {}, onPlayerHurt() {}, audio: { step() {}, land() {} } };
  const player = new Player(game);
  player.reset(f.x, f.y + 10, f.z + f.dz * f.length / 2, 0);
  const input = { keys: new Set(), down: () => false, hit: () => false, mdx: 0, mdy: 0 };
  for (let frame = 0; frame < 180 && !player.body.onGround; frame++) {
    game.time += dt;
    player.update(dt, input, settings);
  }
  assert.ok(player.body.onGround && player.body.landSpeed > 0);
  assert.equal(game.lastHurtInfo?.weapon, 'fall');
  assert.ok(player.hp > 0 && player.hp < PLAYER.hp);
  assert.ok(player.landSlow > 0 && player.landSettle > 0);
  player.update(dt, input, settings);
  assert.equal(player.body.support?.stair, f);
});
