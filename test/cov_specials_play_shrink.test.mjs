// Unit tests for src/specials_play_shrink.js: beamDirection, roomToGrow, shrinkTone, roomFor, stepShrink, beamFrom and pingBeam.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  beamDirection, roomToGrow, shrinkTone, roomFor, stepShrink, beamFrom, pingBeam,
} from '../src/specials_play_shrink.js';
import { SHRINK, SPECIALS_FX as FX } from '../src/config_specials.js';
import { createShrink } from '../src/special_shrink.js';

const close = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) <= eps, `${a} != ${b}`);

test('beamDirection produces unit vectors and applies bounded wobble', () => {
  const straight = beamDirection({ x: 0, y: 0, z: -1 }, 0);
  close(straight.dx, 0);
  close(straight.dy, 0);
  close(straight.dz, -1);

  // Vertical clamping when aim.y slightly exceeds 1
  const up = beamDirection({ x: 0, y: 1.5, z: 0 }, 0);
  close(up.dy, 1);

  // Non-zero wobble deflects yaw by up to ~1 deg while keeping unit length
  const wobbled = beamDirection({ x: 0, y: 0, z: -1 }, Math.PI / 2);
  close(Math.hypot(wobbled.dx, wobbled.dy, wobbled.dz), 1);
  assert.ok(Math.abs(wobbled.dx) > 0.01 && Math.abs(wobbled.dx) < 0.03);
});

test('roomToGrow returns ok when clear, sidesteps when blocked, and false when boxed in', () => {
  const b = { x: 5, y: 0, z: 5 };
  assert.deepEqual(roomToGrow({ boxFree: () => true }, b, 0.4, 1.7), { ok: true });

  // Origin blocked, +x (+1.2) clear
  const resX = roomToGrow({ boxFree: (x, _y, z) => x > 5.5 && z === 5 }, b, 0.4, 1.7);
  assert.deepEqual(resX, { ok: false, spot: { x: 6.2, y: 0, z: 5 } });

  // Origin and +x blocked, +z (+1.2) clear
  const resZ = roomToGrow({ boxFree: (_x, _y, z) => z > 5.5 }, b, 0.4, 1.7);
  assert.deepEqual(resZ, { ok: false, spot: { x: 5, y: 0, z: 6.2 } });

  // All spots blocked
  assert.equal(roomToGrow({ boxFree: () => false }, b, 0.4, 1.7), false);

  // shrinkTone table
  assert.ok(shrinkTone('shrink').f1 > shrinkTone('shrink').f0);
  assert.ok(shrinkTone('grow').f1 < shrinkTone('grow').f0);
  assert.equal(shrinkTone('other'), null);
});

test('roomFor falls back to ok=true when physics or boxFree is absent', () => {
  const ent = { body: { x: 0, y: 0, z: 0 } };
  assert.deepEqual(roomFor({ g: {} }, ent), { ok: true });
  assert.deepEqual(roomFor({ g: { physics: { boxFree: () => false } } }, ent), false);
});

test('stepShrink fast-paths normal idle entities and steps active beam through shrink and grow with nudge and tones', () => {
  const applied = [], pops = [], tones = [];
  const ent = { id: 2, body: { x: 0, y: 0, z: 0, h: 1.7 } };
  const slot = { shrink: createShrink(), factors: null, beamUntil: 0 };
  const sp = {
    g: { time: 10, physics: { boxFree: () => true } },
    _beam: new Set(),
    _sin: {},
    slot: () => slot,
    _id: (e) => e.id,
    _applyF: (e, f) => applied.push(f),
    _room: (e) => roomFor(sp, e),
    _point: (e) => ({ x: e.body.x, y: e.body.y + 0.85, z: e.body.z }),
    _pop: (p, b, sh) => pops.push({ p, b, sh }),
    _tone: (t) => tones.push(t),
  };

  // Fast path: untouched normal state
  stepShrink(sp, ent, 0.05);
  assert.equal(applied.length, 1);
  assert.equal(applied[0].capsule, 1);

  // Expose entity to beam until it shrinks
  sp._beam.add(2);
  for (let i = 0; i < 60; i++) {
    stepShrink(sp, ent, 0.05);
    if (slot.shrink.phase === 'small') break;
  }
  assert.equal(slot.shrink.phase, 'small');
  assert.ok(pops.some((p) => p.sh === true), 'shrink event emits pop');
  assert.ok(tones.some((t) => t.f1 > t.f0), 'shrink event emits tone');

  // Block current spot so regrow nudges entity to side spot
  sp._beam.clear();
  sp.g.physics.boxFree = (x) => x > 1;
  for (let i = 0; i < 300; i++) {
    stepShrink(sp, ent, 0.1);
    if (slot.shrink.phase === 'normal') break;
  }
  assert.equal(slot.shrink.phase, 'normal');
  assert.ok(ent.body.x > 1, 'entity nudged to free side spot on grow');
  assert.ok(tones.some((t) => t.f1 < t.f0), 'grow event emits tone');
});

test('beamFrom applies local beam hits, pings remote victims with rate limiting, and records fpBeam index', () => {
  const sent = [], noted = [];
  const player = {
    id: 1,
    body: { x: 0, y: 0, z: 0, h: 1.7 },
    eyePos: (v) => v.set(0, 1.5, 0),
    aimDir: (v) => v.set(0, 0, -1),
  };
  const slot = { beamFrame: -1, beamTip: new THREE.Vector3() };
  const sp = {
    g: {
      time: 5,
      player,
      physics: { raycast: () => false },
      roster: {
        isMine: (id) => id === 2,
        hostile: (a, b) => a !== b,
        rayHit: () => ({ c: { id: 2, ent: { remote: false } }, zone: 'body', t: 8, point: { x: 0, y: 1.2, z: -8 } }),
      },
    },
    _v: new THREE.Vector3(),
    _phit: {},
    _beam: new Set(),
    _beamAt: new Map(),
    _fpBeam: -1,
    slot: () => slot,
    _muzzle: (_e, v) => v.set(0.2, 1.3, -0.3),
    _noteBeam: (...a) => { noted.push(a); return noted.length - 1; },
    _pingBeam: (c, sid) => pingBeam(sp, c, sid),
    _send: (...a) => sent.push(a),
  };

  // Local enemy hit adds to sp._beam
  beamFrom(sp, player, 1, 0);
  assert.equal(sp._beam.has(2), true);
  assert.equal(sp._fpBeam, 0);
  assert.equal(slot.beamTip.z, -8);

  // Remote enemy hit triggers rate-limited pingBeam
  const remoteC = { id: 3, ent: { remote: true } };
  sp.g.roster.rayHit = () => ({ c: remoteC, zone: 'body', t: 10, point: { x: 0, y: 1.2, z: -10 } });
  beamFrom(sp, player, 1, 0);
  assert.equal(sent.length, 1);

  // Immediate repeat within FX.beamSend is suppressed
  beamFrom(sp, player, 1, 0);
  assert.equal(sent.length, 1);

  // After FX.beamSend elapsed, another ping is sent
  sp.g.time += FX.beamSend + 0.01;
  beamFrom(sp, player, 1, 0);
  assert.equal(sent.length, 2);
});
