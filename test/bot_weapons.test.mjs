import test from 'node:test';
import assert from 'node:assert/strict';
import { wantedWeapon } from '../src/bot_arms.js';
import { AI, BOT_KITS, PRIMARIES } from '../src/config.js';

const full = { ammo: 10, reserve: 10 };
function bot({ simple = false, kit, cur = 'ar', forceGun = null, ammo = {} } = {}) {
  const weapons = {};
  for (const id of [...PRIMARIES, 'revolver', 'knife']) weapons[id] = { ...full, ...(ammo[id] || {}) };
  return { weapons, current: cur, kit: kit || { close: 'shotgun', mid: 'ar', long: 'sniper' }, forceGun, diff: { simple }, senses: { visible: true } };
}

test('every weapon in the AI kits is a primary the player can pick too', () => {
  for (const slot of Object.values(BOT_KITS)) for (const id of slot) assert.ok(PRIMARIES.includes(id), id);
});

test('ROOKIE always uses the carbine, whatever the range', () => {
  for (const d of [3, 8, 20, 45]) assert.equal(wantedWeapon(bot({ simple: true, kit: { close: 'flamer', mid: 'gl', long: 'crossbow' } }), d), 'ar');
});

test('the flamethrower only comes out inside its reach', () => {
  const k = { close: 'flamer', mid: 'minigun', long: 'sniper' };
  assert.equal(wantedWeapon(bot({ kit: k }), AI.flameRange - 1), 'flamer');
  assert.equal(wantedWeapon(bot({ kit: k }), AI.flameRange + 2), 'minigun');
  assert.ok(AI.flameRange < 12, 'switch range is inside the 12 m stream');
});

test('the grenade launcher is never picked too close to use safely', () => {
  const k = { close: 'shotgun', mid: 'gl', long: 'crossbow' };
  for (let d = 2.5; d < AI.glMin; d += 0.5) {
    for (const cur of ['ar', 'gl', 'shotgun']) assert.notEqual(wantedWeapon(bot({ kit: k, cur }), d), 'gl', `at ${d} m holding ${cur}`);
  }
  assert.equal(wantedWeapon(bot({ kit: k }), 5), 'shotgun');
  assert.equal(wantedWeapon(bot({ kit: k }), 18), 'gl');
  assert.equal(wantedWeapon(bot({ kit: k }), 40), 'crossbow');
});

test('an empty special primary falls back to the revolver mid-fight', () => {
  const k = { close: 'shotgun', mid: 'minigun', long: 'sniper' };
  assert.equal(wantedWeapon(bot({ kit: k, ammo: { minigun: { ammo: 0 } } }), 18), 'revolver');
  assert.equal(wantedWeapon(bot({ kit: k, ammo: { minigun: { ammo: 0, reserve: 0 } } }), 18), 'revolver');
});

test('support kits change range and follow up a visibly chilled target', () => {
  const b = bot({ kit: { close: 'mp7', mid: 'freeze', long: 'sniper' } });
  b.foeId = 2;
  b.game = { gadgets: { chill: new Map([[2, { level: 1 }]]) } };
  assert.equal(wantedWeapon(b, 20), 'sniper');
  assert.equal(wantedWeapon(b, 12), 'revolver');
  b.senses.visible = false;
  assert.equal(wantedWeapon(b, 12), 'freeze');
  b.current = 'sniper';
  assert.equal(wantedWeapon(b, 16), 'sniper');
});
