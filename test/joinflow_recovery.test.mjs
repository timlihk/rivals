// Join-flow fixes: seat recovery after a main-thread stall and after a relay
// restart, the "reconnecting…" line on the duel menu, and the wrong-code cooldown message.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Net } from '../src/net.js';
import { RECOVERY, RESTARTED } from '../src/net_reconnect.js';
import { recoveryStatus } from '../src/lobby_recovery.js';
import { roomFeedback } from '../src/hud_room_feedback.js';

const TOKEN = 'a'.repeat(48);
function seated() {
  const n = new Net(), events = [];
  n.room = 'ABCD'; n.me = 2; n.hostId = 1; n.roster = [{ id: 1, n: 'Ada' }, { id: 2, n: 'Ben' }];
  n.ws = { readyState: 1, sent: [], send(t) { this.sent.push(JSON.parse(t)); }, close() { this.readyState = 3; } };
  n.onstatus = (event, info) => events.push([event, info]);
  n.recovery.accept({ token: TOKEN, grace: 45000, away: [], boot: 'boot-1' });
  return { n, events };
}

test('a beat that runs late after a long main-thread stall keeps the socket and pings instead', (t) => {
  let clock = 100000;
  t.mock.method(Date, 'now', () => clock);
  const { n, events } = seated();
  const ws = n.ws;
  // a 7 s stall: no beat ran, no pong was read (they wait in the queue behind this timer)
  clock += 7000;
  n.recovery.beat();
  assert.equal(ws.readyState, 1, 'the healthy socket is kept');
  assert.deepEqual(events, [], 'nobody is told "reconnecting"');
  assert.equal(ws.sent.at(-1)?.t, 'ping', 'it asks the relay again');
  // beats on time again and still no pong after a whole timeout: now it is a dead socket
  for (let i = 0; i < 4; i++) { clock += RECOVERY.beat; n.recovery.beat(); }
  assert.equal(ws.readyState, 3);
  assert.deepEqual(events, [['away', 2]]);
  n.recovery.clear();
});

test('a socket that stops answering while the page runs normally still enters recovery', (t) => {
  let clock = 100000;
  t.mock.method(Date, 'now', () => clock);
  const { n, events } = seated();
  for (let i = 0; i < 4; i++) { clock += RECOVERY.beat; n.recovery.beat(); }
  assert.equal(n.ws, null);
  assert.deepEqual(events, [['away', 2]]);
  n.recovery.clear();
});

// one recovery attempt against a relay that answers the resume with the given error
async function attemptAgainst(error) {
  const { n, events } = seated();
  n.recovery.disconnect();
  clearTimeout(n.recovery.retry);
  n.connect = async () => {
    n.ws = { readyState: 1, send(t) { const m = JSON.parse(t); if (m.t === 'resume') queueMicrotask(() => n._recv(JSON.stringify(error))); }, close() { this.readyState = 3; } };
  };
  await n.recovery.attempt();
  return { n, events };
}

test('a resume refused by a restarted relay ends at once with a message that says what to do', async () => {
  const { n, events } = await attemptAgainst({ t: 'error', msg: 'Seat unavailable.', boot: 'boot-2' });
  assert.deepEqual(events.at(-1), ['ended', RESTARTED]);
  assert.match(RESTARTED, /restarted/i);
  assert.match(RESTARTED, /Refresh the page/);
  assert.equal(n.room, null);
  assert.equal(n.recovery.token, null, 'no more resume attempts (each would cost the join limit)');
});

test('a resume refused by the same relay process keeps trying within the grace time', async () => {
  const { n, events } = await attemptAgainst({ t: 'error', msg: 'Seat unavailable.', boot: 'boot-1' });
  assert.deepEqual(events, [['away', 2]]);
  assert.equal(n.recovery.token, TOKEN);
  assert.ok(n.recovery.until > Date.now(), 'still recovering');
  n.recovery.clear();
});

test('a relay without a process id (older server, edge) keeps the old retry behaviour', async () => {
  const { n, events } = await attemptAgainst({ t: 'error', msg: 'Seat unavailable.' });
  assert.deepEqual(events, [['away', 2]]);
  assert.equal(n.recovery.token, TOKEN);
  assert.equal(n.recovery.boot, 'boot-1', 'the old retry path does not require a boot marker');
  n.recovery.clear();
});

test('the duel menu line goes through setLan, so "reconnecting" is replaced when the player is back', () => {
  const lines = [];
  const g = {
    mode: 'duel', state: 'menu', teamCtx: null, mp: { role: 'guest' },
    net: { me: 2, hostId: 1, host: false, roster: [{ id: 1, n: 'ADA' }, { id: 2, n: 'BEN' }], recovery: { grace: 45000 } },
    hud: { toast() {}, setLan(text) { lines.push(text); } },
    input: { releaseAll() {} },
    _lanLobby() { this.hud.setLan('<b>Connected.</b> The host starts the match.'); },
  };
  recoveryStatus(g, 'away', 1);
  recoveryStatus(g, 'back', 1);
  assert.deepEqual(lines, ['ADA reconnecting…', '<b>Connected.</b> The host starts the match.']);
});

test('the join-limit close is read even when the failed join is shown before any close listener runs', () => {
  const net = { ws: null }, show = roomFeedback(net);
  show('Connecting…');
  // Net records the close first, then its own onclose rejects the join: the status arrives in that same task
  net.closes = 1; net.lastClose = { code: 1008, reason: 'join limit' };
  assert.match(show('Disconnected from the LAN server.'), /Too many wrong codes.*one minute/);
  // a later join attempt that fails for another reason is not blamed on the cooldown
  show('Connecting…');
  assert.match(show('Disconnected from the LAN server.'), /Check your connection/);
  show('Connecting…');
  net.closes = 2; net.lastClose = { code: 1006, reason: '' };
  assert.match(show('Disconnected from the LAN server.'), /Check your connection/);
});

test('a duel guest the relay made host when the host left is told the host left, and leaves the room', async () => {
  const { LobbyPart } = await import('../src/lobby.js');
  const prevDoc = globalThis.document;
  globalThis.document = { querySelectorAll: () => [] };
  try {
    const lines = [];
    let closed = 0, lobbyShown = 0;
    const make = (mpRole) => ({
      teamCtx: null, hostOpts: null, mp: { role: mpRole, map: 'pier' }, state: 'menu', settings: { mode: 'lan' },
      // server.js leave(): the next member becomes host before the 'left' event arrives
      net: { role: 'host', room: 'ABCD', peer: false, close() { closed++; this.room = null; } },
      hud: { setLan(t) { lines.push(t); }, syncSettings() {}, toast() {} },
      _inMatch: () => false, _teamNetStatus: () => false, toMenu() {}, _lanLobby() { lobbyShown++; },
    });
    const guest = make('guest');
    LobbyPart.prototype._onNetStatus.call(guest, 'left', 1);
    assert.equal(closed, 1, 'the promoted guest leaves the room');
    assert.equal(guest.mp, null);
    assert.match(lines.at(-1), /host left/i);
    assert.equal(lobbyShown, 0, 'no "Code ABCD — waiting for the other player" for a room nobody knows about');
    const host = make('host');
    LobbyPart.prototype._onNetStatus.call(host, 'left', 2);
    assert.equal(lobbyShown, 1, 'the real host keeps its room open for a rejoin');
    assert.equal(closed, 1);
  } finally { globalThis.document = prevDoc; }
});

test('Start pressed before the guest answered its build starts the match when the answer arrives', async () => {
  const { LobbyPart, BUILD } = await import('../src/lobby.js');
  let started = 0;
  const notes = [];
  const g = Object.create(LobbyPart.prototype);
  Object.assign(g, { teamCtx: null, state: 'menu', deploying: false, mp: { role: 'host' },
    net: { peer: true, host: true, other: 2, send() {} }, hud: { setLan: (s) => notes.push(s), toast: (s) => notes.push(s) },
    startMatch() { started++; } });
  g._verHello();
  // main.js beginDuel: the host's Start with no answer yet keeps the press and asks again
  g._startPending = true; g._verCheck(true);
  clearTimeout(g._verTimer);
  assert.equal(started, 0);
  assert.match(notes.at(-1), /starts when it answers/);
  // net_game.js 'ver': the answer is the same build
  g._peerVer = BUILD; g._verCheck();
  assert.equal(started, 1, 'the match starts without a second press');
  g._verCheck();
  assert.equal(started, 1, 'once');
  // a new peer (a rejoin) clears a press that was meant for the previous one
  g._startPending = true; g._verHello(); clearTimeout(g._verTimer);
  g._peerVer = BUILD; g._verCheck();
  assert.equal(started, 1);
  // a mismatch after the last try drops the press
  g._verHello(); g._startPending = true;
  for (let i = 0; i < 4; i++) g._verCheck(true, true);
  clearTimeout(g._verTimer);
  assert.equal(g._startPending, false);
  assert.match(notes.at(-2), /Different game versions/);
});

test('coming back after the grace time says what happened to the room, not "Match ended"', async (t) => {
  const { AWAY } = await import('../src/net_reconnect.js');
  for (const host of [true, false]) {
    const { n, events } = seated();
    if (host) n.hostId = 2;
    n.recovery.disconnect();
    clearTimeout(n.recovery.retry);
    n.recovery.until = Date.now() - 1; // the page slept past its seat's grace
    await n.recovery.attempt();
    assert.deepEqual(events.at(-1), ['ended', host ? AWAY.host : AWAY.member]);
  }
  assert.match(AWAY.host, /room closed.*new room/);
  assert.match(AWAY.member, /Join again/);
});

// a scripted relay socket for Net.connect: opens on the next tick, answers host / join with a welcome
function fakeSockets(t) {
  const made = [];
  class FakeWS {
    constructor(url) { this.url = url; this.readyState = 0; this.sent = []; made.push(this); setTimeout(() => { if (this.readyState !== 0) return; this.readyState = 1; this.onopen?.(); }, 1); }
    send(text) {
      const m = JSON.parse(text);
      this.sent.push(m.t);
      const room = m.room || 'ABCD', reply = m.t === 'host' ? 'hosted' : m.t === 'join' ? 'joined' : null;
      if (reply) setTimeout(() => this.onmessage?.({ data: JSON.stringify({ t: reply, v: 2, room, me: 2, host: 1, roster: [{ id: 1 }, { id: 2 }] }) }), 5);
    }
    close() { if (this.readyState === 3) return; this.readyState = 3; this.onclose?.({ code: 1000, reason: '' }); }
  }
  const prev = { WebSocket: globalThis.WebSocket, location: globalThis.location };
  globalThis.WebSocket = FakeWS;
  globalThis.location = { protocol: 'http:', host: 'relay.test' };
  t.after(() => { globalThis.WebSocket = prev.WebSocket; globalThis.location = prev.location; });
  return made;
}

test('Join tapped twice while the first is on its way is one request, not a second socket', async (t) => {
  const made = fakeSockets(t);
  const n = new Net();
  const [a, b] = await Promise.all([n.joinRoom('WXYZ'), n.joinRoom('WXYZ')]);
  assert.equal(made.length, 1, 'one socket, so no seat is left behind for the relay to hold');
  assert.equal(a.room, 'WXYZ');
  assert.equal(b, a);
  assert.equal(n.room, 'WXYZ');
  n._drop();
});

test('a socket replaced after it sent its join says leave, and its failure is marked superseded', async (t) => {
  const made = fakeSockets(t);
  const n = new Net();
  const first = n.hostRoom({ cap: 2 });
  await new Promise((r) => setTimeout(r, 3)); // open, the host request sent, no answer yet
  const second = n.joinRoom('WXYZ');
  assert.deepEqual(made[0].sent, ['host', 'leave'], 'the relay frees a seat it may already have given');
  await assert.rejects(first, (e) => e.superseded === true);
  assert.equal((await second).room, 'WXYZ');
  n._drop();
});
