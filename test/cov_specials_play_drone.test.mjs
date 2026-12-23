// Unit tests for src/specials_play_drone.js: pitch clamp, dive splash, tone table, hum gain, stepDrone, events and markTarget.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  clampLookPitch, diveDamage, droneTone, humGain, stepDrone, droneEvents, splash, markTarget, droneHum,
} from '../src/specials_play_drone.js';
import { DRONE, DRONE_DIVE_KEY, SPECIALS_FX as FX } from '../src/config_specials.js';
import { createDrone } from '../src/special_drone.js';
import { createStock } from '../src/drone_stock.js';

const close = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) <= eps, `${a} != ${b}`);

test('clampLookPitch, diveDamage, droneTone and humGain enforce limits and falloffs', () => {
  assert.equal(clampLookPitch(0.2), 0.2);
  assert.equal(clampLookPitch(10), DRONE.lookPitch);
  assert.equal(clampLookPitch(-10), -DRONE.lookPitch);

  assert.equal(diveDamage(0), DRONE.diveDmg);
  close(diveDamage(DRONE.diveRadius * 0.5), DRONE.diveDmg * 0.5);
  assert.equal(diveDamage(DRONE.diveRadius), 0);
  assert.equal(diveDamage(DRONE.diveRadius + 10), 0);

  for (const kind of ['attack', 'deploy', 'recall', 'battery', 'destroyed', 'marked']) {
    const t = droneTone(kind);
    assert.ok(t && t.dur > 0 && t.gain > 0, `expected tone for ${kind}`);
  }
  assert.equal(droneTone('unknown'), null);

  // the hum has its own audible range (DRONE.humRange), apart from the flight range (DRONE.maxRange)
  close(humGain(0), 0.55);
  close(humGain(DRONE.humRange * 0.5), 0.55 * 0.25);
  assert.equal(humGain(DRONE.humRange), 0);
  assert.equal(humGain(DRONE.humRange + 50), 0);
  assert.ok(DRONE.humRange > DRONE.maxRange, 'the hum carries past the limited flight range');
  close(humGain(DRONE.maxRange), 0.55 * (1 - DRONE.maxRange / DRONE.humRange) ** 2);
});

function makeSp(over = {}) {
  const hits = [], tones = [], pops = [], poses = [];
  const slot = { drone: createDrone(), factors: { canDrone: true }, blast: null, blastUntil: 0 };
  const player = {
    id: 1,
    yaw: 0,
    pitch: 0,
    turnMul: 1,
    body: { x: 0, y: 0, z: 0, h: 1.7 },
    eyeY: () => 1.5,
    eyePos: (v) => v.set(0, 1.5, 0),
    aimDir: (v) => v.set(0, 0, -1),
  };
  const sp = {
    stock: createStock(),
    g: {
      droneId: 'classic',
      state: 'live',
      time: 10,
      arsenal: { current: 'drone' },
      physics: { raycast: () => false },
      roster: {
        list: [{ id: 1, ent: player }],
        hostile: (a, b) => a !== b,
        rayHit: () => null,
      },
      hit: (...args) => hits.push(args),
      panTo: () => 0.25,
      audio: { loop: () => ({ set: (...a) => sp._humCalls.push(a) }) },
    },
    _humCalls: [],
    slots: new Map([[1, slot]]),
    _drones: [],
    _lookYaw: 0,
    _lookPitch: 0,
    _pendingDmg: 0,
    _pilot: { x: 0, y: 0, z: 0 },
    _eye: { x: 0, y: 0, z: 0 },
    _aim: { x: 0, y: 0, z: 0 },
    _v: new THREE.Vector3(),
    _hitPt: new THREE.Vector3(),
    _phit: {},
    _tgt: {},
    _din: {},
    allowed: () => true,
    _id: (e) => e.id,
    _floor: () => 0,
    _sweep: (p, v, dt) => ({ pos: { x: p.x + v.x * dt, y: p.y + v.y * dt, z: p.z + v.z * dt }, hit: null }),
    _unstick: (p) => p,
    _markTarget: () => null,
    _keepPose: (id, p) => poses.push({ id, ...p }),
    _droneEvents: (evs, id) => droneEvents(sp, evs, id),
    _splash: (id, e) => splash(sp, id, e),
    _pop: (at, b) => pops.push({ at, b }),
    _tone: (t) => tones.push(t),
    ...over,
  };
  return { sp, slot, player, hits, tones, pops, poses };
}

test('stepDrone deploys on fire, updates look with invertY, consumes mdy/mdx and recalls on RMB', () => {
  const { sp, slot, player, tones } = makeSp();
  const pressed = new Set();
  const input = {
    touch: false,
    mdx: 100,
    mdy: 50,
    btn: [false, false, false],
    btnPressed: [true, false, false],
    flyUp: false,
    flyDown: false,
    flyMode: true,
    keys: new Set(['Space']),
    pressed,
    down: (k) => k === 'KeyW',
    hit: (k) => pressed.has(k),
  };

  stepDrone(sp, player, slot, input, 0.05, { sens: 1, invertY: false });
  assert.equal(slot.drone.phase, 'deploying');
  assert.ok(tones.length >= 1, 'deploy emits tone');

  // While flying, look integrates mouse delta and zeroes mdx/mdy
  input.btnPressed = [false, false, false];
  input.mdx = 100;
  input.mdy = 50;
  stepDrone(sp, player, slot, input, DRONE.deployTime + 0.1, { sens: 1, invertY: true });
  assert.equal(input.mdx, 0);
  assert.equal(input.mdy, 0);
  assert.ok(sp._lookYaw < 0);
  assert.ok(sp._lookPitch > 0, 'invertY flips pitch sign');

  // Dive key triggers diving phase
  pressed.add(DRONE_DIVE_KEY);
  stepDrone(sp, player, slot, input, 0.05, { sens: 1, invertY: false });
  assert.equal(slot.drone.phase, 'diving');

  // Right-click recalls
  pressed.clear();
  input.btnPressed = [false, false, true];
  stepDrone(sp, player, slot, input, 0.05, { sens: 1, invertY: false });
  assert.equal(slot.drone.phase, 'idle');
});

test('droneEvents records blast pose and splash hits only hostile targets within radius', () => {
  const { sp, slot, hits, pops, tones } = makeSp();
  sp.g.roster.list = [
    { id: 1, ent: { alive: true, body: { x: 0, y: 0, z: 0, h: 1.7 } } }, // owner (skipped)
    { id: 2, ent: { alive: true, body: { x: 1, y: 0, z: 0, h: 1.7 } } }, // hostile in range
    { id: 3, ent: { alive: true, body: { x: 50, y: 0, z: 0, h: 1.7 } } }, // out of range
    { id: 4, ent: { alive: false, body: { x: 0.5, y: 0, z: 0, h: 1.7 } } }, // dead
  ];

  droneEvents(sp, [{ type: 'attack', x: 1.123, y: 0.85, z: 0.456 }], 1);
  assert.deepEqual(slot.blast, [1.12, 0.85, 0.46]);
  assert.equal(slot.blastUntil, sp.g.time + FX.beamHold);
  assert.equal(pops.length, 1);
  assert.equal(tones.length, 1);
  assert.equal(hits.length, 1);
  assert.equal(hits[0][0], 2);
  assert.ok(hits[0][1] > 0 && hits[0][1] <= DRONE.diveDmg);
});

test('markTarget filters self, allies, drone hitzones and walls, and returns hostile target details', () => {
  const { sp } = makeSp();
  sp.g.physics.raycast = (ox, oy, oz, dx, dy, dz, max, out) => { out.t = 12; return true; };

  // Drone zone ignored
  sp.g.roster.rayHit = () => ({ c: { id: 2 }, zone: 'drone', t: 5, point: { x: 0, y: 1, z: -5 } });
  assert.equal(markTarget(sp, { x: 0, y: 1, z: 0 }, 0, 0, 1), null);

  // Self ignored
  sp.g.roster.rayHit = () => ({ c: { id: 1 }, zone: 'body', t: 5, point: { x: 0, y: 1, z: -5 } });
  assert.equal(markTarget(sp, { x: 0, y: 1, z: 0 }, 0, 0, 1), null);

  // Hostile within wall reach returns populated target
  let passedReach = 0;
  sp.g.roster.rayHit = (_id, _ox, _oy, _oz, _dx, _dy, _dz, reach) => {
    passedReach = reach;
    return { c: { id: 2 }, zone: 'head', t: 8, point: { x: 0, y: 1.6, z: -8 } };
  };
  const tgt = markTarget(sp, { x: 0, y: 1, z: 0 }, 0, 0, 1);
  assert.equal(passedReach, 12);
  assert.deepEqual(tgt, { id: 2, ally: false, x: 0, y: 1.6, z: -8, dist: 8 });
});

test('droneHum picks the loudest nearby active drone or local pilot hum', () => {
  const { sp, player } = makeSp();
  sp._drones = [{ on: true, x: 0, y: 1.5, z: -1 }];
  droneHum(sp, player);
  assert.equal(sp._humCalls.length, 1);
  assert.ok(sp._humCalls[0][0] > 0.42, 'very close drone exceeds pilot baseline');
  assert.equal(sp._humCalls[0][1], 0.25);
});
