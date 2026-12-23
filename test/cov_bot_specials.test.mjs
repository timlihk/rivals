// Unit tests for src/bot_specials.js: rankOf, hookAngle, thinkSpecials, shrinkHeld and watchDrone.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { rankOf, hookAngle, thinkSpecials, shrinkHeld, watchDrone } from '../src/bot_specials.js';
import { AI_SPECIALS as T, SHRINK } from '../src/config_specials.js';
import { DIFFICULTY } from '../src/config.js';
import { DRONEHUNT } from '../src/config_bot_dronehunt.js';

function makeBot(over = {}) {
  const slot = { drone: { cooldown: 5, phase: 'idle', present: false, pos: { x: 0, y: 0, z: 0 } } };
  const bot = {
    id: 2,
    team: 1,
    current: 'ar',
    yaw: 0,
    pitch: 0,
    piloting: false,
    forceGun: null,
    switchCd: 0,
    specialReady: 0,
    specialSpawn: 0,
    specialUses: { shrink: 0, drone: 0, grapple: 0 },
    specialReturn: 'ar',
    lifeShrinks: 0,
    droneReady: 0,
    _specThink: 0,
    shrinkBody: 1,
    diff: DIFFICULTY.hard,
    body: { x: 0, y: 0, z: 0, h: 1.7, onGround: true },
    path: null,
    pi: 0,
    weapons: {},
    weaponTimers: [],
    gun: { react: 0, burstLeft: 3 },
    model: { setGun: (id) => { bot._modelGun = id; } },
    eye: (out) => out.set(bot.body.x, bot.body.y + 1.5, bot.body.z),
    senses: {
      visible: true,
      dist: 6,
      hurtT: -999,
      focusId: 1,
      focus: { ent: { shrinkBody: 1 } },
      mem: { valid: false, reached: false, x: 0, y: 0, z: -20, age: () => 1 },
    },
    game: {
      time: 30,
      physics: { raycast: () => false, los: () => true },
      specials: {
        _v: new THREE.Vector3(),
        allowed: () => true,
        slot: () => slot,
        dronePose: () => null,
      },
    },
    ...over,
  };
  return { bot, slot };
}

test('rankOf derives rank from diff.label or falls back to difficulty flags', () => {
  assert.equal(rankOf({ diff: DIFFICULTY.easy }), 'ROOKIE');
  assert.equal(rankOf({ diff: DIFFICULTY.normal }), 'VETERAN');
  assert.equal(rankOf({ diff: DIFFICULTY.hard }), 'ELITE');
  assert.equal(rankOf({ diff: { simple: true } }), 'ROOKIE');
  assert.equal(rankOf({ diff: { simple: false, suppressFire: true } }), 'ELITE');
  assert.equal(rankOf({ diff: { simple: false, suppressFire: false } }), 'VETERAN');
});

test('hookAngle finds an elevated hookable ledge along the route and aims toward it', () => {
  const { bot } = makeBot();
  // No path or airborne -> false
  assert.equal(hookAngle(bot), false);
  bot.path = [{ x: 0, z: -10, h: T.hookRise + 2 }];
  bot.body.onGround = false;
  assert.equal(hookAngle(bot), false);
  bot.body.onGround = true;

  // Flat path or out-of-range horizontal distance -> false
  bot.path = [{ x: 0, z: -10, h: 0.2 }, { x: 0, z: -(T.grappleMin * 0.5), h: T.hookRise + 2 }];
  assert.equal(hookAngle(bot), false);

  // Elevated ledge in range with valid raycast hit sets yaw and pitch
  const dist = (T.grappleMin + T.grappleMax) / 2;
  const ledgeH = T.hookRise + 2;
  bot.path = [{ x: 0, z: -dist, h: ledgeH }];
  bot.game.physics.raycast = (_ox, _oy, _oz, _dx, _dy, _dz, len, hit) => {
    hit.t = len * 0.95;
    return true;
  };
  assert.equal(hookAngle(bot), true);
  assert.ok(Math.abs(bot.yaw) < 1e-6, 'facing -Z gives yaw ~ 0');
  assert.ok(bot.pitch > 0, 'aiming upward at ledge');
});

test('thinkSpecials arms shrink/grapple on eligible ticks, respects guards and returns to previous weapon', () => {
  const prevRand = Math.random;
  Math.random = () => 0; // force branch selection when eligible
  try {
    const { bot } = makeBot();

    // Arms shrink when target visible, within shrinkKeep range and full-sized
    thinkSpecials(bot, 0.1);
    assert.equal(bot.current, 'shrink');
    assert.equal(bot._modelGun, 'shrink');
    assert.equal(bot.specialReturn, 'ar');
    assert.equal(bot.specialUses.shrink, 1);
    assert.equal(bot.lifeShrinks, 1);
    assert.equal(bot.gun.burstLeft, 0);
    assert.equal(shrinkHeld(bot), true);

    // While switchCd > 0 and allowed, keeps special equipped
    thinkSpecials(bot, 0.1);
    assert.equal(bot.current, 'shrink');

    // When switchCd expires, returns to specialReturn ('ar')
    bot.switchCd = 0;
    thinkSpecials(bot, 0.1);
    assert.equal(bot.current, 'ar');
    assert.equal(shrinkHeld(bot), false);

    // Shrunk bot (< 0.75) cannot hold or choose specials
    bot.current = 'shrink';
    bot.switchCd = 5;
    bot.shrinkBody = 0.5;
    thinkSpecials(bot, 0.1);
    assert.equal(bot.current, 'ar');

    // Grapple branch when not visible and hookAngle succeeds
    bot.shrinkBody = 1;
    bot.specialReady = 0;
    bot._specThink = 0;
    bot.senses.visible = false;
    const dist = (T.grappleMin + T.grappleMax) / 2;
    bot.path = [{ x: 0, z: -dist, h: T.hookRise + 2 }];
    bot.game.physics.raycast = (_ox, _oy, _oz, _dx, _dy, _dz, len, hit) => { hit.t = len * 0.95; return true; };
    thinkSpecials(bot, 0.1);
    assert.equal(bot.current, 'grapple');
    assert.equal(bot._hookArm, true);
    assert.equal(bot.specialUses.grapple, 1);
  } finally {
    Math.random = prevRand;
  }
});

test('watchDrone is off while DRONEHUNT is on (src/bot_dronehunt.js aims at drones then)', () => {
  const { bot } = makeBot();
  bot.game.specials.dronePose = () => ({ x: 3, y: 4, z: -5 });
  assert.equal(DRONEHUNT.enabled, true);
  assert.equal(watchDrone(bot, new THREE.Vector3()), false);
});

test('watchDrone (DRONEHUNT off) copies pose only on even (floor(time)+id) parity with LOS', (t) => {
  DRONEHUNT.enabled = false;
  t.after(() => { DRONEHUNT.enabled = true; });
  const { bot } = makeBot();
  const out = new THREE.Vector3();

  // No pose -> false
  assert.equal(watchDrone(bot, out), false);

  // Even parity (30 + 2 = 32) with LOS -> true and copies pose
  bot.game.specials.dronePose = () => ({ x: 3, y: 4, z: -5 });
  assert.equal(watchDrone(bot, out), true);
  assert.deepEqual([out.x, out.y, out.z], [3, 4, -5]);

  // Odd parity (31 + 2 = 33) -> false
  bot.game.time = 31;
  assert.equal(watchDrone(bot, out), false);

  // Blocked LOS -> false
  bot.game.time = 30;
  bot.game.physics.los = () => false;
  assert.equal(watchDrone(bot, out), false);
});
