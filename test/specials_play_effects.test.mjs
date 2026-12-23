// Pure logic of the specials runtime, one effect per block: the tone tables, the dive falloff, the beam
// direction, the room to grow back and the wire shapes. The runtime itself is covered by the wiring tests
// (specials_polish, net_drone_hit, specials_wire); these pin the decisions those tests only reach through.
import assert from 'node:assert/strict';
import test from 'node:test';

import { DRONE } from '../src/config_specials.js';
import { escapeSpot, ropeTone } from '../src/specials_play_grapple.js';
import { clampLookPitch, diveDamage, droneTone, humGain } from '../src/specials_play_drone.js';
import { beamDirection, roomToGrow, shrinkTone } from '../src/specials_play_shrink.js';
import { hitMessage, roundTip, shrinkNetActive } from '../src/specials_play_net.js';

// ---- grapple ----------------------------------------------------------------
test('every rope event has its own tone and an unknown event is silent', () => {
  assert.deepEqual(ropeTone('fire'), { f0: 220, f1: 140, dur: 0.06, gain: 0.07, type: 'square' });
  assert.deepEqual(ropeTone('fly'), ropeTone('fire'));
  assert.deepEqual(ropeTone('attach'), { f0: 140, f1: 70, dur: 0.08, gain: 0.1, type: 'triangle' });
  assert.deepEqual(ropeTone('stick'), ropeTone('attach'));
  assert.deepEqual(ropeTone('reel'), { f0: 180, f1: 320, dur: 0.12, gain: 0.06, type: 'sawtooth' });
  assert.deepEqual(ropeTone('release'), { f0: 360, f1: 180, dur: 0.08, gain: 0.06, type: 'sine' });
  assert.deepEqual(ropeTone('pull'), { f0: 240, f1: 120, dur: 0.1, gain: 0.08, type: 'triangle' });
  assert.equal(ropeTone('tick'), null);
  assert.equal(ropeTone(undefined), null);
});

test('a yanked bot runs 2 m sideways from the pull, and stays put when there is no pull', () => {
  const body = { x: 10, z: 20 };
  assert.deepEqual(escapeSpot(body, { x: 1, z: 0 }), { x: 10, z: 22 });
  // perpendicular to the move, and exactly 2 m away
  const move = { x: 3, z: 4 }, spot = escapeSpot(body, move);
  assert.ok(Math.abs(move.x * (spot.x - body.x) + move.z * (spot.z - body.z)) < 1e-9);
  assert.ok(Math.abs(Math.hypot(spot.x - body.x, spot.z - body.z) - 2) < 1e-9);
  // a zero move must not divide by zero
  assert.deepEqual(escapeSpot(body, { x: 0, z: 0 }), { x: 10, z: 20 });
});

// ---- drone ------------------------------------------------------------------
test('the pilot look stops at the gimbal limit on both sides', () => {
  assert.equal(clampLookPitch(0.3), 0.3);
  assert.equal(clampLookPitch(DRONE.lookPitch), DRONE.lookPitch);
  assert.equal(clampLookPitch(DRONE.lookPitch + 0.4), DRONE.lookPitch);
  assert.equal(clampLookPitch(-DRONE.lookPitch - 0.4), -DRONE.lookPitch);
});

test('the dive does full damage at the centre, half at half the radius and nothing outside it', () => {
  assert.equal(diveDamage(0), DRONE.diveDmg);
  assert.equal(diveDamage(DRONE.diveRadius / 2), DRONE.diveDmg / 2);
  assert.equal(diveDamage(DRONE.diveRadius), 0);
  assert.equal(diveDamage(DRONE.diveRadius + 0.75), 0);
  assert.ok(diveDamage(1) > diveDamage(2) && diveDamage(2) > 0);
});

test('the drone events have their own tones and an unknown event is silent', () => {
  assert.deepEqual(droneTone('attack'), { f0: 520, f1: 180, dur: 0.28, gain: 0.16, type: 'sine' });
  assert.deepEqual(droneTone('deploy'), { f0: 160, f1: 480, dur: 0.18, gain: 0.1, type: 'sawtooth' });
  assert.deepEqual(droneTone('recall'), { f0: 480, f1: 160, dur: 0.16, gain: 0.08, type: 'sine' });
  assert.deepEqual(droneTone('battery'), droneTone('recall'));
  assert.deepEqual(droneTone('destroyed'), { f0: 300, f1: 90, dur: 0.22, gain: 0.1, type: 'triangle' });
  assert.deepEqual(droneTone('marked'), { f0: 880, f1: 1320, dur: 0.08, gain: 0.06, type: 'sine' });
  assert.equal(droneTone('tick'), null);
});

test('the rotor is loudest overhead, quieter with distance and silent at its own audible range', () => {
  assert.equal(humGain(0), .55);
  assert.equal(humGain(DRONE.humRange / 2), .55 * .25);
  assert.equal(humGain(DRONE.humRange), 0);
  assert.equal(humGain(DRONE.humRange + 10), 0);
  assert.ok(humGain(5) > humGain(30) && humGain(30) > 0);
  // no longer tied to the flight range: a drone just past maxRange is still heard
  assert.ok(DRONE.humRange > DRONE.maxRange && humGain(DRONE.maxRange + 1) > 0);
});

// ---- shrink -----------------------------------------------------------------
test('the beam follows the aim, stays a unit vector and turns by the wobble', () => {
  const ahead = beamDirection({ x: 0, y: 0, z: -1 }, 0);
  assert.ok(Math.abs(ahead.dx) < 1e-12 && Math.abs(ahead.dy) < 1e-12 && Math.abs(ahead.dz + 1) < 1e-12);
  const up = beamDirection({ x: 0, y: 0.5, z: -1 }, 0);
  assert.ok(Math.abs(up.dy - 0.5) < 1e-12);
  assert.ok(Math.abs(Math.hypot(up.dx, up.dy, up.dz) - 1) < 1e-12);
  // an aim past straight up is clamped instead of producing a NaN direction
  const clamped = beamDirection({ x: 0, y: 2, z: -1 }, 0);
  assert.ok(Math.abs(clamped.dy - 1) < 1e-12);
  // a bot's wobble is read in radians and scaled to degrees: sin(pi / 2) turns the beam by one degree, left
  const wobbled = beamDirection({ x: 0, y: 0, z: -1 }, Math.PI / 2);
  assert.ok(Math.abs(wobbled.dx + Math.sin(Math.PI / 180)) < 1e-12);
  assert.ok(Math.abs(wobbled.dz + Math.cos(Math.PI / 180)) < 1e-12);
});

test('growing back needs room: free where it stands, else the nearest side spot, else nowhere', () => {
  const body = { x: 5, y: 1, z: 5 }, R = 0.4, H = 1.8;
  const only = (test) => ({ boxFree: (x, y, z) => test(x, y, z) });
  assert.deepEqual(roomToGrow(only(() => true), body, R, H), { ok: true });
  assert.deepEqual(roomToGrow(only((x) => x > 5.5), body, R, H), { ok: false, spot: { x: 6.2, y: 1, z: 5 } });
  assert.deepEqual(roomToGrow(only((x, y, z) => z > 5.5), body, R, H), { ok: false, spot: { x: 5, y: 1, z: 6.2 } });
  assert.deepEqual(roomToGrow(only((x) => x < 4.5), body, R, H), { ok: false, spot: { x: 3.8, y: 1, z: 5 } });
  assert.equal(roomToGrow(only(() => false), body, R, H), false);
});

test('shrinking and growing have their own tones and nothing else plays one', () => {
  assert.deepEqual(shrinkTone('shrink'), { f0: 700, f1: 1400, dur: 0.2, gain: 0.08, type: 'sine' });
  assert.deepEqual(shrinkTone('grow'), { f0: 1400, f1: 500, dur: 0.22, gain: 0.08, type: 'sine' });
  assert.equal(shrinkTone('beam'), null);
});

// ---- net --------------------------------------------------------------------
test('a shrink state is sent only while a peer can see a difference', () => {
  const idle = { phase: 'normal', scale: 1, meter: 0, immuneLeft: 0 };
  assert.equal(shrinkNetActive(idle), false);
  assert.equal(shrinkNetActive({ ...idle, scale: 0.999 }), false);
  assert.equal(shrinkNetActive({ ...idle, meter: 0.01 }), false);
  assert.equal(shrinkNetActive({ ...idle, phase: 'small' }), true);
  assert.equal(shrinkNetActive({ ...idle, scale: 0.5 }), true);
  assert.equal(shrinkNetActive({ ...idle, meter: 0.02 }), true);
  assert.equal(shrinkNetActive({ ...idle, immuneLeft: 1 }), true);
});

test('the beam tip travels as three numbers rounded to centimetres', () => {
  assert.deepEqual(roundTip({ x: 1.234, y: -2.006, z: 3.001 }), [1.23, -2.01, 3]);
  assert.deepEqual(roundTip({ x: 0, y: 0, z: 0 }), [0, 0, 0]);
});

test("a special's hit message keeps the wire shape and one decimal of damage and position", () => {
  const m = hitMessage(2, 1, 4, 90.04, 'm82', 1.24, -3.44);
  assert.deepEqual(Object.keys(m), ['t', 'v', 's', 'l', 'dmg', 'w', 'head', 'lethal', 'x', 'z']);
  assert.deepEqual(m, { t: 'hit', v: 2, s: 1, l: 4, dmg: 90, w: 'm82', head: false, lethal: false, x: 1.2, z: -3.4 });
});
