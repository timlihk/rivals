import test from 'node:test';
import assert from 'node:assert/strict';
import { FLIGHT_CLASSES, sampleFlight, step, timeOfFlight, dropAtRange,
  zeroElevation, energyFractionAtRange } from '../src/ballistics_flight.js';

const state = { x: 4, y: 2, z: 1, vx: 5, vy: 3, vz: -20, gravity: 8, dragRate: 0 };
const close = (a, b, tol = 1e-10) => assert.ok(Math.abs(a - b) <= tol, `${a} vs ${b}`);

test('free flight has the expected position and velocity on all three axes', () => {
  const out = {};
  assert.equal(sampleFlight(state, 2, out), out);
  assert.deepEqual(out, { x: 14, y: -8, z: -39, vx: 5, vy: -13, vz: -20, pace: 1 });
  assert.equal(timeOfFlight(40, 20, 0), 2);
  assert.equal(dropAtRange(40, 20, 0, 8), 16);
  assert.equal(energyFractionAtRange(40, 20, 0), 1);
});

test('range queries agree with a level shot in crosswind', () => {
  const start = { ...state, vx: 0, vy: 0, windX: 5, dragRate: 0.4 };
  let lastEnergy = 1, lastTime = -1;
  for (const range of [0, 0.1, 5, 20, 40, 49.99]) {
    const t = timeOfFlight(range, 20, start.dragRate);
    const p = sampleFlight(start, t, {});
    close(p.z, start.z - range);
    close(p.y, start.y - dropAtRange(range, 20, start.dragRate, start.gravity));
    const energy = energyFractionAtRange(range, 20, start.dragRate);
    close(energy, (p.vz / start.vz) ** 2);
    assert.ok(energy >= 0 && energy <= lastEnergy && t > lastTime);
    if (range > 0) assert.ok(p.x > start.x && p.vx > 0 && p.vx < start.windX);
    lastEnergy = energy;
    lastTime = t;
  }
  for (const range of [50, 60]) {
    assert.equal(timeOfFlight(range, 20, start.dragRate), null);
    assert.equal(dropAtRange(range, 20, start.dragRate, 8), null);
    assert.equal(energyFractionAtRange(range, 20, start.dragRate), 0);
  }
});

test('both fixed tick rates give contiguous sweeps and the same flight sample', () => {
  for (const hz of [30, 60]) {
    const start = { ...state, dragRate: 0.32, windX: 3, windZ: -1 };
    const live = { ...start }, sweep = {};
    for (let tick = 1; tick <= hz; tick++) {
      const { x, y, z } = live;
      assert.equal(step(live, 1 / hz, sweep), sweep);
      assert.deepEqual([sweep.x0, sweep.y0, sweep.z0], [x, y, z]);
      assert.deepEqual([sweep.x1, sweep.y1, sweep.z1], [live.x, live.y, live.z]);
      const expected = sampleFlight(start, tick / hz, {});
      for (const key of Object.keys(expected)) close(live[key], expected[key]);
    }
  }
});

test('each game class crosses the horizontal sight line within a centimetre', () => {
  const range = 18;
  for (const { muzzleVel, dragRate } of Object.values(FLIGHT_CLASSES)) {
    for (const height of [0, 0.2]) {
      const gravity = 12;
      const angle = zeroElevation(range, muzzleVel, dragRate, gravity, height);
      assert.ok(typeof angle === 'number' && angle > 0);
      const start = { ...state, vy: muzzleVel * Math.sin(angle), vx: 0,
        vz: -muzzleVel * Math.cos(angle), gravity, dragRate };
      const t = timeOfFlight(range, -start.vz, dragRate);
      const hit = sampleFlight(start, t, {});
      close(hit.z, start.z - range);
      close(hit.y, start.y + height, 0.01);
    }
  }
  assert.equal(zeroElevation(100, 10, 0, 10), null);
  assert.equal(zeroElevation(30, 10, 1, 0), null);
});

// A flight class nobody can shoot is dead tuning that still reads as if some weapon used it: the table
// must name exactly the calibres the live rounds (config_ballistics.js ROUNDS) actually fire.
test('every flight class belongs to a real round, and every round has one', async () => {
  const { ROUNDS } = await import('../src/config_ballistics.js');
  const fired = new Set(Object.values(ROUNDS).map((r) => r.calibre));
  for (const calibre of Object.keys(FLIGHT_CLASSES)) {
    assert.ok(fired.has(calibre), `FLIGHT_CLASSES['${calibre}'] is not fired by any round in ROUNDS`);
  }
  for (const calibre of fired) {
    assert.ok(Object.hasOwn(FLIGHT_CLASSES, calibre), `rounds fire '${calibre}', which has no flight class`);
  }
});

test('invalid numbers and overflow fail before a pooled state changes', () => {
  for (const bad of [NaN, Infinity, -Infinity, -1]) {
    assert.throws(() => step({ ...state }, bad, {}), RangeError);
    assert.throws(() => sampleFlight({ ...state, dragRate: bad }, 1, {}), RangeError);
    assert.throws(() => zeroElevation(2, 10, 0, bad), RangeError);
    assert.throws(() => energyFractionAtRange(bad, 10, 0), RangeError);
  }
  assert.throws(() => sampleFlight({ ...state, windX: NaN }, 1, {}), RangeError);
  assert.throws(() => timeOfFlight(1, 0, 0), RangeError);
  const live = { ...state, vx: Number.MAX_VALUE }, out = {};
  assert.throws(() => step(live, 2, out), RangeError);
  assert.deepEqual(live, { ...state, vx: Number.MAX_VALUE });
  assert.deepEqual(out, {});
});
