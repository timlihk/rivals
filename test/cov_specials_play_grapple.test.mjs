// Unit tests for src/specials_play_grapple.js: ropeTone, escapeSpot, pullRope, applyRopeDv, vaultHint, hookHit, hooked, yank, moveYank, botGrapple and remoteYanks.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  ropeTone, escapeSpot, pullRope, applyRopeDv, vaultHint, fillGrapple,
  hookHit, hooked, yank, moveYank, botGrapple, remoteYanks, playRopeTones,
} from '../src/specials_play_grapple.js';
import { GRAPPLE } from '../src/config_specials.js';
import { createGrapple } from '../src/special_grapple.js';

const close = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) <= eps, `${a} != ${b}`);

test('ropeTone maps known events and escapeSpot picks a 2m perpendicular sidestep', () => {
  for (const type of ['fire', 'fly', 'attach', 'stick', 'reel', 'release', 'pull']) {
    const t = ropeTone(type);
    assert.ok(t && t.dur > 0 && t.gain > 0, `expected tone for ${type}`);
  }
  assert.equal(ropeTone('silent'), null);

  // Pull along +X -> escape 2 m along +Z
  const spot = escapeSpot({ x: 10, z: 5 }, { x: 4, z: 0 });
  close(spot.x, 10);
  close(spot.z, 7);

  // Zero pull stays finite
  const zero = escapeSpot({ x: 1, z: 2 }, { x: 0, z: 0 });
  assert.ok(Number.isFinite(zero.x) && Number.isFinite(zero.z));
});

function makeSp() {
  const hits = [], sent = [], pops = [], tones = [];
  const player = {
    id: 1,
    alive: true,
    pilotLocked: false,
    vaulter: { active: false, nearLedge: false },
    body: { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, h: 1.7 },
    eyeY: () => 1.5,
    eyePos: (v) => v.set(0, 1.5, 0),
    aimDir: (v) => v.set(0, 0, -1),
  };
  const enemy = {
    id: 2,
    alive: true,
    remote: false,
    stunT: 0,
    brain: {},
    body: { x: 0, y: 0, z: -10, vx: 0, vy: 0, vz: 0, h: 1.7 },
  };
  const remoteEnemy = {
    id: 3,
    alive: true,
    remote: true,
    stunT: 0,
    body: { x: 0, y: 0, z: -12, vx: 0, vy: 0, vz: 0, h: 1.7 },
  };
  const rosterMap = new Map([
    [1, { id: 1, ent: player }],
    [2, { id: 2, ent: enemy }],
    [3, { id: 3, ent: remoteEnemy }],
  ]);
  const slot1 = { grapple: createGrapple(), factors: { canGrapple: true } };
  const sp = {
    g: {
      state: 'live',
      time: 20,
      arsenal: { current: 'grapple' },
      input: { vaultHintSet: false, setVaultHint(v) { this.vaultHintSet = v; } },
      physics: { raycast: () => false },
      roster: {
        get: (id) => rosterMap.get(id) || null,
        isMine: (id) => id === 1 || id === 2,
        rayHit: () => null,
      },
      hit: (...a) => hits.push(a),
    },
    slots: new Map([[1, slot1]]),
    remote: new Map(),
    ropeDv: { x: 0, y: 0, z: 0 },
    _near: false,
    _did: new Set(),
    _gin: {},
    _v: new THREE.Vector3(),
    _hitPt: new THREE.Vector3(),
    _aim: new THREE.Vector3(),
    _origin: new THREE.Vector3(),
    _pos: new THREE.Vector3(),
    _vel: new THREE.Vector3(),
    _phit: {},
    _ray: () => null,
    allowed: () => true,
    _id: (e) => e.id,
    slot: (e) => sp.slots.get(e.id),
    _muzzle: (_e, v) => v.set(0.2, 1.3, -0.3),
    _point: (e) => new THREE.Vector3(e.body.x, e.body.y + 0.85, e.body.z),
    _pop: (p, b) => pops.push({ p, b }),
    _tone: (t) => tones.push(t),
    _send: (...a) => sent.push(a),
    _aimBot: () => new THREE.Vector3(0, 0, -1),
    _eyeBot: (e) => sp._v.set(e.body.x, e.body.y + 1.5, e.body.z),
    _fillGrapple: (gin, ent, inp, fire, blk) => fillGrapple(sp, gin, ent, inp, fire, blk),
    _hookHit: (ent) => hookHit(sp, ent),
    _hooked: (ent) => hooked(sp, ent),
    _yank: (sh, sid, out) => yank(sp, sh, sid, out),
    _moveYank: (vic, sh, dt) => moveYank(sp, vic, sh, dt),
    _tones: (evs, b) => playRopeTones(sp, evs, b),
  };
  return { sp, player, enemy, remoteEnemy, slot1, hits, sent, pops, tones };
}

test('applyRopeDv adds velocity when not vaulting and zeroes ropeDv either way; vaultHint notifies input', () => {
  const { sp, player } = makeSp();
  sp.ropeDv = { x: 2, y: 3, z: -4 };
  applyRopeDv(sp, player);
  assert.deepEqual([player.body.vx, player.body.vy, player.body.vz], [2, 3, -4]);
  assert.deepEqual(sp.ropeDv, { x: 0, y: 0, z: 0 });

  // While vaulting, velocity is suppressed and ropeDv still cleared
  player.vaulter.active = true;
  sp.ropeDv = { x: 5, y: 5, z: 5 };
  applyRopeDv(sp, player);
  assert.deepEqual([player.body.vx, player.body.vy, player.body.vz], [2, 3, -4]);
  assert.deepEqual(sp.ropeDv, { x: 0, y: 0, z: 0 });

  sp._near = true;
  vaultHint(sp, player);
  assert.equal(sp.g.input.vaultHintSet, true);
});

test('hookHit picks nearer of wall vs enemy (ignoring drones) and hooked tracks live enemy target', () => {
  const { sp, player, enemy, slot1 } = makeSp();
  sp._origin.set(0, 1.5, 0);
  sp._aim.set(0, 0, -1);

  // Wall at t=15, enemy at t=10 -> enemy wins
  sp.g.physics.raycast = (_ox, _oy, _oz, _dx, _dy, _dz, _max, out) => { out.t = 15; out.solid = { mat: 'metal' }; return true; };
  sp.g.roster.rayHit = () => ({ c: { id: 2 }, zone: 'body', t: 10, point: { x: 0, y: 1.2, z: -10 } });
  const hitEnemy = hookHit(sp, player);
  assert.equal(hitEnemy.tag, 'enemy');
  assert.equal(hitEnemy.id, 2);

  // Drone zone is skipped -> falls back to wall
  sp.g.roster.rayHit = () => ({ c: { id: 2 }, zone: 'drone', t: 5, point: { x: 0, y: 1.2, z: -5 } });
  const hitWall = hookHit(sp, player);
  assert.equal(hitWall.t, 15);
  assert.notEqual(hitWall.tag, 'enemy');

  // hooked returns null until grapple targets a live enemy
  assert.equal(hooked(sp, player), null);
  slot1.grapple = { ...slot1.grapple, kind: 'enemy', targetId: 2 };
  const h = hooked(sp, player);
  assert.equal(h.id, 2);
  close(h.y, enemy.body.y + enemy.body.h * 0.5);
  enemy.alive = false;
  assert.equal(hooked(sp, player), null);
});

test('yank, moveYank and remoteYanks damage/stun enemies, compute bot escape spots and deduplicate per tick', () => {
  const { sp, player, enemy, remoteEnemy, hits, sent } = makeSp();

  // Local enemy yank: stuns, calls g.hit, pulls victim toward shooter and sets bot escapeSpot
  sp._gin.dt = 0.05;
  yank(sp, player, 1, {
    phase: 'reeling',
    kind: 'enemy',
    enemy: { id: 2, dmg: 15, stun: 0.4 },
  });
  assert.equal(enemy.stunT, 0.4);
  assert.equal(hits.length, 1);
  assert.ok(enemy.body.z > -10, 'enemy pulled closer toward shooter at z=0');
  assert.ok(Number.isFinite(enemy.escapeX) && Number.isFinite(enemy.escapeZ));
  assert.equal(sp._did.has(2), true);

  // Remote enemy yank sends network hit instead of local g.hit
  yank(sp, player, 1, {
    phase: 'reeling',
    kind: 'enemy',
    enemy: { id: 3, dmg: 15 },
  });
  assert.equal(sent.length, 1);
  assert.equal(remoteEnemy.stunT, GRAPPLE.enemyStun);

  // remoteYanks pulls owned victim once and skips ids already in sp._did
  const zBefore = enemy.body.z;
  sp.remote.set(3, { sg: { kind: 'enemy', phase: 'reeling', targetId: 2 } });
  remoteYanks(sp, 0.05);
  assert.equal(enemy.body.z, zBefore, 'already in _did -> not yanked twice');

  sp._did.clear();
  remoteYanks(sp, 0.05);
  assert.notEqual(enemy.body.z, zBefore, 'pulled toward remote shooter once _did cleared');
});

test('pullRope and botGrapple step grapple reducer, emit tones/pops and apply velocity', () => {
  const { sp, player, slot1, tones } = makeSp();
  sp.g.physics.raycast = (_ox, _oy, _oz, _dx, _dy, _dz, _max, out) => { out.t = 8; out.solid = { mat: 'concrete' }; return true; };

  pullRope(sp, player, { btnPressed: [true], hit: () => false }, 0.05);
  assert.notEqual(slot1.grapple.phase, 'idle');
  assert.ok(tones.length >= 1);

  // Bot grapple fires when _hookArm is set and disarms it
  const botEnt = {
    id: 4,
    current: 'grapple',
    _hookArm: true,
    shrinkBody: 1,
    vaulter: { active: false },
    body: { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, h: 1.7 },
  };
  const bSlot = { grapple: createGrapple(), factors: { canGrapple: true } };
  sp.slots.set(4, bSlot);
  botGrapple(sp, botEnt, bSlot, 0.05);
  assert.equal(botEnt._hookArm, false);
  assert.notEqual(bSlot.grapple.phase, 'idle');
});
