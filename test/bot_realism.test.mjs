// Seeded unit tests for bot realism upgrades: lighting/shadow/muzzle-flash perception, occluded hearing,
// unseen-hit uncertainty, velocity lag, audio-event hook, recoil fatigue, distance/burst aim error,
// aim punch, cover-to-cover evaluators, pairs/lanes, reloading-teammate cover, corner slowdown, weave,
// and the live lean, vault, penetration and breakable-cover hooks.
import test from 'node:test';
import assert from 'node:assert/strict';
import { AI, BALLISTICS, DIFFICULTY, NOISE, WEAPONS } from '../src/config.js';
import { noticeTime, lightNoticeMul, occludedAudibility, unseenHitEstimate } from '../src/bot_perception.js';
import { Physics } from '../src/physics.js';
import { Memory } from '../src/bot_memory.js';
import { aimSigma, recoilFatigue, semiCadence, aimPunch } from '../src/bot_aim_math.js';
import { chooseGoal } from '../src/bot_eval.js';
import { reloadingMateNear, mateEngaging } from '../src/bot_team_math.js';
import { cornerSpeedMul, evasiveWeave } from '../src/bot_move.js';
import { BOT_HOOKS, BOT_TUNING, decideBotLean, stepBotLean, tryBotVault, stepBotVault, canPenetrateCover, coverFragilityPenalty } from '../src/bot_hooks.js';
import { soldier, stubBot, stubGame, run } from './helpers/bot_stub.mjs';

function makeRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const { easy, normal, hard } = DIFFICULTY;

test('perception: dim weather and shade slow noticing; muzzle flash speeds noticing in the dark', () => {
  const sun = lightNoticeMul('clear', true, false, BOT_TUNING);
  const shade = lightNoticeMul('clear', false, false, BOT_TUNING);
  const night = lightNoticeMul('night', false, false, BOT_TUNING);
  const nightFlash = lightNoticeMul('night', false, true, BOT_TUNING);
  assert.equal(sun, 1);
  assert.ok(shade > sun, 'shaded target takes longer to spot');
  assert.ok(night > shade, 'night slows spotting more than daytime shade');
  assert.ok(nightFlash < 0.7, 'muzzle flash in the dark makes target pop out');
  assert.ok(noticeTime(normal, AI, 0, 20, false, false, false, false, night) > noticeTime(normal, AI, 0, 20, false, false, false, false, sun));
});

test('hearing: wall occlusion attenuates quiet sounds sharply and gunshots mildly', () => {
  const stepOpen = occludedAudibility(NOISE.sprintStep, 9, 1, false, AI.loudShot, BOT_TUNING);
  const stepWall = occludedAudibility(NOISE.sprintStep, 9, 1, true, AI.loudShot, BOT_TUNING);
  assert.ok(stepOpen > 0.3 && stepWall === 0, 'sprint steps at 9 m blocked by wall');
  const shotOpen = occludedAudibility(NOISE.gunshot, 30, 1, false, AI.loudShot, BOT_TUNING);
  const shotWall = occludedAudibility(NOISE.gunshot, 30, 1, true, AI.loudShot, BOT_TUNING);
  assert.ok(shotWall > 0 && shotWall < shotOpen, 'gunshot still heard through wall but quieter');
});

test('unseen hit estimate: deterministic with seeded RNG, preserves rough direction without exact GPS leak', () => {
  const rng1 = makeRng(42), rng2 = makeRng(42);
  const a = { x: 0, z: 0, err: 0 }, b = { x: 0, z: 0, err: 0 };
  unseenHitEstimate(0, 0, 0, -50, 0.35, rng1, a);
  unseenHitEstimate(0, 0, 0, -50, 0.35, rng2, b);
  assert.deepEqual(a, b, 'seeded estimate is reproducible');
  assert.ok(a.z < 0, 'still points roughly toward north (-z)');
  assert.ok(Math.hypot(a.x, a.z + 50) > 1.5, 'does not leak exact sniper position');
  assert.ok(a.err >= 4);
});

test('velocity smoothing: perceived velocity lags behind a sudden strafe reversal', () => {
  const m = new Memory();
  m.setVelocity(4, 0);
  // Target instantly reverses from +4 to -4 m/s
  m.updateVelocity(-4, 0, 0.24, 1 / 60);
  assert.ok(m.vx > 3.0, 'still over-leading the previous direction after 1 frame');
  for (let i = 0; i < 30; i++) m.updateVelocity(-4, 0, 0.24, 1 / 60);
  assert.ok(m.vx < -2.5, 'catches up smoothly after ~0.5 s');
});

test('audio event hook: senses.onAudioEvent routes structured events cleanly and ignores invalid ones', () => {
  const game = stubGame();
  const bot = stubBot(game, 100, 0, 0, 0, 0);
  const foe = soldier(0, 10);
  game.roster.add({ id: 100, team: 0, kind: 'bot', owner: 1, ent: bot });
  game.roster.add({ id: 200, team: 1, kind: 'bot', owner: 1, ent: foe });
  game.los = () => false;
  run(game, [bot], 0.1);
  assert.equal(bot.senses.onAudioEvent({ kind: 'reload', x: 0, y: 0, z: 4, srcId: 200 }), true);
  run(game, [bot], bot.diff.reaction * 1.4 + 0.05);
  assert.ok(bot.senses.tracks.get(200).mem.valid, 'reload event within range creates memory');
  assert.equal(bot.senses.onAudioEvent({ kind: 'unknown', x: 0, z: 0 }), false);
  assert.equal(bot.senses.onAudioEvent(null), false);
});

test('aim: error grows with distance and burst length; recoil control degrades in long bursts', () => {
  const near = aimSigma(normal, AI, 0, 0, 5, 0, 10, 0, BOT_TUNING);
  const far = aimSigma(normal, AI, 0, 0, 5, 0, 45, 0, BOT_TUNING);
  const burst5 = aimSigma(normal, AI, 0, 0, 5, 0, 10, 5, BOT_TUNING);
  assert.ok(far > near * 1.2, 'distance adds angular error');
  assert.ok(burst5 > near * 1.25, 'burst bloom widens error');
  assert.ok(recoilFatigue(6, normal.recoilCtrl) > recoilFatigue(0, normal.recoilCtrl) * 1.7, 'recoil control degrades over burst');
  assert.ok(recoilFatigue(4, easy.recoilCtrl) > recoilFatigue(4, hard.recoilCtrl), 'elite controls recoil better than rookie');
  const rng = makeRng(7);
  assert.ok(semiCadence(40, WEAPONS.revolver, normal, rng) > semiCadence(5, WEAPONS.revolver, normal, makeRng(7)));
  const pn = { dy: 0, dp: 0 };
  aimPunch(1.8, normal.recoilCtrl, makeRng(9), pn);
  assert.ok(pn.dp > 0 && Number.isFinite(pn.dy));
});

test('tactics evaluators: unseen fire and prolonged open exposure drive VETERAN/ELITE into cover', () => {
  const base = {
    visible: false, spotted: false, memValid: true, memSeen: false, memAge: 0.2, memConf: 0.8, memReached: false,
    sinceSeen: 99, sinceVisible: 99, sinceHurt: 0.2, hpFrac: 0.75, reloading: false, ammoFrac: 0.8, suppression: 0.3, inCover: false,
    huntLeft: 0, retreated: false, far: false, exposedT: 0, burstsDone: 0, underUnseenFire: true,
  };
  assert.equal(chooseGoal(base, normal, 'patrol'), 'cover', 'shot from unseen direction dives to cover');
  const exposed = { ...base, visible: true, spotted: true, memSeen: true, sinceSeen: 0, underUnseenFire: false, hpFrac: 1, sinceHurt: 99, exposedT: 3.2, burstsDone: 2 };
  assert.equal(chooseGoal(exposed, normal, 'engage'), 'cover', 'drops back to cover after bursts in open');
  assert.equal(chooseGoal(exposed, easy, 'engage'), 'engage', 'ROOKIE keeps fighting simply');
});

test('team math: reloading mate detection and flanking trigger', () => {
  const mates = [
    { id: 100, x: 0, z: 0, reloading: false, focusId: 0 },
    { id: 101, x: 5, z: 0, reloading: true, focusId: 200 },
    { id: 102, x: 25, z: 0, reloading: true, focusId: 0 },
  ];
  assert.equal(reloadingMateNear(0, 0, mates, 3, 100, 12).id, 101);
  assert.equal(reloadingMateNear(0, 0, mates, 3, 101, 12), null, 'ignores self and too-far mate');
  assert.equal(mateEngaging(mates, 3, 100, 200), true);
  assert.equal(mateEngaging(mates, 3, 101, 200), false);
});

test('movement: corner slowdown and evasive weave', () => {
  assert.equal(cornerSpeedMul(0, -1, 5, 1, 0), 1, 'far from corner stays full speed');
  assert.equal(cornerSpeedMul(0, -1, 1, 0, -1), 1, 'straight ahead stays full speed');
  const sharp = cornerSpeedMul(0, -1, 0.8, 1, 0);
  assert.ok(sharp < 0.8 && sharp >= BOT_TUNING.cornerMinMul, 'sharp 90 deg corner slows down smoothly');
  const wv = { x: 0, z: 0 };
  evasiveWeave(0, -5, 1.0, 100, 0.85, wv);
  assert.ok(Math.abs(wv.z) < 1e-9 && Math.abs(wv.x) <= 0.86, 'weave is strictly perpendicular');
});

test('feature hooks: wall-cleared lean, physical vault, single-layer penetration and fragile cover', () => {
  // 1. Lean hook behind flag
  const physLean = {
    los: (ax) => ax > 0.25, // centre blocked, right lean (+x) has clear LOS
    boxFree: () => true,
  };
  const fakeBot = { alive: true, sliding: false, crouching: false, yaw: 0, lean: 0, body: { x: 0, y: 0, z: 0, onGround: true }, game: { physics: physLean } };
  assert.equal(BOT_HOOKS.lean, true);
  BOT_HOOKS.lean = false;
  assert.equal(decideBotLean(fakeBot, 0, 1.2, -10), 0, 'lean respects disabled flag');
  BOT_HOOKS.lean = true;
  try {
    assert.equal(decideBotLean(fakeBot, 0, 1.2, -10), 1, 'leans right around cover when flag enabled');
    const off = { x: 0, y: 0, z: 0 };
    stepBotLean(fakeBot, 1, 0.2, off);
    assert.ok(off.x > 0.2 && off.y < 0);
  } finally { BOT_HOOKS.lean = true; }

  const barrier = { minX:-1,maxX:1,minY:0,maxY:0.8,minZ:-0.85,maxZ:-0.52 };
  const floor = { minX:-5,maxX:5,minY:-1,maxY:0,minZ:-5,maxZ:5 };
  const vaultBot = { body:{x:0,y:0,z:0,r:0.34,vx:0,vz:-2,onGround:true},
    game:{time:1, physics:new Physics([barrier,floor]),map:{bounds:floor}} };
  assert.equal(tryBotVault(vaultBot,{x:0,z:-2}),true);
  while (vaultBot.vaultState.active) stepBotVault(vaultBot,1/60);
  assert.ok(vaultBot.body.z < barrier.minZ && vaultBot.body.onGround);

  // 4. Penetration hook blocks thick concrete, allows thin wood
  const woodBox = { minX: -1, maxX: 1, minY: 0, maxY: 2, minZ: -5.2, maxZ: -5.0, surface: 'wood' };
  const concBox = { minX: -1, maxX: 1, minY: 0, maxY: 2, minZ: -5.5, maxZ: -5.0, surface: 'concrete' };
  const makePhys = (box) => ({
    raycast: (ox, oy, oz, dx, dy, dz, max, hit) => { hit.t = 5.0; hit.solid = box; hit.nx=0; hit.ny=0; hit.nz=1; return true; },
    los: () => true,
  });
  assert.equal(canPenetrateCover(makePhys(woodBox), 0, 1.5, 0, 0, 1.5, -10, WEAPONS.ar), true, 'AR penetrates 0.2 m wood');
  assert.equal(canPenetrateCover(makePhys(concBox), 0, 1.5, 0, 0, 1.5, -10, WEAPONS.ar), false, 'never fires through concrete');

  // 5. Destructible cover fragility penalty
  const crate = { minX: -1, maxX: 1, minY: 0, maxY: 1.5, minZ: -2, maxZ: -1, surface: 'wood' };
  const dGame = {
    physics: { raycast: (ox, oy, oz, dx, dy, dz, max, hit) => { hit.t = 1; hit.solid = crate; return true; } },
    destruct: { byCollider: new Map([[crate, 0]]), state: { level: [1] } },
  };
  assert.ok(coverFragilityPenalty(dGame, 0, 1, 0, 0, 1, -10) > BOT_TUNING.fragileCoverPenalty, 'damaged breakable cover penalized');
});
