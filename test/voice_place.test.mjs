// Location words of the team callouts (src/voice_place.js): only words that are true for this listener.
import test from 'node:test';
import assert from 'node:assert/strict';
import { placeOf, bearingDeg, dirWord, heightWord } from '../src/voice_place.js';
import { VOICE_PLACE as P } from '../src/config_voice.js';

const L = { x: 0, y: 0, z: 0, yaw: 0 }; // yaw 0 faces -Z

test('bearing: -Z is ahead, +X right, -X left, +Z behind (the game yaw convention)', () => {
  assert.ok(Math.abs(bearingDeg(0, 0, -10)) < 1e-9);
  assert.ok(Math.abs(bearingDeg(0, 10, 0) - 90) < 1e-9);
  assert.ok(Math.abs(bearingDeg(0, -10, 0) + 90) < 1e-9);
  assert.ok(Math.abs(Math.abs(bearingDeg(0, 0, 10)) - 180) < 1e-9);
  // turned a quarter left (yaw +90 deg): -X is now ahead
  assert.ok(Math.abs(bearingDeg(Math.PI / 2, -10, 0)) < 1e-9);
});

test('direction words for each sector, and none in the bands between them', () => {
  assert.equal(placeOf(L, { x: 0, y: 0, z: -20 }).dir, 'ahead');
  assert.equal(placeOf(L, { x: 20, y: 0, z: 0 }).dir, 'right');
  assert.equal(placeOf(L, { x: -20, y: 0, z: 0 }).dir, 'left');
  assert.equal(placeOf(L, { x: 0, y: 0, z: 20 }).dir, 'behind');
  assert.equal(dirWord(45), null, '45 deg is neither ahead nor right');
  assert.equal(dirWord(-135), null);
  assert.equal(dirWord(P.aheadDeg), 'ahead');
  assert.equal(dirWord(P.aheadDeg + 1), null);
});

test('the direction follows the listener, not the speaker: turn around and left becomes right', () => {
  const t = { x: -20, y: 0, z: 0 };
  assert.equal(placeOf(L, t).dir, 'left');
  assert.equal(placeOf({ ...L, yaw: Math.PI }, t).dir, 'right');
});

test('no direction for a target almost on top of the listener', () => {
  assert.equal(placeOf(L, { x: 0.5, y: 0, z: -0.5 }).dir, null);
});

test('height: upstairs only under a roof, high in the open or unknown, below, nothing in the band', () => {
  assert.equal(placeOf(L, { x: 0, y: 3.5, z: -10 }, { indoorAt: () => true }).height, 'upstairs');
  assert.equal(placeOf(L, { x: 0, y: 3.5, z: -10 }, { indoorAt: () => false }).height, 'high');
  assert.equal(placeOf(L, { x: 0, y: 3.5, z: -10 }).height, 'high');
  assert.equal(placeOf(L, { x: 0, y: -4, z: -10 }).height, 'below');
  assert.equal(placeOf(L, { x: 0, y: 1.5, z: -10 }, { indoorAt: () => true }).height, null, 'a step or a crate is not upstairs');
  assert.equal(heightWord(P.highM - 0.01, true), null);
});

test('the roof probe is asked only when the target is high enough to need it', () => {
  let asked = 0;
  placeOf(L, { x: 0, y: 0.5, z: -10 }, { indoorAt: () => { asked++; return true; } });
  assert.equal(asked, 0);
});

test('area: the named place at the target, or none', () => {
  const env = { areaAt: (x, z) => (Math.hypot(x, z) < 5 ? 'the fountain' : null) };
  assert.equal(placeOf(L, { x: 1, y: 0, z: -1 }, env).area, 'the fountain');
  assert.equal(placeOf(L, { x: 40, y: 0, z: 0 }, env).area, null);
});

test('close, and a broken input gives no words at all', () => {
  assert.equal(placeOf(L, { x: 0, y: 0, z: -5 }).close, true);
  assert.equal(placeOf(L, { x: 0, y: 0, z: -50 }).close, false);
  assert.deepEqual(placeOf(L, { x: NaN, y: 0, z: 0 }), { dir: null, height: null, area: null, close: false });
  assert.deepEqual(placeOf(null, { x: 0, y: 0, z: 0 }), { dir: null, height: null, area: null, close: false });
});
