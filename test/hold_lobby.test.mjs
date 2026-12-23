// The lobby's Hold choice (src/lobby_state.js, src/net_validate_lobby.js): the mode only goes to 'hold' on a
// map that offers it (the game injects that answer from placePoints), a map or team-size change that loses the
// map takes the lobby back to Team Deathmatch, and the message that carries it round-trips.
import test from 'node:test';
import assert from 'node:assert/strict';
import { newLobby, applySet, lobbyMessage, startRoster, withMember } from '../src/lobby_state.js';
import { cleanLobbyMsg } from '../src/net_validate_lobby.js';
import { DOM } from '../src/dom_config.js';
import { TEAM } from '../src/config_team.js';

const HOST = 3;
const holds = (keys) => ({ holdMap: (k) => keys.includes(k) });
const TOWN = ['town', 'oceanpark', 'hkcentral'];

test('Hold is offered only where the map offers it, and the mode survives a supported map change', () => {
  const L0 = newLobby({ map: 'town', size: 2 });
  assert.equal(L0.mode, 'tdm', 'a fresh lobby is Team Deathmatch');
  const L1 = applySet(L0, 'mode', 'hold', holds(TOWN));
  assert.equal(L1.mode, 'hold');
  assert.ok(L1.seq > L0.seq, 'a change bumps seq');
  // a second identical set changes nothing
  assert.equal(applySet(L1, 'mode', 'hold', holds(TOWN)), L1);
  // to another map that offers Hold: still Hold
  assert.equal(applySet(L1, 'map', 'hkcentral', holds(TOWN)).mode, 'hold');
  // to a map that does not: back to Team Deathmatch
  const back = applySet(L1, 'map', 'pier', holds(TOWN));
  assert.equal(back.map, 'pier');
  assert.equal(back.mode, 'tdm');
  // and a caller that cannot answer never gets Hold at all
  const L2 = newLobby({ map: 'town', size: 2, mode: 'hold' });
  assert.equal(L2.mode, 'tdm');
  assert.equal(applySet(L0, 'mode', 'hold').mode, 'tdm');
  assert.equal(applySet(L0, 'mode', 'koth', holds(TOWN)), L0, 'an unknown mode is refused');
});

test('a team-size change that moves the map off a Hold map clears the mode too', () => {
  // Iron Bridge was the only narrow map. Pin town as narrow for this assertion so a size change still
  // forces the lobby off the Hold map (TEAM.narrowMaps is empty in the live config).
  const saved = TEAM.narrowMaps;
  try {
    TEAM.narrowMaps = ['town'];
    const L = applySet(newLobby({ map: 'town', size: 1 }), 'mode', 'hold', holds(['town']));
    assert.equal(L.mode, 'hold');
    const grown = applySet(L, 'size', 3, { ...holds([]), cap: 8 });
    assert.equal(grown.mode, 'tdm');
    assert.notEqual(grown.map, 'town');
  } finally {
    TEAM.narrowMaps = saved;
  }
});

test('Hold’s score limit is a rules field, and Team Deathmatch ignores it', () => {
  const L = newLobby({ map: 'town', size: 2 });
  const H = applySet(L, 'limit', 100);
  assert.equal(H.rules.limit, 100);
  assert.equal(H.rules.kills, L.rules.kills, 'the kill limit is untouched');
  assert.equal(applySet(H, 'limit', 137).rules.limit, H.rules.limit, 'only the offered limits (or a test host)');
  assert.equal(applySet(H, 'limit', 137, { test: true }).rules.limit, 137);
  assert.equal(applySet(H, 'limit', 0), H);
  assert.equal(applySet(H, 'limit', 50), H, '50 is below the offered limits');
  assert.equal(applySet(H, 'limit', 250), H, '250 is above the offered limits');
  // the limits come from dom_config, so the HUD and the rules cannot disagree
  for (const v of DOM.limitOptions) assert.equal(applySet(L, 'limit', v).rules.limit, v);
});

test('a Hold score limit of 100, 150 or 200 rides the lobby message', () => {
  for (const v of DOM.limitOptions) {
    const L = applySet(applySet(newLobby({ map: 'town', size: 2 }), 'mode', 'hold', holds(TOWN)), 'limit', v);
    const msg = lobbyMessage(L);
    assert.equal(msg.rules.limit, v);
    const clean = cleanLobbyMsg({ ...msg, ts: 1000 }, HOST, HOST);
    assert.equal(clean.rules.limit, v);
  }
});

test('the lobby message carries the mode and the host-only rule still holds', () => {
  const L = withMember(applySet(newLobby({ map: 'town', size: 2 }), 'mode', 'hold', holds(TOWN)), { id: HOST, n: 'ACE', ver: 'v1' });
  const msg = lobbyMessage(L);
  assert.equal(msg.mode, 'hold');
  assert.equal(msg.rules.limit, undefined, 'no limit was set: the rules default applies');
  const clean = cleanLobbyMsg({ ...msg, ts: 1000 }, HOST, HOST);
  assert.equal(clean.mode, 'hold');
  assert.equal(clean.seq, L.seq);
  assert.equal(clean.members.length, 1);
  assert.equal(startRoster(clean).length >= 1, true);
  // a member cannot send a lobby, and an unknown mode is refused outright
  assert.equal(cleanLobbyMsg({ ...msg, ts: 1000 }, 4, HOST), null);
  assert.equal(cleanLobbyMsg({ ...msg, mode: 'koth', ts: 1000 }, HOST, HOST), null); // ('ctf' is a mode now)
});
