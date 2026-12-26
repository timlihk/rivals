// Co-op Survival's pure rules and wave plan (src/coop_rules.js, src/coop_waves.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { COOP, KINDS, WAVE_KINDS } from '../src/config_coop.js';
import { DIFFICULTY, WEAPONS } from '../src/config.js';
import { PHASE, createCoop, manOf, riseHp, startWave, clearWave, addKill, stepMen, stepRest, cleanBest, mergeBest, over } from '../src/coop_rules.js';
import { waveKind, waveSize, aliveMax, planWave, pickDiff, takenOf, enemyDiff, leaderBackup, kindScale, beaconMul, hasBeacon } from '../src/coop_waves.js';
import { events } from '../src/coop_announce.js';

const DT = 1 / 20;
const man = (id, o = {}) => ({ id, human: true, here: true, alive: true, x: id * 50, y: 0, z: 0, ...o });
const fighting = (n = 1) => startWave(createCoop(), planWave(n, { rnd: () => 0.99 }));
// steps the men for `secs`; the list may be a function of the state
function run(st, list, secs) {
  let s = st, over = false; const revived = [], fell = [];
  for (let i = 0; i < Math.round(secs / DT) && !over; i++) {
    const r = stepMen(s, typeof list === 'function' ? list(s) : list, DT);
    s = r.state; over = r.over; revived.push(...r.revived); fell.push(...r.fell);
  }
  return { st: s, over, revived, fell };
}

test('the first waves are gentle: few soldiers at the lowest level, two at a time, that fall fast', () => {
  for (const n of [1, 2]) {
    const p = planWave(n, { humans: 1, base: 'easy' });
    assert.equal(p.kind, 'mixed');
    assert.ok(p.queue.length <= 4, `wave ${n} has ${p.queue.length}`);
    assert.ok(p.queue.every((q) => q.diff === 'easy'));
    assert.equal(aliveMax(n, 1), 2);
    assert.ok(takenOf('soldier', n) > takenOf('soldier', 5));
  }
  assert.ok(planWave(1).queue.every((q) => q.kind === 'soldier'));
});

test('every kind of wave comes up in the opening waves and again in every cycle', () => {
  const first = Array.from({ length: COOP.opening.length }, (_, i) => waveKind(i + 1));
  assert.deepEqual([...new Set(first)].sort(), [...WAVE_KINDS].sort());
  const cycle = Array.from({ length: COOP.cycle.length }, (_, i) => waveKind(20 + i));
  assert.deepEqual([...new Set(cycle)].sort(), WAVE_KINDS.filter((k) => k !== 'final').sort(), 'the last wave of the mission comes once');
  for (let n = 1; n < 60; n++) assert.notEqual(waveKind(n, false), 'drones'); // special weapons off
});

test('waves grow with the number and the players, and stay inside the wire and the pool', () => {
  for (let h = 1; h <= COOP.humansMax; h++) for (let n = 1; n < 200; n++) {
    assert.ok(waveSize(n, h) <= COOP.size.max && waveSize(n, h) >= 1);
    assert.ok(aliveMax(n, h) <= COOP.reds);
    if (n > 1) assert.ok(waveSize(n, h) >= waveSize(n - 1, h));
    if (h > 1) assert.ok(waveSize(n, h) >= waveSize(n, h - 1));
  }
  assert.ok(waveSize(10, 4) > waveSize(10, 1) && waveSize(10, 1) > waveSize(1, 1));
});

test('a wave brings what it announces', () => {
  const kinds = (n) => planWave(n).queue.map((q) => q.kind);
  assert.ok(kinds(3).filter((k) => k === 'rusher').length > kinds(3).length / 2);
  assert.ok(kinds(4).includes('heavy') && !kinds(4).includes('marksman'), 'the fourth wave is close-range heavies, not far-away marksmen');
  assert.ok(kinds(7).includes('marksman'));
  assert.ok(!kinds(7).includes('heavy') && kinds(COOP.mixedHeavyFrom).includes('heavy'));
  assert.equal(kinds(5).filter((k) => k === 'leader').length, 1);
  assert.ok(kinds(6).includes('pilot'));
  for (let n = 1; n < 60; n++) for (const k of kinds(n)) assert.ok(KINDS.includes(k));
});

test('the level rises with the wave and with the chosen difficulty', () => {
  const share = (level, key) => Array.from({ length: 400 }, (_, i) => pickDiff(level, () => ((i * 0.6180339) % 1))).filter((d) => d === key).length / 400;
  assert.equal(share(1, 'easy'), 1);
  assert.ok(share(COOP.normalFull, 'easy') === 0);
  assert.ok(share(COOP.eliteFull, 'hard') > 0.3 && share(COOP.eliteFull, 'hard') <= COOP.eliteMax + 0.05);
  assert.ok(planWave(1, { base: 'hard', rnd: () => 0 }).queue.some((q) => q.diff !== 'easy'));
});

test('each kind fights its own way without touching the shared difficulty table', () => {
  const before = JSON.stringify(DIFFICULTY);
  const r = enemyDiff('rusher', 'easy', DIFFICULTY), l = enemyDiff('leader', 'easy', DIFFICULTY);
  assert.ok(r.speed > DIFFICULTY.easy.speed && r.cover === 0);
  assert.ok(l.grenades >= 1);
  assert.ok(takenOf('leader', 5) < 0.5 && takenOf('leader', 500) >= COOP.leaderFloor);
  assert.equal(JSON.stringify(DIFFICULTY), before);
  for (const k of KINDS) { const gun = COOP.kinds[k].gun; if (gun) assert.ok(WEAPONS[gun], gun); }
});

test('a fallen friend is lifted up in reviveTime by somebody standing there, and it scores once', () => {
  const list = (s) => [man(1), man(2, { alive: manOf(s, 2).rv > 0, x: 51 })];
  const a = run(fighting(), list, COOP.reviveTime - 0.2);
  assert.equal(a.revived.length, 0);
  assert.equal(manOf(a.st, 2).by, 1);
  assert.ok(manOf(a.st, 2).prog > 0.85);
  const b = run(a.st, list, 0.5);
  assert.deepEqual(b.revived, [{ id: 2, by: 1 }]);
  assert.equal(manOf(b.st, 2).rv, 1);
  assert.equal(b.st.score, COOP.revivePoints);
  assert.deepEqual([a.fell.length, b.fell.length], [1, 0]);
});

test('too far, on another floor or gone from the game: nobody is lifted; progress runs back', () => {
  for (const o of [{ x: 50 + COOP.reviveDist + 0.3 }, { x: 50, y: COOP.reviveDy + 0.3 }, { x: 50, here: false }]) {
    const r = run(fighting(), [man(1), man(2, { alive: false, ...o }), man(3)], 6);
    assert.equal(r.revived.length, 0);
    assert.equal(r.over, false);
  }
  const half = run(fighting(), [man(1), man(2, { alive: false, x: 50 })], 1.5).st;
  assert.equal(manOf(run(half, [man(1), man(2, { alive: false })], 4).st, 2).prog, 0);
});

// a fight in which the mission's second chances are spent: the run ends as it did before there were any
const spent = (wave) => ({ ...fighting(wave), chance: COOP.secondChance });

test('everybody down ends the run; a buddy bot still up gives a last stand', () => {
  assert.equal(run(spent(), [man(1, { alive: false }), man(2, { alive: false })], 0.1).over, true);
  const list = [man(1, { alive: false }), man(100, { human: false })];
  const a = run(spent(), list, COOP.lastStand - 1);
  assert.equal(a.over, false);
  assert.ok(a.st.stand > 0.5 && a.st.stand < 1.2);
  assert.equal(run(a.st, list, 2).over, true);
  // a rescue under way is not cut off
  const near = { ...a.st, stand: 0.1 };
  const r = run(near, (s) => [man(1, { alive: manOf(s, 1).rv > 0 }), man(100, { human: false, x: 50 })], COOP.reviveTime + 0.2);
  assert.equal(r.over, false);
  assert.equal(r.revived.length, 1);
  assert.equal(r.st.stand, 0);
});

test('a player whose connection is gone does not keep the run alive', () => {
  assert.equal(run(spent(), [man(1, { alive: false }), man(2, { here: false })], 0.1).over, true);
});

test('the second chance: COOP.secondChance times a mission everybody down stands up again instead of the run ending', () => {
  assert.equal(COOP.secondChance, 2, 'two a mission (0 switches it off)');
  // both fall: no end, a countdown instead
  const a = run(fighting(), [man(1, { alive: false }), man(2, { alive: false })], 0.1);
  assert.equal(a.over, false);
  assert.equal(a.st.chance, 1);
  assert.ok(a.st.again > COOP.secondChanceAfter - 0.3 && a.st.again <= COOP.secondChanceAfter);
  assert.equal(manOf(a.st, 1).down, true, 'still down while it counts');
  // after the wait both are told to stand up, marked as risen by the second chance, with its health
  const b = run(a.st, [man(1, { alive: false }), man(2, { alive: false })], COOP.secondChanceAfter);
  assert.equal(b.over, false);
  assert.equal(b.st.again, 0);
  for (const id of [1, 2]) { assert.equal(manOf(b.st, id).down, false); assert.equal(manOf(b.st, id).rv, 1); assert.equal(manOf(b.st, id).sc, true); assert.equal(riseHp(manOf(b.st, id)), COOP.secondChanceHp); }
  assert.deepEqual(b.revived.map((r) => r.id).sort(), [1, 2]);
  assert.equal(b.st.revives, 0, 'nobody is paid for it');
  // up and fighting again: the mark goes, an ordinary revive gives the ordinary health
  const c = run(b.st, [man(1), man(2)], 0.2);
  assert.equal(manOf(c.st, 1).sc, false);
  assert.equal(riseHp(manOf(c.st, 1)), COOP.reviveHp);
  // once they are used up the run ends when everybody is down
  let st = c.st;
  for (let k = 1; k < COOP.secondChance; k++) {
    const d = run(st, [man(1, { alive: false }), man(2, { alive: false })], 0.1);
    assert.equal(d.over, false); assert.equal(d.st.chance, k + 1);
    st = run(run(d.st, [man(1, { alive: false }), man(2, { alive: false })], COOP.secondChanceAfter).st, [man(1), man(2)], 0.2).st;
  }
  assert.equal(run(st, [man(1, { alive: false }), man(2, { alive: false })], 0.1).over, true);
});

test('the second chance also follows a last stand that ran out, and a cleared wave cancels its countdown', () => {
  const list = [man(1, { alive: false }), man(100, { human: false })]; // the buddy is far away and never arrives
  const a = run(fighting(), list, COOP.lastStand + 1);
  assert.equal(a.over, false);
  assert.equal(a.st.chance, 1);
  assert.ok(a.st.again > 0);
  assert.equal(a.st.stand, 0);
  const b = run(a.st, list, COOP.secondChanceAfter + 0.1);
  assert.equal(manOf(b.st, 1).sc, true);
  assert.equal(manOf(b.st, 100).rv, 0, 'the buddy was never down');
  assert.equal(clearWave(a.st).again, 0);
});

test('the end of a wave pays, gives a breather and lifts everybody', () => {
  const st = run(fighting(3), [man(1), man(2, { alive: false })], 1).st, c = clearWave(st);
  assert.equal(c.phase, PHASE.rest);
  assert.equal(c.clock, COOP.rest);
  assert.equal(c.score, st.score + COOP.clearBonus + 3 * COOP.clearPerWave);
  assert.equal(manOf(c, 2).rv, 1);
  // nobody can be out in a breather
  const r = run(c, (s) => [man(1), man(2, { alive: false }), man(3, { alive: manOf(s, 3).rv > 0 })], 0.2);
  assert.equal(manOf(r.st, 3).rv, 1);
  assert.equal(r.over, false);
  let s = c, t = 0, go = false;
  while (!go && t < 60) { ({ state: s, go } = stepRest(s, DT)); t += DT; }
  assert.ok(Math.abs(t - COOP.rest) < 0.2);
  assert.equal(stepRest(fighting(), 5).go, false);
});

test('a kill pays by kind, a head shot more; states are never changed in place', () => {
  const st = Object.freeze({ ...fighting(), men: Object.freeze({}), reds: Object.freeze({}) });
  assert.equal(addKill(st, 'leader', false).score, COOP.kinds.leader.points);
  assert.equal(addKill(st, undefined, true).score, COOP.kinds.soldier.points + COOP.headBonus);
  stepMen(st, [man(1), man(2, { alive: false })], DT); clearWave(st); over(st);
  assert.equal(st.score, 0);
});

test('the best run survives bad storage and keeps wave and score apart', () => {
  assert.deepEqual(cleanBest('nonsense'), { wave: 0, score: 0 });
  assert.deepEqual(cleanBest({ wave: -3, score: 1.5 }), { wave: 0, score: 0 });
  assert.deepEqual(cleanBest(null), { wave: 0, score: 0 });
  const m = mergeBest({ wave: 7, score: 100 }, { wave: 6, score: 900 });
  assert.deepEqual(m, { best: { wave: 7, score: 900 }, newWave: false, newScore: true });
});

test('a heavy is slow, tough and never hides; it and the leader are drawn bigger', () => {
  const h = enemyDiff('heavy', 'easy', DIFFICULTY);
  assert.ok(h.speed < DIFFICULTY.easy.speed && h.cover === 0 && h.retreatHp === 0);
  assert.ok(takenOf('heavy', 9) < takenOf('soldier', 9) && takenOf('heavy', 9) > takenOf('leader', 9));
  assert.ok(kindScale('leader') > kindScale('heavy') && kindScale('heavy') > 1);
  assert.equal(kindScale('soldier'), 1); assert.equal(kindScale(null), 1); assert.equal(kindScale('nonsense'), 1);
  assert.ok(kindScale('leader') <= 1.3, 'the far check of the hit test (1.3 m around the chest) still holds the head');
  assert.ok(waveSize(4, 1, 'heavy') < waveSize(4, 1, 'mixed'));
});

test('the leader calls for help once, at half health', () => {
  const B = COOP.boss;
  assert.deepEqual(leaderBackup({ hp: 0.9, called: false }), []);
  assert.deepEqual(leaderBackup({ hp: 0, called: false }), [], 'a beaten leader calls nobody');
  assert.deepEqual(leaderBackup({ hp: 0.2, called: true }), []);
  const more = leaderBackup({ hp: B.backupAt, called: false, wave: 5, rnd: () => 0.99 });
  assert.deepEqual(more.map((m) => m.kind), B.backup);
  assert.ok(more.every((m) => m.diff === 'easy'));
  assert.equal(leaderBackup({ hp: 0.1, called: false, room: 1 }).length, 1, 'never past the wire\'s largest wave');
  assert.equal(leaderBackup({ hp: 0.1, called: false, room: 0 }).length, 0);
});

test('more enemies in the same fight is announced as the call for help, and only that', () => {
  const a = { ...fighting(5), left: 3 };
  assert.deepEqual(events(a, { ...a, left: 5 }), [{ ev: 'backup', n: 2 }]);
  assert.deepEqual(events(a, { ...a, left: 2 }), []);
  assert.deepEqual(events(createCoop(), fighting(5)).map((e) => e.ev), ['wave']);
});

test('a beacon wave has its own size factor (COOP.beacon.sizeMul per wave)', () => {
  const [first, second] = COOP.beacon.waves;
  assert.equal(beaconMul(first), 1);
  assert.equal(beaconMul(second), COOP.beacon.sizeMul[1]);
  assert.equal(beaconMul(first + 1), 1, 'no beacon, no factor');
  assert.ok(hasBeacon(first) && hasBeacon(second));
  assert.equal(planWave(first, { humans: 1 }).queue.length, waveSize(first, 1, waveKind(first)));
  assert.equal(planWave(second, { humans: 1 }).queue.length, waveSize(second, 1, waveKind(second), COOP.beacon.sizeMul[1]));
  assert.equal(COOP.gentle, 3, 'the first three waves fall fast');
  assert.ok(takenOf('rusher', 3) > takenOf('rusher', 4));
});

test('a TRAINEE room meets TRAINEE soldiers where a ROOKIE room meets ROOKIE ones, and softer hits', () => {
  for (const n of [1, 3, 6]) {
    const easy = planWave(n, { base: 'easy', rnd: () => 0.99 }), tr = planWave(n, { base: 'trainee', rnd: () => 0.99 });
    assert.deepEqual(tr.queue.map((q) => q.kind), easy.queue.map((q) => q.kind), 'the same wave');
    assert.ok(tr.queue.every((q, i) => q.diff === (easy.queue[i].diff === 'easy' ? 'trainee' : easy.queue[i].diff)));
  }
  assert.equal(enemyDiff('soldier', 'trainee', DIFFICULTY).label, 'TRAINEE');
  assert.ok(COOP.playerTaken.trainee < COOP.playerTaken.easy);
  assert.ok(leaderBackup({ hp: 0.4, called: 0, base: 'trainee', wave: 5, rnd: () => 0.99 }).every((q) => q.diff === 'trainee'));
});
