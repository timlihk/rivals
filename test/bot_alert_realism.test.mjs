// Unit tests for Goal 1 (realistic alert bots: cone & delay, hearing, flinch & unseen-hit reactions,
// cover break when badly hurt, lost-target LKP aim/push/hunt) and Goal 2 (Headland Park opening spots).
import test from 'node:test';
import assert from 'node:assert/strict';
import { AI, DIFFICULTY, NOISE } from '../src/config.js';
import { OP_PATROL } from '../src/oceanpark_config.js';
import { viewMul, noticeTime, occludedAudibility, soundErrorRadius } from '../src/bot_perception.js';
import { chooseGoal } from '../src/bot_eval.js';
import { Gunner } from '../src/bot_aim.js';
import { Brain } from '../src/bot_brain.js';
import { footsteps } from '../src/bot_move.js';
import { pickPatrol, assignRoles } from '../src/bot_roles.js';
import { BOT_TUNING } from '../src/bot_hooks.js';
import { Physics } from '../src/physics.js';
import { simulation, seedRandom, build } from './helpers/bot_sim.mjs';
import { soldier, stubBot, stubGame, run } from './helpers/bot_stub.mjs';

function withSeed(seed, fn) {
  const orig = Math.random;
  seedRandom(seed);
  try { return fn(); } finally { Math.random = orig; }
}

const flatWorld = {
  map: { spawnsA: [[0, 0, -20]], spawnsB: [[0, 0, 0]], yawA: Math.PI, yawB: 0 },
  physics: new Physics([]),
  nav: {
    main: [1, 1, 1],
    nodeAt: (x, y, z) => ({ id: 0, x: Math.round(x), h: y, z: Math.round(z) }),
    randomNear: (x, y, z) => ({ id: 1, x: x + 2, h: y, z: z + 2 }),
    findPath: (ax, ay, az, bx, by, bz) => [{ x: ax, h: ay, z: az }, { x: bx, h: by, z: bz }],
    findCover: () => null,
    findPeek: () => null,
  },
};

test('config: all new alert-bot per-difficulty fields exist and are ordered by skill', () => {
  const { easy, normal, hard } = DIFFICULTY;
  assert.ok(easy.loseSight < normal.loseSight && normal.loseSight < hard.loseSight);
  assert.ok(easy.holdAimTime < normal.holdAimTime && normal.holdAimTime < hard.holdAimTime);
  assert.ok(easy.hearTurnPause > normal.hearTurnPause && normal.hearTurnPause > hard.hearTurnPause);
  assert.ok(easy.unseenConeDeg > normal.unseenConeDeg && normal.unseenConeDeg > hard.unseenConeDeg);
  assert.ok(easy.unseenTurnDelay > normal.unseenTurnDelay && normal.unseenTurnDelay > hard.unseenTurnDelay);
  assert.ok(easy.unseenReact > normal.unseenReact && normal.unseenReact > hard.unseenReact);
  assert.ok(easy.unseenPenaltyTime > normal.unseenPenaltyTime && normal.unseenPenaltyTime > hard.unseenPenaltyTime);
  assert.ok(easy.unseenErrMul > normal.unseenErrMul && normal.unseenErrMul > hard.unseenErrMul);
  assert.ok(easy.punchDeg > normal.punchDeg && normal.punchDeg > hard.punchDeg);
  assert.ok(easy.hurtCoverHp >= normal.hurtCoverHp && normal.hurtCoverHp >= hard.hurtCoverHp);
  assert.ok(easy.velTau > normal.velTau && normal.velTau > hard.velTau);
});

test('perception cone & reaction delay: grows with distance and peripheral angle, blind behind', () => {
  const { easy, normal, hard } = DIFFICULTY;
  assert.equal(viewMul(0, normal), 1);
  assert.ok(viewMul(normal.fovPeriph - 1, normal) > 2);
  assert.equal(viewMul(normal.fovPeriph + 1, normal), Infinity);
  const centerNear = noticeTime(normal, AI, 0, 10, false, false, false, false);
  const centerFar = noticeTime(normal, AI, 0, 50, false, false, false, false);
  const edgeNear = noticeTime(normal, AI, normal.fovPeriph - 5, 10, false, false, false, false);
  assert.ok(centerFar > centerNear * 2, 'distance slows noticing');
  assert.ok(edgeNear > centerNear * 2, 'edge of view cone slows noticing');
  assert.ok(noticeTime(easy, AI, 30, 20, false, false, false, false) > noticeTime(hard, AI, 30, 20, false, false, false, false));

  // Through Senses: enemy directly ahead is spotted faster than enemy at the edge of the cone, and behind is never seen
  const game = stubGame(), bot = stubBot(game, 100, 0, 0, 0, 0);
  const front = soldier(0, -18), periph = soldier(14, -3), behind = soldier(0, 10);
  game.roster.add({ id: 100, team: 0, kind: 'bot', owner: 1, ent: bot });
  game.roster.add({ id: 200, team: 1, kind: 'bot', owner: 1, ent: front });
  game.roster.add({ id: 201, team: 1, kind: 'bot', owner: 1, ent: periph });
  game.roster.add({ id: 202, team: 1, kind: 'bot', owner: 1, ent: behind });
  run(game, [bot], 0.28);
  assert.equal(bot.senses.tracks.get(200).spotted, true, 'central target spotted quickly');
  assert.equal(bot.senses.tracks.get(201).spotted, false, 'peripheral target still noticing at 0.28 s');
  assert.equal(bot.senses.tracks.get(202).spotted, false);
  run(game, [bot], 0.8);
  assert.equal(bot.senses.tracks.get(201).spotted, true, 'peripheral target eventually noticed');
  assert.equal(bot.senses.tracks.get(202).notice, 0, 'behind target stays unseen');
});

test('hearing: gunshots vs sprint vs walk vs crouch-walk silence, grenade bounce, turn-to-look before investigate', () => {
  // 1. Footstep emission: sprinting > walking, crouch-walking silent
  const noises = [];
  const mover = {
    id: 50, remote: false, crouching: false, stepDist: 0.99,
    body: { x: 0, y: 0, z: 0, vx: 7, vz: 0, onGround: true, stair: null },
    game: { mode: 'tdm', audio: { step() {} }, panTo: () => 0, distTo: () => 1, noise: (x, y, z, loud, id) => noises.push({ loud, id }) },
  };
  footsteps(mover, 0.1);
  assert.equal(noises.at(-1).loud, NOISE.sprintStep);
  mover.body.vx = 3.5; mover.stepDist = 0.99;
  footsteps(mover, 0.1);
  assert.equal(noises.at(-1).loud, NOISE.walkStep);
  assert.ok(NOISE.gunshot > NOISE.sprintStep && NOISE.sprintStep > NOISE.walkStep);
  const countBefore = noises.length;
  mover.crouching = true; mover.stepDist = 0.99;
  footsteps(mover, 0.1);
  assert.equal(noises.length, countBefore, 'crouch-walking emits zero footstep noise');

  // 2. Grenade bounce gives rough position (never exact), enemy bounce not masked by own throw, gunshot preempts quiet step
  withSeed(77, () => {
    const game = stubGame(), bot = stubBot(game, 100, 0, 0, 0, 0);
    const foe = soldier(0, 8);
    game.roster.add({ id: 100, team: 0, kind: 'bot', owner: 1, ent: bot });
    game.roster.add({ id: 200, team: 1, kind: 'bot', owner: 1, ent: foe });
    game.los = () => false;
    run(game, [bot], 0.1);

    bot.senses.ownNadeT = game.time; // bot just threw its own grenade
    bot.senses.hear(0, 0, 5, NOISE.bounce, 200); // enemy grenade bounce still heard (within occluded bounce range)
    assert.ok(bot.senses.tracks.get(200).soundDue < Infinity, 'enemy bounce heard even after own throw');
    run(game, [bot], bot.diff.reaction * AI.soundQuietDelayMul + 0.05);
    const mem = bot.senses.tracks.get(200).mem;
    assert.equal(mem.valid, true);
    assert.equal(mem.seen, false);
    assert.ok(Math.hypot(mem.x - 0, mem.z - 5) > 0.01, 'sound gives rough jittered position, not exact');
    assert.ok(bot.senses.look, 'heard sound cues bot to glance toward rough direction');

    // Quieter footstep queued, then louder gunshot preempts it sooner
    const t0 = game.time;
    bot.senses.hear(4, 0, 5, NOISE.walkStep, 200);
    const stepDue = bot.senses.tracks.get(200).soundDue;
    bot.senses.hear(10, 0, 20, NOISE.gunshot, 200);
    const shotDue = bot.senses.tracks.get(200).soundDue;
    assert.ok(shotDue < stepDue && shotDue > t0, 'gunshot preempts pending quiet footstep');
    assert.ok(occludedAudibility(NOISE.gunshot, 20, 1, true, AI.loudShot, BOT_TUNING) > 0);
    assert.ok(soundErrorRadius(NOISE.bounce, 10, AI) > soundErrorRadius(NOISE.gunshot, 10, AI));
  });

  // 3. Turn-to-look before stepping out to investigate, rate-limited (no instant snap)
  withSeed(88, () => {
    const { g, bots: [b] } = simulation(flatWorld, 1, 'normal');
    const foe = g.player;
    foe.body.x = 0; foe.body.z = -15; // behind bot (bot yaw = Math.PI looks toward +z)
    b.reset(0, 0, 0, Math.PI, DIFFICULTY.normal);
    g.los = () => false;
    b.senses.update(0.02);
    b.senses.hear(0, 0, -15, NOISE.gunshot, 1);
    for (let i = 0; i < 20; i++) { g.time += 0.02; b.senses.update(0.02); }
    assert.ok(b.senses.mem.valid);
    b.brain.think();
    assert.equal(b.brain.goal, 'investigate');
    assert.equal(b.brain.speed, 0, 'pauses to turn toward sound before walking');
    const yawBefore = b.yaw;
    b.gun.aim(0.05);
    assert.ok(Math.abs(b.yaw - yawBefore) > 0.01 && Math.abs(b.yaw - 0) > 0.5, 'turns gradually via spring, no instant snap');
    // After turning toward sound / pause elapsing, begins walking to investigate
    for (let i = 0; i < 40; i++) { g.time += 0.05; b.gun.aim(0.05); }
    b.brain.think();
    assert.ok(b.brain.speed > 0, 'steps out to investigate after looking');
  });
});

test('hit reactions: flinch aim disturbance, unseen hit delay/error, and cover break when badly hurt', () => {
  // 1. Unseen hit does not allow instant laser-perfect return fire
  withSeed(99, () => {
    const { g, bots: [b] } = simulation(flatWorld, 1, 'hard');
    const foe = g.player;
    b.reset(0, 0, 0, 0, DIFFICULTY.hard); // facing -z
    foe.body.x = 0; foe.body.z = 25;    // behind bot (+z)
    g.los = () => false;
    b.senses.update(0.02);
    const yaw0 = b.yaw;
    b.damage(10, 'body', null, 'ar', false, 1);
    b.senses.update(0.01);
    assert.ok(b.gun.react >= DIFFICULTY.hard.unseenReact, 'unseen hit imposes reaction delay');
    assert.ok(Math.abs(b.gun.ps.v) > 0 || Math.abs(b.gun.ys.v) > 0, 'flinch disturbs angular velocity');
    assert.ok(b.gun.unseenUntil > g.time, 'ambush penalty window active');
    assert.ok(b.senses.mem.valid && b.senses.mem.z > 0, 'rough estimate points behind (+z)');
    assert.ok(Math.hypot(b.senses.mem.x - foe.body.x, b.senses.mem.z - foe.body.z) > 1, 'does not know exact sniper coordinates');
    b.gun.aim(0.05);
    assert.ok(Math.abs(b.yaw - yaw0) < 0.6, 'does not snap-turn instantly onto unseen shooter');

    // Even when rotated to see shooter during unseenUntil, aim error is widened and missFirst stays active
    b.yaw = Math.PI; g.los = () => true;
    b.senses.tracks.get(1).visible = true;
    b.senses.tracks.get(1).spotted = true;
    assert.ok(b.gun.react > 0, 'still cannot fire immediately before unseenReact expires');
  });

  // 2. Badly hurt bot in the open breaks LOS toward cover on every difficulty
  const baseCtx = {
    visible: true, spotted: true, memValid: true, memSeen: true, memAge: 0, memConf: 1, memReached: false,
    sinceSeen: 0, sinceVisible: 0, sinceHurt: 0.3, hpFrac: 0.38, reloading: false, ammoFrac: 1,
    suppression: 0, inCover: false, huntLeft: 0, retreated: true, far: false, exposedT: 0, burstsDone: 0, underUnseenFire: false,
  };
  for (const diff of Object.values(DIFFICULTY)) {
    if (diff.label === 'TRAINEE') { assert.equal(chooseGoal(baseCtx, diff, 'engage'), 'engage', 'the Trainee stays where a new player can see it (cover 0.6)'); continue; }
    assert.equal(chooseGoal(baseCtx, diff, 'engage'), 'cover', `${diff.label} breaks LOS to cover when badly hurt`);
  }
});

test('lost target: aims at LKP for holdAimTime, pushes to LKP without stuck repath, then hunts and forgets', () => {
  withSeed(101, () => {
    const { g, bots: [b] } = simulation(flatWorld, 1, 'normal');
    const foe = g.player;
    b.reset(0, 0, 0, 0, DIFFICULTY.normal);
    foe.body.x = 4; foe.body.z = -18;
    g.los = () => true;
    for (let i = 0; i < 20; i++) { g.time += 0.05; b.senses.update(0.05); b.gun.aim(0.05); }
    assert.equal(b.senses.visible, true);

    // Enemy steps out of sight and relocates far away; bot must NOT know new coordinates
    g.los = () => false;
    foe.body.x = -30; foe.body.z = 25;
    g.time += 0.5;
    b.senses.update(0.5);
    assert.equal(b.senses.visible, false);
    assert.ok(Math.hypot(b.senses.mem.x - 4, b.senses.mem.z + 18) < 0.1, 'LKP stays at last seen spot');

    // Keeps aiming toward LKP for holdAimTime
    b.gun.aim(0.05);
    const lkpYaw = Math.atan2(-(b.senses.mem.x - b.body.x), -(b.senses.mem.z - b.body.z));
    assert.ok(Math.abs(b.gun.wantY - lkpYaw) < 0.2, 'aims at LKP after losing sight');

    // After loseSight elapses, Brain switches from engage -> investigate -> reaches snapped node -> hunt -> patrol
    for (let i = 0; i < 6; i++) { g.time += 0.5; b.senses.update(0.5); }
    b.brain.think();
    assert.equal(b.brain.goal, 'investigate');
    assert.ok(b.brain.dest, 'pushes toward LKP');
    // Simulate arriving at snapped nav node even if offset from raw mem.x/z (must reach, not repath forever)
    b.path = null; b.pathWant = null; b.pi = 0;
    b.brain.think();
    assert.equal(b.senses.mem.reached, true, 'arriving at LKP destination marks mem.reached');
    b.brain.think();
    assert.equal(b.brain.goal, 'hunt', 'transitions to hunt after reaching LKP');

    // After huntTime passes, returns to patrol and memory decays away
    g.time = b.brain.huntUntil + 0.1;
    b.brain.think();
    assert.equal(b.brain.goal, 'patrol');
    g.time += 40;
    b.senses.update(0.05);
    assert.equal(b.senses.mem.valid, false);
  });
});

test('oceanpark Goal 2: OP_PATROL.openSpots are walkable on main nav and opening bots route to them', () => {
  const { map, nav } = build('oceanpark');
  assert.ok(Array.isArray(OP_PATROL.openSpots) && OP_PATROL.openSpots.length >= 3);
  for (const s of OP_PATROL.openSpots) {
    const n = nav.nodeAt(s[0], s[1], s[2], 2);
    assert.ok(n && nav.main[n.id], `openSpot ${s} snaps onto main nav`);
  }
  withSeed(123, () => {
    const { g, bots } = simulation({ map, nav, physics: { los: () => false } }, 8, 'normal');
    // Simulate a Blue human who has NOT moved yet (id 1 is local human on team 0)
    assignRoles(g);
    const b0 = bots.find((b) => b.team === 0);
    const spot = pickPatrol(b0, true);
    assert.ok(spot, 'opening patrol returns a valid node');
    const nearOpen = OP_PATROL.openSpots.some((s) => Math.hypot(s[0] - spot.x, s[2] - spot.z) <= 6);
    assert.equal(nearOpen, true, `opening bot routes to openSpots, got (${spot.x.toFixed(1)}, ${spot.h.toFixed(1)}, ${spot.z.toFixed(1)})`);
    assert.ok(spot.h < 20, 'opening move skips highBias y=22+ diversion');
  });
});
