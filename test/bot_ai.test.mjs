import test from 'node:test';
import assert from 'node:assert/strict';
import { AI, DIFFICULTY, WEAPONS, BALLISTICS } from '../src/config.js';
import { viewMul, noticeTime, noticeStep, audibility, soundErrorRadius, jitterXZ } from '../src/bot_perception.js';
import { Memory } from '../src/bot_memory.js';
import { chooseGoal, EVALUATORS, GOALS } from '../src/bot_eval.js';
import { springAxis, leadPoint, aimSigma, burstSize, burstPause, fireTolerance } from '../src/bot_aim_math.js';
import { NOISE } from '../src/config.js';
import { soldier, stubBot, stubGame, run } from './helpers/bot_stub.mjs';

const { easy, normal, hard } = DIFFICULTY;
const seq = (...v) => { let i = 0; return () => v[i++ % v.length]; };

test('difficulty presets keep their keys and labels and are ordered', () => {
  assert.deepEqual(Object.keys(DIFFICULTY), ['trainee', 'easy', 'normal', 'hard']);
  const tr = DIFFICULTY.trainee; // the level under Rookie (2026-12-26): slower and weaker in every number a new player feels
  assert.equal(tr.label, 'TRAINEE'); assert.equal(tr.rank, 'ROOKIE');
  assert.ok(tr.reaction > easy.reaction && tr.turn < easy.turn && tr.aimSigma > easy.aimSigma && tr.dmgMul < easy.dmgMul && tr.missFirst > easy.missFirst && tr.burstPause[0] > easy.burstPause[0]);
  assert.deepEqual([easy.label, normal.label, hard.label], ['ROOKIE', 'VETERAN', 'ELITE']);
  assert.ok(easy.notice > normal.notice && normal.notice > hard.notice);
  assert.ok(easy.aimSigma > normal.aimSigma && normal.aimSigma > hard.aimSigma);
  assert.ok(easy.dmgMul < normal.dmgMul && normal.dmgMul <= hard.dmgMul);
  assert.equal(easy.grenades, 0);
  assert.ok(easy.missFirst > 0);
});

test('view cone: central, peripheral (slower), blind behind', () => {
  assert.equal(viewMul(0, normal), 1);
  assert.equal(viewMul(normal.fovCentral, normal), 1);
  const edge = viewMul(normal.fovPeriph, normal);
  assert.ok(Math.abs(edge - normal.periph) < 1e-9);
  assert.ok(viewMul((normal.fovCentral + normal.fovPeriph) / 2, normal) > 1);
  assert.equal(viewMul(normal.fovPeriph + 1, normal), Infinity);
  assert.equal(viewMul(-170, hard), Infinity);
});

test('noticing time grows with distance and periphery, shrinks when recent / moving / alert', () => {
  const t10 = noticeTime(normal, AI, 0, 10, false, false, false, false);
  const t45 = noticeTime(normal, AI, 0, 45, false, false, false, false);
  assert.ok(t45 > t10 * 2);
  assert.ok(noticeTime(normal, AI, 80, 10, false, false, false, false) > t10);
  assert.ok(noticeTime(normal, AI, 0, 10, true, false, false, false) < t10);
  assert.ok(noticeTime(normal, AI, 0, 10, false, true, false, false) < t10);
  assert.ok(noticeTime(normal, AI, 0, 10, false, false, true, false) > t10);
  assert.ok(noticeTime(normal, AI, 0, 10, false, false, false, true) < t10);
  assert.equal(noticeTime(normal, AI, 170, 5, true, true, false, true), Infinity);
  assert.equal(noticeTime(normal, AI, 0, AI.viewRange + 1, false, false, false, false), Infinity);
  // rookie is much slower than elite at every range
  for (const d of [10, 25, 45]) assert.ok(noticeTime(easy, AI, 0, d, false, false, false, false) > 2.5 * noticeTime(hard, AI, 0, d, false, false, false, false));
});

test('notice accumulation reaches 1 after the noticing time and fades out of sight', () => {
  let acc = 0;
  for (let i = 0; i < 60; i++) acc = noticeStep(acc, 1 / 60, 2, AI);
  assert.ok(Math.abs(acc - 0.5) < 1e-6);
  for (let i = 0; i < 61; i++) acc = noticeStep(acc, 1 / 60, 2, AI);
  assert.equal(acc, 1);
  acc = noticeStep(0.5, 0.5, Infinity, AI);
  assert.ok(Math.abs(acc - (0.5 - AI.noticeDecay * 0.5)) < 1e-9);
  assert.equal(noticeStep(0.1, 10, Infinity, AI), 0);
});

test('hearing: distance attenuation, hearing multiplier, error grows with distance', () => {
  assert.equal(audibility(7, 8, 1), 0);
  assert.ok(audibility(7, 3, 1) > 0);
  assert.ok(audibility(60, 10, 1) > audibility(60, 40, 1));
  assert.equal(audibility(60, 45, 0.6), 0);
  assert.ok(soundErrorRadius(60, 40, AI) > soundErrorRadius(60, 5, AI));
  assert.ok(soundErrorRadius(7, 5, AI) > soundErrorRadius(60, 5, AI), 'footsteps are vaguer than a gunshot');
  const o = { x: 0, z: 0 };
  for (let i = 0; i < 50; i++) { jitterXZ(o, 3, 4, 2, Math.random); assert.ok(Math.hypot(o.x - 3, o.z - 4) <= 2 + 1e-9); }
});

test('memory: confidence decays, heard fades faster than seen, vaguer report does not overwrite', () => {
  const m = new Memory();
  assert.equal(m.confidence(0, AI), 0);
  m.sense(10, 0, 5, 0, true, 1, 0, AI);
  const seen5 = m.confidence(5, AI);
  assert.ok(seen5 < 1 && seen5 > 0.4);
  const h = new Memory();
  h.sense(10, 0, 5, 0, false, 1, 3, AI);
  assert.ok(h.confidence(5, AI) < seen5);
  // a footstep 1 m off right after a sighting keeps the sighting
  assert.equal(m.sense(11, 0, 5, 0.5, false, 0.3, 2, AI), false);
  assert.equal(m.x, 10); assert.equal(m.seen, true);
  // a fresh gunshot far away replaces it
  assert.equal(m.sense(30, 0, 5, 20, false, 0.9, 2, AI), true);
  assert.equal(m.x, 30); assert.equal(m.seen, false); assert.equal(m.seenT, 0);
  m.decay(200, AI);
  assert.equal(m.valid, false);
});

const ctx = (o) => ({
  visible: false, spotted: false, memValid: false, memSeen: false, memAge: 99, memConf: 0, memReached: false,
  sinceSeen: 99, sinceVisible: 99, sinceHurt: 99, hpFrac: 1, reloading: false, ammoFrac: 1, suppression: 0, inCover: false,
  huntLeft: 0, retreated: false, ...o,
});

test('evaluators: patrol with no knowledge, investigate a sound, engage a visible target', () => {
  assert.equal(chooseGoal(ctx({}), normal, 'patrol'), 'patrol');
  assert.equal(chooseGoal(ctx({ memValid: true, memConf: 0.6, memAge: 1 }), normal, 'patrol'), 'investigate');
  assert.equal(chooseGoal(ctx({ memValid: true, memReached: true, huntLeft: 5, memAge: 3 }), normal, 'investigate'), 'hunt');
  assert.equal(chooseGoal(ctx({ memValid: true, memReached: true, huntLeft: -1, memAge: 3 }), normal, 'hunt'), 'patrol');
  assert.equal(chooseGoal(ctx({ visible: true, spotted: true, memValid: true, memSeen: true, sinceSeen: 0, memAge: 0 }), normal, 'patrol'), 'engage');
  // spotted a moment ago but nothing in sight since: engage, and no endless peek shuffle after loseSight
  const justLost = { spotted: true, memValid: true, memSeen: true, memConf: 0.8, memAge: 1, sinceSeen: 0.4, inCover: false };
  assert.equal(chooseGoal(ctx({ ...justLost, sinceVisible: 0.4 }), normal, 'patrol'), 'engage');
  assert.equal(chooseGoal(ctx({ ...justLost, sinceVisible: AI.loseSight + 0.5 }), normal, 'engage'), 'investigate',
    'nothing in sight for loseSight s: go and look at the last known spot instead of peeking again');
});

test('evaluators: cover to reload / when suppressed, peek after, retreat only on easier levels', () => {
  const fight = { visible: true, spotted: true, memValid: true, memSeen: true, sinceSeen: 0, memAge: 0 };
  assert.equal(chooseGoal(ctx({ ...fight, reloading: true }), normal, 'engage'), 'cover');
  assert.equal(chooseGoal(ctx({ ...fight, suppression: 1.2 }), hard, 'engage'), 'cover');
  assert.equal(chooseGoal(ctx({ ...fight, suppression: 0.5 }), hard, 'engage'), 'engage', 'a few near misses do not send it running');
  // the rookie barely uses cover: keeps standing there reloading
  assert.equal(chooseGoal(ctx({ ...fight, reloading: true }), easy, 'engage'), 'engage');
  const hidden = { spotted: true, memValid: true, memSeen: true, sinceSeen: 3, memAge: 3, inCover: true };
  assert.equal(chooseGoal(ctx({ ...hidden, reloading: true }), normal, 'cover'), 'cover');
  assert.equal(chooseGoal(ctx({ ...hidden, spotted: false }), normal, 'cover'), 'peek');
  assert.equal(chooseGoal(ctx({ ...fight, hpFrac: 0.2 }), easy, 'engage'), 'retreat');
  assert.notEqual(chooseGoal(ctx({ ...fight, hpFrac: 0.2 }), hard, 'engage'), 'retreat');
  assert.notEqual(chooseGoal(ctx({ ...fight, hpFrac: 0.2, retreated: true }), easy, 'engage'), 'retreat');
  const out = {};
  chooseGoal(ctx({}), normal, 'patrol', out);
  assert.deepEqual(Object.keys(out).sort(), [...GOALS].sort());
  for (const k of GOALS) assert.equal(typeof EVALUATORS[k](ctx({}), normal), 'number');
});

test('aim spring lags, overshoots when under-damped, settles, respects max turn rate', () => {
  const s = { a: 0, v: 0 };
  springAxis(s, 1, 9, 0.6, 10, 0.05);
  assert.ok(s.a > 0 && s.a < 0.3, 'lags behind a step');
  let peak = 0;
  for (let i = 0; i < 120; i++) { springAxis(s, 1 - s.a, 9, 0.6, 10, 1 / 60); peak = Math.max(peak, s.a); }
  assert.ok(peak > 1.02, 'overshoots');
  assert.ok(Math.abs(s.a - 1) < 0.02, 'settles');
  const c = { a: 0, v: 0 };
  for (let i = 0; i < 120; i++) { springAxis(c, 1 - c.a, 9, 1.0, 10, 1 / 60); assert.ok(c.a < 1.001, 'critically damped does not overshoot'); }
  const f = { a: 0, v: 0 };
  springAxis(f, 3, 30, 0.7, 2, 0.1);
  assert.ok(Math.abs(f.v) <= 2 + 1e-9 && f.a <= 0.2 + 1e-9);
  const big = { a: 0, v: 0 };
  springAxis(big, 1, 13, 0.7, 10, 0.5);
  assert.ok(Number.isFinite(big.a) && Math.abs(big.a) < 2, 'stable with a long frame');
});

test('lead: aims ahead of a moving target by flight time, scaled by skill', () => {
  const o = { x: 0, y: 0, z: 0 }, ar = WEAPONS.ar;
  const t = leadPoint(o, 0, 1, 40, 5, 0, 40, ar, 1, BALLISTICS.gravity);
  assert.ok(t > 40 / ar.muzzleVel && t < 0.06);
  assert.ok(Math.abs(o.x - 5 * t) < 1e-9);
  assert.ok(o.y > 1, 'compensates drop');
  leadPoint(o, 0, 1, 40, 5, 0, 40, ar, 0, BALLISTICS.gravity);
  assert.equal(o.x, 0); assert.equal(o.y, 1);
  leadPoint(o, 0, 1, 2, 5, 0, 2, WEAPONS.knife, 1, BALLISTICS.gravity);
  assert.equal(o.x, 0);
});

test('aim error grows with target speed, own movement, suppression; shrinks as it settles', () => {
  const base = aimSigma(normal, AI, 0, 0, 10, 0);
  assert.ok(Math.abs(base - normal.aimSigma * Math.PI / 180) < 1e-9);
  assert.ok(aimSigma(normal, AI, 0.5, 0, 10, 0) > base);
  assert.ok(aimSigma(normal, AI, 0, 4, 10, 0) > base);
  assert.ok(aimSigma(normal, AI, 0, 0, 10, 1) > base);
  assert.ok(aimSigma(normal, AI, 0, 0, 0, 0) > aimSigma(normal, AI, 0, 0, 0.5, 0));
  assert.ok(aimSigma(easy, AI, 0, 0, 10, 0) > 2 * aimSigma(hard, AI, 0, 0, 10, 0));
});

test('bursts: taps at long range, longer bursts close, one round for semi-autos', () => {
  const ar = WEAPONS.ar;
  for (let i = 0; i < 20; i++) {
    const r = Math.random;
    assert.ok(burstSize(45, ar, normal, r) <= 2);
    assert.ok(burstSize(5, ar, normal, r) >= 5);
  }
  assert.equal(burstSize(5, WEAPONS.sniper, hard, seq(0.9)), 1);
  assert.ok(burstSize(5, ar, easy, seq(0)) < burstSize(5, ar, hard, seq(0)));
  assert.ok(burstPause(40, normal, seq(0.5)) > burstPause(5, normal, seq(0.5)));
  assert.ok(fireTolerance(0.3, 10, 0) > fireTolerance(0.3, 40, 0));
});

// ---------------------------------------------------------------- senses per target (team play, stub game)
// bot 100 (blue) at the origin looking towards -z; enemies 200 and 201 (red); teammate bot 101 (blue)
function teamArena() {
  const game = stubGame(), R = game.roster;
  const bot = stubBot(game, 100, 0, 0, 0), mate = stubBot(game, 101, 0, 6, 0);
  const A = soldier(0, -10), B = soldier(0, 12);  // A ahead, B right behind (out of the view cone)
  R.add({ id: 100, team: 0, kind: 'bot', owner: 1, ent: bot });
  R.add({ id: 101, team: 0, kind: 'bot', owner: 1, ent: mate });
  R.add({ id: 200, team: 1, kind: 'bot', owner: 1, ent: A });
  R.add({ id: 201, team: 1, kind: 'bot', owner: 1, ent: B });
  return { game, bot, mate, A, B, S: bot.senses };
}

test('senses: one track per enemy, never for itself or a teammate', () => {
  const { game, bot, S } = teamArena();
  run(game, [bot], 0.1);
  assert.deepEqual([...S.tracks.keys()].sort(), [200, 201]);
  assert.equal(S.focusId, 0, 'no focus before it knows anything');
  assert.equal(S.mem.valid, false);
});

test('senses: seeing one enemy does not reveal the other', () => {
  const { game, bot, S } = teamArena();
  run(game, [bot], 3);
  const a = S.tracks.get(200), b = S.tracks.get(201);
  assert.ok(a.visible && a.spotted && a.mem.valid, 'the enemy ahead is seen');
  assert.ok(!b.visible && !b.mem.valid, 'the one behind stays unknown');
  assert.equal(S.focusId, 200);
  assert.equal(S.visible, true, 'the focus getters read the focus track');
  assert.ok(Math.abs(S.dist - 10) < 0.01);
});

test('senses: a sound from enemy B updates only B; a teammate\'s shot is ignored', () => {
  const { game, bot, S } = teamArena();
  game.los = () => false; // nothing in sight
  run(game, [bot], 0.2);
  S.hear(0, 0, 12, NOISE.gunshot, 201);
  assert.equal(S.tracks.get(201).mem.valid, false, 'the reaction clock has not elapsed');
  run(game, [bot], bot.diff.reaction + 0.05);
  assert.ok(S.tracks.get(201).mem.valid, 'B heard');
  assert.ok(!S.tracks.get(200).mem.valid, 'A untouched');
  const alert = S.alertT;
  game.time += 1;
  S.hear(6, 0, 0, NOISE.gunshot, 101);
  assert.equal(S.alertT, alert, 'the teammate\'s shot leaves the bot calm');
  S.hear(0, 0, 0, NOISE.gunshot, 100);
  assert.equal(S.alertT, alert, 'and so does its own');
  run(game, [bot], 0.3);
  assert.equal(S.focusId, 201, 'the heard enemy becomes the focus');
});

test('senses: being hurt by B switches the focus per pickFocus (hysteresis without it)', () => {
  const { game, bot, S, A, B } = teamArena();
  A.body.z = -30;                       // A ahead at 30 m: 85
  B.body.x = -14; B.body.z = -14;       // B at 20 m, 45 degrees off: 82.5
  run(game, [bot], 6);
  assert.ok(S.tracks.get(200).visible && S.tracks.get(201).visible, 'both in view');
  const first = S.focusId;
  run(game, [bot], 2);
  assert.equal(S.focusId, first, 'no flicker between two similar targets');
  const other = first === 200 ? 201 : 200;
  bot.senses.hurt(other);
  run(game, [bot], 0.05);
  assert.equal(S.focusId, other, 'the enemy hurting it is now the focus');
  assert.equal(S.tracks.get(other).hurtT > 0, true);
  void B;
});

test('senses: a dead focus is dropped and its track cleared', () => {
  const { game, bot, S, A } = teamArena();
  run(game, [bot], 3);
  assert.equal(S.focusId, 200);
  A.alive = false;
  run(game, [bot], 0.05);
  assert.notEqual(S.focusId, 200);
  assert.equal(S.tracks.get(200).mem.valid, false);
  assert.equal(S.visible, false);
  A.alive = true; A.life = 2; A.body.z = -12; // back with a new life: noticed afresh
  run(game, [bot], 0.05);
  assert.equal(S.tracks.get(200).spotted, false);
});

test('senses: a fresh sighting is called out to teammates in range, at heard quality', () => {
  const { game, bot, mate, S } = teamArena();
  mate.yaw = -Math.PI / 2; // the teammate looks away from both enemies (towards +x)
  run(game, [bot, mate], 3);
  assert.ok(S.tracks.get(200).spotted);
  const m = mate.senses.tracks.get(200);
  assert.ok(m.mem.valid && !m.mem.seen, 'the teammate knows roughly where A is');
  assert.ok(m.mem.conf0 <= 0.41 && m.mem.err >= 5.9);
  assert.ok(Math.hypot(m.mem.x - 0, m.mem.z + 10) <= 6.01);
  assert.ok(!mate.senses.tracks.get(201).mem.valid);
});

test('senses: with no enemy at all nothing throws and there is no focus', () => {
  const game = stubGame(), bot = stubBot(game, 100, 0, 0, 0);
  game.roster.add({ id: 100, team: 0, kind: 'bot', owner: 1, ent: bot });
  run(game, [bot], 0.5);
  bot.senses.hear(1, 0, 1, NOISE.gunshot, 999);
  bot.senses.hurt(999);
  assert.equal(bot.senses.focusId, 0);
  assert.equal(bot.senses.tracks.size, 0);
});
