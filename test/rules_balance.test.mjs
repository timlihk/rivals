// Unit tests for the Realistic preset balance adjustments in src/config_rules.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import '../test/helpers/bot_sim.mjs';
const { WEAPONS } = await import('../src/config.js');
const { htk, hitDamage } = await import('../tools/rules-tables.mjs');

test('Realistic shotguns retain buckshot lethality slightly past 10 m without breaking short-range identity', () => {
  // 9 pellets landing at 15 m still one-shot body for Breacher 12 and two-shot for Benelli M4, falling off sharply by 50 m.
  assert.equal(htk(hitDamage(WEAPONS.shotgun, 'body', 15, true) * WEAPONS.shotgun.pellets), 1);
  assert.ok(htk(hitDamage(WEAPONS.shotgun, 'body', 50, true) * WEAPONS.shotgun.pellets) >= 2);
  assert.equal(htk(hitDamage(WEAPONS.benelli, 'body', 10, true) * WEAPONS.benelli.pellets), 1);
  assert.ok(htk(hitDamage(WEAPONS.benelli, 'body', 50, true) * WEAPONS.benelli.pellets) >= 2);
});

test('Realistic minigun requires 4 body hits instead of 2 while keeping 1-shot head out to 300 m', () => {
  assert.equal(htk(hitDamage(WEAPONS.minigun, 'body', 10, true)), 4);
  assert.equal(htk(hitDamage(WEAPONS.minigun, 'body', 50, true)), 4);
  for (const r of [10, 50, 150, 300]) {
    assert.equal(htk(hitDamage(WEAPONS.minigun, 'head', r, true)), 1, `head at ${r} m`);
  }
});

test('Realistic Barrett M82 keeps 1-shot body/head kills but needs 2 limb hits like LONGBOW .338', () => {
  for (const r of [10, 50, 150]) {
    assert.equal(htk(hitDamage(WEAPONS.m82, 'body', r, true)), 1, `body at ${r} m`);
    assert.equal(htk(hitDamage(WEAPONS.m82, 'head', r, true)), 1, `head at ${r} m`);
    assert.equal(htk(hitDamage(WEAPONS.m82, 'limb', r, true)), 2, `limb at ${r} m`);
  }
});
