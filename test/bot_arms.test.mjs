// Bot weapon choice when a gun has run dry (src/bot_arms.js wantedWeapon, src/bot_post.js isMarksman).
import test from 'node:test';
import assert from 'node:assert/strict';

test('a gun with no rounds left gives way to the kit\'s next gun, and its marksman stops holding an angle', async () => {
  const { isMarksman } = await import('../src/bot_post.js');
  const { wantedWeapon: want } = await import('../src/bot_arms.js');
  const W = (ammo, reserve) => ({ ammo, reserve });
  const bot = { diff: { simple: false }, current: 'm82', kit: { close: 'shotgun', mid: 'ar', long: 'm82' }, style: { name: 'marksman' }, game: { tdm: {} },
    senses: { visible: true }, weapons: { m82: W(0, 0), ar: W(30, 120), shotgun: W(6, 30), revolver: W(6, 30), knife: W(0, 0) } };
  assert.equal(isMarksman(bot), false, 'no longer a marksman');
  assert.equal(want(bot, 100), 'ar', 'the rifle at 100 m, not the revolver');
  bot.weapons.m82 = W(0, 5);
  assert.equal(isMarksman(bot), true, 'rounds in reserve: still one');
  bot.weapons.m82 = W(0, 0); bot.weapons.ar = W(0, 0);
  assert.equal(want(bot, 100), 'revolver');
});
