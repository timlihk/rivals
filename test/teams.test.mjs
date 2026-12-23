// Team assignment (src/teams.js): auto team for joiners, switching, balance and the bot fill plan.
import test from 'node:test';
import assert from 'node:assert/strict';
import { teamCounts, autoTeam, canSwitch, balance, fillPlan } from '../src/teams.js';
import { TEAM } from '../src/config_team.js';

const H = (id, team) => ({ id, team });
const B = (id, team, extra = {}) => ({ id, team, bot: true, ...extra });
const freeze = (l) => Object.freeze(l.map((m) => Object.freeze({ ...m })));

test('teamCounts counts blue and red, ignoring no-team members', () => {
  assert.deepEqual(teamCounts([]), [0, 0]);
  assert.deepEqual(teamCounts([H(1, 0), H(2, 1), H(3, 1), B(100, 0), H(4, -1)]), [2, 2]);
});

test('autoTeam: smaller team, then fewer humans, then blue', () => {
  assert.equal(autoTeam([]), 0);
  assert.equal(autoTeam([H(1, 0)]), 1);
  assert.equal(autoTeam([H(1, 0), H(2, 1)]), 0);
  assert.equal(autoTeam([H(1, 0), H(2, 0), H(3, 1)]), 1);
  // both teams full of bots + humans (fill on): the team with fewer humans takes the joiner
  assert.equal(autoTeam([H(1, 0), B(100, 0), H(2, 1), H(3, 1)], 2), 0);
  assert.equal(autoTeam([H(1, 0), H(2, 0), B(100, 1), B(101, 1)], 2), 1);
});

test('autoTeam: bots never take a slot from a human; -1 only when both teams are full of humans', () => {
  assert.equal(autoTeam([H(1, 0), H(2, 0), H(3, 1), H(4, 1)], 2), -1);
  assert.equal(autoTeam([H(1, 0), H(2, 0), H(3, 1), B(100, 1)], 2), 1);
  assert.equal(autoTeam([H(1, 0), H(2, 0), H(3, 1)], 2), 1);
  assert.equal(autoTeam([H(1, 0), H(2, 0), H(3, 0), H(4, 0), H(5, 1)]), 1);
  const four = [1, 2, 3, 4].map((i) => H(i, 0)).concat([5, 6, 7, 8].map((i) => H(i, 1)));
  assert.equal(autoTeam(four), -1, 'default size is TEAM.maxTeam');
});

test('canSwitch: room among humans and the human gap stays <= 1', () => {
  const l = [H(1, 0), H(2, 0), H(3, 1)];
  assert.equal(canSwitch(l, 1, 1, 4), true, '2v1 -> 1v2');
  assert.equal(canSwitch(l, 3, 0, 4), false, '2v1 -> 3v0');
  assert.equal(canSwitch(l, 1, 0, 4), false, 'already there');
  assert.equal(canSwitch(l, 9, 1, 4), false, 'unknown id');
  assert.equal(canSwitch([H(1, 0), H(2, 1)], 1, 1, 1), false, 'target full of humans');
  assert.equal(canSwitch([H(1, 0), H(2, 1), B(100, 1)], 1, 1, 2), false, '1v1 humans -> 0v2 opens a gap of 2');
  assert.equal(canSwitch([H(1, 0), H(2, 0), H(3, 0), H(4, 1)], 1, 1, 4), true, 'a move that reduces the gap');
  assert.equal(canSwitch([H(1, 0), B(100, 1), B(101, 1)], 1, 1, 2), true, '1v0 humans -> 0v1: gap stays 1');
  assert.equal(canSwitch([H(1, 0), H(2, 1)], 100, 0, 4), false, 'bots cannot switch themselves');
  assert.equal(canSwitch([H(1, 0), B(100, 0), H(2, 1)], 100, 1, 4), false);
  assert.equal(canSwitch([H(1, -1), H(2, 0)], 1, 1, 4), true, 'unassigned member picks a team');
  assert.equal(canSwitch([H(1, -1), H(2, 0)], 1, 0, 4), false, 'unassigned member would open a gap of 2');
});

test('balance: humans split evenly with the fewest moves; input untouched; bots stay', () => {
  const l = freeze([H(1, 0), H(2, 0), H(3, 0), H(4, 0), B(100, 1), H(5, 1)]);
  const b = balance(l);
  assert.notEqual(b, l);
  assert.deepEqual(teamCounts(b.filter((m) => !m.bot)), [3, 2]);
  const moved = b.filter((m, i) => m.team !== l[i].team);
  assert.equal(moved.length, 1, 'one move turns 4v1 into 3v2');
  assert.equal(b.find((m) => m.id === 100).team, 1);
  assert.deepEqual(b.map((m) => m.id), l.map((m) => m.id), 'order kept');
  const even = [H(1, 0), H(2, 1), H(3, 0)];
  assert.deepEqual(balance(even), even, 'a gap of 1 is fine');
  const u = balance([H(1, -1), H(2, -1), H(3, -1)]);
  assert.deepEqual(teamCounts(u), [2, 1], 'unassigned humans are placed');
  const big = balance([1, 2, 3, 4, 5, 6].map((i) => H(i, 1)));
  assert.deepEqual(teamCounts(big), [3, 3]);
});

const plan = (o) => fillPlan({ size: 4, fill: true, diffs: ['normal', 'easy'], nextId: TEAM.botId0, names: TEAM.botNames, bots: [], ...o });

test('fillPlan: fills both teams up to the team size with per-team difficulty', () => {
  const p = plan({ humans: [H(1, 0), H(2, 1), H(3, 1)] });
  assert.equal(p.add.filter((a) => a.team === 0).length, 3);
  assert.equal(p.add.filter((a) => a.team === 1).length, 2);
  assert.ok(p.add.every((a) => a.diff === (a.team === 0 ? 'normal' : 'easy')));
  assert.deepEqual(p.add.map((a) => a.id), [100, 101, 102, 103, 104]);
  assert.equal(p.nextId, 105);
  assert.equal(new Set(p.add.map((a) => a.n)).size, 5, 'distinct names');
  assert.ok(p.add.every((a) => TEAM.botNames.includes(a.n)));
  assert.deepEqual(p.remove, []);
});

test('fillPlan: uneven sizes, the 8 cap, never reusing ids, names in use skipped', () => {
  const p = plan({ humans: [H(1, 0)], size: 2, nextId: 107, bots: [B(103, 1, { n: 'ACE' })] });
  assert.deepEqual(p.add.map((a) => [a.id, a.team]), [[107, 0], [108, 1]]);
  assert.ok(!p.add.some((a) => a.n === 'ACE'));
  assert.equal(p.nextId, 109);
  const low = plan({ humans: [], nextId: 3 });
  assert.equal(low.add[0].id, TEAM.botId0, 'bot ids start at botId0');
  const humans = [1, 2, 3, 4, 5].map((i) => H(i, 0));
  const cap = plan({ humans });
  assert.ok(humans.length + cap.add.length <= TEAM.maxPlayers);
  assert.equal(cap.add.filter((a) => a.team === 1).length, 3, 'red still gets bots up to the cap');
});

test('fillPlan: a human joining a team full of bots removes the surplus bot, highest id first', () => {
  const bots = [B(100, 0), B(101, 0), B(102, 0), B(103, 1), B(104, 1), B(105, 1)];
  const p = plan({ humans: [H(1, 0), H(2, 1), H(3, 1)], bots, nextId: 106 });
  assert.deepEqual(p.add, []);
  assert.deepEqual(p.remove, [105]);
  assert.equal(p.nextId, 106);
  const two = plan({ humans: [H(1, 0), H(2, 0), H(3, 0), H(4, 1)], bots, nextId: 106 });
  assert.deepEqual(two.remove, [102, 101]);
});

test('fillPlan: fill off removes every bot; stray no-team bots are removed', () => {
  const bots = [B(100, 0), B(101, 1), B(102, 1)];
  const p = plan({ humans: [H(1, 0)], bots, fill: false, nextId: 103 });
  assert.deepEqual(p, { add: [], remove: [102, 101, 100], nextId: 103 });
  const s = plan({ humans: [H(1, 0)], bots: [B(100, -1)], size: 1, nextId: 101 });
  assert.deepEqual(s.remove, [100]);
  assert.deepEqual(s.add.map((a) => a.team), [1]);
});

test('fillPlan: runs out of names gracefully', () => {
  const p = plan({ humans: [], names: ['ONE'] });
  assert.equal(p.add.length, 8);
  assert.equal(new Set(p.add.map((a) => a.n)).size, 8);
  assert.ok(p.add.every((a) => a.n.length <= TEAM.nameMax));
});
