// "Humans vs bots" (lobby_state.js hvb, teams.js humanSide / gather): every human on one side, bots on the
// other, through late join, leave / rejoin, host migration, rematch and the lobby message.
import './helpers/map_harness.mjs'; // maps.js imports embedded assets: stub them in Node
import test from 'node:test';
import assert from 'node:assert/strict';
const {
  newLobby, withMember, withoutMember, applyWant, applySet, planBots, promote, setLive, lobbyMessage, together, startRoster, withBots,
} = await import('../src/lobby_state.js');
const { cleanLobbyMsg } = await import('../src/net_validate_lobby.js');
const { humanSide, gather, autoTeam } = await import('../src/teams.js');
import { TEAM } from '../src/config_team.js';

const lobby = (o = {}) => newLobby({ map: 'pier', wx: 'clear', size: 4, ...o });
const add = (l, ...ids) => ids.reduce((x, id) => withMember(x, { id, n: 'P' + id, ver: 'B' }), l);
const sides = (l) => l.members.map((m) => m.team);
const botsOn = (l, t) => l.bots.filter((b) => b.team === t).length;
const frozen = (o) => JSON.parse(JSON.stringify(o));

test('teams: humanSide and autoTeam(together) keep humans on one side; gather moves them there', () => {
  const list = [{ id: 1, team: 1 }, { id: 100, team: 0, bot: true }];
  assert.equal(humanSide([]), 0, 'nobody yet: blue');
  assert.equal(humanSide(list), 1);
  assert.equal(autoTeam(list, 4, true), 1, 'together: the humans side');
  assert.equal(autoTeam(list, 4, false), 0, 'mixed: the smaller side');
  assert.equal(autoTeam([{ id: 1, team: 1 }], 1, true), 0, 'humans side full: the usual rule');
  const mixed = [{ id: 1, team: 0 }, { id: 2, team: 1 }, { id: 3, team: 0 }, { id: 100, team: 1, bot: true }];
  const snap = frozen(mixed);
  assert.deepEqual(gather(mixed).map((m) => m.team), [0, 0, 0, 1]);
  assert.deepEqual(frozen(mixed), snap, 'input untouched');
  assert.equal(gather([1, 2, 3, 4, 5].map((id) => ({ id, team: id % 2 }))), null, 'five humans do not fit on one team');
});

test('on by default: 2-4 humans all on blue, red is all bots, empty friendly seats get bots', () => {
  const l = add(lobby(), 1, 2, 3);
  assert.equal(l.hvb, true);
  assert.equal(together(l), true);
  assert.deepEqual(sides(l), [0, 0, 0]);
  assert.equal(botsOn(l, 0), 1, 'one friendly bot fills the fourth seat');
  assert.equal(botsOn(l, 1), 4, 'the enemy side is four bots');
  const ros = startRoster(l);
  assert.ok(ros.filter((r) => r.team === 1).every((r) => r.bot === 1), 'no human on red');
});

test('the humans side follows where the humans are (a host on red keeps the humans on red)', () => {
  let l = add(lobby(), 1);
  l = applyWant(l, 1, { team: 1 });
  assert.deepEqual(sides(l), [1]);
  l = add(l, 2, 3);
  assert.deepEqual(sides(l), [1, 1, 1]);
  assert.equal(botsOn(l, 0), 4);
});

test('a full humans side grows the team size instead of splitting the humans; a fifth human goes across', () => {
  let l = add(lobby({ size: 2 }), 1, 2);
  assert.equal(l.size, 2);
  l = add(l, 3);
  assert.deepEqual(sides(l), [0, 0, 0]);
  assert.equal(l.size, 3);
  assert.equal(botsOn(l, 1), 3);
  l = add(l, 4, 5);
  assert.equal(l.members.find((m) => m.id === 5).team, 1, 'five humans do not fit on one team');
  assert.equal(together(l), false, 'then the mixed rules apply');
});

test('fill off: the bots side is still filled, friendly seats stay empty', () => {
  const l = applySet(add(lobby(), 1, 2), 'fill', false);
  assert.equal(botsOn(l, 0), 0);
  assert.equal(botsOn(l, 1), 4);
});

test('the enemy bots use the enemy side difficulty setting', () => {
  const l = applySet(applySet(add(lobby(), 1, 2), 'diff1', 'easy'), 'diff0', 'hard');
  assert.ok(l.bots.filter((b) => b.team === 1).every((b) => b.diff === 'easy'));
  assert.ok(l.bots.filter((b) => b.team === 0).every((b) => b.diff === 'hard'));
});

test('late join while live: the joiner goes to the humans side and a friendly bot is retired', () => {
  let l = setLive(add(lobby(), 1, 2), true);
  const friendly = l.bots.filter((b) => b.team === 0).map((b) => b.id);
  assert.equal(friendly.length, 2);
  l = add(l, 3);
  assert.equal(l.members.find((m) => m.id === 3).team, 0);
  const plan = planBots(l);
  assert.equal(plan.remove.length, 1, 'one surplus friendly bot, removed at its next death by the match code');
  assert.ok(friendly.includes(plan.remove[0]));
  assert.equal(plan.add.length, 0);
});

test('leave and rejoin, host migration and rematch keep the humans together', () => {
  let l = add(lobby(), 1, 2, 3);
  l = withoutMember(l, 2);
  assert.equal(botsOn(l, 0), 2, 'the leaver is replaced by a friendly bot');
  l = add(l, 2);
  assert.deepEqual(sides(l), [0, 0, 0], 'the rejoiner is back on the humans side');
  const mirrored = cleanLobbyMsg(lobbyMessage(setLive(l, true)), 1, 1);
  const { t, ...m } = mirrored; // eslint-disable-line no-unused-vars
  const p = promote(m, [{ id: 2, n: 'P2' }, { id: 3, n: 'P3' }, { id: 4, n: 'P4' }]);
  assert.equal(p.hvb, true, 'the new host keeps the arrangement');
  assert.equal(p.live, false);
  assert.deepEqual(sides(p), [0, 0, 0], 'a newcomer under the new host joins the humans side');
  const again = setLive(setLive(p, false), true); // Rematch: same lobby, live again
  assert.deepEqual(sides(again), [0, 0, 0]);
  assert.equal(again.bots.filter((b) => b.team === 1).length, 4);
});

test('the host switches the arrangement: off splits the humans evenly, on gathers them; not while live', () => {
  const l = add(lobby(), 1, 2, 3, 4);
  const mixed = applySet(l, 'hvb', false);
  assert.equal(mixed.hvb, false);
  assert.deepEqual([0, 1].map((t) => mixed.members.filter((m) => m.team === t).length), [2, 2]);
  assert.equal(botsOn(mixed, 0) + botsOn(mixed, 1), 4);
  const back = applySet(mixed, 'hvb', true);
  assert.deepEqual(sides(back), [0, 0, 0, 0]);
  assert.equal(botsOn(back, 1), 4);
  assert.equal(applySet(setLive(l, true), 'hvb', false).hvb, true, 'no change during a match');
  assert.equal(applySet(l, 'hvb', 'yes'), l, 'a bad value changes nothing');
  const small = applySet(applySet(add(lobby({ size: 1, hvb: false }), 1, 2), 'hvb', true), 'size', 1);
  assert.equal(small.size, 2, 'gathering grew the team size to fit both; it cannot shrink below them');
});

test('members may still switch by hand under the usual rule', () => {
  const l = add(lobby(), 1, 2, 3);
  const moved = applyWant(l, 3, { team: 1 });
  assert.equal(moved.members.find((m) => m.id === 3).team, 1, '3-0 to 2-1 is allowed today');
  assert.equal(withBots(moved), moved);
});

test('lobby message: hvb travels and is validated; an older host (no field) means mixed', () => {
  const l = add(lobby(), 1, 2);
  const msg = lobbyMessage(l);
  assert.equal(msg.hvb, true);
  assert.equal(cleanLobbyMsg(msg, 1, 1).hvb, true);
  const { hvb, ...old } = msg; // eslint-disable-line no-unused-vars
  assert.equal(cleanLobbyMsg(old, 1, 1).hvb, false);
  assert.equal(cleanLobbyMsg({ ...msg, hvb: 'yes' }, 1, 1), null);
  assert.equal(cleanLobbyMsg({ ...msg, hvb: 0 }, 1, 1).hvb, false);
  assert.equal(newLobby({}).hvb, true, 'saved settings without the field: on');
  assert.equal(newLobby({ hvb: false }).hvb, false);
  assert.equal(TEAM.maxTeam, 4, 'together mode supports the documented 4-human room');
  assert.equal(TEAM.maxPlayers, TEAM.maxTeam * 2, 'the room has two equally sized teams');
});
