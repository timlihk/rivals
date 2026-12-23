import test from 'node:test';
import assert from 'node:assert/strict';
import { WEAPONS } from '../src/config.js';
import { WEAPON_OPTICS, WeaponOptics, zoomDirection } from '../src/aim_controls.js';
import { firstShotSpread, getSight } from '../src/aim_optics.js';
import { weaponDropTable } from '../src/aim_drop.js';

test('every playable weapon has an optic and all magnified sights use the tube', () => {
  assert.deepEqual(Object.keys(WEAPON_OPTICS).sort(), Object.keys(WEAPONS).sort());
  for (const [optic, weapons] of Object.entries({
    iron: ['shotgun', 'revolver', 'knife', 'flamer', 'sticky'],
    reddot: ['minigun', 'gl', 'tesla', 'disc', 'homing'],
    holo: ['ar', 'plasma', 'freeze'],
    acog: ['bazooka', 'crossbow'],
    dmr: ['railgun'],
    prism3: ['qbz191'],
    sniper: ['sniper', 'm82'],
  })) {
    for (const weapon of weapons) assert.equal(WEAPON_OPTICS[weapon], optic, weapon);
  }
  for (const id of Object.values(WEAPON_OPTICS)) {
    const sight = getSight(id);
    assert.equal(sight.overlay, sight.mags[0] >= 3);
  }
});

test('zoom commands share direction, stop at endpoints, ease and remember the equipped weapon', () => {
  for (const [key, wheel, want] of [
    ['zoomIn', 0, 1], ['zoomOut', 0, -1], ['Equal', 0, 1], ['Minus', 0, -1],
    ['BracketLeft', 0, -1], ['BracketRight', 0, 1], ['', -1, 1], ['', 1, -1], ['', 0, 0],
  ]) {
    assert.equal(zoomDirection({ hit: k => k === key, wheel }), want);
  }
  const o = new WeaponOptics();
  o.equip('sniper'); o.adjust(1); o.adjust(1); o.adjust(1);
  assert.equal(o.target, 12);
  assert.ok(o.update(1 / 60) > 4 && o.mag < 12);
  o.equip('ar'); o.adjust(-1); assert.equal(o.target, 1.5);
  o.equip('sniper'); assert.equal(o.target, 12);
});

test('only a still, grounded and settled fully aimed shot has zero dispersion', () => {
  const ready = { ads: 1, grounded: true };
  assert.equal(firstShotSpread(ready), 0);
  for (const change of [{ ads: 0.99 }, { grounded: false }, { speed: 1 }, { sinceLastShot: 0 }])
    assert.ok(firstShotSpread({ ...ready, ...change }) > 0);
});

test('drop marks use the active game weapons, including the flat rail beam', () => {
  const sniper = weaponDropTable(WEAPONS.sniper);
  assert.ok(sniper[0].dropM > 0.06 && sniper[0].dropM < 0.07);
  assert.ok(weaponDropTable(WEAPONS.crossbow)[0].dropM > 0);
  assert.deepEqual(weaponDropTable(WEAPONS.railgun), []);
});
