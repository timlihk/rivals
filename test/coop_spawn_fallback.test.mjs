// Where an enemy arrives when no candidate point passes (the team stands near all of them): the map spawn point
// furthest from the nearest player, not the red team's first point wherever the players are (Bridge, 2026-12-26).
import test from 'node:test';
import assert from 'node:assert/strict';
import { enemySpot } from '../src/coop_host.js';
import { COOP } from '../src/config_coop.js';

test('the last resort is the spawn point furthest from the players', () => {
  const c = COOP.spawn.clear;
  const game = {
    nav: null, physics: { los: () => true }, roster: { list: [] },
    map: { teamSpawns: { A: [[0, 0, c - 6]], B: [[0, 0, 4], [0, 0, c - 2]], flexA: [], flexB: [] } },
  };
  const blues = [{ id: 1, human: true, here: true, alive: true, x: 0, y: 0, z: 0 }];
  const p = enemySpot(game, blues, () => 0.5);
  assert.deepEqual(p.slice(0, 3), [0, 0, c - 2], 'not the point 4 m from the player');
});
