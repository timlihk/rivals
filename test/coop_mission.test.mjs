// Survive together as a mission: the last wave and the win, the beacon, the marksman's
// warning, and what travels to a guest.
import test from 'node:test';
import assert from 'node:assert/strict';
import { COOP, WAVE_KINDS } from '../src/config_coop.js';
import { DIFFICULTY } from '../src/config.js';
import { PHASE, createCoop, startWave, clearWave, stepWon, stepMen, over, isLast, manOf } from '../src/coop_rules.js';
import { waveKind, waveSize, planWave, hasBeacon, beaconMul, leaderBackup, enemyDiff, takenOf } from '../src/coop_waves.js';
import { stepBeacon, inBeacon, charging, beaconPoints } from '../src/coop_beacon.js';
import { encode, decode, cleanCoop } from '../src/coop_wire.js';
import { events } from '../src/coop_announce.js';
import { aimDir, glintOf } from '../src/coop_laser.js';
import { coopSummary } from '../src/coop_best.js';
import { COOP_TEXT } from '../src/text_coop.js';
import { applyMatch, emptyCareer, starsFor, STICKERS } from '../src/career_rules.js';
import { CAREER } from '../src/config_career.js';
import { CAREER_TEXT } from '../src/text_career.js';

const DT = 1 / 20, B = COOP.beacon, SPOT = { x: 10, y: 0, z: -4 };
const man = (id, o = {}) => ({ id, human: true, here: true, alive: true, x: SPOT.x, y: SPOT.y, z: SPOT.z, ...o });
const fighting = (n) => startWave(createCoop(), planWave(n, { rnd: () => 0.99 }), SPOT);
const charge = (st, list, secs) => { let s = st, hit = 0; for (let i = 0; i < Math.round(secs / DT); i++) { const r = stepBeacon(s, list, DT); s = r.state; if (r.charged) hit++; } return { st: s, hit }; };

test('the mission names every wave, and the last one is the finale', () => {
  assert.equal(COOP.opening.length, COOP.last);
  assert.equal(waveKind(COOP.last), 'final');
  assert.equal(COOP.opening.filter((k) => k === 'final').length, 1);
  for (let n = 1; n <= COOP.last; n++) assert.ok(WAVE_KINDS.includes(waveKind(n)));
  const p = planWave(COOP.last, { rnd: () => 0.5 });
  assert.equal(p.final, true);
  assert.equal(p.queue.filter((q) => q.kind === 'leader').length, 1, 'one big leader');
  assert.ok(p.queue.some((q) => q.kind === 'heavy') && p.queue.some((q) => q.kind === 'rusher'));
  assert.ok(takenOf('leader', COOP.last) < takenOf('leader', 5), 'tougher than the first leader');
  assert.ok(p.queue.length + COOP.finale.backupAt.length * COOP.finale.backup.length <= COOP.size.max);
});

test('the last leader calls for help at each step, an ordinary one once', () => {
  const F = COOP.finale, at = (hp, called) => leaderBackup({ hp, called, final: true, rnd: () => 0.99 }).map((m) => m.kind);
  assert.deepEqual(at(0.9, 0), []);
  assert.deepEqual(at(F.backupAt[0], 0), F.backup);
  assert.deepEqual(at(F.backupAt[0], 1), [], 'the second call waits for its own step');
  assert.deepEqual(at(F.backupAt[1], 1), F.backup);
  assert.deepEqual(at(0.01, F.backupAt.length), []);
  assert.equal(leaderBackup({ hp: 0.1, called: 1 }).length, 0);
  assert.equal(leaderBackup({ hp: 0.1, called: 0 }).length, COOP.boss.backup.length);
});

test('clearing the last wave wins: everybody up, a bonus, a moment to cheer, then the end', () => {
  const st = { ...fighting(COOP.last), men: { 1: { down: false, prog: 0, rv: 0, by: 0, wait: 0 }, 2: { down: true, prog: 0.4, rv: 0, by: 0, wait: 0 } } };
  assert.equal(isLast(COOP.last - 1), false); assert.equal(isLast(COOP.last), true);
  const w = clearWave(st);
  assert.equal(w.phase, PHASE.won); assert.equal(w.won, true); assert.equal(w.clock, COOP.winHold);
  assert.equal(w.score, st.score + COOP.clearBonus + COOP.clearPerWave * COOP.last + COOP.winBonus);
  assert.equal(manOf(w, 2).down, false); assert.equal(manOf(w, 2).rv, 1);
  assert.equal(clearWave(fighting(COOP.last - 1)).phase, PHASE.rest);
  let s = w, t = 0, end = false;
  while (!end && t < 60) { ({ state: s, end } = stepWon(s, DT)); t += DT; }
  assert.ok(Math.abs(t - COOP.winHold) < 0.2);
  assert.equal(stepWon(fighting(3), 99).end, false);
  // nobody can fall out of a won mission
  const r = stepMen(w, [man(1), man(2, { alive: false })], DT);
  assert.equal(r.over, false);
  const o = over(s);
  assert.equal(o.phase, PHASE.over); assert.equal(o.won, true);
  assert.equal(st.won, false, 'the state given in is not changed');
});

test('beacon waves: a ring where the host put it, its own size, and none without a place', () => {
  for (const n of B.waves) {
    assert.ok(hasBeacon(n) && n < COOP.last && !['leader', 'final'].includes(waveKind(n)), 'wave ' + n);
    assert.ok(planWave(n).beacon);
    assert.equal(planWave(n).queue.length, waveSize(n, 1, waveKind(n), beaconMul(n)), 'its size factor: the first an ordinary wave, the second a big one');
    assert.deepEqual(fighting(n).beacon, { ...SPOT, charge: 0, in: 0, done: false });
    assert.equal(startWave(createCoop(), planWave(n)).beacon, null, 'no open ground found: an ordinary wave');
  }
  assert.equal(fighting(1).beacon, null);
  assert.equal(clearWave(fighting(B.waves[0])).beacon, null);
});

test('standing in the ring charges it; two charge twice as fast; nobody more than that', () => {
  const st = fighting(B.waves[0]);
  assert.ok(inBeacon(st.beacon, man(1)));
  assert.ok(!inBeacon(st.beacon, man(1, { x: SPOT.x + B.radius + 0.1 })) && !inBeacon(st.beacon, man(1, { y: B.dy + 0.1 })) && !inBeacon(st.beacon, man(1, { alive: false })));
  const one = charge(st, [man(1)], 9).st.beacon, two = charge(st, [man(1), man(2)], 9).st.beacon, four = charge(st, [man(1), man(2), man(3), man(4)], 9).st.beacon;
  assert.ok(Math.abs(one.charge - 9 / B.need) < 0.01);
  assert.ok(Math.abs(two.charge - 2 * one.charge) < 0.01);
  assert.ok(Math.abs(four.charge - two.charge) < 0.01);
  assert.deepEqual([one.in, two.in, four.in], [1, 2, 4]);
  const away = charge({ ...st, beacon: one }, [man(1, { x: 99 })], 5).st.beacon;
  assert.equal(away.charge, one.charge, 'it keeps what it has'); assert.equal(away.in, 0);
});

test('a buddy bot helps a person charge but never charges alone', () => {
  const st = fighting(B.waves[0]), bot = man(100, { human: false });
  assert.equal(charging(st.beacon, [bot]), 0);
  assert.equal(charge(st, [bot, man(1, { x: 99 })], 5).st.beacon.charge, 0);
  assert.equal(charging(st.beacon, [bot, man(1)]), 2);
});

test('a full beacon pays once and says so once', () => {
  const st = fighting(B.waves[0]), r = charge(st, [man(1), man(2)], B.need / 2 + 1);
  assert.equal(r.hit, 1);
  assert.equal(r.st.beacon.done, true); assert.equal(r.st.beacons, 1);
  assert.equal(r.st.score, st.score + beaconPoints(B.waves[0]));
  assert.equal(stepBeacon(r.st, [man(1)], DT).state, r.st);
  assert.equal(stepBeacon(fighting(1), [man(1)], DT).charged, false);
  assert.equal(stepBeacon({ ...st, phase: PHASE.rest }, [man(1)], DT).state.beacon.charge, 0);
  // two people alone need about a third of a minute, one person well under a minute and a half
  assert.ok(B.need / B.rate >= 12 && B.need / B.rate <= 30 && B.need <= 80);
});

test('the win, the beacon and its count reach a guest', () => {
  const st = { ...fighting(B.waves[1]), beacons: 1, won: false }, mid = { ...st, beacon: { ...st.beacon, x: -123.4, y: 7.2, z: 250.6, charge: 0.437, in: 2 } };
  const d = decode(JSON.parse(JSON.stringify(encode(mid))));
  assert.deepEqual(d.beacon, { x: -123.4, y: 7.2, z: 250.6, charge: 0.437, in: 2, done: false });
  assert.equal(d.beacons, 1); assert.equal(d.won, false);
  assert.equal(decode(encode({ ...mid, beacon: { ...mid.beacon, done: true } })).beacon.done, true);
  assert.equal(decode(encode(fighting(1))).beacon, null);
  const won = decode(encode(clearWave(fighting(COOP.last))));
  assert.equal(won.phase, PHASE.won); assert.equal(won.won, true);
  assert.ok(cleanCoop(encode({ ...mid, beacon: { ...mid.beacon, x: 1e9, z: -1e9, in: 99, charge: 5 } })), 'out-of-range values are clamped by the sender');
});

test('every page announces the beacon, its charge and the win from the states alone', () => {
  const a = createCoop(), b = fighting(B.waves[0]);
  assert.deepEqual(events(a, b), [{ ev: 'wave', n: B.waves[0], kind: waveKind(B.waves[0]), beacon: true }]);
  assert.deepEqual(events(a, fighting(1)), [{ ev: 'wave', n: 1, kind: 'mixed' }]);
  const full = charge(b, [man(1), man(2)], B.need).st;
  assert.deepEqual(events(b, full).map((e) => e.ev), ['charged']);
  // the wave can be over in the very snapshot that brings the news
  const ch = events(b, clearWave(full));
  assert.deepEqual(ch.map((e) => e.ev), ['clear', 'charged']);
  assert.deepEqual(ch[1].at, b.beacon);
  const last = fighting(COOP.last), won = clearWave(last);
  assert.deepEqual(events(last, won).map((e) => e.ev), ['won']);
  assert.deepEqual(events(won, over(won)), []);
});

test('a marksman shoots late and shows where it aims', () => {
  for (const key of ['easy', 'normal', 'hard']) {
    assert.ok(enemyDiff('marksman', key, DIFFICULTY).reaction >= COOP.marks.react, key);
    assert.equal(enemyDiff('soldier', key, DIFFICULTY).reaction, DIFFICULTY[key].reaction);
  }
  assert.ok(COOP.marks.react >= 1 && COOP.marks.react <= 2);
  const close = (a, b) => a.every((v, i) => Math.abs(v - b[i]) < 1e-9);
  assert.ok(close(aimDir(0, 0), [0, 0, -1])); assert.ok(close(aimDir(Math.PI / 2, 0), [-1, 0, 0])); assert.ok(close(aimDir(0, Math.PI / 2), [0, 1, 0]));
  const d = aimDir(0, 0);
  assert.equal(glintOf(d, [0, 0, -30]), 1, 'straight at the eye');
  assert.equal(glintOf(d, [0, 0, 30]), 0, 'the eye is behind it');
  assert.equal(glintOf(d, [COOP.marks.glintFar + 1, 0, -30]), 0);
  const half = glintOf(d, [(COOP.marks.glintNear + COOP.marks.glintFar) / 2, 0, -30]);
  assert.ok(half > 0.4 && half < 0.6);
});

test('the end screen says which end it was', () => {
  const D = (st) => ({ st, record: { newWave: true, newScore: true }, best: { wave: st.wave, score: st.score } });
  const lost = coopSummary(D({ ...fighting(7), score: 4000 })), won = coopSummary(D({ ...over(clearWave(fighting(COOP.last))) }));
  assert.equal(lost.scoreLeft, '7/' + COOP.last);
  assert.notEqual(lost.headline.title, won.headline.title);
  assert.equal(won.scoreLeft, COOP.last + '/' + COOP.last);
  assert.notEqual(won.pb.text, lost.pb.text);
});

test('the words exist in both languages and name the mission\'s length', () => {
  const keys = ['coop.waveOf', 'coop.nextKind', 'coop.w.final', 'coop.d.final', 'coop.d.beacon', 'coop.beaconMark', 'coop.sayBeacon', 'coop.bcnGo', 'coop.bcnOne', 'coop.bcnTwo', 'coop.bcnJoin',
    'coop.charged', 'coop.chargedSub', 'coop.won', 'coop.wonSub', 'coop.sayWon', 'coop.wonTitle', 'coop.pbWon', 'coop.pbWonBadge'];
  for (const lang of ['en', 'zh']) {
    for (const k of keys) assert.ok(COOP_TEXT[lang][k], lang + ' ' + k);
    for (const k of WAVE_KINDS) assert.ok(COOP_TEXT[lang]['coop.w.' + k] && COOP_TEXT[lang]['coop.d.' + k], lang + ' wave kind ' + k);
    for (const k of ['modeCoopDesc', 'summaryCoop', 'summaryCoopNew', 'coop.brief']) assert.ok(COOP_TEXT[lang][k].includes(String(COOP.last)), lang + ' ' + k);
    assert.ok(CAREER_TEXT[lang]['career.h.mission'].includes(String(COOP.last)));
  }
  assert.deepEqual(Object.keys(COOP_TEXT.en).sort(), Object.keys(COOP_TEXT.zh).sort());
});

test('career: a won mission is a win with every wave counted and its own sticker; a lost run is neither', () => {
  const run = (won, wave) => ({ mode: 'coop', map: 'pier', won, wave, cleared: wave - (won ? 0 : 1), humans: 2 });
  const w = applyMatch(emptyCareer(), run(true, COOP.last)), l = applyMatch(emptyCareer(), run(false, COOP.last));
  assert.ok(w.stickers.includes('mission') && w.stickers.includes('firstWin'));
  assert.ok(!l.stickers.includes('mission') && !l.stickers.includes('firstWin'));
  assert.equal(w.career.wins, 1); assert.equal(l.career.wins, 0);
  const parts = (r) => Object.fromEntries(starsFor(r).parts.map((p) => [p.id, p.n]));
  assert.equal(parts(run(true, COOP.last)).win, CAREER.stars.win);
  assert.equal(parts(run(true, COOP.last)).waves, COOP.last * CAREER.stars.wave);
  assert.equal(parts(run(false, COOP.last)).win, undefined);
  assert.ok(STICKERS.every((s) => s.id !== 'wave12'), 'no sticker asks for a wave the mission does not have');
  assert.ok(CAREER.goal.waveMax <= COOP.last && CAREER.sticker.waves.every((n) => n <= COOP.last));
  for (const lang of ['en', 'zh']) for (const s of STICKERS) assert.ok(CAREER_TEXT[lang]['career.s.' + s.id] && CAREER_TEXT[lang]['career.h.' + s.id], lang + ' ' + s.id);
});
