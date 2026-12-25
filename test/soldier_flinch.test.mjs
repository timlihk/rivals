// The flinch of a hit (src/soldier_react.js) and the shouldered hold's settings.
import test from 'node:test';
import assert from 'node:assert/strict';
import { HitReact } from '../src/soldier_react.js';
import { HANDLING, HIT_REACT, SOLDIER } from '../src/soldier_config.js';

const run = (h, n) => { let peak = 0; for (let i = 0; i < n; i++) { h.step(1 / 60); peak = Math.max(peak, h.f.x); } return peak; };

test('any hit makes him flinch: hips drop, whatever the part and direction, and it dies away', () => {
  for (const [part, dx, dz] of [['torso', 0, 1], ['torso', 0, -1], ['armL', 1, 0], ['head', 0, 1], ['legR', -1, 0]]) {
    const h = new HitReact(), I = { drop: 0, shiftX: 0, shiftZ: 0 };
    h.kick(part, dx, dz, 0, HIT_REACT.refDamage, false);
    const peak = run(h, 12);
    assert.ok(peak > 0.08 && peak <= HIT_REACT.maxSlow, part + ' flinch ' + peak);
    h.legs(I);
    assert.ok(I.drop > 0, part + ' hips');
    assert.ok(Math.abs(h.gunPitch()) < 0.7);
    run(h, 240);
    assert.equal(h.active, false, part + ' still reacting after 4 s');
    assert.equal(h.f.x, 0);
  }
});

test('a stronger hit flinches more, within the limit', () => {
  const peak = (dmg) => { const h = new HitReact(); h.kick('torso', 0, 1, 0, dmg, false); return run(h, 30); };
  assert.ok(peak(60) > peak(15));
  assert.ok(peak(500) <= HIT_REACT.maxSlow + 1e-9);
});

test('the shouldered hold: support hand back from the grip point, recoil through the shoulder', () => {
  assert.ok(SOLDIER.supportBack > 0 && SOLDIER.supportBack <= 0.1);
  assert.ok(SOLDIER.hunch > 0 && SOLDIER.hunch < 0.25);
  assert.ok(HANDLING.recoil.shoulder > 0 && HANDLING.recoil.twist > 0 && HANDLING.recoil.twist < 0.12);
});
