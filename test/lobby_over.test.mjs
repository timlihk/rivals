// A member who joins while the host is on the end screen of a finished team match: told the match is over and
// to wait for the next one, not "you will be dropped into the match in a moment" (which never happens then).
import './helpers/map_harness.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';

const { BUILD } = await import('../src/lobby.js');
const { newLobby, withMember, setLive, lobbyMessage } = await import('../src/lobby_state.js');
const { cleanLobbyMsg } = await import('../src/net_validate_lobby.js');
const { TeamHostPart } = await import('../src/lobby_host.js');

function host(over) {
  const sent = [], toasts = [];
  const lobby = setLive(withMember(newLobby({ map: 'pier', size: 2, fill: true }), { id: 1, n: 'ADA', ver: BUILD }), true);
  const h = Object.assign(new TeamHostPart(), {
    isHost: true, lobby, state: over ? 'matchEnd' : 'live', mode: 'tdm', teamCtx: { online: true },
    tdm: { over: over ? { win: 0 } : null },
    roster: { get: () => null, list: [] },
    net: { me: 1, hostId: 1, roster: [{ id: 1, n: 'ADA' }, { id: 2, n: 'BEN' }], others: [2], send: (m, to) => sent.push({ m, to }), flush() {} },
    hud: { toast: (t) => toasts.push(t) },
    _lobbyRender() {},
  });
  return { h, sent, toasts };
}

test('the host marks its lobby over while its finished match is on the end screen', () => {
  const ended = host(true);
  ended.h._lobbyBroadcast();
  assert.equal(ended.sent[0].m.over, true);
  const live = host(false);
  live.h._lobbyBroadcast();
  assert.equal(live.sent[0].m.over, undefined);
});

test('a joiner at the end screen is announced to the host with what to press', () => {
  const { h, toasts } = host(true);
  h._hostRoster();
  assert.match(toasts[0], /BEN joined\. Rematch/);
});

test('the over flag passes the boundary check only with a live lobby', () => {
  const base = lobbyMessage(setLive(withMember(newLobby({ map: 'pier', size: 2 }), { id: 1, n: 'ADA', ver: BUILD }), true));
  assert.equal(cleanLobbyMsg({ ...base, over: true, ts: 1 }, 1, 1).over, true);
  assert.equal(cleanLobbyMsg({ ...base, ts: 1 }, 1, 1).over, undefined);
  assert.equal(cleanLobbyMsg({ ...base, live: false, over: true, ts: 1 }, 1, 1).over, undefined);
  assert.equal(cleanLobbyMsg({ ...base, over: 'yes', ts: 1 }, 1, 1).over, undefined);
});
