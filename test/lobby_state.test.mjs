// Team lobby reducers (src/lobby_state.js): pure, immutable, host-authoritative.
import './helpers/map_harness.mjs'; // maps.js imports embedded assets: stub them in Node
import test from 'node:test';
import assert from 'node:assert/strict';
const {
  newLobby, withMember, withoutMember, applyWant, applySet, withBots, withoutBot, planBots, moveMember, balanced,
  startRoster, syncMembers, promote, setLive, canStart, lobbyMessage, mapAllowed,
} = await import('../src/lobby_state.js');
import { TEAM } from '../src/config_team.js';

// the mixed arrangement (humans split evenly); Humans vs bots has its own tests (test/lobby_together.test.mjs)
const base = () => newLobby({ map: 'pier', wx: 'clear', size: 4, fill: true, hvb: false });
const frozen = (o) => JSON.parse(JSON.stringify(o));

test('newLobby: defaults, valid settings only', () => {
  const l = newLobby({ map: 'nowhere', wx: 'lava', size: 9, diff0: 'easy', diff1: 'bogus', kills: 3, mins: 99 });
  assert.equal(l.mode, 'tdm');
  assert.equal(l.map, 'pier', 'an unknown map falls back to the default arena');
  assert.equal(l.wx, 'clear');
  assert.equal(l.size, TEAM.maxTeam);
  assert.deepEqual(l.diff, ['easy', TEAM.defaultDiff]);
  assert.deepEqual(l.rules, { kills: TEAM.kills, mins: TEAM.mins, ff: false, specials: true });
  assert.equal(l.live, false);
  assert.equal(l.nb, TEAM.botId0);
  assert.deepEqual(l.members, []);
  assert.equal(newLobby({ map: 'town', size: 2 }).map, 'town');
});

test('withMember: auto team, names cleaned, bots fill and give way, nothing mutated', () => {
  const l0 = base(), snap = frozen(l0);
  const l1 = withMember(l0, { id: 1, n: '<b>ADA</b>', ver: 'B' });
  assert.deepEqual(frozen(l0), snap, 'input untouched');
  assert.equal(l1.members[0].team, 0);
  assert.equal(l1.members[0].n, 'bADAb');
  assert.equal(l1.bots.length, 7, '4v4: 3 blue bots + 4 red');
  assert.ok(l1.seq > l0.seq);
  const l2 = withMember(l1, { id: 2, n: '' });
  assert.equal(l2.members[1].n, 'PLAYER 2');
  assert.equal(l2.members[1].team, 1, 'the joiner goes to the team with fewer humans');
  assert.equal(l2.bots.length, 6);
  assert.ok(l2.bots.every((b) => b.id >= TEAM.botId0));
  // bot ids are never reused
  const ids = new Set(l1.bots.map((b) => b.id));
  const l3 = withMember(withoutMember(l2, 2), { id: 3 });
  const l4 = withoutMember(l3, 3);
  const added = l4.bots.filter((b) => !ids.has(b.id));
  assert.ok(added.every((b) => b.id >= l1.nb), 'a new bot gets a fresh id');
  assert.equal(withMember(l1, { id: 1, n: 'ADA', ver: 'B' }) !== l1, true, 'a rename is a change');
  assert.equal(withMember(l1, { id: 0 }), l1, 'bad id ignored');
  assert.equal(withMember(l1, { id: 100 }), l1, 'bot ids are not members');
});

test('withMember: both teams full of humans grows the team size', () => {
  let l = newLobby({ size: 1, fill: true, hvb: false });
  l = withMember(l, { id: 1 }); l = withMember(l, { id: 2 });
  assert.equal(l.size, 1);
  l = withMember(l, { id: 3 });
  assert.equal(l.size, 2);
  assert.equal(l.members.length, 3);
});

test('applyWant: team switch only when canSwitch, name, ready, version', () => {
  let l = withMember(withMember(base(), { id: 1 }), { id: 2 });
  const blue = l.members.find((m) => m.id === 1).team;
  assert.equal(applyWant(l, 1, { team: 1 - blue }), l, '1 v 1: moving would make it 0 v 2');
  const solo = withMember(base(), { id: 1 });
  assert.equal(applyWant(solo, 1, { team: 1 }).members[0].team, 1, 'alone: either side');
  l = withMember(l, { id: 3 });
  l = applyWant(l, 2, { name: '  Ivy<script>  ', ready: true, ver: 'B1' });
  const m2 = l.members.find((m) => m.id === 2);
  assert.equal(m2.n, 'Ivyscript');
  assert.equal(m2.ready, true);
  assert.equal(m2.ver, 'B1');
  assert.equal(applyWant(l, 2, { name: '<>' }), l, 'an empty cleaned name changes nothing');
  assert.equal(applyWant(l, 9, { ready: true }), l, 'unknown member');
  assert.equal(applyWant(l, 2, { team: 7 }), l, 'bad team');
  // 3 humans: 2 vs 1. The lone one cannot join the other side (gap would be 3)
  const counts = [0, 1].map((t) => l.members.filter((m) => m.team === t).length);
  const lone = l.members.find((m) => counts[m.team] === 1);
  assert.equal(applyWant(l, lone.id, { team: 1 - lone.team }), l);
});

test('applySet: maps, weather, size bounds, fill, difficulty, limits', () => {
  let l = withMember(base(), { id: 1 });
  assert.equal(applySet(l, 'map', 'town').map, 'town');
  assert.equal(applySet(l, 'map', 'atlantis'), l);
  assert.equal(applySet(l, 'wx', 'random').wx, 'random');
  assert.equal(applySet(l, 'wx', 'lava'), l);
  const s2 = applySet(l, 'size', 2);
  assert.equal(s2.size, 2);
  assert.equal(s2.bots.length, 3);
  // No remaining map is narrow. The size-change branch that leaves a map Hold cannot host is still
  // the one that used to drop Iron Bridge: pin town as narrow for this assertion only.
  const savedNarrow = TEAM.narrowMaps;
  try {
    TEAM.narrowMaps = ['town'];
    assert.equal(applySet(applySet(s2, 'map', 'town'), 'size', 3).map !== 'town', true, 'growing past 2 leaves the narrow map');
  } finally {
    TEAM.narrowMaps = savedNarrow;
  }
  assert.equal(applySet(l, 'size', 5), l);
  assert.equal(applySet(l, 'size', 0), l);
  assert.equal(applySet(l, 'size', 3, { cap: 4 }), l, 'bounded by the room cap');
  assert.equal(applySet(l, 'size', 2, { cap: 4 }).size, 2);
  let h = withMember(withMember(withMember(l, { id: 2 }), { id: 3 }), { id: 4 });
  h = moveMember(h, h.members.find((m) => m.team === 1).id, 0);
  const most = Math.max(...[0, 1].map((t) => h.members.filter((m) => m.team === t).length));
  assert.equal(applySet(h, 'size', most - 1), h, 'never below the humans on a team');
  const off = applySet(l, 'fill', false);
  assert.equal(off.fill, false);
  assert.equal(off.bots.length, 0);
  assert.equal(applySet(l, 'fill', 'yes'), l);
  const d = applySet(l, 'diff1', 'hard');
  assert.deepEqual(d.diff, [TEAM.defaultDiff, 'hard']);
  assert.ok(d.bots.filter((b) => b.team === 1).every((b) => b.diff === 'hard'));
  assert.equal(applySet(l, 'diff0', 'godlike'), l);
  assert.equal(applySet(l, 'kills', 40).rules.kills, 40);
  assert.equal(applySet(l, 'kills', 3), l, 'not an option');
  assert.equal(applySet(l, 'kills', 3, { test: true }).rules.kills, 3, 'test pages may set small limits');
  assert.equal(applySet(l, 'mins', 12).rules.mins, 12);
  assert.equal(applySet(l, 'mins', 1, { test: true }).rules.mins, 1);
  assert.equal(applySet(l, 'ff', true), l, 'friendly fire stays off');
  assert.equal(applySet(l, 'map', 'pier'), l, 'same value is no change');
});

test('moveMember, balanced', () => {
  let l = base();
  for (const id of [1, 2, 3, 4]) l = withMember(l, { id });
  const blue = l.members.filter((m) => m.team === 0).map((m) => m.id);
  for (const id of blue) l = moveMember(l, id, 1);
  assert.equal(l.members.filter((m) => m.team === 1).length, 4);
  assert.equal(moveMember(l, 1, 1), l, 'already there');
  assert.equal(moveMember(l, 99, 0), l);
  const b = balanced(l);
  assert.deepEqual([0, 1].map((t) => b.members.filter((m) => m.team === t).length), [2, 2]);
  assert.equal(balanced(b), b, 'already balanced');
});

test('live: bots are only added; removals are planned for the match code', () => {
  let l = withMember(base(), { id: 1 });
  l = setLive(l, true);
  assert.equal(l.live, true);
  const before = l.bots.length;
  const j = withMember(l, { id: 2 });
  assert.equal(j.bots.length, before, 'a mid-match joiner retires a bot later, not now');
  const plan = planBots(j);
  assert.equal(plan.remove.length, 1);
  const team2 = j.members.find((m) => m.id === 2).team;
  assert.equal(j.bots.find((b) => b.id === plan.remove[0]).team, team2, 'the retired bot is on the joiner\'s team');
  const r = withoutBot(j, plan.remove[0]);
  assert.equal(r.bots.length, before - 1);
  assert.equal(withoutBot(r, 12345), r);
  const left = withoutMember(r, 2);
  assert.equal(left.bots.length, before, 'a leaver is replaced by a bot at once');
  assert.equal(setLive(left, false).live, false);
});

test('startRoster, lobbyMessage, syncMembers, promote, canStart', () => {
  let l = withMember(withMember(base(), { id: 1, ver: 'B' }), { id: 2, ver: 'B' });
  const ros = startRoster(l);
  assert.equal(ros.length, 8);
  assert.deepEqual(Object.keys(ros[0]).sort(), ['bot', 'id', 'n', 'team']);
  const bots = ros.filter((r) => r.bot);
  assert.equal(bots.length, 6);
  assert.deepEqual(bots.map((b) => b.team).sort(), [0, 0, 0, 1, 1, 1]);
  assert.ok(bots.every((r) => r.diff === TEAM.defaultDiff && r.id >= TEAM.botId0));
  const msg = lobbyMessage(l);
  assert.equal(msg.t, 'lobby');
  assert.deepEqual(Object.keys(msg).sort(), ['bots', 'diff', 'fill', 'hvb', 'live', 'map', 'members', 'mode', 'nb', 'rules', 'seq', 'size', 'wx', 'wxc', 'wxsc', 't'].sort());
  const s = syncMembers(l, [{ id: 2, n: 'IVY' }, { id: 5, n: 'SAM' }]);
  assert.deepEqual(s.members.map((m) => m.id), [2, 5]);
  const p = promote(setLive(l, true), [{ id: 2, n: 'X' }]);
  assert.equal(p.live, false);
  assert.deepEqual(p.members.map((m) => m.id), [2]);
  assert.equal(p.bots.length, 7);
  assert.deepEqual(canStart(l, 'B'), { ok: true, hint: '' });
  const old = applyWant(l, 2, { ver: 'A' });
  assert.equal(canStart(old, 'B').ok, false);
  assert.match(canStart(old, 'B').hint, /PLAYER 2/);
  assert.match(canStart(withMember(l, { id: 3 }), 'B').hint, /Waiting/);
  assert.equal(canStart(applySet(withMember(newLobby({ size: 1, hvb: false }), { id: 1, ver: 'B' }), 'fill', false), 'B').ok, false, 'nobody to fight');
  assert.deepEqual(TEAM.narrowMaps, [], 'no remaining map is narrow');
  assert.equal(mapAllowed('pier', 4), true);
  assert.equal(mapAllowed('atlantis', 2), false);
});

test('withBots keeps the lobby when nothing changes', () => {
  const l = withMember(base(), { id: 1 });
  assert.equal(withBots(l), l);
});
