// Boundary checks of team lobby / match-control messages (src/net_validate_lobby.js).
import './helpers/map_harness.mjs'; // maps.js imports embedded assets: stub them in Node
import test from 'node:test';
import assert from 'node:assert/strict';
import { TEAM } from '../src/config_team.js';

const { cleanLobbyMsg, cleanRules, cleanRoster } = await import('../src/net_validate_lobby.js');
const HOST = 1;
const lobby = (over = {}) => ({
  t: 'lobby', seq: 3, mode: 'tdm', map: 'pier', wx: 'random', size: 4, fill: true, diff: ['normal', 'easy'],
  rules: { kills: 25, mins: 8, ff: false }, members: [{ id: 1, n: 'ADA', team: 0, ready: true, ver: 'B' }, { id: 2, n: 'Ivy', team: 1, ready: false, ver: '' }],
  bots: [{ id: 100, n: 'ACE', team: 0, diff: 'normal' }], live: false, nb: 101, ts: 5, ...over,
});
const roster = [{ id: 1, n: 'ADA', team: 0, bot: 0 }, { id: 100, n: 'ACE', team: 1, bot: 1, diff: 'hard' }];
const start = (over = {}) => ({ t: 'start', mode: 'tdm', id: 2, map: 'town', wx: 'rain', ws: 99, t0: 1e12, dur: 480000, rules: { kills: 25, mins: 8, ff: false }, roster, ts: 1, ...over });
const sc = (over = {}) => ({ t: 'sc', k: [3, 1], tab: [[1, 3, 0, 20], [100, 1, 3, 0]], seq: 7, ts: 1, ...over });

test('lobby: well-formed passes, cleaned; host only', () => {
  const c = cleanLobbyMsg(lobby(), HOST, HOST);
  assert.equal(c.t, 'lobby');
  assert.equal(c.members.length, 2);
  assert.equal(c.ts, 5);
  assert.equal(cleanLobbyMsg(lobby(), 2, HOST), null, 'not from the host');
  const evil = cleanLobbyMsg(lobby({ members: [{ id: 1, n: '<img src=x onerror=1>', team: 0, ready: 1, ver: 'B' }] }), HOST, HOST);
  assert.ok(!/[<>]/.test(evil.members[0].n));
  assert.equal(evil.members[0].ready, true);
  for (const bad of [
    { map: 'atlantis' }, { wx: 'lava' }, { size: 5 }, { size: 0 }, { fill: 'yes' }, { diff: ['normal'] }, { diff: ['normal', 'god'] },
    { rules: { kills: 0, mins: 8 } }, { rules: { kills: 99, mins: 8 } }, { rules: null }, { mode: 'duel' }, { seq: -1 },
    { members: [{ id: 1, n: 'A', team: 2 }] }, { members: [{ id: 100, n: 'A', team: 0 }] }, { members: [{ id: 1, n: 'A', team: 0 }, { id: 1, n: 'B', team: 1 }] },
    { members: Array.from({ length: TEAM.maxPlayers + 1 }, (_, i) => ({ id: i + 1, n: 'P', team: i % 2 })) },
    { members: [{ id: 1, n: 'x'.repeat(200), team: 0 }] }, { bots: [{ id: 5, n: 'B', team: 0, diff: 'normal' }] },
    { bots: [{ id: 100, n: 'B', team: 0, diff: 'nope' }] }, { live: 'no' }, { nb: 5 },
  ]) assert.equal(cleanLobbyMsg(lobby(bad), HOST, HOST), null, JSON.stringify(bad));
  assert.equal(cleanLobbyMsg(lobby({ rules: { kills: 3, mins: 1, ff: true } }), HOST, HOST).rules.ff, false, 'friendly fire forced off');
});

test('want: from a member about itself only; fields checked', () => {
  assert.deepEqual(cleanLobbyMsg({ t: 'want', team: 1, name: ' Sam ', ready: true, ver: 'B', id: 9 }, 3, HOST), { t: 'want', team: 1, name: 'Sam', ready: true, ver: 'B' });
  assert.equal(cleanLobbyMsg({ t: 'want', team: 2 }, 3, HOST), null);
  assert.equal(cleanLobbyMsg({ t: 'want', ready: 'y' }, 3, HOST), null);
  assert.equal(cleanLobbyMsg({ t: 'want' }, 3, HOST), null, 'empty');
  assert.equal(cleanLobbyMsg({ t: 'want', name: '<>' }, 3, HOST), null, 'only an empty name');
  assert.equal(cleanLobbyMsg({ t: 'want', ver: 'x'.repeat(41) }, 3, HOST), null);
  assert.equal(cleanLobbyMsg({ t: 'want', ready: true }, HOST, HOST), null, 'the host does not send want');
  assert.equal(cleanLobbyMsg({ t: 'want', ready: true }, 0, HOST), null, 'no sender');
});

test('start (tdm): resolved weather, clock, rules, roster, optional sc', () => {
  const c = cleanLobbyMsg(start({ sc: sc() }), HOST, HOST);
  assert.equal(c.roster.length, 2);
  assert.equal(c.roster[1].diff, 'hard');
  assert.deepEqual(c.sc.k, [3, 1]);
  assert.equal(cleanLobbyMsg(start(), 2, HOST), null, 'host only');
  for (const bad of [
    { wx: 'random' }, { map: 'x' }, { t0: -1 }, { dur: 0 }, { dur: 1e9 }, { ws: -1 }, { roster: [] },
    { roster: [{ id: 100, n: 'X', team: 0, bot: 0 }] }, { roster: [{ id: 5, n: 'X', team: 0, bot: 1 }] },
    { roster: [{ id: 5, n: 'X', team: -1 }] }, { sc: { k: [1], tab: [], seq: 0 } }, { mode: 'duel' },
  ]) assert.equal(cleanLobbyMsg(start(bad), HOST, HOST), null, JSON.stringify(bad));
});

test('ros, sc, end', () => {
  assert.equal(cleanLobbyMsg({ t: 'ros', roster }, HOST, HOST).roster.length, 2);
  assert.equal(cleanLobbyMsg({ t: 'ros', roster }, 2, HOST), null);
  assert.equal(cleanLobbyMsg({ t: 'ros', roster: 'x' }, HOST, HOST), null);
  assert.deepEqual(cleanLobbyMsg(sc(), HOST, HOST).tab[1], [100, 1, 3, 0]);
  assert.equal(cleanLobbyMsg(sc({ tab: Array.from({ length: TEAM.scRowsMax + 1 }, (_, i) => [i + 1, 0, 0, 0]) }), HOST, HOST), null);
  assert.equal(cleanLobbyMsg(sc({ k: [-1, 0] }), HOST, HOST), null);
  assert.equal(cleanLobbyMsg(sc(), 3, HOST), null);
  const e = cleanLobbyMsg({ t: 'end', mode: 'tdm', win: 'draw', sc: sc() }, HOST, HOST);
  assert.equal(e.win, 'draw');
  assert.equal(cleanLobbyMsg({ t: 'end', mode: 'tdm', win: 2, sc: sc() }, HOST, HOST), null);
  assert.equal(cleanLobbyMsg({ t: 'end', mode: 'tdm', win: 0, sc: null }, HOST, HOST), null);
  assert.equal(cleanLobbyMsg({ t: 'nope' }, HOST, HOST), null);
});

test('sc / end: optional per-player stats rows st [id, dmg, shots, hits, heads]', () => {
  const st = [[1, 340, 120, 50, 9], [100, 210, 80, 30, 2]];
  assert.deepEqual(cleanLobbyMsg({ t: 'end', mode: 'tdm', win: 0, sc: sc(), st }, HOST, HOST).st, st);
  assert.deepEqual(cleanLobbyMsg(sc({ st }), HOST, HOST).st, st);
  assert.equal(cleanLobbyMsg({ t: 'end', mode: 'tdm', win: 0, sc: sc() }, HOST, HOST).st, undefined, 'optional');
  assert.deepEqual(cleanLobbyMsg(sc({ st: [[1, 5, 2, 9, 9]] }), HOST, HOST).st, [[1, 5, 2, 2, 2]], 'hits clamped to shots');
  for (const bad of [[[1, -5, 0, 0, 0]], [[1, NaN, 0, 0, 0]], [[1, 1e9, 0, 0, 0]], [[1, 5, 2, 1]], 'x', [[1, 1, 1, 1, 1], [1, 1, 1, 1, 1]]]) {
    assert.equal(cleanLobbyMsg({ t: 'end', mode: 'tdm', win: 0, sc: sc(), st: bad }, HOST, HOST), null, JSON.stringify(bad));
    assert.equal(cleanLobbyMsg(sc({ st: bad }), HOST, HOST), null, JSON.stringify(bad));
  }
});

test('helpers', () => {
  assert.deepEqual(cleanRules({ kills: 15, mins: 5, ff: true }), { kills: 15, mins: 5, ff: false, specials: true });
  assert.equal(cleanRules({ kills: 15, mins: 5, specials: false }).specials, false);
  assert.equal(cleanRules({ kills: 1.5, mins: 5 }), null);
  assert.equal(cleanRoster(Array.from({ length: TEAM.maxPlayers + 1 }, (_, i) => ({ id: i + 1, n: 'P', team: 0 }))), null);
});
