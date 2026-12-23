// The vault / mantle wiring of the local player (src/player_vault.js, src/player.js): the collision query
// adapter over the game's own Physics with synthetic colliders, and the integration from input to state
// transitions (a move starting, running, landing, aborting, being refused).
import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import { Physics } from '../src/physics.js';
import { PLAYER, STAMINA } from '../src/config.js';
import { MOVE, REAL_MOVE } from '../src/config_move.js';
import { VAULT, detectVault } from '../src/move_vault.js';
import { LEAN_MOVE } from '../src/move_lean.js';
import { makeVaultQuery, landingOk, pathFree, VaultCtl } from '../src/player_vault.js';
import { Player } from '../src/player.js';
import { directionalBaseSpeed } from '../src/move_natural.js';
import { useLegacyStandardProfile, useDefaultStandardProfile } from './helpers/standard_profile.mjs';

const DT = 1 / 60;
const box = (x0, y0, z0, x1, y1, z1, extra) => ({ minX: x0, minY: y0, minZ: z0, maxX: x1, maxY: y1, maxZ: z1, surface: 'stone', ...extra });
const FLOOR = box(-30, -1, -30, 30, 0, 30);
// a wall across the way (yaw 0 looks down -z): its face is 0.7 m ahead of the body centre
const WALL = (h, thick = 0.4, face = -0.7) => box(-5, 0, face - thick, 5, h, face);
// a ledge to climb onto
const LEDGE = box(-5, 0, -6, 5, 1.6, -0.7);

function fakeInput(down = [], pressed = []) {
  const held = new Set(down), hitNow = new Set(pressed);
  return {
    keys: { has: (c) => held.has(c) },
    down: (c) => held.has(c),
    hit: (c) => hitNow.has(c),
    mdx: 0, mdy: 0, wheel: 0, touch: false,
    fireLocks: [],
    setFireLock(on) { this.fireLocks.push(on); },
    release() { hitNow.clear(); },
  };
}

// a game stub with the pieces the player and the move touch
function makeGame(solids, bounds = null) {
  const sounds = { jump: 0, land: 0, noise: 0 };
  return {
    physics: new Physics([FLOOR, ...solids]),
    map: bounds ? { bounds } : null,
    audio: { jump() { sounds.jump++; }, land() { sounds.land++; }, step() {} },
    noise() { sounds.noise++; },
    onPlayerHurt() {}, onPlayerDeath() {},
    myId: 1, state: 'live', time: 0, sounds,
  };
}

function makePlayer(solids, bounds) {
  const game = makeGame(solids, bounds);
  const p = new Player(game);
  p.reset(0, 0, 0, 0);
  const input = fakeInput();
  for (let i = 0; i < 20; i++) p.update(DT, input, { fov: 80, sens: 1, invertY: false }); // settle on the floor
  return { p, game, input, step: (n = 1, inp = input) => { for (let i = 0; i < n; i++) { p.update(DT, inp, { fov: 80, sens: 1, invertY: false }); inp.release(); } } };
}

// ------------------------------------------------------------------ the collision query adapter

test('the query adapter answers ray casts and box tests from Physics', () => {
  const q = makeVaultQuery(new Physics([FLOOR, WALL(0.9)]));
  assert.equal(q.raycast(0, 0.45, 0, 0, 0, -1, 3), 0.7, 'distance to the wall face');
  assert.equal(q.raycast(0, 0.45, 0, 0, 0, 1, 3), 3, 'maxDist when nothing is hit');
  assert.equal(q.raycast(0, 2, 0, 0, -1, 0, 5), 2, 'down onto the floor');
  assert.equal(q.boxFree(0, 0.02, 0, 0.34, 1.8), true, 'standing room');
  assert.equal(q.boxFree(0, 0.02, -0.7, 0.34, 1.8), false, 'inside the wall');
});

test('the adapter leaves Physics alone: a bullet-pass collider stops the body but not the probe ray', () => {
  const glass = box(-5, 0, -1.2, 5, 2, -1.1, { bulletPass: true });
  const q = makeVaultQuery(new Physics([FLOOR, glass, WALL(0.9, 0.4, -1.5)]));
  assert.equal(q.raycast(0, 0.45, 0, 0, 0, -1, 3), 1.5, 'the ray passes the glass');
  assert.equal(q.boxFree(0, 0.02, -1.15, 0.3, 1.8), false, 'the body does not');
});

test('the detector finds a vault and a mantle through the adapter', () => {
  const body = { x: 0, y: 0, z: 0, r: PLAYER.radius, h: PLAYER.height, onGround: true };
  const vault = detectVault(body, 0, { vx: 0, vz: 0 }, makeVaultQuery(new Physics([FLOOR, WALL(0.9)])));
  assert.equal(vault.ok, true);
  assert.equal(vault.kind, 'vault');
  const mantle = detectVault(body, 0, { vx: 0, vz: 0 }, makeVaultQuery(new Physics([FLOOR, LEDGE])));
  assert.equal(mantle.ok, true);
  assert.equal(mantle.kind, 'mantle');
});

// a kerb in front of the wall: the detector probes the face above it and plans the vault, but the feet
// have not risen over the kerb when the capsule reaches it
const KERB_WALL = WALL(0.9), KERB = box(-2, 0, -0.5, 2, 0.3, -0.42);

test('pathFree refuses a path something stands in the way of, and accepts a clear one', () => {
  const body = { x: 0, y: 0, z: 0, r: PLAYER.radius, h: PLAYER.height, onGround: true };
  const clearWorld = new Physics([FLOOR, WALL(0.9)]), plan = detectVault(body, 0, { vx: 0, vz: 0 }, makeVaultQuery(clearWorld));
  assert.equal(plan.ok, true);
  assert.equal(pathFree(plan, makeVaultQuery(clearWorld)), true, 'a clear path');
  // the same plan in a world with a railing just short of the landing: the landing itself is still free,
  // but the capsule comes down through the railing on its way there (hkcentral has these)
  const railWorld = new Physics([FLOOR, WALL(0.9), box(-2, 0.3, -1.25, 2, 2.1, -1.19)]);
  assert.equal(landingOk(plan, railWorld, PLAYER.radius, null), true, 'the landing is fine');
  assert.equal(pathFree(plan, makeVaultQuery(railWorld)), false, 'the way there is not');
  // a kerb in front of the wall: the detector plans it, the rise clips the kerb
  const kerbWorld = new Physics([FLOOR, KERB_WALL, KERB]), kerb = detectVault(body, 0, { vx: 0, vz: 0 }, makeVaultQuery(kerbWorld));
  assert.equal(kerb.ok, true, 'the detector still plans it');
  assert.equal(landingOk(kerb, kerbWorld, PLAYER.radius, null), true, 'and the landing is fine');
  assert.equal(pathFree(kerb, makeVaultQuery(kerbWorld)), false, 'the rise clips the kerb');
});

test('a blocked path turns the press into an ordinary jump instead of a move that stops in the air', () => {
  const { p, step } = makePlayer([KERB_WALL, KERB]);
  step(1, fakeInput([], ['Space']));
  assert.equal(p.vaulter.active, false, 'no move');
  assert.equal(p.vaulter.refused, 'path');
  step(3);
  assert.ok(p.body.y > 0.05, 'the normal jump ran, y ' + p.body.y);
  assert.equal(p.body.onGround, false, 'and it is an ordinary jump, not a move cut short');
});

test('landingOk refuses a landing inside geometry or outside the map', () => {
  const physics = new Physics([FLOOR, WALL(0.9)]);
  const plan = detectVault({ x: 0, y: 0, z: 0, r: PLAYER.radius, onGround: true }, 0, { vx: 0, vz: 0 }, makeVaultQuery(physics));
  assert.equal(landingOk(plan, physics, PLAYER.radius, null), true);
  assert.equal(landingOk(plan, physics, PLAYER.radius, { minX: -1, maxX: 1, minZ: -1, maxZ: 1 }), false, 'off the map');
  const inside = { ...plan, end: { x: 0, y: 0, z: -0.9 } };
  assert.equal(landingOk(inside, physics, PLAYER.radius, null), false, 'inside the wall');
});

// ------------------------------------------------------------------------- the integration

test('a jump press at a low wall starts a vault that carries the body over it', () => {
  const { p, input, step, game } = makePlayer([WALL(0.9)]);
  const input2 = fakeInput([], ['Space']);
  step(1, input2);
  assert.equal(p.vaulter.active, true, 'the move runs');
  assert.equal(p.vaulter.state.kind, 'vault');
  assert.equal(p.body.onGround, false, 'the move owns the body');
  assert.equal(game.sounds.jump, 1, 'one effort sound');
  let frames = 1, peak = 0;
  while (p.vaulter.active && frames < 200) { step(1); frames++; peak = Math.max(peak, p.body.y); }
  assert.equal(p.vaulter.state.ended, 'done');
  assert.ok(p.body.z < -1.2, 'landed beyond the wall, z ' + p.body.z);
  assert.ok(peak > 0.9, 'feet cleared the top, peak ' + peak);
  assert.equal(game.sounds.land, 1, 'a landing sound');
  assert.equal(p.vaultPhase, 0, 'no phase once the move is over');
  step(3);
  assert.equal(p.body.onGround, true, 'standing on the far side');
  assert.ok(Math.hypot(p.body.vx, p.body.vz) > 0.5 || p.body.z < -1.2, 'the landing keeps the body moving or settled');
  assert.equal(input.fireLocks[input.fireLocks.length - 1], false, 'the fire lock is off again');
});

test('the weapon is lowered and firing is locked while the move runs', () => {
  const { p, step } = makePlayer([WALL(0.9)]);
  const input = fakeInput([], ['Space']);
  step(1, input);
  let locked = false, low = 0;
  for (let i = 0; i < 40 && p.vaulter.active; i++) { step(1, input); if (input.fireLocks[input.fireLocks.length - 1]) locked = true; low = Math.max(low, p.moveLow); }
  assert.ok(locked, 'fire / aim were locked at some point');
  assert.ok(low > VAULT.fireLock, 'the weapon came down, low ' + low);
  assert.equal(p.moveLow, 0, 'and comes back up');
  assert.equal(input.fireLocks[input.fireLocks.length - 1], false, 'the lock is released at the end');
});

test('a jump press with nothing to climb is an ordinary jump, and the move stays idle', () => {
  const { p, step } = makePlayer([]);
  const input = fakeInput([], ['Space']);
  step(1, input);
  assert.equal(p.vaulter.active, false);
  assert.equal(p.vaulter.state.ended, '');
  step(3, input);
  assert.ok(p.body.y > 0.05, 'the normal jump ran, y ' + p.body.y);
});

test('a second press right after a move is refused by the cooldown', () => {
  const { p, step } = makePlayer([WALL(0.9)]);
  step(1, fakeInput([], ['Space']));
  for (let i = 0; i < 200 && p.vaulter.active; i++) step(1);
  assert.equal(p.vaulter.state.ended, 'done');
  const before = p.body.z;
  step(1, fakeInput([], ['Space']));
  assert.equal(p.vaulter.active, false, 'cooldown');
  assert.ok(Math.abs(p.body.z - before) < 0.6, 'no second move');
});

test('C in the first part of a move aborts it and drops the player back', () => {
  const { p, step } = makePlayer([WALL(0.9)]);
  step(1, fakeInput([], ['Space']));
  step(4);
  assert.equal(p.vaulter.active, true);
  step(1, fakeInput([], ['KeyC']));
  assert.equal(p.vaulter.active, false);
  assert.equal(p.vaulter.state.ended, 'abort');
  step(30);
  assert.equal(p.body.onGround, true, 'back on the ground');
  assert.ok(p.body.z > -1.2, 'still on the near side, z ' + p.body.z);
});

test('no move while sliding (the slide owns the body), airborne, frozen or dead; death cancels a running one', () => {
  const { p, step } = makePlayer([WALL(0.9)]);
  // a slide in progress: the slide controller would overwrite p.sliding, so drive the move directly
  const ctl = new VaultCtl({ ...p, sliding: true });
  ctl.update(fakeInput([], ['Space']), DT);
  assert.equal(ctl.active, false, 'sliding');
  p.body.onGround = false; p.body.y = 2.5;
  step(1, fakeInput([], ['Space']));
  assert.equal(p.vaulter.active, false, 'airborne');
  for (let i = 0; i < 60 && !p.body.onGround; i++) step(1);
  assert.equal(p.body.onGround, true, 'landed again');
  p.frozen = true;
  step(1, fakeInput([], ['Space']));
  assert.equal(p.vaulter.active, false, 'frozen');
  p.frozen = false;
  step(1, fakeInput([], ['Space']));
  assert.equal(p.vaulter.active, true);
  p.alive = false;
  step(1);
  assert.equal(p.vaulter.active, false, 'cancelled by death');
  assert.equal(p.vaulter.state.ended, 'cancel');
});

test('a mantle climbs onto the ledge and stands on it', () => {
  const { p, step } = makePlayer([LEDGE]);
  step(1, fakeInput([], ['Space']));
  assert.equal(p.vaulter.state.kind, 'mantle');
  for (let i = 0; i < 200 && p.vaulter.active; i++) step(1);
  assert.equal(p.vaulter.state.ended, 'done');
  step(5);
  assert.ok(Math.abs(p.body.y - 1.6) < 0.05, 'standing on the ledge, y ' + p.body.y);
  assert.equal(p.body.onGround, true);
  assert.ok(p.body.z < -0.7, 'past the ledge face');
});

test('an exhausted player gets no move (the press falls back to a jump)', () => {
  const { p, step } = makePlayer([WALL(0.9)]);
  p.stamina.value = 0; p.stamina.exhausted = true;
  step(1, fakeInput([], ['Space']));
  assert.equal(p.vaulter.active, false);
  assert.ok(p.vaulter.state.ended === '' || p.vaulter.state.ended === 'cooldown');
});

test('a move costs stamina: a vault less than a mantle, and a jump costs what it always did', () => {
  const cost = (solids) => {
    const { p, step } = makePlayer(solids);
    const before = p.stamina.value;
    step(1, fakeInput([], ['Space']));
    assert.equal(p.vaulter.active, true);
    return before - p.stamina.value;
  };
  assert.equal(cost([WALL(0.9)]), MOVE.vaultCost);
  assert.equal(cost([LEDGE]), MOVE.mantleCost);
  assert.ok(MOVE.vaultCost < STAMINA.jumpCost && MOVE.mantleCost > MOVE.vaultCost);
});

// --------------------------------------------------------------------------------- the lean

test('the lean follows Q / E on the reducer and stops short of a wall', () => {
  const wall = box(0.9, 0, -5, 1.3, 3, 5); // 0.9 m to the right of the body centre (the head box is 0.16)
  const { p, step, game } = makePlayer([wall]);
  step(60, fakeInput(['KeyE']));
  const L = p.leanState;
  assert.ok(L.amount > 0.5 && L.amount < 1, 'clamped by the wall, amount ' + L.amount);
  assert.ok(Math.abs(p.lean - L.amount) < 1e-9, 'player.lean is the reducer amount');
  assert.ok(L.speedMul < 1 && L.spreadMul > 1, 'speed and spread multipliers');
  // the camera must be outside the wall with room to spare
  const eye = { x: p.body.x + p.leanX, y: p.body.y + p.eyeY(), z: p.body.z + p.leanZ };
  assert.ok(eye.x < 0.9 - 0.15, 'eye stays clear of the wall, x ' + eye.x);
  assert.equal(game.physics.boxFree(eye.x, eye.y - 0.15, eye.z, 0.12, 0.3), true, 'nothing solid at the eye');
  step(60, fakeInput([]));
  assert.equal(p.lean, 0, 'released');
});

test('an open space leans the full distance and holding a lean key still blocks the sprint', () => {
  const { p, step } = makePlayer([]);
  step(60, fakeInput(['KeyE']));
  assert.ok(Math.abs(p.lean - 1) < 1e-3, 'full lean, ' + p.lean);
  assert.ok(Math.abs(p.leanX - LEAN_MOVE.dist) < 1e-3, 'eye offset ' + p.leanX);
  step(30, fakeInput(['KeyE', 'ShiftLeft', 'KeyW']));
  assert.equal(p.sprinting, false, "today's rule: no sprint while a lean key is held");
});

test('the lean is dropped while airborne (and the reducer reports the cancel)', () => {
  const { p, step } = makePlayer([]);
  step(30, fakeInput(['KeyE']));
  assert.ok(p.lean > 0.9);
  p.body.y = 8; p.body.onGround = false;
  step(20, fakeInput(['KeyE']));
  assert.equal(p.leanState.cancelled, true);
  assert.ok(p.lean < 0.05, 'airborne cancels, ' + p.lean);
});

// ------------------------------------------------------------------- the game around the move

test('the query follows the game when a new map replaces its Physics', () => {
  const { p, game, step } = makePlayer([]);         // an empty world: nothing to climb
  step(1, fakeInput([], ['Space']));
  assert.equal(p.vaulter.active, false);
  assert.equal(p.vaulter.refused, 'none', 'nothing in front of the player');
  for (let i = 0; i < 60; i++) step(1);              // land again
  game.physics = new Physics([FLOOR, WALL(0.9)]);    // a map load builds a new Physics (src/main.js)
  step(1, fakeInput([], ['Space']));
  assert.equal(p.vaulter.active, true, 'the move sees the new world, refused: ' + p.vaulter.refused);
});

test('a refused request says why: a detector reason, the landing or the stamina', () => {
  const open = makePlayer([]);
  open.step(1, fakeInput([], ['Space']));
  assert.equal(open.p.vaulter.refused, 'none');
  const tired = makePlayer([WALL(0.9)]);
  tired.p.stamina.value = 0; tired.p.stamina.exhausted = true;
  tired.step(1, fakeInput([], ['Space']));
  assert.equal(tired.p.vaulter.refused, 'stamina');
  const boxed = makePlayer([WALL(0.9), box(-2, 0, -2.2, 2, 3, -1.4)]); // a wall right behind the first one: no landing
  boxed.step(1, fakeInput([], ['Space']));
  assert.equal(boxed.p.vaulter.active, false);
  assert.notEqual(boxed.p.vaulter.refused, '');
});

test('with MOVE.autoVault a sprint into a vaultable obstacle starts the move without a jump press', () => {
  const { p, step } = makePlayer([WALL(0.9)]);
  p.body.z = 3;                                  // 3.7 m from the wall face, looking at it
  const sprint = fakeInput(['KeyW', 'ShiftLeft']);
  MOVE.autoVault = true;
  try {
    let started = false;
    for (let i = 0; i < 180 && !started; i++) { step(1, sprint); started = p.vaulter.active; }
    assert.equal(started, true, 'the move started on its own, refused: ' + p.vaulter.refused);
    assert.equal(p.vaulter.state.kind, 'vault');
  } finally { MOVE.autoVault = false; }
  // and without the option the same sprint only runs into the wall
  const q = makePlayer([WALL(0.9)]);
  q.p.body.z = 3;
  for (let i = 0; i < 180 && !q.p.vaulter.active; i++) q.step(1, fakeInput(['KeyW', 'ShiftLeft']));
  assert.equal(q.p.vaulter.active, false, 'no move without a jump press');
});

test('dying during a move frees the hands: the fire lock and the phase are cleared', () => {
  const { p, step, input } = makePlayer([WALL(0.9)]);
  step(1, fakeInput([], ['Space']));
  step(3);
  assert.equal(input.fireLocks[input.fireLocks.length - 1], true, 'locked while the move runs');
  p.alive = false;
  step(1);
  assert.equal(p.vaulter.active, false);
  assert.equal(p.vaultPhase, 0, 'no phase to replicate for a dead player');
  assert.equal(input.fireLocks[input.fireLocks.length - 1], false, 'the lock is released');
});

test('ADS auto-lean needs a corner, manual lean overrides it, and a long parallel wall stays neutral', () => {
  const {p} = makePlayer([box(-3,0,-2,0.1,3,-0.7)]);
  const ads = fakeInput(); ads.btn = [false,false,true]; ads.touch = true;
  const settings={autoLean:true,fov:80,sens:1};
  p.update(DT,ads,settings);
  assert.equal(p.lean,0); // alternate fire alone is not ADS
  p.ads=1;
  for(let i=0;i<40;i++) p.update(DT,ads,settings);
  assert.ok(p.lean>.99);
  const manual=fakeInput(['KeyQ']);manual.btn=ads.btn;manual.touch=true;
  for(let i=0;i<40;i++) p.update(DT,manual,settings);
  assert.ok(p.lean<-.99);
  const parallel=makePlayer([box(.48,0,-6,2,3,6)]);
  assert.equal(parallel.p._corner(0,1),0);
});

test('sprint auto-vault leaves a high mantle for an explicit jump', () => {
  const {p,game,step}=makePlayer([LEDGE]);
  game.settings={autoVault:true};p.body.z=2;
  for(let i=0;i<65;i++)step(1,fakeInput(['KeyW','ShiftLeft']));
  assert.equal(p.vaulter.active,false);assert.equal(p.body.y,0);
  step(1,fakeInput([],['Space']));
  assert.equal(p.vaulter.state.kind,'mantle');
});

describe('thumb walk under the legacy movement profile', () => {
  useLegacyStandardProfile();
  test('legacy movement profile: thumb walk preserves small radial inputs and eases to a stop through the regular body update', () => {
    const { p, step, input } = makePlayer([]);
    input.touch = true; input.moveX = 0.15; input.moveY = 0.20;
    step(30);
    assert.ok(Math.abs(p.speed - PLAYER.walk * 0.25) < 1e-8);
    assert.ok(Math.abs(p.body.vx / -p.body.vz - 0.75) < 1e-8);
    input.moveX = input.moveY = 0;
    step(); assert.ok(p.speed > 0 && p.speed < PLAYER.walk * 0.25);
    step(20); assert.equal(p.speed, 0);
  });
});

describe('thumb walk on the default (natural) Standard profile', () => {
  useDefaultStandardProfile();
  test('thumb walk keeps the small radial input on the directional walk speed and brakes to a stop', () => {
    const { p, step, input } = makePlayer([]);
    input.touch = true; input.moveX = 0.15; input.moveY = 0.20;
    step(30);
    // stick at 0.25 of full, 36.9 deg off forward: 0.25 x (0.8^2 x 5.0 forward + 0.6^2 x 4.5 sideways) m/s
    const want = 0.25 * directionalBaseSpeed(0.8, 0.6, REAL_MOVE);
    assert.ok(Math.abs(p.speed - want) < 1e-8, `speed ${p.speed} want ${want}`);
    assert.ok(Math.abs(p.body.vx / -p.body.vz - 0.75) < 1e-8);
    input.moveX = input.moveY = 0;
    step(); assert.ok(p.speed > 0 && p.speed < want);
    step(20); assert.equal(p.speed, 0);
  });
});
