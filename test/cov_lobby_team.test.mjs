// Unit tests for src/lobby_team.js: teamOffline, teamJoin validation, teamLeave cleanup, lobbyTest, callbacks and settings persistence.
import test from 'node:test';
import assert from 'node:assert/strict';
import { TeamLobbyPart } from '../src/lobby_team.js';
import { mixin } from '../src/mixin.js';
import { LOCAL_ID } from '../src/combatants.js';
import { BUILD } from '../src/lobby.js';

class StubLobbyGame {
  constructor(over = {}) {
    this.isHost = true;
    this.teamCtx = null;
    this.lobby = null;
    this.mp = null;
    this.mpId = 0;
    this.post = null;
    this.params = new URLSearchParams();
    this.settings = {
      mode: 'solo',
      map: 'pier',
      weather: 'clear',
      name: 'Max',
      rules: 'standard',
      rulesFF: false,
      together: true,
      length: 'standard',
    };
    this.savedSettings = [];
    this.sent = [];
    this.kicked = [];
    this.toasts = [];
    this.statuses = [];
    this.rendered = [];
    this.net = {
      open: false,
      host: false,
      hostId: 1,
      me: 1,
      room: '',
      roster: [],
      close: () => { this.closed = (this.closed || 0) + 1; },
      send: (m, to) => this.sent.push({ m, to }),
      flush: () => { this.flushed = (this.flushed || 0) + 1; },
      kick: (id) => this.kicked.push(id),
      hostRoom: async () => ({ room: 'WXYZ' }),
      joinRoom: async (room) => { this.net.open = true; this.net.room = room; },
    };
    this.hud = {
      teamPanel: { setStatus: (t) => this.statuses.push(t) },
      show: () => {},
      toast: (msg) => this.toasts.push(msg),
      loadingDone: () => { this.loadingDoneCalled = true; },
    };
    this.hudLobby = {
      cbs: null,
      setCallbacks(c) { this.cbs = c; },
      render: (state) => this.rendered.push(state),
      hide: () => { this.lobbyHidden = true; },
    };
    this.pool = { all: [] };
    Object.assign(this, over);
  }
  _inMatch() { return false; }
  setSetting(k, v) { this.settings[k] = v; this.savedSettings.push([k, v]); }
  selectMenuMap(m) { this.selectedMap = m; }
  _tdmClear() { this.cleared = (this.cleared || 0) + 1; }
  toMenu() { this.atMenu = (this.atMenu || 0) + 1; }
  _holdOffers(map) { return map === 'town'; }
  _holdMapFnOnce() { return (k) => this._holdOffers(k); }
  _lobbySet(L) { this.lobby = L; this._lobbyRender(); }
  _teamStartMatch(practice) { this.startedPractice = !!practice; }
  async ensurePool(n) { this.poolTarget = n; return n; }
}
mixin(StubLobbyGame, TeamLobbyPart);

test('teamOffline opens offline lobby with local player, switches mode to team and renders lobby', () => {
  const g = new StubLobbyGame();
  g.teamOffline();

  assert.equal(g.teamCtx.online, false);
  assert.equal(g.teamCtx.screen, true);
  assert.equal(g.settings.mode, 'team');
  assert.equal(g.myLobbyId(), LOCAL_ID);
  assert.equal(g.lobby.members.length, 1);
  assert.equal(g.lobby.members[0].id, LOCAL_ID);
  assert.equal(g.lobby.members[0].ver, BUILD);
  assert.equal(g.rendered.length, 1);
  assert.equal(g.rendered[0].offline, true);
  assert.equal(g.rendered[0].isHost, true);
});

test('teamJoin validates 4-letter room codes and rejects in-match calls', async () => {
  const g = new StubLobbyGame();
  await g.teamJoin('ab');
  assert.ok(g.statuses.at(-1).includes('4-letter'));
  assert.equal(g.teamCtx, null);

  // In-match call is ignored
  g._inMatch = () => true;
  await g.teamJoin('ABCD');
  assert.equal(g.teamCtx, null);

  // Superseded join error does not overwrite status
  g._inMatch = () => false;
  g.net.joinRoom = async () => { const e = new Error('superseded'); e.superseded = true; throw e; };
  await g.teamJoin('ABCD');
  assert.equal(g.statuses.at(-1), 'Connecting…');
});

test('teamLeave aborts gates, clears lobby/match state, hides UI and toasts optional message', () => {
  const g = new StubLobbyGame({ deploying: true });
  let aborted = null;
  g._teamGate = { abort: (reason) => { aborted = reason; } };
  g.teamOffline();
  g.teamLeave('Host left');

  assert.equal(aborted, 'abort');
  assert.equal(g.deploying, false);
  assert.equal(g.loadingDoneCalled, true);
  assert.equal(g.teamCtx, null);
  assert.equal(g.lobby, null);
  assert.equal(g.lobbyHidden, true);
  assert.equal(g.toasts.at(-1), 'Host left');
  assert.equal(g.statuses.at(-1), 'Host left');
});

test('lobbyTest requires ?test param, active lobby and host authority', () => {
  const g = new StubLobbyGame();
  g.teamOffline();
  // Without ?test -> null
  assert.equal(g.lobbyTest({ kills: 5 }), null);

  // With ?test and host -> applies custom limits
  g.params = new URLSearchParams('test=1');
  const rules = g.lobbyTest({ kills: 5, mins: 2 });
  assert.equal(rules.kills, 5);
  assert.equal(rules.mins, 2);

  // Non-host -> null
  g.isHost = false;
  assert.equal(g.lobbyTest({ kills: 3 }), null);
});

test('lobby callbacks apply host settings, persist rules/length/together, handle member want and kick', () => {
  const g = new StubLobbyGame();
  g.teamOffline();
  const cbs = g.hudLobby.cbs;

  // Host changes rule preset and together flag -> persisted to settings
  cbs.onSet('rp', 'realistic');
  assert.equal(g.settings.rules, 'realistic');
  cbs.onSet('hvb', false);
  assert.equal(g.settings.together, false);
  cbs.onSet('len', 'quick');
  assert.equal(g.settings.length, 'quick');

  // Host _lobbyWant updates own name and saves it
  cbs.onWant({ name: 'Alice' });
  assert.equal(g.settings.name, 'Alice');
  assert.equal(g.lobby.members[0].n, 'Alice');

  // Non-host _lobbyWant sends a want packet to hostId
  g.isHost = false;
  g.teamCtx.online = true;
  g.net.hostId = 1;
  g.net.me = 2;
  assert.equal(g.myLobbyId(), 2);
  cbs.onWant({ team: 1 });
  assert.deepEqual(g.sent.at(-1), { m: { t: 'want', team: 1 }, to: 1 });

  // Kick only allowed for online host and never self
  g.isHost = true;
  g.net.me = 1;
  cbs.onKick(1);
  assert.deepEqual(g.kicked, []);
  cbs.onKick(2);
  assert.deepEqual(g.kicked, [2]);

  // Practice and start buttons forward to _teamStartMatch
  cbs.onPractice();
  assert.equal(g.startedPractice, true);
  cbs.onStart();
  assert.equal(g.startedPractice, false);
});
