// Team Deathmatch score keeping (src/tdm_rules.js): kills, limits, timer, host snapshots.
import test from 'node:test';
import assert from 'node:assert/strict';
import { newMatch, normRules, applyKill, verdict, timeLeft, snapshot, merge, validSc, mvp, addPlayer, dropPlayer } from '../src/tdm_rules.js';
import { TEAM } from '../src/config_team.js';

const deepFreeze = (o) => { if (o && typeof o === 'object') { Object.values(o).forEach(deepFreeze); Object.freeze(o); } return o; };
const kill = (v, s, l, vTeam, sTeam) => ({ v, s, l, vTeam, sTeam });

test('normRules keeps only allowed options, friendly fire always off', () => {
  assert.deepEqual(normRules(), { kills: TEAM.kills, mins: TEAM.mins, ff: false, specials: true });
  assert.deepEqual(normRules({ kills: 15, mins: 12, ff: true }), { kills: 15, mins: 12, ff: false, specials: true });
  assert.deepEqual(normRules({ kills: 999, mins: '5' }), { kills: TEAM.kills, mins: TEAM.mins, ff: false, specials: true });
  assert.equal(normRules({ specials: false }).specials, false);
  assert.equal(normRules({ specials: 0 }).specials, false);
  assert.deepEqual(normRules(null), normRules({}));
  assert.deepEqual(newMatch({ kills: 40 }).rules, { kills: 40, mins: TEAM.mins, ff: false, specials: true });
});

test('newMatch starts empty', () => {
  const m = newMatch();
  assert.deepEqual(m.k, [0, 0]);
  assert.deepEqual(m.tab, {});
  assert.equal(m.seq, 0);
});

test('applyKill: enemy kill scores for the killer and the team; idempotent per (victim, life)', () => {
  const m0 = deepFreeze(newMatch());
  const m1 = applyKill(m0, kill(3, 1, 0, 1, 0));
  assert.notEqual(m1, m0);
  assert.deepEqual(m0.k, [0, 0], 'input untouched');
  assert.deepEqual(m1.k, [1, 0]);
  assert.deepEqual(m1.tab[1], { k: 1, d: 0 });
  assert.deepEqual(m1.tab[3], { k: 0, d: 1 });
  assert.equal(m1.seq, 1);
  assert.equal(applyKill(m1, kill(3, 1, 0, 1, 0)), m1, 'repeat report returns the same state');
  const m2 = applyKill(deepFreeze(m1), kill(3, 1, 1, 1, 0));
  assert.deepEqual(m2.k, [2, 0], 'next life counts again');
  assert.equal(m2.seq, 2);
});

test('applyKill: suicides and teamkills are deaths only', () => {
  let m = newMatch();
  m = applyKill(m, kill(2, 2, 0, 0, 0));
  m = applyKill(m, kill(2, 0, 1, 0, -1));
  m = applyKill(m, kill(2, undefined, 2, 0, -1));
  m = applyKill(m, kill(2, 4, 3, 0, 0));
  assert.deepEqual(m.k, [0, 0]);
  assert.deepEqual(m.tab[2], { k: 0, d: 4 });
  assert.equal(m.tab[4], undefined, 'a teamkiller gets no row from it');
  assert.equal(m.seq, 4);
  assert.equal(applyKill(m, { v: 'x', l: 0 }), m, 'garbage ignored');
  assert.equal(applyKill(m, { v: 5, l: -1 }), m);
});

test('verdict: kill limit, time-out, draw', () => {
  let m = newMatch({ kills: 15 });
  assert.equal(verdict(m, 1000), null);
  assert.deepEqual(verdict(m, 0), { win: 'draw' });
  for (let i = 0; i < 14; i++) m = applyKill(m, kill(200 + i, 1, 0, 0, 1));
  assert.equal(verdict(m, 1000), null);
  assert.deepEqual(verdict(m, -5), { win: 1 });
  m = applyKill(m, kill(300, 1, 0, 0, 1));
  assert.deepEqual(verdict(m, 1000), { win: 1 });
});

test('timeLeft is clamped at zero', () => {
  assert.equal(timeLeft(1000, 60000, 31000), 30000);
  assert.equal(timeLeft(1000, 60000, 99999), 0);
});

test('snapshot / merge: clients take newer or equal host snapshots only', () => {
  let host = newMatch();
  host = applyKill(host, kill(3, 1, 0, 1, 0));
  host = applyKill(host, kill(1, 3, 0, 0, 1));
  const sc = snapshot(host, { 1: 40, 3: 'x' });
  assert.deepEqual(sc.k, [1, 1]);
  assert.equal(sc.seq, 2);
  assert.deepEqual(sc.tab, [[1, 1, 1, 40], [3, 1, 1, 0]]);
  assert.ok(validSc(sc));
  const client = deepFreeze(newMatch());
  const c1 = merge(client, sc);
  assert.deepEqual(c1.k, [1, 1]);
  assert.deepEqual(c1.tab[3], { k: 1, d: 1 });
  assert.equal(c1.seq, 2);
  const old = snapshot(applyKill(newMatch(), kill(3, 1, 0, 1, 0)));
  assert.equal(merge(c1, old), c1, 'an older snapshot is ignored');
  const c2 = merge(c1, sc);
  assert.deepEqual(c2.k, [1, 1], 'equal seq accepted (5 s resync)');
});

test('validSc rejects garbage', () => {
  const ok = { k: [1, 2], tab: [[1, 1, 0, 30]], seq: 3 };
  assert.ok(validSc(ok));
  const bad = [null, 7, {}, { ...ok, k: [1] }, { ...ok, k: [1, -1] }, { ...ok, k: [1.5, 2] }, { ...ok, seq: -1 },
    { ...ok, seq: '3' }, { ...ok, tab: 'x' }, { ...ok, tab: [[1, 1, 0]] }, { ...ok, tab: [[1, 1, 0, -2]] },
    { ...ok, tab: [['a', 1, 0, 0]] }, { ...ok, tab: Array.from({ length: 17 }, (_, i) => [i + 1, 0, 0, 0]) },
    { ...ok, k: [1e12, 0] }];
  for (const b of bad) {
    assert.equal(validSc(b), false, JSON.stringify(b)?.slice(0, 60));
    const m = newMatch();
    assert.equal(merge(m, b), m);
  }
});

test('mvp: most kills, then fewer deaths, then lower id', () => {
  assert.equal(mvp(newMatch()), 0);
  assert.equal(mvp({ 5: { k: 3, d: 2 }, 2: { k: 3, d: 1 }, 9: { k: 1, d: 0 } }), 2);
  assert.equal(mvp({ 5: { k: 3, d: 1 }, 2: { k: 3, d: 1 } }), 2);
  let m = newMatch();
  m = applyKill(m, kill(3, 101, 0, 1, 0));
  assert.equal(mvp(m), 101);
});

test('addPlayer / dropPlayer: a row appears; a leaver keeps the team score', () => {
  let m = addPlayer(newMatch(), 4);
  assert.deepEqual(m.tab[4], { k: 0, d: 0 });
  assert.equal(addPlayer(m, 4), m);
  m = applyKill(m, kill(7, 4, 0, 1, 0));
  const d = dropPlayer(m, 4);
  assert.deepEqual(d.k, [1, 0]);
  assert.equal(d.tab[4], undefined);
  assert.equal(dropPlayer(d, 4), d);
});
