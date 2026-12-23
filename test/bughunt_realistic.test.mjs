// Regression tests for Realistic preset defects (ballistics, penetration, friendly fire, bot/player state, HUD).
import test from 'node:test';
import assert from 'node:assert/strict';
import '../test/helpers/bot_sim.mjs';
import { Vector3 } from 'three';

const { WEAPONS } = await import('../src/config.js');
const { REAL_AIM, REAL_FLIGHT, RULE_PRESETS } = await import('../src/config_rules.js');
const { matchRules, STANDARD } = await import('../src/rules.js');
const { Ballistics } = await import('../src/ballistics.js');
const { realProfile, sampleQuad, trajectory } = await import('../src/ballistics_real.js');
const { createRealSway, realSwayStep } = await import('../src/aim_sway.js');
const { ammoShown } = await import('../src/hud_rules.js');
const { enterCover, leaveCover } = await import('../src/ballistics_cover.js');
const { Physics } = await import('../src/physics.js');
const { Roster } = await import('../src/combatants.js');
const { Bot } = await import('../src/bot.js');
const { Player } = await import('../src/player.js');
const { botCrouchStep, botRealSway } = await import('../src/bot_rules.js');

const real = matchRules('realistic');

test('Defect 3a: enterCover refuses zero-thickness/edge-graze contacts and leaveCover never turns a realistic round back into the exit face', () => {
  const b = {
    on: true, quad: true, x: 5, y: 1, z: 0, vx: 880, vy: 0, vz: 0, v0: 880, pace: 1, frac: 1, pens: 0,
    owner: 1, profile: { calibre: '5.56' }, cover: null,
  };
  const zeroBox = { minX: 5, maxX: 5, minY: 0, maxY: 2, minZ: -1, maxZ: 1, surface: 'glass' };
  const hit = { nx: -1, ny: 0, nz: 0 };
  assert.equal(enterCover(b, zeroBox, 'glass', hit, 1, 0, 0), false, 'zero-thickness contact must not enter cover (prevents infinite coverTime=0 loop)');
  assert.equal(b.cover, null);

  // Grazing exit deflection: velocity nearly tangent to exit face (+x) with bend along -x must not reverse dot(v, exitNormal)
  const graze = {
    quad: true, v0: 880, vx: 0.01, vy: 800, vz: 0,
    nx: 1, ny: 0, nz: 0, bend: 0.05, turn: Math.PI, cover: { surface: 'glass' },
  };
  leaveCover(graze);
  assert.ok(graze.vx * graze.nx + graze.vy * graze.ny + graze.vz * graze.nz > 0, 'exit velocity must stay outward from exit normal');
});

test('Defect 3b: realistic bullets live up to REAL_FLIGHT.life (2.4 s) and stacked thin surfaces terminate cleanly', () => {
  const R = new Roster();
  R.reset(1);
  const solids = [
    { minX: 10, maxX: 10.02, minY: 0, maxY: 3, minZ: -2, maxZ: 2, surface: 'glass' },
    { minX: 10.02, maxX: 10.04, minY: 0, maxY: 3, minZ: -2, maxZ: 2, surface: 'wood' },
    { minX: 10.04, maxX: 10.06, minY: 0, maxY: 3, minZ: -2, maxZ: 2, surface: 'glass' },
    { minX: 10.06, maxX: 10.08, minY: 0, maxY: 3, minZ: -2, maxZ: 2, surface: 'wood' },
  ];
  const phys = new Physics(solids);
  const game = {
    myId: 1, time: 0, state: 'live', mode: 'duel', mp: null,
    matchRules: real,
    roster: R,
    physics: phys,
    weather: { key: 'clear' },
    fx: { impact() {}, tracer() { return null; } },
    audio: { whiz() {} },
    hit() {},
  };
  const ballistics = new Ballistics(game);
  const b = ballistics.fire({
    origin: new Vector3(0, 1.5, 0),
    dir: new Vector3(1, 0, 0),
    def: WEAPONS.sniper,
    owner: 1,
    tracer: false,
  });
  for (let i = 0; i < 10; i++) ballistics.update(1 / 60);
  assert.equal(b.pens, 4, 'realistic round passes all 4 stacked flush thin surfaces cleanly');
  assert.ok(b.x > 10.1, 'bullet emerges past the stacked surfaces');

  // Realistic bullet flight lifetime check: 12-gauge pellet at 400 m/s stays alive past 1.6 s up to 2.4 s
  const longShot = ballistics.fire({
    origin: new Vector3(0, 100, 0),
    dir: new Vector3(-1, 0, 0), // away from solids
    def: WEAPONS.shotgun,
    owner: 1,
    tracer: false,
  });
  for (let i = 0; i < Math.round(1.8 * 60); i++) ballistics.update(1 / 60);
  assert.equal(longShot.on, true, 'realistic round must still be alive at 1.8 s (< REAL_FLIGHT.life)');
  for (let i = 0; i < Math.round(0.7 * 60); i++) ballistics.update(1 / 60);
  assert.equal(longShot.on, false, 'realistic round retires by REAL_FLIGHT.life (' + REAL_FLIGHT.life + ' s)');
});

test('Defect 4: teammate drones reflect friendly fire onto the shooter instead of taking drone damage', () => {
  const calls = [];
  const R = new Roster();
  R.reset(1);
  R.add({ id: 1, team: 0, kind: 'local', owner: 1, ent: { alive: true } });
  R.add({ id: 2, team: 0, kind: 'remote', owner: 2, ent: { alive: true } }); // teammate
  R.add({ id: 3, team: 1, kind: 'remote', owner: 3, ent: { alive: true } }); // enemy
  const game = {
    mode: 'tdm', myId: 1, state: 'live',
    matchRules: matchRules('realistic', true),
    roster: R,
    hit: (...args) => calls.push(args),
    arsenal: { hits: 0, heads: 0, dealt: 0 },
  };
  const self = { game, _flesh() {}, _reflect: Ballistics.prototype._reflect };
  const makeBullet = () => ({ def: WEAPONS.m4a1, dist: 10, frac: 1, dmgMul: 1, owner: 1, on: true, shot: 1 });
  const point = { x: 1, y: 2, z: 3 };

  // Hitting a teammate's drone under reflectFF must reflect to shooter (id 1) and NOT damage teammate drone (id 2)
  Ballistics.prototype._hit.call(self, makeBullet(), { c: R.get(2), zone: 'drone', t: 5, point }, 0, 1);
  assert.equal(calls.length, 1);
  assert.equal(calls[0][0], 1, 'shooter takes reflected damage');
  assert.equal(calls[0][2], 'body');
  assert.deepEqual(calls[0][6], { reflected: true });

  // Hitting an enemy drone under reflectFF still hits the enemy drone normally
  Ballistics.prototype._hit.call(self, makeBullet(), { c: R.get(3), zone: 'drone', t: 5, point }, 0, 1);
  assert.equal(calls.length, 2);
  assert.equal(calls[1][0], 3, 'enemy drone takes drone damage');
  assert.equal(calls[1][2], 'drone');
  assert.deepEqual(calls[1][6], { drone: true });
});

test('Defect 9: Bot.reset clears crouchEase and realSway, and Player._sway zeroes hipY/hipP in Standard', () => {
  const bot = {
    id: 100,
    game: {
      time: 5,
      matchRules: real,
      audio: { loop: () => ({ set() {} }) },
    },
    body: { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, onGround: true, h: 1.8 },
    diff: { simple: true, grenades: 0, label: 'ROOKIE' },
    weapons: { ar: { reset() {} } },
    spin: { reset() {} },
    lock: { reset() {} },
    slideS: {},
    glint: { hide() {} },
    senses: { reset() {} },
    brain: { reset() {} },
    gun: { reset() {} },
    groundView: {},
    movePose: {},
    reloadState: {},
    crouching: true,
    crouchT: 0,
    model: {
      dead: false,
      revive() {},
      setGun() {},
      update() {},
      root: { position: { set() {} }, updateMatrixWorld() {} },
    },
  };

  // Bot crouches and fires under Realistic
  for (let i = 0; i < 60; i++) bot.crouchT = botCrouchStep(bot, 1, 1 / 60);
  assert.ok(bot.crouchEase && bot.crouchT > 0.9, 'bot crouched to ~1');
  botRealSway(bot, REAL_AIM, { ads: 0, speed: 5, grounded: true }, WEAPONS.ar, new Vector3(0, 0, -1));
  assert.ok(bot.realSway, 'bot built realistic sway state');

  // Bot respawns / is reused from pool
  Bot.prototype.reset.call(bot, 0, 0, 0, 0);
  assert.equal(bot.crouchEase, null, 'crouchEase must be cleared on Bot.reset');
  assert.equal(bot.realSway, null, 'realSway must be cleared on Bot.reset');
  assert.equal(botCrouchStep(bot, 0, 1 / 60), 0, 'respawned standing bot must not snap back to crouched');

  // Player transitions from Realistic hip sway back to Standard
  const player = new Player({ matchRules: real, time: 0 });
  player.hipY = 0.015;
  player.hipP = -0.012;
  player.game.matchRules = STANDARD;
  player._sway(1 / 60);
  assert.equal(player.hipY, 0, 'Standard _sway clears stale hipY');
  assert.equal(player.hipP, 0, 'Standard _sway clears stale hipP');
});

test('Defect 10: extreme inputs in realistic ballistics/sway stay finite and ammoShown rejects future peekAt', () => {
  // 1. sampleQuad with v0 = 0
  const zeroV0 = { x: 0, y: 1, z: 0, vx: 0, vy: 0, vz: 0, k: 0.001, gravity: 9.81, windX: 0, windZ: 0, v0: 0 };
  const out0 = sampleQuad(zeroV0, 1 / 60, {});
  assert.equal(Number.isFinite(out0.pace), true, 'v0=0 must not produce NaN pace');
  assert.equal(out0.pace, 0);

  // 2. sampleQuad with dt = 0, -1, Infinity, NaN, and huge dt = 10 (hidden tab)
  const p = realProfile('5.56');
  for (const badDt of [0, -1, Infinity, NaN, 10]) {
    const s = { x: 0, y: 10, z: 0, vx: p.muzzleVel, vy: 0, vz: 0, k: p.k, gravity: 9.81, windX: 2, windZ: -1, v0: p.muzzleVel };
    const out = sampleQuad(s, badDt, {});
    assert.ok(Number.isFinite(out.x) && Number.isFinite(out.y) && Number.isFinite(out.vx) && Number.isFinite(out.pace),
      'sampleQuad must stay finite for dt=' + badDt);
    assert.ok(out.pace >= 0);
  }

  // 3. trajectory at range = 0 and straight up/down (+-PI/2)
  const atZero = trajectory(p, 0);
  assert.deepEqual(atZero, { t: 0, drop: 0, drift: 0, speed: p.muzzleVel }, 'range 0 returns muzzle state');

  const tStart = performance.now();
  assert.equal(trajectory(p, 100, { angle: Math.PI / 2 }), null, 'straight up returns null without spinning');
  assert.equal(trajectory(p, 100, { angle: -Math.PI / 2 }), null, 'straight down returns null without spinning');
  assert.ok(performance.now() - tStart < 100, 'vertical trajectory exits quickly');

  // 4. realSwayStep extreme dt
  for (const dt of [0, -1, Infinity, 60]) {
    const sw = createRealSway(0.2);
    realSwayStep(REAL_AIM, sw, { ads: 0, speed: 5, stamina: 0.5 }, dt);
    assert.ok(Number.isFinite(sw.x) && Number.isFinite(sw.y) && Number.isFinite(sw.amp), 'realSwayStep finite for dt=' + dt);
  }

  // 5. ammoShown when now < peekAt (negative age)
  assert.equal(ammoShown(RULE_PRESETS.realistic.hud, { now: 1, peekAt: 50, reloading: false, melee: false }), false,
    'future peekAt must not keep realistic ammo counter visible');
});
