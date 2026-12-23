// Bughunt2: firing a special (drone deploy, drone gun, grapple, shrink beam) ends the player's spawn protection,
// as firing any other weapon does and as a bot's special already did (src/bot_specials.js equipDevice). Before,
// a player could deploy the drone and shoot its gun from a body that could not be hurt (tools/bughunt2-specials.mjs:
// 6.3 s of protection left while flying).
import test from 'node:test';
import assert from 'node:assert/strict';
import './helpers/bot_sim.mjs';

const { Arsenal } = await import('../src/weapons.js');
const { WEAPONS } = await import('../src/config.js');

function arsenalWith(current) {
  return Object.assign(Object.create(Arsenal.prototype), {
    game: { specials: { claims: (id) => ['drone', 'grapple', 'shrink'].includes(id) }, input: { btnPressed: [false, false, false] } },
    states: { [current]: { def: WEAPONS[current], reloading: false, cooldown: 0, readyRound: true } },
    current, readyIn: 0, switchDir: 0, throwT: 0, tl: { name: null }, heldFrag: null,
  });
}

for (const id of ['drone', 'grapple', 'shrink']) {
  test(`${id}: pulling the trigger ends spawn protection`, () => {
    const player = { protectedUntil: 99, vaulter: null };
    const fired = arsenalWith(id).tryFire(player);
    assert.equal(fired, true);
    assert.equal(player.protectedUntil, 0);
  });
}

test('a special that cannot fire yet (weapon still coming up) keeps spawn protection', () => {
  const a = arsenalWith('drone'), player = { protectedUntil: 99, vaulter: null };
  a.readyIn = 0.2;
  assert.equal(a.tryFire(player), false);
  assert.equal(player.protectedUntil, 99);
});
