// Match length (src/match_length.js): Standard or Quick, for a duel (rounds) and a team match (limits).
import './helpers/map_harness.mjs'; // maps.js imports embedded assets: stub them in Node
import test from 'node:test';
import assert from 'node:assert/strict';
import { RULES } from '../src/config.js';
import { TEAM } from '../src/config_team.js';
import { DOM } from '../src/dom_config.js';
import { cleanMsg } from '../src/net_validate.js';
import { readSettings } from '../src/settings_load.js';
const { winsFor, wireWins, cleanWins, lengthOfWins, teamLimits, lengthOfRules, cleanLength } = await import('../src/match_length.js');
const { newLobby, applySet, withMember, lobbyMessage } = await import('../src/lobby_state.js');
const { cleanLobbyMsg, cleanRules } = await import('../src/net_validate_lobby.js');
const { normRules } = await import('../src/tdm_rules.js');
const { cleanOpts } = await import('../src/menu_net.js');

test('duel: Quick is first to 3 (best of 5), Standard first to 5; wn travels only for Quick', () => {
  assert.equal(RULES.quickWins, 3);
  assert.equal(winsFor('quick'), 3);
  assert.equal(winsFor('standard'), RULES.winsNeeded);
  assert.equal(winsFor('bogus'), RULES.winsNeeded);
  assert.deepEqual(wireWins('standard'), {}, 'a standard start is unchanged');
  assert.deepEqual(wireWins('quick'), { wn: 3 });
  assert.equal(cleanWins(3), 3);
  assert.equal(cleanWins(undefined), RULES.winsNeeded, 'an older host sends none: standard');
  assert.equal(cleanWins(2), RULES.winsNeeded, 'an unknown count is standard');
  assert.equal(lengthOfWins(3), 'quick');
  assert.equal(lengthOfWins(5), 'standard');
  assert.equal(cleanLength('quick'), 'quick');
  assert.equal(cleanLength({}), 'standard');
});

test('duel start and opts carry wn through the boundary check', () => {
  const start = cleanMsg({ t: 'start', id: 3, map: 'pier', ts: 1, wx: 'clear', ws: 7, wn: 3 });
  assert.equal(start.wn, 3);
  const plain = cleanMsg({ t: 'start', id: 3, map: 'pier', ts: 1, wx: 'clear', ws: 7 });
  assert.equal(plain.wn, undefined);
  const bad = cleanMsg({ t: 'start', id: 3, map: 'pier', ts: 1, wx: 'clear', ws: 7, wn: 'x' });
  assert.ok(!bad || bad.wn === undefined, 'a bad wn never reaches the game');
  const opts = cleanMsg({ t: 'opts', ts: 1, map: 'pier', wx: 'clear', rp: 'standard', wn: 3 });
  assert.equal(opts.wn, 3);
  assert.deepEqual(cleanOpts({ map: 'pier', wx: 'clear', rp: 'standard', wn: 3 }), { map: 'pier', wx: 'clear', rp: 'standard', wn: 3 });
  assert.equal(cleanOpts({ map: 'pier', wn: 4 }).wn, undefined);
});

test('team: Quick is 10 kills or 3 minutes; both are choices the match accepts', () => {
  assert.deepEqual(teamLimits('quick'), { kills: 10, mins: 3, limit: Math.min(...DOM.limitOptions) });
  assert.deepEqual(teamLimits('standard'), { kills: TEAM.kills, mins: TEAM.mins, limit: DOM.limit });
  assert.ok(TEAM.killOptions.includes(10) && TEAM.minOptions.includes(3));
  const r = normRules({ kills: 10, mins: 3 });
  assert.equal(r.kills, 10);
  assert.equal(r.mins, 3);
  assert.equal(lengthOfRules({ kills: 10, mins: 3 }), 'quick');
  assert.equal(lengthOfRules({ kills: 25, mins: 8 }), 'standard');
  assert.equal(lengthOfRules({ kills: 40, mins: 8 }), 'custom');
});

test('team lobby: the host picks Quick, the rules (and the start) carry it, guests mirror it', () => {
  const l0 = withMember(newLobby({ map: 'pier' }), { id: 1, ver: 'B' });
  const q = applySet(l0, 'len', 'quick');
  assert.equal(q.rules.kills, 10);
  assert.equal(q.rules.mins, 3);
  assert.equal(applySet(q, 'len', 'quick'), q, 'no change, same lobby');
  assert.equal(applySet(q, 'len', 'long'), q, 'unknown length refused');
  const back = applySet(q, 'len', 'standard');
  assert.equal(back.rules.kills, TEAM.kills);
  assert.equal(back.rules.mins, TEAM.mins);
  const mirrored = cleanLobbyMsg(lobbyMessage(q), 1, 1);
  assert.equal(lengthOfRules(mirrored.rules), 'quick');
  assert.deepEqual(cleanRules(q.rules).kills, 10);
  assert.equal(applySet(l0, 'kills', 10).rules.kills, 10, 'the kill list offers 10');
  assert.equal(applySet(l0, 'mins', 3).rules.mins, 3, 'the time list offers 3');
  const fromSettings = newLobby({ kills: 10, mins: 3 });
  assert.equal(lengthOfRules(fromSettings.rules), 'quick', 'a saved Quick choice opens the next lobby on Quick');
});

test('saved settings: length is standard unless quick, together on unless off', () => {
  const d = { length: 'standard', together: true };
  assert.equal(readSettings(d, JSON.stringify({ length: 'quick' })).length, 'quick');
  assert.equal(readSettings(d, JSON.stringify({ length: 'weird' })).length, 'standard');
  assert.equal(readSettings({}, '{}').length, 'standard', 'settings from an older build');
  assert.equal(readSettings({}, '{}').together, true);
  assert.equal(readSettings(d, JSON.stringify({ together: false })).together, false);
});
