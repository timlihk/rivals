import assert from 'node:assert/strict';
import test from 'node:test';
import { HANDLING as H } from '../src/config_handling.js';
import { landingSettle, raiseRemaining, shotSpread, turnRemainder } from '../src/handling.js';
import { Player } from '../src/player.js';
import { WeaponState } from '../src/weapon_state.js';

test('a sight settles after landing even with a fully rested first shot', () => {
  const st = new WeaponState('m4a1');
  const f = { ads: 1, speed: 0, stance: 'stand', grounded: true, sinceLastShot: Infinity };
  assert.equal(shotSpread(st, f, false, 0, 1), 0);
  assert.equal(landingSettle(0.8), 0, 'a single stair has no penalty');
  assert.equal(shotSpread(st, f, false, landingSettle(9), 1), H.landSpread);
  assert.ok(landingSettle(6) < landingSettle(8));
  assert.ok(shotSpread(st, { ...f, grounded: false }, false, 0, 1) > 0);
});

test('time to raise and retained turn input agree at 30, 60 and 120 Hz', () => {
  const results = [];
  for (const hz of [30, 60, 120]) {
    const dt = 1 / hz, raise = H.raise.m82;
    let remaining = raiseRemaining(0, 'm82', true, dt), debt = 0, angle = 0, frames = 0;
    while (remaining > 1e-8) { remaining = raiseRemaining(remaining, 'm82', false, dt); frames++; }
    assert.ok(frames * dt >= raise && frames * dt < raise + dt);
    for (let i = 0; i < hz; i++) {
      const delta = i < hz / 2 ? dt : 0;
      const next = turnRemainder(debt, delta, raise, dt);
      angle += delta + debt - next;
      debt = next;
      if (i === hz / 2 - 1) results.push(angle);
    }
    assert.ok(Math.abs(angle - 0.5) < 0.000001);
    assert.ok(turnRemainder(0, 0.01, H.raise.mp7, dt) < turnRemainder(0, 0.01, raise, dt));
  }
  assert.ok(Math.max(...results) - Math.min(...results) < 1e-8);
});

test('incoming hits kick the sight from the hit side and saturate at the configured damage', () => {
  function flinch(x, amount, soft = false) {
    const p = Object.assign(Object.create(Player.prototype), {
      alive: true, hp: 200, yaw: 0, shake: 0, kickPitch: 0, kickYaw: 0, body: { x: 0, z: 0 },
      game: { state: 'live', time: 1, onPlayerHurt() {} },
    });
    p.damage(amount, x, 0, true, soft);
    assert.equal(p.hp, 200 - amount);
    return [p.kickPitch, p.kickYaw];
  }
  const [up, side] = flinch(2, 40);
  assert.ok(up > 0 && side > 0);
  assert.deepEqual(flinch(-2, 40), [up, -side]);
  assert.deepEqual(flinch(1, 100), [up, side]);
  assert.equal(flinch(0, 40)[1], 0);
  assert.ok(flinch(1, 40, true)[0] < up);
});
