// Messages that make the receiver send something back. Each 'want' that changes the lobby made the host
// broadcast the whole lobby, and each duel 'ver' asking for a reply (q) got one: a member sending them at the
// relay's 256 per second spent the host's own relay budget one for one until the relay cut the host's socket
// ("too many messages"). Both now pass a per-sender budget (NET_LIMITS.want*, ver*); honest use is far below.
import './helpers/map_harness.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';

const { TeamHostPart } = await import('../src/lobby_host.js');
const { NetGamePart } = await import('../src/net_game.js');
const { newLobby, withMember } = await import('../src/lobby_state.js');
const { NET_LIMITS: L } = await import('../src/config_net.js');
const { BUILD } = await import('../src/lobby.js');

function lobbyHost(clock) {
  const lobby = withMember(withMember(newLobby({ map: 'pier', size: 4, fill: false }), { id: 1, n: 'ADA' }), { id: 2, n: 'BEN' });
  let broadcasts = 0;
  const h = Object.assign(new TeamHostPart(), {
    mp: { role: 'host' }, state: 'menu', mode: 'tdm', lobby, teamCtx: { online: true },
    net: { me: 1, hostId: 1, host: true, roster: [{ id: 1 }, { id: 2 }], send() {} },
    _lobbyRender() {}, _lobbyBroadcast() { broadcasts++; }, _tdmLive: () => false, _netNow: () => clock.t,
  });
  Object.defineProperty(h, 'isHost', { get() { return true; } });
  return { h, count: () => broadcasts };
}

test('a flood of ready toggles from one member is cut at the burst', () => {
  const clock = { t: 1000 };
  const { h, count } = lobbyHost(clock);
  for (let i = 0; i < 300; i++) h._hostWant(2, { ready: i % 2 === 0 });
  assert.ok(count() <= L.wantBurst && count() >= L.wantBurst - 1, count() + ' broadcasts');
});

test('a new player tapping Ready a few times a second always gets through', () => {
  const clock = { t: 1000 };
  const { h, count } = lobbyHost(clock);
  for (let i = 0; i < 40; i++) { h._hostWant(2, { ready: i % 2 === 0 }); clock.t += 200; }
  assert.equal(count(), 40);
});

test('a duel peer asking for the build over and over gets a bounded number of replies', () => {
  const clock = { t: 1000 }, sent = [];
  const g = Object.assign(new NetGamePart(), {
    mode: 'duel', state: 'menu', _netNow: () => clock.t, _verCheck() {},
    net: { peer: true, hostId: 1, other: 2, send: (m) => sent.push(m) },
  });
  for (let i = 0; i < 300; i++) g._duelVer({ t: 'ver', v: BUILD, q: 1, ts: 1 }, 2);
  assert.ok(sent.length <= L.verBurst, sent.length + ' replies');
  assert.equal(g._peerVer, BUILD);
});
