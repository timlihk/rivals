// Unit tests for team room late-join / mid-match drop-in:
// 1. Full 4v4 live match retires surplus bot before broadcasting lobby so cleanLobbyMsg accepts it (<= 8)
// 2. Out-of-order want-before-roster race self-heals on _hostRoster
// 3. Stale mpId is reset across room entry/leave so rematches or new rooms never drop start
// 4. Guest re-sends _teamHello when _onLobby still shows empty ver
// 5. Old-build late joiner continues to be rejected cleanly
import './helpers/map_harness.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';

const { BUILD } = await import('../src/lobby.js');
const { TEAM } = await import('../src/config_team.js');
const { newLobby, withMember, setLive, startRoster } = await import('../src/lobby_state.js');
const { cleanLobbyMsg } = await import('../src/net_validate_lobby.js');
const { TeamHostPart } = await import('../src/lobby_host.js');
const { TeamNetPart } = await import('../src/lobby_net.js');
const { TeamLobbyPart } = await import('../src/lobby_team.js');

function makeHostFixture() {
  const lobby0 = setLive(withMember(newLobby({ map: 'pier', size: TEAM.maxTeam, fill: true }), { id: 1, n: 'HOST', ver: BUILD }), true);
  assert.equal(lobby0.members.length, 1);
  assert.equal(lobby0.bots.length, TEAM.maxPlayers - 1);

  const combat = new Map();
  for (const r of startRoster(lobby0)) {
    combat.set(r.id, { id: r.id, name: r.n, team: r.team, kind: r.bot ? 'bot' : 'local', diff: r.diff, ent: { alive: true } });
  }
  const sent = [];
  const host = Object.assign(new TeamHostPart(), {
    isHost: true,
    mode: 'tdm',
    state: 'live',
    lobby: lobby0,
    teamCtx: { online: true, cap: TEAM.maxPlayers, host: 1, screen: false },
    mp: { role: 'host' },
    tdm: { id: 1, map: 'pier', wx: 'clear', ws: 42, t0: 1000, dur: 480000, rules: lobby0.rules, over: null, score: { k: [0, 0], tab: [] } },
    roster: {
      me: 1,
      get: (id) => combat.get(id) || null,
      get list() { return [...combat.values()]; },
    },
    net: {
      me: 1,
      hostId: 1,
      open: true,
      roster: [{ id: 1, n: 'HOST' }],
      others: [],
      flushes: 0,
      send(msg, to) { sent.push({ msg: structuredClone(msg), to }); },
      flush() { this.flushes++; },
    },
    _tdmAdd(r) {
      const c = { id: r.id, name: r.n, team: r.team, kind: r.bot ? 'bot' : 'remote', diff: r.diff, ent: { alive: true } };
      combat.set(r.id, c);
      return c;
    },
    removeCombatant(id) { combat.delete(id); },
    _tdmPickSpawn: () => ({ x: 0, y: 0, z: 0 }),
    _tdmSpawnAt() {},
    _tdmSys() {},
    _tdmSendSc() {},
    _tdmSnapshot: () => ({ k: [0, 0], tab: [[1, 0, 0, 0]], seq: 1 }),
    _lobbyRender() {},
    destruct: null,
  });
  return { host, sent, combat };
}

function makeGuestFixture({ hostId = 1, me = 2, mpId = 0 } = {}) {
  const sent = [], starts = [];
  const guest = new TeamLobbyPart();
  for (const k of Object.getOwnPropertyNames(TeamNetPart.prototype)) {
    if (k !== 'constructor') guest[k] = TeamNetPart.prototype[k];
  }
  Object.assign(guest, {
    mpId,
    mp: { role: 'guest', map: 'pier' },
    mode: 'tdm',
    state: 'menu',
    settings: { mode: 'team', map: 'pier', weather: 'clear', name: 'GUEST', primary: 'ar' },
    teamCtx: { online: true, cap: 0, host: hostId, pending: true, screen: true, share: '', status: '' },
    lobby: null,
    net: {
      me,
      hostId,
      host: false,
      open: true,
      room: 'ABCD',
      roster: [{ id: hostId, n: 'HOST' }, { id: me, n: 'GUEST' }],
      flushes: 0,
      send(msg, to) { sent.push({ msg: structuredClone(msg), to }); },
      flush() { this.flushes++; },
      close() { this.open = false; this.room = null; },
    },
    hud: { show() {}, toast() {}, loading() {}, loadingStart() {}, loadingDone() {}, teamPanel: { setStatus() {} } },
    hudLobby: { setCallbacks() {}, render() {}, hide() {} },
    _tdmClear() {},
    _holdOffers: () => false,
    _holdMapFnOnce: () => () => false,
    setSetting(k, v) { this.settings[k] = v; },
    selectMenuMap() {},
    toMenu() {},
    _inMatch: () => false,
    teamStart(d, remote) { starts.push({ d, remote }); },
  });
  return { guest, sent, starts };
}

test('full 4v4 live match retires surplus bot before broadcasting lobby so guest accepts lobby and start', async () => {
  const { host, sent } = makeHostFixture();
  const { guest, starts } = makeGuestFixture({ hostId: 1, me: 2 });

  // Late joiner connects on relay roster -> _hostRoster runs before _hostWant arrives
  host.net.roster = [{ id: 1, n: 'HOST' }, { id: 2, n: 'GUEST' }];
  host.net.others = [2];
  host._hostRoster();

  // Every lobby broadcast must obey TEAM.maxPlayers (8) so cleanLobbyMsg never drops it!
  for (const ev of sent.filter((e) => e.msg.t === 'lobby')) {
    const cleaned = cleanLobbyMsg(ev.msg, 1, 1);
    assert.ok(cleaned, 'broadcast lobby passed validator (members + bots <= maxPlayers)');
    assert.ok(cleaned.members.length + cleaned.bots.length <= TEAM.maxPlayers);
  }
  assert.equal(host.lobby.members.length, 2);
  assert.equal(host.lobby.bots.length, TEAM.maxPlayers - 2);

  // Guest sends version hello
  host._hostWant(2, { ver: BUILD, name: 'GUEST' });
  for (const ev of sent.filter((e) => e.msg.t === 'lobby')) {
    assert.ok(cleanLobbyMsg(ev.msg, 1, 1), 'every lobby after _hostWant stays valid');
  }

  // Deliver host's messages targeting guest (or broadcast) in wire order
  for (const ev of sent) {
    if (ev.to !== undefined && ev.to !== 2) continue;
    const msg = cleanLobbyMsg(ev.msg, 1, 1);
    if (!msg) continue;
    if (msg.t === 'lobby') guest._onLobby(msg);
    else if (msg.t === 'start') await guest._tdmStartMsg(msg);
  }

  assert.equal(starts.length, 1, 'guest entered the in-progress match via teamStart');
  assert.equal(starts[0].remote, true);
  assert.ok(starts[0].d.sc, 'late joiner received match score snapshot');
  assert.deepEqual(host.roster.list.map((c) => c.id), [1, 100, 101, 103, 104, 105, 106, 2], 'the live roster retires exactly one bot');
});

test('want-before-roster race self-heals when _hostRoster runs later', async () => {
  const { host, sent } = makeHostFixture();
  const { guest, starts } = makeGuestFixture({ hostId: 1, me: 2 });

  // 1. Guest's { t: 'want', ver: BUILD } arrives BEFORE relay notifies _hostRoster
  host._hostWant(2, { ver: BUILD, name: 'RACER' });
  assert.ok(!host.roster.get(2), 'not admitted until roster lists peer');

  // 2. Relay roster update arrives
  host.net.roster = [{ id: 1, n: 'HOST' }, { id: 2, n: 'GUEST' }];
  host.net.others = [2];
  host._hostRoster();

  const m2 = host.lobby.members.find((m) => m.id === 2);
  assert.equal(m2?.ver, BUILD, 'stashed want.ver was replayed onto new member');
  assert.equal(host.roster.get(2)?.id, 2, 'guest was admitted automatically after _hostRoster');

  for (const ev of sent) {
    if (ev.to !== undefined && ev.to !== 2) continue;
    const msg = cleanLobbyMsg(ev.msg, 1, 1);
    if (!msg) continue;
    if (msg.t === 'lobby') guest._onLobby(msg);
    else if (msg.t === 'start') await guest._tdmStartMsg(msg);
  }
  assert.equal(starts.length, 1, 'guest dropped into live match cleanly after out-of-order arrival');
});

test('stale mpId resets on room entry and leave so joining a host with lower match id works', async () => {
  const { guest, starts } = makeGuestFixture({ hostId: 1, me: 2, mpId: 9 });
  guest.teamLeave();
  assert.equal(guest.mpId, 0, 'teamLeave resets stale mpId');

  // Simulate re-joining a fresh room whose host is on match id = 1
  guest.mpId = 9;
  guest.teamCtx = null;
  guest.net.open = false;
  guest.net.room = null;
  guest.net.joinRoom = async (room) => {
    guest.net.open = true;
    guest.net.room = room;
    guest.net.hostId = 1;
    guest.net.me = 2;
  };
  await guest.teamJoin('WXYZ');
  assert.equal(guest.mpId, 0, 'teamJoin resets stale mpId');

  guest.lobby = withMember(withMember(newLobby(), { id: 1, ver: BUILD }), { id: 2, ver: BUILD });
  await guest._tdmStartMsg({
    t: 'start', mode: 'tdm', id: 1, map: 'pier', wx: 'clear', ws: 7, t0: 1000, dur: 480000,
    rules: guest.lobby.rules, roster: startRoster(guest.lobby), sc: { k: [1, 0], tab: [[1, 1, 0, 0]], seq: 1 },
  });
  assert.equal(starts.length, 1, 'start with id=1 accepted after prior mpId=9 match');
});

test('guest auto-retries _teamHello when _onLobby still shows empty ver for me', () => {
  const { guest, sent } = makeGuestFixture({ hostId: 1, me: 2 });
  const lobbyMsg = cleanLobbyMsg({
    t: 'lobby', seq: 2, mode: 'tdm', map: 'pier', wx: 'clear', size: 4, fill: true,
    diff: ['normal', 'normal'], rules: { kills: 25, mins: 8, ff: false },
    members: [{ id: 1, n: 'HOST', team: 0, ready: false, ver: BUILD }, { id: 2, n: 'GUEST', team: 1, ready: false, ver: '' }],
    bots: [{ id: 100, n: 'B1', team: 0, diff: 'normal' }], live: true, nb: 101,
  }, 1, 1);
  assert.ok(lobbyMsg);
  guest._onLobby(lobbyMsg);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].msg.t, 'want');
  assert.equal(sent[0].msg.ver, BUILD);
  assert.equal(guest.net.flushes, 1);
});

test('old-build late joiner is never admitted to live match', () => {
  const { host, sent } = makeHostFixture();
  host.net.roster = [{ id: 1, n: 'HOST' }, { id: 2, n: 'OLD' }];
  host.net.others = [2];
  host._hostRoster();
  host._hostWant(2, { ver: BUILD + '-stale' });
  assert.equal(host.roster.get(2), null);
  assert.equal(sent.some((e) => e.msg.t === 'start'), false);
});
