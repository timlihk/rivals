// Item 7: ragdoll blast throw on lethal explosions + sleeping/settled corpse wakes and reacts to later blasts.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Corpse } from '../src/soldier_death.js';
import { Ragdoll, acquireRagdoll, releaseRagdoll } from '../src/soldier_ragdoll.js';
import { RAGDOLL } from '../src/soldier_config.js';
import { deathDir, deathInfo } from '../src/soldier_glue.js';
import { Physics } from '../src/physics.js';
import { blastRagdolls } from '../src/blast_impulse.js';

const FLOOR = { minX: -30, maxX: 30, minY: -1, maxY: 0, minZ: -30, maxZ: 30 };

// Minimal Corpse fixture with 13 particles standing upright around (x, 0, z), no GLB needed.
function makeStandingCorpse(x = 2, z = 0) {
  const c = Object.create(Corpse.prototype);
  c.rig = { scale: () => 1 };
  c.rd = acquireRagdoll(13, RAGDOLL.solver, (rd) => Corpse.prototype._build.call(c, rd));
  Corpse.prototype._bind.call(c, c.rd);
  const pts = [
    [x, 0.9, z - 0.1], [x, 0.9, z + 0.1], // HL, HR
    [x, 1.4, z - 0.18], [x, 1.4, z + 0.18], // SL, SR
    [x, 1.68, z], // HEAD
    [x, 1.15, z - 0.25], [x, 0.9, z - 0.25], // EL, WL
    [x, 1.15, z + 0.25], [x, 0.9, z + 0.25], // ER, WR
    [x, 0.48, z - 0.1], [x, 0.08, z - 0.1], // KL, FL
    [x, 0.48, z + 0.1], [x, 0.08, z + 0.1], // KR, FR
  ];
  for (let i = 0; i < 13; i++) {
    c.rd.pos[i * 3] = pts[i][0]; c.rd.pos[i * 3 + 1] = pts[i][1]; c.rd.pos[i * 3 + 2] = pts[i][2];
  }
  for (const s of c.rd.sticks) s.len = c.rd.dist(s.a, s.b);
  c.rd.prev.set(c.rd.pos);
  c.savedLens = Float32Array.from(c.rd.sticks, (s) => s.len);
  c.solids = [];
  c.centre = new THREE.Vector3(x, 1.1, z);
  c.restJoints = { pos: new Float32Array(39) };
  c.gun = null; c.gunDown = true; c.gunPos = new THREE.Vector3(); c.gunVel = new THREE.Vector3(); c.gunSpin = new THREE.Vector3(); c.gunContact = {};
  c.root = { position: new THREE.Vector3(x, 0, z) };
  c.env = {
    solidsNear: (px, py, pz, r, out) => { out.length = 0; out.push(FLOOR); return out; },
  };
  c.active = true; c.settled = false; c.t = 0; c.remainder = 0; c.fell = false; c.restReceived = false;
  c._limits = () => {};
  c._pose = () => {};
  return c;
}

test('7: sleeping/settled corpse wakes and moves radially away from a later nearby blast, blocked by solid cover', () => {
  const c = makeStandingCorpse(2, 0);
  // Settle corpse onto floor
  for (let i = 0; i < 450 && !c.settled; i++) c.update(1 / 60);
  assert.equal(c.settled, true, 'corpse settled');
  assert.equal(c.rd, null, 'ragdoll released to pool while asleep');
  const restX = (c.restJoints.pos[0] + c.restJoints.pos[3] + c.restJoints.pos[6] + c.restJoints.pos[9]) / 4;

  // Blocked by wall -> stays asleep
  const wallPhys = new Physics([FLOOR, { minX: 0.7, maxX: 1.3, minY: 0, maxY: 3, minZ: -5, maxZ: 5 }]);
  const blocked = c.blastImpulse(new THREE.Vector3(0, 0.2, 0), 6, 1.5, wallPhys);
  assert.equal(blocked, false, 'wall blocks wake impulse');
  assert.equal(c.settled, true);

  // Open blast at x=0 -> wakes corpse and pushes it in +x
  const openPhys = new Physics([FLOOR]);
  const woken = c.blastImpulse(new THREE.Vector3(0, 0.2, 0), 6, 1.5, openPhys);
  assert.equal(woken, true, 'nearby open blast wakes settled corpse');
  assert.equal(c.settled, false);
  assert.ok(c.rd && !c.rd.asleep);
  for (let i = 0; i < 45; i++) c.update(1 / 60);
  const afterX = (c.rd.pos[0] + c.rd.pos[3] + c.rd.pos[6] + c.rd.pos[9]) / 4;
  assert.ok(afterX > restX + 0.35, `woken corpse moved away from blast: ${restX.toFixed(2)} -> ${afterX.toFixed(2)}`);
  c.stop();
});

test('7: recent blast memory supplies blast direction and origin for peer puppet deaths', () => {
  const bot = {
    game: { time: 10 },
    body: { x: 4, y: 0, z: 0, vx: 0, vy: 0, vz: 0, onGround: true },
    lastImpact: null,
    _lastBlast: { x: 2, y: 0.3, z: 0, radius: 4.5, big: true, t: 9.95 },
  };
  const dir = deathDir(bot, { x: 0, z: 1 });
  assert.ok(dir.x > 0.99, `deathDir points away from blast (+x): ${dir.x}`);
  const info = deathInfo(bot, 'bazooka');
  assert.equal(info.blast, true);
  assert.ok(info.from && info.from.x === 2 && info.from.y === 0.3);
  assert.ok(info.power > 1.2, `big blast power boosted: ${info.power}`);
});

test('7: blastRagdolls dispatches blast wake to dead combatants in the roster', () => {
  const calls = [];
  const deadEnt = { alive: false, model: { blast: (...a) => calls.push(a) } };
  const aliveEnt = { alive: true, model: { blast: () => { throw new Error('must not call on living'); } } };
  const game = {
    time: 5,
    physics: new Physics([FLOOR]),
    roster: { list: [{ id: 100, ent: deadEnt }, { id: 101, ent: aliveEnt }] },
  };
  blastRagdolls(game, new THREE.Vector3(0, 0.2, 0), { radius: 4.5, big: true });
  assert.equal(calls.length, 1);
});
