// Review 09zt, ranks 1, 8 and 9: each test drives a guest page through the real dispatch (net_game.js
// _onNet, message validation included), the real seat recovery (lobby_recovery.js recoveryStatus) and the
// real lobby handlers (lobby_net.js / lobby_team.js / lobby_state.js), in the sequence the review describes.
import './helpers/map_harness.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeGuestFixture } from './helpers/team_fixtures.mjs';

const { BUILD } = await import('../src/lobby.js');
const { TEAM } = await import('../src/config_team.js');
const { newLobby, withMember, applySet, startRoster } = await import('../src/lobby_state.js');
const { NetGamePart } = await import('../src/net_game.js');
const { recoveryStatus } = await import('../src/lobby_recovery.js');

const HOST = 1, ME = 2;

// a guest page in a team room: real handlers, a relay socket, real validation
function guestPage({ mpId = 0 } = {}) {
  const { guest, sent, starts } = makeGuestFixture({ hostId: HOST, me: ME, mpId });
  guest._onNet = NetGamePart.prototype._onNet;
  guest.net.peer = true;
  guest.net.ws = { socket: 1 };
  guest.roster = { get: () => null };
  guest._tdmRelayLeavers = () => {};
  guest._lobbyBroadcast = () => {};
  guest._paintFrame = async () => {};
  guest.lobby = withMember(withMember(newLobby({ map: 'pier', size: 2 }), { id: HOST, ver: BUILD }), { id: ME, ver: BUILD });
  // the dispatch starts _tdmStartMsg / _tdmPrepMsg without awaiting them: keep every run so a test can
  const runs = [];
  for (const k of ['_tdmStartMsg', '_tdmPrepMsg']) {
    const real = guest[k].bind(guest);
    guest[k] = (d) => { const p = real(d); runs.push(p); return p; };
  }
  return { guest, sent, starts, runs };
}

const settle = async (runs) => { for (const p of runs.splice(0)) await p; };

const startMsg = (lobby, id) => ({
  t: 'start', mode: 'tdm', id, map: 'pier', wx: 'clear', ws: 7, t0: 1000, dur: 480000,
  rules: lobby.rules, roster: startRoster(lobby), sc: { k: [0, 0], tab: [[1, 0, 0, 0]], seq: 1 }, ts: 1000,
});
const prepMsg = (id) => ({ t: 'prep', id, mode: 'tdm', map: 'pier', wx: 'clear', ws: 1, n: 3, ts: 1000 });

// the relay made this page the host (the old host left)
const promote = (guest) => {
  guest.net.hostId = ME; guest.net.host = true; guest.net.roster = [{ id: ME, n: 'GUEST' }];
  guest._teamNetStatus('roster');
};

test('rank 1: a guest that lost its connection during map preparation enters the match on the host\'s recovery start', async () => {
  const { guest, starts, runs } = guestPage();
  let release;
  guest.prepareMatch = () => new Promise((r) => { release = r; });
  const msg = startMsg(guest.lobby, 5);

  guest._onNet(msg, HOST); // the host's start: map preparation begins
  await Promise.resolve();
  assert.equal(guest._tdmLoading?.id, 5, 'the guest is preparing the map');
  guest.net.open = false; // connectivity lost during preparation
  release();
  await settle(runs);
  assert.equal(starts.length, 0, 'no match started while the socket was down');

  guest.net.open = true; // the seat resumed: a new socket, recovery says the host's start is due again
  guest.net.ws = { socket: 2 };
  guest.prepareMatch = async () => {};
  recoveryStatus(guest, 'resumed', ME);
  assert.equal(guest.resumeTeam, true);
  guest._onNet(msg, HOST); // the host's recovery snapshot: the same start id
  await settle(runs);
  assert.equal(starts.length, 1, 'the guest entered the match (the recovery start is not an old start)');
  assert.equal(guest.mpId, 5);
});

test('rank 8: a guest on the results screen prepares for the host\'s Rematch and reports ready at once', async (t) => {
  const { guest, sent, runs } = guestPage({ mpId: 3 });
  guest.tdm = { id: 3, over: { win: 0 } }; guest.state = 'matchEnd'; // the finished match is still on screen
  guest.prepareMatch = async () => {};
  recoveryStatus(guest, 'resumed', ME); // a lobby reconnect left resumeTeam set
  assert.equal(guest.resumeTeam, true);

  guest._onNet(prepMsg(4), HOST); // the host pressed Rematch
  await settle(runs);
  t.after(() => clearTimeout(guest._tdmPrepTimer));
  assert.ok(sent.some((e) => e.msg.t === 'ready' && e.msg.id === 4), 'ready sent, so the host does not wait out its 25 s gate');
  assert.equal(guest.deploying, true, 'the guest is on its loading screen, waiting for the start');
});

test('rank 9: host migration while a guest loads or waits as ready leaves no loading flag, timer or bigger room', async (t) => {
  const ready = guestPage();
  ready.guest.prepareMatch = async () => {};
  ready.guest._onNet(prepMsg(4), HOST); // the guest reports ready
  await settle(ready.runs);
  t.after(() => clearTimeout(ready.guest._tdmPrepTimer));
  assert.equal(ready.guest._tdmPrepWaiting, 4, 'the guest waits as ready');
  assert.ok(ready.guest._tdmPrepTimer, 'with its preparation timer');
  let done = 0;
  ready.guest.hud.loadingDone = () => { done++; };

  promote(ready.guest); // the host leaves before starting
  assert.equal(ready.guest._tdmPrepWaiting, 0, 'no preparation left over');
  assert.equal(ready.guest._tdmPrepTimer, null, 'the preparation timer is gone (it used to hold the loading screen up to 30 s)');
  assert.equal(ready.guest.deploying, false, 'the loading screen ended at once');
  assert.ok(done >= 1);
  assert.equal(ready.starts.length, 0, 'nothing started from the old host\'s preparation');

  // a four-seat room (team size 2) must not present itself as eight seats to the promoted guest
  assert.equal(ready.guest.lobby.size, 2);
  assert.equal(ready.guest.teamCtx.cap, 4, 'the room cap follows the team size the old host had');
  const eight = applySet(ready.guest.lobby, 'size', TEAM.maxTeam, { cap: ready.guest.teamCtx.cap, test: false });
  assert.equal(eight, ready.guest.lobby, 'the promoted host cannot raise the team size beyond the relay\'s room');

  // and a guest that was still loading the old host's start: no loading flag, no match from that start
  const loading = guestPage();
  let release;
  loading.guest.prepareMatch = () => new Promise((r) => { release = r; });
  loading.guest._onNet(startMsg(loading.guest.lobby, 6), HOST);
  await Promise.resolve();
  assert.equal(loading.guest._tdmLoading?.id, 6, 'the guest is preparing the map');
  promote(loading.guest);
  assert.equal(loading.guest._tdmLoading, false, 'the loading flag is gone');
  release();
  await settle(loading.runs);
  assert.equal(loading.starts.length, 0, 'the old host\'s start does not start a match on the promoted page');
});
