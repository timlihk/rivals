// bot_team.js reloadingMate: a bot sees the local player reloading through the player's arsenal (the bug was a
// read of g.arsenal.cur, which does not exist, so the player's reload was never seen and never covered).
import test from 'node:test';
import assert from 'node:assert/strict';
import { reloadingMate } from '../src/bot_team.js';
import { Roster } from '../src/combatants.js';

const body = (x, z) => ({ x, y: 0, z, vx: 0, vz: 0 });
function setup(reloading, px = 3) {
  const R = new Roster(); R.me = 1;
  const player = { id: 1, alive: true, body: body(px, 0), hp: 100 };
  const bot = { id: 100, team: 0, alive: true, body: body(0, 0), hp: 100 };
  R.add({ id: 1, team: 0, kind: 'local', owner: 1, ent: player });
  R.add({ id: 100, team: 0, kind: 'bot', owner: 1, ent: bot });
  const game = { roster: R, player, arsenal: { current: 'ar', states: { ar: { reloading } } } };
  bot.game = game;
  return bot;
}

test('a bot near the local player sees him reloading', () => {
  const m = reloadingMate(setup(true));
  assert.ok(m, 'the reloading player is found');
  assert.equal(m.id, 1);
});

test('not reloading, or too far away: nobody to cover', () => {
  assert.equal(reloadingMate(setup(false)), null);
  assert.equal(reloadingMate(setup(true, 500)), null);
});
