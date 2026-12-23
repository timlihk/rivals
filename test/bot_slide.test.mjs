import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import { DIFFICULTY } from '../src/config.js';
import { SLIDE, REAL_SLIDE } from '../src/config_move.js';
import { wantSlide } from '../src/bot_slide.js';
import { useLegacyStandardProfile, useDefaultStandardProfile } from './helpers/standard_profile.mjs';

// a bot sprinting toward a cover spot 6.5 m ahead (+x), hit a moment ago
function fakeBot(diff, o = {}) {
  return {
    diff, crouching: false, forceSlide: false, slideCheckT: 0,
    body: { x: 0, y: 0, z: 0, vx: 6.5, vz: 0, onGround: true },
    brain: { goal: 'cover', coverNode: { x: 6.5, z: 0 } },
    senses: { hurtT: 9.5, suppression: 0 },
    game: { time: 10 },
    ...o,
  };
}
const withDice = (v, fn) => { const r = Math.random; Math.random = () => v; try { return fn(); } finally { Math.random = r; } };

// The cover spot 6.5 m ahead is in the legacy slide's 5-8.5 m window (SLIDE.ai), what Standard played until
// 2026-12-13; the natural profile's shorter slide uses REAL_SLIDE.ai (2.8-5.5 m), checked below.
describe('bot slide under the legacy movement profile', () => {
  useLegacyStandardProfile();

  test('legacy movement profile: VETERAN / ELITE may slide into cover under fire; ROOKIE never', () => {
    withDice(0, () => {
      assert.equal(wantSlide(fakeBot(DIFFICULTY.normal), 0.016), true);
      assert.equal(wantSlide(fakeBot(DIFFICULTY.hard), 0.016), true);
      assert.equal(wantSlide(fakeBot(DIFFICULTY.easy), 0.016), false);
    });
    withDice(0.99, () => assert.equal(wantSlide(fakeBot(DIFFICULTY.hard), 0.016), false));
  });

  test('legacy movement profile: AI slide needs cover goal, fire, speed, range and heading; checks are rate limited', () => {
    withDice(0, () => {
      const D = DIFFICULTY.hard;
      assert.equal(wantSlide(fakeBot(D, { brain: { goal: 'hunt', coverNode: { x: 6.5, z: 0 } } }), 0.016), false);
      assert.equal(wantSlide(fakeBot(D, { senses: { hurtT: 0, suppression: 0 } }), 0.016), false);
      assert.equal(wantSlide(fakeBot(D, { senses: { hurtT: 0, suppression: SLIDE.ai.suppressed } }), 0.016), true);
      assert.equal(wantSlide(fakeBot(D, { body: { x: 0, y: 0, z: 0, vx: 4, vz: 0, onGround: true } }), 0.016), false);
      assert.equal(wantSlide(fakeBot(D, { brain: { goal: 'cover', coverNode: { x: 2, z: 0 } } }), 0.016), false);
      assert.equal(wantSlide(fakeBot(D, { brain: { goal: 'cover', coverNode: { x: 0, z: 6.5 } } }), 0.016), false);
      const b = fakeBot(D, { senses: { hurtT: 0, suppression: 0 } });
      wantSlide(b, 0.016);
      b.senses.hurtT = 9.5;
      assert.equal(wantSlide(b, 0.016), false, 'within the check interval');
      assert.equal(wantSlide(b, SLIDE.ai.check), true);
    });
  });
});

describe('bot slide under the default (natural) movement profile in the Standard preset', () => {
  useDefaultStandardProfile();

  test('Standard bots aim their slide at the natural slide\'s 2.8-5.5 m cover window', () => {
    const cover = (x) => ({ brain: { goal: 'cover', coverNode: { x, z: 0 } } });
    withDice(0, () => {
      const D = DIFFICULTY.hard;
      assert.ok(REAL_SLIDE.ai.minDist < 4.5 && 4.5 < REAL_SLIDE.ai.maxDist && REAL_SLIDE.ai.maxDist < 6.5);
      assert.equal(wantSlide(fakeBot(D, cover(4.5)), 0.016), true, '4.5 m: inside the natural window');
      assert.equal(wantSlide(fakeBot(D, cover(6.5)), 0.016), false, '6.5 m: beyond the natural slide');
      assert.equal(wantSlide(fakeBot(D, cover(2)), 0.016), false, '2 m: too close');
      assert.equal(wantSlide(fakeBot(DIFFICULTY.easy, cover(4.5)), 0.016), false, 'ROOKIE never slides');
    });
  });
});

test('test hook forceSlide fires once', () => {
  const b = fakeBot(DIFFICULTY.easy, { brain: { goal: 'patrol', coverNode: null } });
  b.forceSlide = true;
  assert.equal(wantSlide(b, 0.016), true);
  assert.equal(b.forceSlide, false);
  assert.equal(wantSlide(b, 0.016), false);
});
