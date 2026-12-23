// Unit tests for src/bot_dronehunt_rules.js: the pure rules of bots against enemy drones (perception gate,
// hearing, target priority, weapon and range, the team cap, the aim error model and the off switch).
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  huntOn, viewAngleDeg, droneNoticeTime, droneHeard, soldierFirst, droneWeapon, droneRange,
  claimDrone, angularSpeed, droneSigma, fireWindow,
} from '../src/bot_dronehunt_rules.js';
import { DRONEHUNT } from '../src/config_bot_dronehunt.js';
import { AI, DIFFICULTY, WEAPONS, AI_RANGE } from '../src/config.js';

const E = DIFFICULTY.easy, N = DIFFICULTY.normal, H = DIFFICULTY.hard;
const cfg = (over = {}) => ({ ...DRONEHUNT, ...over });

test('huntOn: the switch turns the whole behaviour off; a level can be left out', () => {
  assert.equal(huntOn(cfg(), N), true);
  assert.equal(huntOn(cfg({ enabled: false }), N), false);
  const noEasy = cfg({ levels: { ...DRONEHUNT.levels, ROOKIE: { ...DRONEHUNT.levels.ROOKIE, engage: false } } });
  assert.equal(huntOn(noEasy, E), false);
  assert.equal(huntOn(noEasy, N), true);
  assert.equal(huntOn(cfg(), { ...N, label: 'UNKNOWN' }), false, 'a level without a row does not hunt');
});

test('viewAngleDeg: the angle between the view (yaw, pitch) and a direction, in 3D', () => {
  // yaw 0 looks along -z
  assert.ok(Math.abs(viewAngleDeg(0, 0, 0, 0, -10)) < 1e-9);
  assert.ok(Math.abs(viewAngleDeg(0, 0, 10, 0, 0) - 90) < 1e-9);
  assert.ok(Math.abs(viewAngleDeg(0, 0, 0, 10, -10) - 45) < 1e-9, 'a drone up high is off the view though straight ahead');
  assert.ok(Math.abs(viewAngleDeg(0, Math.PI / 4, 0, 10, -10)) < 1e-6, 'looking up at it');
  assert.equal(viewAngleDeg(0, 0, 0, 0, 0), 0);
});

test('droneNoticeTime: the soldier cone, slower for a small target, nothing behind or past sightRange', () => {
  const c = cfg();
  const at = (D, ang, d, o = {}) => droneNoticeTime(D, AI, c, ang, d, o.vis ?? d, !!o.moving, !!o.alert, o.light ?? 1);
  assert.equal(at(N, 170, 10), Infinity, 'behind');
  assert.equal(at(N, 0, c.sightRange + 1), Infinity, 'too far');
  const n25 = at(N, 0, 25);
  assert.ok(Math.abs(n25 - N.notice * (1 + 25 * c.sizeMul / N.noticeDist) * c.noticeMul) < 1e-9);
  assert.ok(at(E, 0, 25) > n25 && n25 > at(H, 0, 25), 'Easy notices slower than Normal, Normal than Hard');
  assert.ok(at(N, 0, 40) > n25, 'further is slower');
  assert.ok(at(N, 60, 25) > n25, 'off centre is slower');
  assert.ok(at(N, 0, 25, { moving: true }) < n25, 'motion catches the eye');
  assert.ok(at(N, 0, 25, { alert: true }) < n25, 'an alert bot is quicker');
  assert.ok(at(N, 0, 25, { vis: 60 }) > n25, 'weather: the perceived distance counts');
  assert.ok(at(N, 0, 25, { light: 1.5 }) > n25, 'dark is slower');
});

test('droneHeard: rotor close, gunfire and the grenade release from further, scaled by hearing', () => {
  const c = cfg();
  assert.equal(droneHeard(c, 'rotor', c.rotorHear - 1, 1), true);
  assert.equal(droneHeard(c, 'rotor', c.rotorHear + 1, 1), false);
  assert.equal(droneHeard(c, 'shot', c.rotorHear + 10, 1), true);
  assert.equal(droneHeard(c, 'shot', c.shotHear + 1, 1), false);
  assert.equal(droneHeard(c, 'drop', c.dropHear - 1, 1), true);
  assert.equal(droneHeard(c, 'rotor', c.rotorHear - 1, 0.5), false, 'poor hearing');
  assert.equal(droneHeard(c, 'nonsense', 1, 1), false);
});

test('soldierFirst: a visible enemy soldier, or one seen a moment ago, comes before any drone', () => {
  const c = cfg();
  assert.equal(soldierFirst(c, true, 99), true);
  assert.equal(soldierFirst(c, false, c.soldierGrace / 2), true);
  assert.equal(soldierFirst(c, false, c.soldierGrace + 0.1), false);
});

test('droneWeapon / droneRange: bullets only, inside the weapon sensible range', () => {
  assert.equal(droneWeapon(WEAPONS.ar), true);
  assert.equal(droneWeapon(WEAPONS.shotgun), true);
  assert.equal(droneWeapon(WEAPONS.knife), false);
  assert.equal(droneWeapon(WEAPONS.flamer), false);
  assert.equal(droneWeapon(WEAPONS.bazooka), false);
  assert.equal(droneWeapon(null), false);
  const c = cfg();
  const arMax = Math.min(c.maxRange, AI_RANGE.ar * c.rangeMul);
  assert.equal(droneRange(c, 'ar', arMax - 1, AI_RANGE), true);
  assert.equal(droneRange(c, 'ar', arMax + 1, AI_RANGE), false);
  assert.equal(droneRange(c, 'ar', c.minRange - 0.5, AI_RANGE), false, 'straight overhead');
  assert.equal(droneRange(c, 'shotgun', 25, AI_RANGE), false, 'a shotgun does not reach 25 m');
  assert.equal(droneRange(c, 'sniper', 60, AI_RANGE), false, 'never past maxRange');
  assert.equal(droneRange(c, 'unknown', 20, AI_RANGE), true, 'unknown weapon: the default range');
});

test('claimDrone: at most teamCap bots per drone, a claim renews, an old one frees its place', () => {
  const c = cfg();
  let list = [];
  let r = claimDrone(list, 1, 10, c.teamCap, c.claimHold); assert.equal(r.ok, true); list = r.list;
  r = claimDrone(list, 2, 10, c.teamCap, c.claimHold); assert.equal(r.ok, true); list = r.list;
  const before = list;
  r = claimDrone(list, 3, 10.1, c.teamCap, c.claimHold);
  assert.equal(r.ok, false, 'a third bot carries on');
  assert.equal(r.list, before, 'a refused claim changes nothing');
  assert.equal(before.length, 2, 'immutable: the old list is untouched');
  r = claimDrone(list, 1, 10.2, c.teamCap, c.claimHold); assert.equal(r.ok, true, 'a holder renews'); list = r.list;
  assert.equal(list.length, 2);
  assert.ok(list.find((x) => x.id === 1).until > 10.7);
  // bot 2 stops renewing: its place frees after claimHold
  r = claimDrone(list, 3, 10 + c.claimHold + 0.05, c.teamCap, c.claimHold);
  assert.equal(r.ok, true);
  assert.deepEqual(r.list.map((x) => x.id).sort(), [1, 3]);
  assert.equal(claimDrone([], 1, 0, 0, 1).ok, false, 'cap 0: nobody');
});

test('angularSpeed: the crossing part of the velocity over the distance', () => {
  assert.ok(Math.abs(angularSpeed(10, 0, 0, 0, 0, -20) - 0.5) < 1e-9);
  assert.ok(Math.abs(angularSpeed(0, 0, 10, 0, 0, -20)) < 1e-9, 'straight towards: no crossing');
  assert.equal(angularSpeed(1, 0, 0, 0, 0, 0), 0);
});

test('droneSigma: Easy > Normal > Hard; grows with crossing speed, own speed, distance; settles', () => {
  const c = cfg();
  const base = { dist: 25, angSpeed: 0, ownSpeed: 0, settleT: 5, suppression: 0 };
  const s = (D, o = {}) => droneSigma(D, AI, c, { ...base, ...o });
  assert.ok(s(E) > s(N) && s(N) > s(H));
  const DEG = Math.PI / 180;
  assert.ok(Math.abs(s(N, { dist: c.distStart }) - c.levels.VETERAN.sigmaDeg * DEG) < 1e-6, 'settled, hovering, close');
  assert.ok(s(N, { angSpeed: 0.4 }) > 2 * s(N), 'a drone crossing at 0.4 rad/s more than doubles the error');
  assert.ok(Math.abs(s(N, { dist: c.distStart, angSpeed: 0.3 }) - Math.hypot(c.levels.VETERAN.sigmaDeg * DEG, 0.3 * c.levels.VETERAN.trackLag)) < 1e-6,
    'the trailing aim adds to the steady error in quadrature');
  assert.ok(s(E, { angSpeed: 0.3 }) > s(N, { angSpeed: 0.3 }) && s(N, { angSpeed: 0.3 }) > s(H, { angSpeed: 0.3 }), 'on a moving drone too');
  assert.ok(s(N, { ownSpeed: 4 }) > s(N));
  assert.ok(s(N, { dist: 45 }) > s(N, { dist: 25 }));
  assert.ok(s(N, { settleT: 0 }) > s(N), 'freshly turned');
  assert.ok(s(N, { suppression: 1 }) > s(N));
  assert.equal(s({ ...N, label: 'NOPE' }), Infinity, 'no row: never on target');
});

test('fireWindow: the drone sphere angular size plus slack', () => {
  const c = cfg(), DEG = Math.PI / 180;
  const w25 = fireWindow(c, 0.22, 25);
  assert.ok(Math.abs(w25 - (Math.atan2(0.22, 25) + c.fireSlack * DEG)) < 1e-12);
  assert.ok(fireWindow(c, 0.22, 10) > w25);
});
