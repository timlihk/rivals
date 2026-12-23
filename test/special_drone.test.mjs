// Drone reducer (src/special_drone.js): flight limits, battery, marks, dive, validation.
import test from 'node:test';
import assert from 'node:assert/strict';
import { DRONE } from '../src/config_specials.js';
import { createDrone, droneSignal, droneStep } from '../src/special_drone.js';

const DT = 1 / 60;
const close = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) <= eps, `${a} != ${b} (eps ${eps})`);
const v = (x, y, z) => ({ x, y, z });
const len = (a) => Math.hypot(a.x, a.y, a.z);
const eye = v(0, 1.6, 0);
const pilot = v(0, 0, 0);

function walkFinite(value, path = 'root') {
  if (typeof value === 'number') {
    assert.ok(Number.isFinite(value), `${path} is not finite`);
    return;
  }
  if (!value || typeof value !== 'object') return;
  for (const k of Object.keys(value)) walkFinite(value[k], `${path}.${k}`);
}

function freezeDeep(o) {
  if (!o || typeof o !== 'object' || Object.isFrozen(o)) return o;
  for (const k of Object.keys(o)) freezeDeep(o[k]);
  return Object.freeze(o);
}

function launch(extra = {}) {
  return droneStep(createDrone(), { deploy: true, eye, pilot, lookYaw: 0, lookPitch: 0, floorY: 0, ...extra }, DT);
}

function airborne(extra = {}) {
  let s = launch(extra);
  assert.equal(s.phase, 'deploying');
  assert.equal(s.t, 0);
  assert.equal(s.present, true);
  assert.equal(s.pilotLocked, true);
  assert.ok(s.events.some((e) => e.type === 'deploy'));
  s = droneStep(s, { eye, pilot, lookYaw: extra.lookYaw || 0, lookPitch: 0, floorY: 0, ...extra, deploy: false }, DRONE.deployTime);
  assert.equal(s.phase, 'flying');
  return s;
}

test('signal is 1 inside the warning, 0 at max range, and rejects bad distances', () => {
  assert.equal(droneSignal(0), 1);
  assert.equal(droneSignal(DRONE.rangeWarn), 1);
  assert.equal(droneSignal(DRONE.maxRange), 0);
  assert.equal(droneSignal(DRONE.maxRange + 10), 0);
  close(droneSignal((DRONE.rangeWarn + DRONE.maxRange) / 2), 0.5, 1e-9);
  assert.throws(() => droneSignal(-0.01), RangeError);
  assert.throws(() => droneSignal(NaN), TypeError);
});

test('unlimited range: a drone 200 m from its pilot keeps moving at full signal', () => {
  const unlimited = { stickY: 1, up: 0, pilot, floorY: 0, lookYaw: 0, lookPitch: 0, rangeLimit: false };
  const far = (p) => len(v(p.x - pilot.x, p.y - pilot.y, p.z - pilot.z));
  let s = airborne();
  let d = 0;
  for (let i = 0; i < 120 * 60 && d < 200; i++) {
    s = droneStep(s, unlimited, DT);
    d = far(s.pos);
    assert.equal(s.signal, 1, `signal dropped at ${d} m`);
    walkFinite(s);
  }
  assert.ok(d >= 200, `only reached ${d} m`);
  assert.equal(s.phase, 'flying');
  for (let i = 0; i < 60; i++) s = droneStep(s, unlimited, DT);
  assert.ok(far(s.pos) > d, 'the drone stopped at 200 m');
  assert.equal(s.signal, 1);
});

test('the range limit switched on still holds a drone in its sphere and kills the picture at the edge', () => {
  let s = airborne();
  for (let i = 0; i < 12 * 60; i++) {
    s = droneStep(s, { stickY: 1, up: 0, pilot, floorY: 0, lookYaw: 0, lookPitch: 0, rangeLimit: true }, DT);
    assert.ok(len(v(s.pos.x, s.pos.y, s.pos.z)) <= DRONE.maxRange + 1e-4);
  }
  assert.equal(s.signal, 0);
});

test('the launch frame does not fly, then the drone holds its altitude', () => {
  const s0 = launch();
  assert.equal(s0.phase, 'deploying');
  assert.equal(s0.battery, DRONE.batteryMax);
  close(s0.vel.y, DRONE.deployRise, 1e-9);
  let s = s0;
  let maxY = -Infinity;
  for (let i = 0; i < 6 * 60; i++) {
    s = droneStep(s, { up: 1, pilot, floorY: 0, lookYaw: 0, lookPitch: 0 }, DT);
    maxY = Math.max(maxY, s.pos.y);
    assert.ok(s.pos.y >= DRONE.minAlt - 1e-6, `below floor at ${i}: ${s.pos.y}`);
    assert.ok(s.pos.y <= DRONE.maxAlt + 1e-6, `above ceiling at ${i}: ${s.pos.y}`);
    walkFinite(s);
  }
  assert.ok(maxY > DRONE.maxAlt - 0.05);
  for (let i = 0; i < 8 * 60; i++) {
    s = droneStep(s, { up: -1, pilot, floorY: 0, lookYaw: 0 }, DT);
    assert.ok(s.pos.y >= DRONE.minAlt - 1e-6);
    assert.ok(s.pos.y <= DRONE.maxAlt + 1e-6);
  }
  assert.ok(s.pos.y <= DRONE.minAlt + 0.05, `did not settle on the floor: ${s.pos.y}`);
});

test('the drone stays inside the signal bubble and the picture dies at the edge', () => {
  let s = airborne();
  let touched = false;
  for (let i = 0; i < 12 * 60; i++) {
    s = droneStep(s, { stickY: 1, up: 0, pilot, floorY: 0, lookYaw: 0, lookPitch: 0 }, DT);
    const d = len(v(s.pos.x - pilot.x, s.pos.y - pilot.y, s.pos.z - pilot.z));
    assert.ok(d <= DRONE.maxRange + 1e-4, `left the bubble at ${i}: ${d}`);
    assert.ok(s.signal >= 0 && s.signal <= 1);
    if (d >= DRONE.maxRange - 0.05) touched = true;
    walkFinite(s);
  }
  assert.equal(touched, true);
  assert.equal(s.signal, 0);
  assert.ok(s.pos.z < 0);
});

test('a sphere sweep stops the drone on the safe side of a wall', () => {
  const plane = 4;
  const sweep = (x, y, z, radius, dx, dy, dz, dist) => {
    if (!(dx > 1e-6)) return null;
    const t = (plane - x) / dx;
    if (t >= 0 && t <= dist + 1e-9) return { t, nx: -1, ny: 0, nz: 0 };
    return null;
  };
  let s = airborne({ lookYaw: -Math.PI / 2 });
  // level it out so the contact is head-on and the skin gap is measurable on x
  s = { ...s, pos: v(3.2, 2, 0), vel: v(6, 0, 0), yaw: -Math.PI / 2, pitch: 0, tiltX: 0, tiltZ: 0 };
  let nearest = -Infinity;
  for (let i = 0; i < 90; i++) {
    s = droneStep(s, { stickY: 0, up: 0, pilot, floorY: 0, lookYaw: -Math.PI / 2, lookPitch: 0, sweep }, DT);
    assert.ok(s.pos.x <= plane - DRONE.skin + 1e-3, `tunneled at ${i}: ${s.pos.x}`);
    nearest = Math.max(nearest, s.pos.x);
    walkFinite(s);
  }
  assert.ok(nearest >= plane - DRONE.skin - 0.03, `never reached the wall: ${nearest}`);
  assert.equal(s.phase, 'flying');
});

test('hover settles, the battery recalls, and the cooldown blocks a relaunch', () => {
  let s = airborne();
  for (let i = 0; i < 60; i++) s = droneStep(s, { stickY: 1, up: 1, pilot, floorY: 0, lookYaw: 0 }, DT);
  for (let i = 0; i < 3 * 60; i++) s = droneStep(s, { stickX: 0, stickY: 0, up: 0, pilot, floorY: 0, lookYaw: 0 }, DT);
  assert.ok(Math.hypot(s.vel.x, s.vel.z) < 0.4, `still sliding ${s.vel.x} ${s.vel.z}`);
  assert.ok(Math.abs(s.vel.y) < 0.15, `still climbing ${s.vel.y}`);
  const left = s.battery;
  s = droneStep(s, { pilot, floorY: 0, lookYaw: 0 }, left);
  assert.equal(s.phase, 'idle');
  assert.ok(s.events.some((e) => e.type === 'battery'));
  assert.ok(!s.events.some((e) => e.type === 'destroyed'));
  assert.equal(s.pilotLocked, false);
  assert.ok(s.cooldown >= DRONE.batteryCooldown - 0.01);
  const blocked = droneStep(s, { deploy: true, eye, pilot, floorY: 0 }, DT);
  assert.equal(blocked.phase, 'idle');
  assert.ok(!blocked.events.some((e) => e.type === 'deploy'));
  s = droneStep(blocked, { pilot, floorY: 0 }, blocked.cooldown);
  s = droneStep(s, { deploy: true, eye, pilot, floorY: 0 }, DT);
  assert.equal(s.phase, 'deploying');
});

test('recall is instant, a dive splashes once, and a shot-down drone does not splash', () => {
  let s = airborne();
  s = droneStep(s, { recall: true, dive: true, pilot, floorY: 0 }, DT);
  assert.equal(s.phase, 'idle');
  assert.ok(s.events.some((e) => e.type === 'recall'));
  assert.ok(!s.events.some((e) => e.type === 'attack'));
  assert.ok(s.cooldown >= DRONE.recallCooldown - 0.01);

  s = airborne();
  const sweep = () => ({ t: 0.05, nx: 0, ny: 1, nz: 0 });
  s = droneStep(s, { dive: true, pilot, floorY: 0, lookYaw: 0, lookPitch: -1, sweep }, 0.2);
  assert.equal(s.phase, 'idle');
  const attack = s.events.find((e) => e.type === 'attack');
  assert.ok(attack);
  assert.equal(attack.radius, DRONE.diveRadius);
  assert.equal(attack.dmg, DRONE.diveDmg);
  assert.ok(s.events.some((e) => e.type === 'destroyed' && e.reason === 'dive'));
  assert.equal(s.hp, 0);
  assert.ok(s.cooldown >= DRONE.destroyCooldown - 0.01);

  s = airborne();
  s = droneStep(s, { pilot, floorY: 0, lookYaw: 0, lookPitch: 0 }, DRONE.diveTime + 0.05);
  // not diving yet: a long hover must not explode
  assert.equal(s.phase, 'flying');
  s = droneStep(s, { trigger: true, pilot, floorY: 0, lookYaw: 0, lookPitch: 0 }, DT);
  assert.equal(s.phase, 'flying', 'the gun trigger never dives');
  s = droneStep(s, { dive: true, pilot, floorY: 0, lookYaw: 0, lookPitch: 0 }, DT);
  assert.equal(s.phase, 'diving');
  s = droneStep(s, { pilot, floorY: 0, lookYaw: 0, lookPitch: 0 }, DRONE.diveTime);
  assert.ok(s.events.some((e) => e.type === 'destroyed' && e.reason === 'dive'));

  s = airborne();
  s = droneStep(s, { damage: DRONE.hp, pilot, floorY: 0 }, DT);
  assert.ok(s.events.some((e) => e.type === 'destroyed' && e.reason === 'shot'));
  assert.ok(!s.events.some((e) => e.type === 'attack'));
});

test('a dive into the floor or the range shell explodes without crossing either', () => {
  let s = airborne();
  for (let i = 0; i < 30 && s.phase !== 'idle'; i++) {
    s = droneStep(s, { dive: i === 0, pilot, floorY: 0, lookYaw: 0, lookPitch: -1.4 }, DT);
    assert.ok(s.phase === 'idle' || s.pos.y >= DRONE.minAlt - 1e-6);
  }
  assert.equal(s.phase, 'idle');
  assert.ok(s.events.some((e) => e.type === 'attack'));

  s = airborne();
  // park it on the shell, then dive outward
  for (let i = 0; i < 12 * 60 && s.phase === 'flying'; i++) {
    s = droneStep(s, { stickY: 1, pilot, floorY: 0, lookYaw: 0 }, DT);
  }
  const before = len(v(s.pos.x, s.pos.y, s.pos.z));
  assert.ok(before <= DRONE.maxRange + 1e-3);
  s = droneStep(s, { dive: true, pilot, floorY: 0, lookYaw: 0, lookPitch: 0 }, 0.4);
  assert.equal(s.phase, 'idle');
  assert.ok(s.events.some((e) => e.type === 'attack'));
});

test('marks need an explicit enemy, fire once, refresh quietly, and drop the oldest', () => {
  let s = airborne();
  const step = (target, dt) => droneStep(s, { pilot, floorY: 0, lookYaw: 0, target }, dt);
  s = step({ id: 3, ally: true, x: 2, y: 1, z: -4 }, 1);
  assert.equal(s.marks.length, 0);
  s = step({ id: 3, x: 2, y: 1, z: -4 }, 1);
  assert.equal(s.marks.length, 0, 'unknown ally must not mark');
  s = step({ id: 3, ally: false, x: 2, y: 1, z: -4 }, DRONE.markTime - 0.05);
  assert.equal(s.marks.length, 0);
  s = step({ id: 3, ally: false, x: 2, y: 1, z: -4 }, 0.05);
  assert.equal(s.marks.length, 1);
  assert.equal(s.events.filter((e) => e.type === 'marked').length, 1);
  close(s.marks[0].life, DRONE.markLife, 1e-9);
  s = step({ id: 3, ally: false, x: 2, y: 1.5, z: -4 }, DRONE.markTime);
  assert.equal(s.events.filter((e) => e.type === 'marked').length, 0);
  assert.equal(s.marks.length, 1);
  close(s.marks[0].life, DRONE.markLife, 1e-6);
  for (let id = 1; id <= 7; id++) {
    s = droneStep(s, { pilot, floorY: 0, target: { id, ally: false, x: id, y: 1, z: -3 } }, DRONE.markTime);
  }
  // id 3 was already the oldest mark; refreshing it does not move it to the back, so it is the one dropped
  assert.equal(s.marks.length, DRONE.maxMarks);
  assert.ok(!s.marks.some((m) => m.id === 3));
  assert.ok(s.marks.some((m) => m.id === 1));
  assert.ok(s.marks.some((m) => m.id === 7));
  assert.equal(s.hud.markCount, DRONE.maxMarks);
});

test('a shrunk pilot cannot deploy, and the reducer does not mutate or emit NaN', () => {
  const refused = droneStep(createDrone(), { deploy: true, small: true, eye, pilot }, DT);
  assert.equal(refused.phase, 'idle');
  assert.ok(refused.events.some((e) => e.type === 'refused' && e.reason === 'small'));
  assert.throws(() => droneStep(createDrone(), { damage: -1 }, DT), RangeError);
  assert.throws(() => droneStep(createDrone(), {}, -1), RangeError);
  assert.throws(() => droneStep(createDrone(), { lookYaw: Infinity }, DT), TypeError);
  assert.throws(() => droneStep(createDrone(), 'nope', DT), TypeError);
  const state = freezeDeep(createDrone());
  const input = freezeDeep({ deploy: true, eye: { ...eye }, pilot: { ...pilot }, lookYaw: 0 });
  const before = JSON.stringify(state);
  const out = droneStep(state, input, DT);
  assert.equal(JSON.stringify(state), before);
  assert.notEqual(out, state);
  walkFinite(out);
  assert.ok(out.cam && Number.isFinite(out.cam.fov));
  assert.equal(out.hud.canDeploy, false);
});
