// Team host / guest fixtures with the real lobby handlers (copied from test/lobby_late_join.test.mjs), for the
// match-synchronisation tests. Import after './map_harness.mjs'.
import assert from 'node:assert/strict';

const { BUILD } = await import('../../src/lobby.js');
const { TEAM } = await import('../../src/config_team.js');
const { newLobby, withMember, setLive, startRoster } = await import('../../src/lobby_state.js');
const { TeamHostPart } = await import('../../src/lobby_host.js');
const { TeamNetPart } = await import('../../src/lobby_net.js');
const { TeamLobbyPart } = await import('../../src/lobby_team.js');

export function makeHostFixture() {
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

export function makeGuestFixture({ hostId = 1, me = 2, mpId = 0 } = {}) {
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

