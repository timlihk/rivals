// Team host defects of the review of 09zt: each test drives the real host handlers (lobby_host.js,
// lobby_state.js, mode_tdm.js) and the real boundary check (net_validate_lobby.js) into the reported state,
// with simulated peers and stubbed presentation code.
import './helpers/map_harness.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';

const { BUILD } = await import('../src/lobby.js');
const { TEAM } = await import('../src/config_team.js');
const { newLobby, withMember } = await import('../src/lobby_state.js');
const { TeamHostPart } = await import('../src/lobby_host.js');
const { TdmPart } = await import('../src/mode_tdm.js');
const { NetGamePart } = await import('../src/net_game.js');
const { Roster } = await import('../src/combatants.js');

const el = () => ({ classList: { add() {}, remove() {} }, appendChild() {} });
globalThis.document.getElementById = () => el();

// ---------------------------------------------------------------- rank 2: the host silently starts offline
// a host in an online room with one guest: the real _teamStartMatch (lobby_host.js) and the real teamStart
// (mode_tdm.js); only the presentation, the spawn spread and the score tick are stubbed
function startHost() {
  const sent = [], toasts = [];
  const lobby = withMember(withMember(newLobby({ map: 'pier', size: 2, fill: false }), { id: 1, n: 'ADA', ver: BUILD }), { id: 2, n: 'BEN', ver: BUILD });
  const R = new Roster();
  const g = Object.create(TdmPart.prototype);
  for (const k of Object.getOwnPropertyNames(TeamHostPart.prototype)) if (k !== 'constructor') g[k] = TeamHostPart.prototype[k];
  Object.assign(g, {
    isHost: true, state: 'menu', mode: 'tdm', mpId: 0, time: 0, mapKey: 'pier', touchMode: false, noLock: false, timers: [],
    settings: { map: 'pier', primary: 'ar', weather: 'clear' },
    lobby, teamCtx: { online: true, cap: TEAM.maxPlayers, host: 1, screen: true },
    mp: { role: 'host', map: 'pier' }, roster: R, player: { life: 1 },
    net: {
      me: 1, hostId: 1, host: true, role: 'host', open: true, room: 'ABCD', others: [2],
      roster: [{ id: 1, n: 'ADA' }, { id: 2, n: 'BEN' }],
      send(m, to) { sent.push({ m: structuredClone(m), to }); }, flush() {}, serverNow: () => 1000,
    },
    hud: { toast: (t) => toasts.push(t), loading() {}, loadingStart() {}, loadingDone() {}, show() {}, setFoe() {}, hideBanner() {}, banner() {}, settingsEl: el() },
    hudLobby: { hide() {} }, hudTeam: { reset() {}, show() {}, end() {}, setMe() {} },
    audio: { init() {}, say() {} },
    input: { resetToggles() {}, lock() {}, setTouchVisible() {}, matchActive: true },
    seek: { reset() {} }, arsenal: { setLoadout() {}, reset() {}, root: { visible: false } },
    weather: { begin() {} }, ballistics: { reset() {} }, trails: { reset() {} }, fx: { reset() {} }, destruct: { reset() {} },
    spectate: { end() {} },
    loadMap() {}, _releaseAll() {}, _updateRates() {}, _clearGrenades() {}, _clearProjectiles() {},
    addCombatant(c) { return R.add({ ...c, ent: { remote: c.kind === 'remote', alive: true, life: 1, model: { root: { visible: true } } } }); },
    _tdmStartSpawns() {}, _tdmSendSc() {}, _lobbyRender() {},
  });
  return { g, sent, toasts };
}

const drain = () => new Promise((r) => setImmediate(r));

test('(2) a host that loses its connection after the guest is ready does not start an offline match', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const { g, sent, toasts } = startHost();
  let release;
  g.prepareMatch = () => new Promise((r) => { release = r; });
  const run = g._teamStartMatch();
  await drain();
  assert.ok(sent.some((e) => e.m.t === 'prep' && e.to[0] === 2), 'the guest was told to prepare');
  NetGamePart.prototype._onReady.call(g, { t: 'ready', id: g._teamPrepId }, 2); // ...and reported ready
  g.net.open = false; // the host's connection drops before its own loading completes (the relay holds the seat)
  release();
  await drain();
  t.mock.timers.tick(10000); // the seat does not come back within the wait
  await run;
  assert.equal(g.state, 'menu', 'no match started: the room is online and its guest never got a start');
  assert.ok(!g.tdm, 'no match object');
  assert.deepEqual(g.mp, { role: 'host', map: 'pier' }, 'multiplayer was not cleared');
  assert.equal(sent.some((e) => e.m.t === 'start'), false);
  assert.ok(toasts.some((s) => /Connection lost/.test(s)), 'the host is told: ' + toasts.join(' | '));
});

test('(2) the same host waits for its seat and starts online once the socket is back', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const { g, sent } = startHost();
  let release;
  g.prepareMatch = () => new Promise((r) => { release = r; });
  const run = g._teamStartMatch();
  await drain();
  NetGamePart.prototype._onReady.call(g, { t: 'ready', id: g._teamPrepId }, 2);
  g.net.open = false;
  release();
  await drain();
  t.mock.timers.tick(300);
  g.net.open = true; // seat recovery resumed the socket
  t.mock.timers.tick(100);
  await run;
  assert.equal(g.state, 'live');
  assert.equal(g.tdm.online, true, 'an online match');
  assert.equal(g.mp.role, 'host', 'multiplayer kept');
  assert.ok(sent.some((e) => e.m.t === 'start'), 'the guest gets its start');
});
// ---------------------------------------------------------------- ranks 4 and 5: what the host broadcasts
const { cleanLobbyMsg } = await import('../src/net_validate_lobby.js');
const { makeGuestFixture, makeHostFixture } = await import('./helpers/team_fixtures.mjs');

// the host's messages for member `to` (broadcast or addressed to it), in wire order, through the guest's
// boundary check; returns the ones it refused. Only 'lobby' and 'start' are delivered: the roster and score
// messages are not what these tests are about.
async function deliver(sent, to, guest, hostId = 1) {
  const refused = [];
  for (const ev of sent) {
    if (ev.to !== undefined && ev.to !== to && !(Array.isArray(ev.to) && ev.to.includes(to))) continue;
    const msg = cleanLobbyMsg(ev.msg, hostId, hostId);
    if (!msg) { refused.push(ev.msg.t); continue; }
    if (msg.t === 'lobby') guest._onLobbyMsg(ev.msg, hostId);
    else if (msg.t === 'start') await guest._tdmStartMsg(msg);
  }
  return refused;
}

test('(4) an outdated device in the room does not keep a compatible joiner out of the live match', async () => {
  const { host, sent } = makeHostFixture(); // a full 4v4 of one human and seven bots, live
  // an old build joins the room and says what it is: the host never admits it to the match
  host.net.roster = [{ id: 1, n: 'HOST' }, { id: 2, n: 'OLD' }]; host.net.others = [2];
  host._hostRoster();
  host._hostWant(2, { ver: BUILD + '-old' });
  assert.equal(host.roster.get(2), null, 'the outdated device is not a combatant');
  // a current build joins the same live match
  const mark = sent.length;
  host.net.roster = [...host.net.roster, { id: 3, n: 'BEN' }]; host.net.others = [2, 3];
  host._hostRoster();
  host._hostWant(3, { ver: BUILD });
  assert.ok(host.roster.get(3), 'the host admitted the current joiner');
  assert.ok(host.roster.list.length <= TEAM.maxPlayers, 'a bot gave its place: ' + host.roster.list.length + ' combatants');
  // what the joiner's page receives, through its real entry point
  const { guest, starts } = makeGuestFixture({ hostId: 1, me: 3 });
  const refused = await deliver(sent.slice(mark), 3, guest);
  assert.deepEqual(refused, [], 'nothing the host sent the joiner was refused');
  assert.equal(starts.length, 1, 'the current joiner entered the running match (the old device is not in it)');
  assert.equal(starts[0].remote, true);
  assert.ok(starts[0].d.sc, 'a late join carries the score so far');
});

test('(5) a human joining the results screen of a full 4v4 gets a lobby every guest accepts', async () => {
  const { host, sent } = makeHostFixture(); // one human and seven bots
  host.tdm.over = { win: 0 }; host.state = 'matchEnd'; // the match is finished: the results screen
  host.hud = { toast() {} };
  const mark = sent.length;
  host.net.roster = [{ id: 1, n: 'HOST' }, { id: 2, n: 'BEN' }]; host.net.others = [2];
  host._hostRoster();
  const lobbies = sent.slice(mark).filter((e) => e.msg.t === 'lobby');
  assert.ok(lobbies.length, 'the host broadcast its lobby to the joiner');
  for (const e of lobbies) {
    const ok = cleanLobbyMsg(e.msg, 1, 1);
    assert.ok(ok, 'a lobby of ' + e.msg.members.length + ' members and ' + e.msg.bots.length + ' bots passes the guest check');
    assert.equal(ok.over, true, 'and says the match is over');
  }
  // the joiner's page takes it instead of waiting with no lobby
  const { guest } = makeGuestFixture({ hostId: 1, me: 2 });
  for (const e of lobbies) guest._onLobbyMsg(e.msg, 1);
  assert.ok(guest.lobby, 'the joiner mirrors the lobby');
  assert.equal(guest.lobby.members.length + guest.lobby.bots.length, TEAM.maxPlayers);
});

test('(5) the joiner\'s team choice on the results screen does not make the host broadcast nine entries', () => {
  const { host, sent } = makeHostFixture();
  host.tdm.over = { win: 0 }; host.state = 'matchEnd';
  host.hud = { toast() {} };
  host.net.roster = [{ id: 1, n: 'HOST' }, { id: 2, n: 'BEN' }]; host.net.others = [2];
  host._hostRoster();
  host._hostWant(2, { ver: BUILD });
  const mark = sent.length;
  host._hostWant(2, { team: 1 }); // 'Join RED' on the lobby panel the joiner sees while the match is over
  const lobbies = sent.slice(mark).filter((e) => e.msg.t === 'lobby');
  assert.ok(lobbies.length, 'the host broadcast the new team');
  for (const e of lobbies) {
    assert.ok(cleanLobbyMsg(e.msg, 1, 1), 'a lobby of ' + e.msg.members.length + ' members and ' + e.msg.bots.length + ' bots passes the guest check');
  }
  assert.equal(host.lobby.members.find((m) => m.id === 2).team, 1, 'the choice stands');
  assert.equal(host.lobby.members.length + host.lobby.bots.length, TEAM.maxPlayers);
});
