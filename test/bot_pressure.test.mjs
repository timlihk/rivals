// Host-side pressure events, hidden-target information and physically reachable escape routes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Squad } from '../src/bot_squad.js';
import { chooseGoal } from '../src/bot_eval.js';
import { escapeStep } from '../src/bot_escape.js';
import { Gunner } from '../src/bot_aim.js';
import { Physics } from '../src/physics.js';
import { DIFFICULTY, WEAPONS } from '../src/config.js';
import { movementPhysics } from '../src/bot_collision.js';
import { soldier, stubBot, stubGame, run } from './helpers/bot_stub.mjs';

function encounter() {
  const g = stubGame(), bot = stubBot(g, 100, 0, 0, 0), foe = soldier(0, -10);
  g.roster.add({ id: 100, team: 0, kind: 'bot', ent: bot });
  g.roster.add({ id: 200, team: 1, kind: 'human', ent: foe });
  g.squad = new Squad(g);
  run(g, [bot], 0.1);
  return { g, bot, foe };
}

test('a round suppresses once after reaching the listener, with a clear lateral path', () => {
  const { g, bot } = encounter(), flight = { owner: 200, botPassMask: 0 };
  const pass = (length, victim) => g.squad.passingRound(flight, 0.4, 1.2, -10, 0, 0, 1, length, victim);
  pass(8);
  assert.equal(bot.senses.suppression, 0);
  g.los = () => false;
  pass(11);
  assert.equal(flight.botPassMask, 0);
  g.los = () => true;
  pass(11, bot.id);
  assert.equal(bot.senses.suppression, 0);
  pass(11);
  const first = bot.senses.suppression;
  assert.ok(first > 0);
  pass(12);
  assert.equal(bot.senses.suppression, first);
  flight.owner = bot.id; flight.botPassMask = 0;
  pass(12);
  assert.equal(bot.senses.suppression, first);
});

test('a hidden target cannot update its observed range, angle or elevation by moving', () => {
  const { g, bot, foe } = encounter();
  const tr = bot.senses.tracks.get(200);
  run(g, [bot], 2);
  assert.equal(tr.visible, true);
  const distance = tr.dist, angle = tr.angle;
  g.los = () => false;
  Object.assign(foe.body, { x: 50, y: 25, z: -100 });
  bot.senses._see(tr, 0.1, g.time);
  assert.equal(tr.dist, distance);
  assert.equal(tr.angle, angle);
  bot.senses.hurt(200);
  assert.equal(tr.mem.y, bot.body.y);
  assert.ok(Math.hypot(tr.mem.x, tr.mem.z) < 25);
});

test('severe damage triggers retreat on every difficulty and stops after reaching safety', () => {
  const c = { visible: true, spotted: true, hpFrac: 0.15, sinceHurt: 0, underFire: true,
    ammoFrac: 1, suppression: 0, memValid: true, memSeen: true, sinceSeen: 0, sinceVisible: 0 };
  for (const diff of Object.values(DIFFICULTY)) {
    assert.equal(chooseGoal(c, diff, 'engage'), 'retreat');
    assert.notEqual(chooseGoal({ ...c, retreated: true, inCover: true }, diff, 'engage'), 'retreat');
  }
});

test('a queued suppressive burst expires and never transfers to a specialty weapon', () => {
  const { bot } = encounter();
  bot.diff = DIFFICULTY.hard;
  const gun = new Gunner(bot);
  bot.current = 'ar';
  bot.weapons = { ar: { def: WEAPONS.ar }, flamer: { def: WEAPONS.flamer } };
  const m = bot.senses.mem;
  Object.assign(m, { valid: true, seen: true, sinceSeen: now => now });
  gun.suppLeft = 2;
  assert.equal(gun._suppressing(1), true);
  assert.equal(gun._suppressing(3), false);
  bot.current = 'flamer'; gun.suppLeft = 2;
  assert.equal(gun._suppressing(1), false);
  assert.equal(gun.suppLeft, 0);
});

test('escape picks a supported corridor inside the boundary and cancels the blocked route', () => {
  const floor = { minX: -3, maxX: 3, minZ: -3, maxZ: 3, minY: -1, maxY: 0 };
  const wall = { minX: 0.5, maxX: 1, minZ: -3, maxZ: 3, minY: 0, maxY: 3 };
  const physics = new Physics([floor, wall]);
  const bot = { body: { x: 0, y: 0, z: 0, h: 1.8, r: 0.34, vx: 0, vz: 0 },
    game: { physics, map: { bounds: floor }, time: 5 }, path: [{}], pathWant: {}, brain: { dest: {} } };
  assert.ok(escapeStep(bot, 1, 0));
  assert.ok(bot.escapeX < wall.minX - bot.body.r && Math.abs(bot.escapeZ) < 3);
  assert.equal(bot.pathWant, null);
  assert.equal(bot.path, null);
  assert.ok(bot.badDest && bot.escapeUntil > 5);
  const local = movementPhysics(bot, 1/60);
  assert.equal(local.solids[1], wall);
  physics.solids.pop();
  assert.equal(movementPhysics(bot, 1/60), local);
  assert.equal(local.solids.includes(wall), false);
  physics.solids.pop();
  assert.equal(escapeStep(bot, 1, 0), false, 'no landing floor');
});

test('repeated lateral movement against a wall triggers a new physical route', async () => {
  const { unstick } = await import('../src/bot_move.js');
  const floor = { minX: -10, maxX: 10, minZ: -10, maxZ: 10, minY: -1, maxY: 0 };
  const bot = { body: { x: 0, y: 0, z: 0, r: 0.34, h: 1.8, onGround: true }, yaw: 0,
    game: { time: 0, physics: new Physics([floor]), map: { bounds: floor } },
    brain: { dest: {} }, path: [{ x: 3, z: 0 }], pi: 0,
    senses: { hurtT: -Infinity, passT: -Infinity, mem: { valid: false } },
    sx: 0, sz: 0, sx3: 0, sz3: 0, stuckT: 0, stuckLongT: 0 };
  for (let i = 0; i < 120 && bot.path; i++) {
    bot.body.z = 0.28 * Math.sin(i / 5);
    bot.game.time += 1 / 30;
    unstick(bot, 1 / 30);
  }
  assert.equal(bot.path, null);
  assert.ok(bot.escapeUntil > bot.game.time);
});

test('a hard bot takes a flank when a teammate has the same visible target', async t => {
  const { Brain } = await import('../src/bot_brain.js');
  const { g, bot, foe } = encounter();
  run(g, [bot], 3);
  bot.diff = DIFFICULTY.hard;
  bot.current = 'm4a1';
  bot.weapons = { m4a1: { def: WEAPONS.m4a1, ammo: 30 } };
  const mate = stubBot(g, 101, 0, 2, 0);
  g.roster.add({ id: 101, team: 0, kind: 'bot', ent: mate });
  mate.senses.focus = { visible: true, ent: foe };
  mate.senses.focusId = 200;
  g.squad.frame++;
  const br = new Brain(bot), flank = { x: 10, z: -10, h: 0 };
  let destination;
  br._flankSpot = () => flank;
  br._go = n => { destination = n; return true; };
  t.mock.method(Math, 'random', () => 0.1);
  br._position();
  assert.equal(destination, flank);
  assert.equal(br.hold, false);
});

test('reload waits on the route to cover, then starts behind cover', async () => {
  const { Brain } = await import('../src/bot_brain.js');
  const { WeaponState } = await import('../src/weapon_state.js');
  const { g, bot } = encounter();
  bot.current = 'm4a1'; bot.weapons = { m4a1: new WeaponState('m4a1') };
  const st = bot.weapons.m4a1;
  st.ammo = 0;
  bot.path = [{ x: 0, z: 3 }]; bot.pi = 0;
  g.later = () => {}; g.audio = {};
  const br = new Brain(bot);
  br.coverNode = bot.path[0]; br.coverCheckT = 1;
  br._cover();
  assert.equal(st.reloading, false);
  bot.pi = 1; br.ctx.inCover = true;
  br._cover();
  assert.equal(st.reloading, true);
});

test('the first horizontal step after a vault stays on the raised landing slab', async () => {
  const { vaultStart } = await import('../src/move_vault.js');
  const { stepBotVault } = await import('../src/bot_hooks.js');
  const slab = { minX: -15, maxX: 5, minZ: -10, maxZ: 10, minY: 0, maxY: 0.45 };
  const phys = new Physics([slab]);
  const end = { x: 0, y: 0.44999999999999996, z: 0 };
  const plan = { ok: true, kind: 'vault', start: { x: -1, y: 0, z: 0 }, end, apex: { y: 1 },
    length: 1, dirX: 1, dirZ: 0, radius: 0.34, duration: 0.4 };
  const bot = { game: { time: 1 }, body: { r: 0.34, h: 1.8 }, vaultState: vaultStart(null, plan),
    vaultQuery: { boxFree: phys.boxFree.bind(phys) } };
  stepBotVault(bot, 0.4);
  bot.body.vx = 3;
  phys.move(bot.body, 1/30, 0.42);
  assert.ok(Math.abs(bot.body.x - 0.1) < 0.001);
});

test('a hit interrupts the trigger once per flinch recovery window', () => {
  const bot = { yaw: 0, game: { time: 0 }, diff: DIFFICULTY.normal };
  const gun = new Gunner(bot);
  gun.settleT = 1;
  gun.react = 0;
  gun.onHurt();
  assert.equal(gun.settleT, 0);
  assert.equal(gun.react, bot.diff.flinchPause);
  bot.game.time = 0.1;
  gun.react = 0;
  gun.onHurt();
  assert.equal(gun.react, 0);
  bot.game.time = 1;
  gun.onHurt();
  assert.equal(gun.react, bot.diff.flinchPause);
});
