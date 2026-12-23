// Co-op Survival in the lobby (src/lobby_state.js) and in the menu's words (src/menu_facts.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { newLobby, withMember, withoutMember, applySet, applyWant, moveMember, setLive, startRoster, canStart } from '../src/lobby_state.js';
import { COOP } from '../src/config_coop.js';
import { MAP_ORDER } from '../src/maps.js';
import { summaryLine, playLabel, modeTile, teamLike } from '../src/menu_facts.js';

const room = (n, o = { mode: 'coop', diff1: 'easy' }) => Array.from({ length: n }, (_, i) => i + 1).reduce((l, id) => withMember(l, { id, n: 'P' + id, ver: 'v' }), newLobby(o));
const teams = (l) => [0, 1].map((t) => startRoster(l).filter((r) => r.team === t));

test('one to four players are all blue; only a lone one gets a buddy; four enemies', () => {
  for (let n = 1; n <= COOP.humansMax; n++) {
    const l = room(n), [blue, red] = teams(l);
    assert.equal(blue.length, Math.max(n, COOP.blueMin));
    assert.equal(blue.filter((r) => r.bot).length, n === 1 ? 1 : 0);
    assert.equal(red.length, COOP.reds);
    assert.ok(red.every((r) => r.bot && r.diff === 'easy'));
    assert.ok(canStart(l, 'v').ok);
  }
});

test('the buddy leaves when a friend joins and comes back when the friend goes', () => {
  const two = room(2), one = withoutMember(two, 2);
  assert.equal(teams(two)[0].filter((r) => r.bot).length, 0);
  assert.equal(teams(one)[0].filter((r) => r.bot).length, 1);
});

test('nobody changes sides in co-op', () => {
  const l = room(2);
  assert.equal(applyWant(l, 2, { team: 1 }), l);
  assert.equal(moveMember(l, 2, 1), l);
  assert.equal(applySet(l, 'hvb', false), l);
});

test('a fifth player: before a run the room is a team battle, during one the player waits', () => {
  const five = withMember(room(4), { id: 5, n: 'P5', ver: 'v' });
  assert.equal(five.mode, 'tdm');
  assert.equal(five.members.length, 5);
  const live = withMember(setLive(room(4), true), { id: 5, n: 'P5', ver: 'v' });
  assert.equal(live.mode, 'coop');
  assert.equal(live.members.filter((m) => m.team === 0).length, 4);
  assert.equal(setLive(live, false).mode, 'tdm');
});

test('switching the mode in the lobby plans the bots afresh both ways, on every map', () => {
  for (const map of MAP_ORDER) {
    const l = applySet(room(2, { mode: 'tdm', map, size: 1 }), 'mode', 'coop');
    assert.equal(l.mode, 'coop');
    assert.equal(l.map, map);
    assert.deepEqual(teams(l).map((t) => t.length), [2, 4]);
    const back = applySet(l, 'mode', 'tdm');
    assert.equal(back.mode, 'tdm');
    assert.ok(startRoster(back).length <= 8);
  }
  assert.equal(applySet(room(5, { mode: 'tdm' }), 'mode', 'coop').mode, 'tdm');
  assert.equal(applySet(setLive(room(2), true), 'mode', 'tdm').mode, 'coop');
});

test('the menu knows the mode, its best wave and its button', () => {
  assert.ok(teamLike('coop') && teamLike('team') && !teamLike('solo'));
  const s = { mode: 'coop', rules: 'standard' };
  assert.match(summaryLine(s, 'Pier', {}, 7), /7/);
  assert.ok(!/\{/.test(summaryLine(s, 'Pier', {}, 0)));
  assert.equal(playLabel('coop').disabled, false);
  assert.ok(modeTile('coop', 'standard').value);
});
