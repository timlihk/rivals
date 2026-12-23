// Match synchronisation (review of 09zt, items a-i): each test drives the real handlers into the reported state.
import './helpers/map_harness.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeGuestFixture, makeHostFixture } from './helpers/team_fixtures.mjs';

const { BUILD } = await import('../src/lobby.js');
const { newLobby, withMember, startRoster } = await import('../src/lobby_state.js');

const teamStartMsg = (lobby, id = 3) => ({
  t: 'start', mode: 'tdm', id, map: 'pier', wx: 'clear', ws: 7, t0: 1000, dur: 480000,
  rules: lobby.rules, roster: startRoster(lobby), sc: { k: [0, 0], tab: [[1, 0, 0, 0]], seq: 1 },
});

test('(a) a guest whose socket dropped while it loaded the map takes the host\'s recovery start', async () => {
  const { guest, starts } = makeGuestFixture({ hostId: 1, me: 2 });
  guest.lobby = withMember(withMember(newLobby(), { id: 1, ver: BUILD }), { id: 2, ver: BUILD });
  let release;
  guest.prepareMatch = () => new Promise((r) => { release = r; });
  const msg = teamStartMsg(guest.lobby);
  const first = guest._tdmStartMsg(msg);
  await Promise.resolve();
  guest.net.open = false; // the tablet locked during map preparation
  release();
  await first;
  assert.equal(starts.length, 0, 'not started while the socket was down');
  guest.net.open = true; // recovery resumed the seat: lobby_recovery sets resumeTeam, the host re-sends its start
  guest.resumeTeam = true;
  guest.prepareMatch = async () => {};
  await guest._tdmStartMsg(msg);
  assert.equal(starts.length, 1, 'the recovery start is accepted, not refused as an old match');
});

const { TeamHostPart } = await import('../src/lobby_host.js');

// a team host in its lobby (not live) with one ready guest, the real _teamStartMatch
function lobbyHost() {
  const calls = [], toasts = [];
  let lobby = withMember(withMember(newLobby({ map: 'pier', size: 2, fill: false }), { id: 1, n: 'ADA', ver: BUILD }), { id: 2, n: 'BEN', ver: BUILD });
  const h = Object.assign(new TeamHostPart(), {
    mp: { role: 'host' }, mpId: 0, settings: {}, state: 'menu', mode: 'tdm',
    lobby, teamCtx: { online: true, screen: true },
    net: { me: 1, hostId: 1, host: true, open: true, room: 'ABCD', others: [], roster: [{ id: 1 }, { id: 2 }], send() {}, flush() {} },
    hud: { toast: (t) => toasts.push(t), loading() {}, loadingStart() {}, loadingDone() {} },
    roster: { get: () => null },
    _lobbyRender() {}, _lobbySet(L) { this.lobby = L; }, _lobbyBroadcast() {}, _tdmLive: () => false,
    teamStart(o) { calls.push({ open: this.net.open }); return true; },
  });
  Object.defineProperty(h, 'isHost', { get() { return !this.mp || this.net.host; } });
  return { h, calls, toasts };
}

test('(b) a host whose socket drops while it loads does not start an offline match in an online room', async () => {
  const { h, calls } = lobbyHost();
  let release;
  h.prepareMatch = () => new Promise((r) => { release = r; });
  const run = h._teamStartMatch();
  await new Promise((r) => setTimeout(r, 0));
  h.net.open = false; // connection lost before loading completes (the relay holds the seat)
  release();
  setTimeout(() => { h.net.open = true; }, 300); // the seat resumes
  await run;
  assert.ok(calls.every((c) => c.open), 'never started with the socket down (it would start an offline match)');
  assert.equal(calls.length, 1, 'started once the socket was back');
});

const { recoveryStatus, held } = await import('../src/lobby_recovery.js');
const { NetGamePart } = await import('../src/net_game.js');
const { DuelPart } = await import('../src/mode_duel.js');

test('(c) a duel guest that went away before the first spawn is not frozen by the host\'s first round', () => {
  const away = new Set();
  const g = Object.assign(Object.create(Object.assign({}, { _onNet: NetGamePart.prototype._onNet, nextRound: DuelPart.prototype.nextRound })), {
    mode: 'duel', state: 'countdown', round: 0, _waitRound: true, mpId: 1, mp: { role: 'guest', map: 'pier' },
    net: { me: 2, hostId: 1, host: false, peer: true, roster: [{ id: 1 }, { id: 2 }], recovery: { until: 0, away, grace: 45000 } },
    roster: { get: () => null }, hud: { toast() {}, setLan() {} }, input: { releaseAll() {} }, player: {},
    map: { spawnsA: [[0, 0, 0]], spawnsB: [[0, 0, 9]] },
    _beginRound() { this.state = 'countdown'; this.countT = 3; },
    _lanLobby() {},
  });
  recoveryStatus(g, 'away', 2); // the guest backgrounded the page while waiting for the host's first spawn
  g.net.recovery.until = 0;      // ...and came back: the seat resumed
  recoveryStatus(g, 'resumed', 2);
  g._onNet({ t: 'round', n: 1, flip: false, ia: 0, ib: 0, ts: 1 }, 1); // the host chose the spawns
  assert.equal(g.round, 1, 'round one began');
  assert.ok(!held(g), 'the guest\'s simulation runs (it stayed frozen behind awaitDuel)');
});

const { cleanLobbyMsg } = await import('../src/net_validate_lobby.js');
const { TEAM } = await import('../src/config_team.js');

// deliver the host's messages for member `to` (broadcast or addressed to it) to a guest, in wire order
async function deliver(sent, to, guest, from = 0) {
  let rejected = 0;
  for (const ev of sent.slice(from)) {
    if (ev.to !== undefined && ev.to !== to && !(Array.isArray(ev.to) && ev.to.includes(to))) continue;
    const msg = cleanLobbyMsg(ev.msg, 1, 1);
    if (!msg) { if (ev.msg.t === 'lobby') rejected++; continue; }
    if (msg.t === 'lobby') guest._onLobby(msg);
    else if (msg.t === 'start') await guest._tdmStartMsg(msg);
  }
  return rejected;
}

test('(d#4) an outdated device waiting in the lobby does not block a current joiner of a full live bot match', async () => {
  const { host, sent } = makeHostFixture();
  host.net.roster = [{ id: 1, n: 'HOST' }, { id: 2, n: 'OLD' }]; host.net.others = [2];
  host._hostRoster();
  host._hostWant(2, { ver: BUILD + '-old' }); // an old page: never admitted to the match
  const mark = sent.length;
  host.net.roster = [...host.net.roster, { id: 3, n: 'BEN' }]; host.net.others = [2, 3];
  host._hostRoster();
  host._hostWant(3, { ver: BUILD });
  assert.ok(host.roster.get(3), 'the host admitted the current joiner');
  const { guest, starts } = makeGuestFixture({ hostId: 1, me: 3 });
  guest.lobby = host.lobby;
  await deliver(sent, 3, guest, 0);
  assert.equal(starts.length, 1, 'the current joiner entered the match (an old device in the lobby is not in it)');
  assert.ok(sent.length > mark);
});

test('(d#5) joining during the results screen of a full 4v4 gives a lobby the guest accepts', async () => {
  const { host, sent } = makeHostFixture();
  host.tdm.over = { win: 0 }; host.state = 'matchEnd';
  host.hud = { toast() {} };
  host.net.roster = [{ id: 1, n: 'HOST' }, { id: 2, n: 'BEN' }]; host.net.others = [2];
  host._hostRoster();
  const lobbies = sent.filter((e) => e.msg.t === 'lobby');
  assert.ok(lobbies.length, 'the host broadcast its lobby');
  for (const e of lobbies) assert.ok(cleanLobbyMsg(e.msg, 1, 1), 'every lobby fits ' + TEAM.maxPlayers + ' entries');
});

test('(e#8) a guest on the results screen prepares for the host\'s Rematch and reports ready', async () => {
  const { guest, sent } = makeGuestFixture({ hostId: 1, me: 2, mpId: 3 });
  guest.lobby = withMember(withMember(newLobby(), { id: 1, ver: BUILD }), { id: 2, ver: BUILD });
  guest.tdm = { id: 3, over: { win: 0 } }; guest.state = 'matchEnd'; // the finished match is still on screen
  guest.prepareMatch = async () => {};
  guest._paintFrame = async () => {};
  await guest._tdmPrepMsg({ t: 'prep', id: 4, mode: 'tdm', map: 'pier', wx: 'clear', ws: 1, n: 3 });
  clearTimeout(guest._tdmPrepTimer);
  assert.ok(sent.some((e) => e.msg.t === 'ready' && e.msg.id === 4), 'ready sent, so the host does not wait out its gate');
});

test('(e#9) host migration while a guest waits as ready ends its loading screen and keeps the room size honest', () => {
  const { guest } = makeGuestFixture({ hostId: 1, me: 2 });
  let done = 0;
  guest.hud.loadingDone = () => { done++; };
  guest.lobby = withMember(withMember(newLobby({ map: 'pier', size: 2 }), { id: 1, ver: BUILD }), { id: 2, ver: BUILD });
  guest.deploying = true; guest._tdmPrepWaiting = 4; // ready, "Waiting for other players"
  guest._tdmPrepTimer = setTimeout(() => {}, 30000);
  guest._lobbyBroadcast = () => {}; guest._lobbyRender = () => {};
  guest.net.hostId = 2; guest.net.host = true; guest.net.roster = [{ id: 2, n: 'GUEST' }]; // the host left: promoted
  guest._teamHostChanged();
  assert.equal(guest.deploying, false, 'the loading screen ends at once (it stayed up to 30 s)');
  assert.ok(done >= 1);
  assert.equal(guest._tdmPrepTimer, null);
  assert.ok(guest.teamCtx.cap <= guest.lobby.size * 2, 'no larger room than the relay gave (cap ' + guest.teamCtx.cap + ')');
});

test('(f#6) one member backgrounding the page does not release the other players\' controls in a team match', () => {
  let released = 0;
  const g = {
    mode: 'tdm', state: 'live', mp: { role: 'guest' }, teamCtx: { online: true, screen: false },
    net: { me: 2, hostId: 1, host: false, roster: [{ id: 1, n: 'ADA' }, { id: 2, n: 'ME' }, { id: 3, n: 'CAT' }], recovery: { until: 0, away: new Set([3]), grace: 45000 } },
    hud: { toast() {}, setLan() {} }, input: { releaseAll: () => { released++; } }, _lobbyRender() {},
  };
  recoveryStatus(g, 'away', 3);
  assert.equal(released, 0, 'my held movement and fire stay (the team match goes on)');
  recoveryStatus(g, 'away', 2); // my own page lost its socket: release
  assert.equal(released, 1);
});

const { HoldPart } = await import('../src/mode_hold.js');

test('(f#7) a disconnected player standing on a Hold point does not count for the capture', () => {
  const body = (x) => ({ x, z: 0 });
  const g = {
    dom: { inputs: [] },
    net: { recovery: { away: new Set([3]) } },
    roster: { list: [
      { id: 1, team: 0, owner: 1, kind: 'local', seen: true, ent: { alive: true, body: body(0) } },
      { id: 3, team: 1, owner: 3, kind: 'remote', seen: true, ent: { alive: true, remote: true, body: body(5) } },
    ] },
  };
  HoldPart.prototype._holdInputs.call(g);
  assert.equal(g.dom.inputs.find((p) => p.id === 1).alive, true);
  assert.equal(g.dom.inputs.find((p) => p.id === 3).alive, false, 'away: its last position does not capture');
});

const { FULLSCREEN_TRIGGERS } = await import('../src/fullscreen_ui.js');
const { acceptInvite } = await import('../src/lobby_pair.js');

test('(g1) an invitation opens the team panel before joining, so its errors are visible; team Join goes full screen', async () => {
  assert.ok(FULLSCREEN_TRIGGERS.includes('#teamJoinGo'), 'the team Join button starts full screen like the duel one');
  const seen = [];
  const g = { settings: { mode: 'solo' }, setSetting(k, v) { this.settings[k] = v; seen.push('mode=' + v); }, teamJoin: async (c) => { seen.push('join ' + c + ' in ' + g.settings.mode); } };
  await acceptInvite(g, 'WXYZ');
  assert.deepEqual(seen, ['mode=team', 'join WXYZ in team'], 'the panel that shows "Connecting…" and any error is open first');
});

const { Net } = await import('../src/net.js');

// a relay socket that opens and records what the page sends; it never answers (a lost or very late welcome)
function silentRelay(t) {
  const made = [];
  class WS {
    constructor() { this.readyState = 0; this.sent = []; made.push(this); queueMicrotask(() => { this.readyState = 1; this.onopen?.(); }); }
    send(text) { this.sent.push(JSON.parse(text).t); }
    close() { if (this.readyState === 3) return; this.readyState = 3; this.onclose?.({ code: 1000, reason: '' }); }
  }
  const prev = { WebSocket: globalThis.WebSocket, location: globalThis.location };
  globalThis.WebSocket = WS; globalThis.location = { protocol: 'http:', host: 'relay.test' };
  t.after(() => { globalThis.WebSocket = prev.WebSocket; globalThis.location = prev.location; });
  return made;
}

test('(g5) a join whose answer never came says leave, so a seat the relay may have given is not held', async (t) => {
  const made = silentRelay(t);
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
  const n = new Net();
  const joining = n.joinRoom('WXYZ');
  for (let i = 0; i < 5 && !made[0]?.sent.includes('join'); i++) await Promise.resolve();
  assert.ok(made[0].sent.includes('join'));
  t.mock.timers.tick(5000);
  await assert.rejects(joining, /did not answer/);
  assert.equal(made[0].sent.at(-1), 'leave', 'the abandoned socket frees its seat');
});

const { SeatRecovery } = await import('../src/net_reconnect.js');

test('(g3) a visible page that went offline keeps retrying and expiring its seat without an online event', async (t) => {
  const prev = { window: globalThis.window, document: globalThis.document };
  const win = new EventTarget(), doc = Object.assign(new EventTarget(), { hidden: false });
  globalThis.window = win; globalThis.document = doc;
  t.after(() => { globalThis.window = prev.window; globalThis.document = prev.document; });
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'] });
  let attempts = 0, ended = null;
  const net = {
    roster: [], room: 'ABCD', me: 2, host: false, ws: { close() {} },
    _closed() { net.ws = null; r.lost(); },
    connect: async () => { attempts++; throw new Error('offline'); },
    _ended: (m) => { ended = m; },
    syncPhase() {}, measure() {},
  };
  const r = new SeatRecovery(net);
  r.accept({ token: 'a'.repeat(48), grace: 10000 });
  win.dispatchEvent(new Event('offline')); // Wi-Fi dropped; the browser may never send 'online'
  for (let i = 0; i < 12; i++) { t.mock.timers.tick(1000); await Promise.resolve(); await Promise.resolve(); }
  assert.ok(attempts >= 2, 'it kept trying to resume (' + attempts + ' attempts)');
  assert.ok(ended, 'and said so when the seat\'s time was up');
  r.clear();
});

test('(g2) a join the relay admitted but no host lobby followed ends with a message, not an endless wait', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
  const { guest } = makeGuestFixture({ hostId: 1, me: 2 });
  const status = [];
  guest.hud.teamPanel = { setStatus: (s) => status.push(s) };
  guest.teamCtx = null; guest.lobby = null; guest.mpId = 0;
  guest._teamWarm = () => {};
  guest.net.open = false; guest.net.room = null;
  guest.net.joinRoom = async (room) => { guest.net.open = true; guest.net.room = room; };
  await guest.teamJoin('WXYZ');
  assert.match(status.at(-1), /Waiting for the host/);
  t.mock.timers.tick(20000); // the host's page never sends a lobby (a different build, a lost message)
  assert.doesNotMatch(status.at(-1), /Waiting for the host/, 'the wait ended: ' + status.at(-1));
  assert.equal(guest.net.open, false, 'the room was left so Join can be pressed again');
});

const { TdmStatsPart } = await import('../src/mode_tdm_stats.js');

test('(g6) after many human / bot replacements the host\'s end message still passes the guest\'s check', () => {
  const ids = [1, 2, ...Array.from({ length: 15 }, (_, i) => TEAM.botId0 + i)]; // 17 combatants over the match
  const names = new Map(ids.map((id) => [id, { n: 'P' + id, team: id % 2, bot: id >= TEAM.botId0 }]));
  const live = ids.slice(-8); // eight still playing at the end
  const tab = Object.fromEntries(live.map((id) => [id, { k: 1, d: 1, team: id % 2 }]));
  const g = Object.assign(Object.create(TdmStatsPart.prototype), {
    isHost: true, myId: 1, mp: null, net: { host: true },
    tdm: { names, score: { k: [3, 1], tab }, shots: {}, dmgTo: {}, reports: {} },
    _statLocal: () => ({ sh: 0, hi: 0, hd: 0 }),
  });
  const st = g._statRows();
  const end = { t: 'end', mode: 'tdm', win: 0, sc: { k: [3, 1], tab: live.map((id) => [id, 1, 1, 0]), seq: 9 }, st, ts: 1 };
  assert.ok(cleanLobbyMsg(end, 1, 1), 'the end is accepted (' + st.length + ' stat rows); refused, the guest played on to the clock');
});

test('(i#10) a duel tied on health at time-out is a draw, not a win for the side whose health was rounded up', () => {
  const ends = [], sent = [];
  const g = Object.assign(Object.create(DuelPart.prototype), {
    mode: 'duel', state: 'live', roundTime: 0.01, round: 2, mp: { role: 'host' },
    player: { hp: 60.5 }, bot: { hp: 61 }, // the guest also has 60.5; its state message carries the shown value 61
    net: { send: (m) => sent.push(m) }, endRound: (w) => ends.push(w),
  });
  g._roundClock(0.1);
  assert.deepEqual(ends, ['draw']);
  assert.equal(sent[0].w, 'draw');
});

const { showLockHint } = await import('../src/lock_hint.js');

test('(i#11) a refused pointer lock in a match shows the click-to-capture hint on desktop only', () => {
  const cls = new Set(['hidden']);
  const doc = { getElementById: (id) => (id === 'resumehint' ? { classList: { remove: (c) => cls.delete(c) } } : null) };
  const g = (o = {}) => ({ input: { touch: false, locked: false, ...o.input }, noLock: false, paused: false, _inMatch: () => true, ...o.g });
  assert.equal(showLockHint(g({ input: { touch: true } }), doc), false, 'not on a tablet');
  assert.equal(showLockHint(g({ g: { _inMatch: () => false } }), doc), false, 'not in the menu');
  assert.ok(cls.has('hidden'));
  assert.equal(showLockHint(g(), doc), true);
  assert.ok(!cls.has('hidden'), 'the hint is visible');
});
