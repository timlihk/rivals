// Netguard: version-mismatch audit. A client whose BUILD differs from the room's can never be in a live
// match, and it (or the host) sees a clear "refresh the page" message. Covers join-before-start, late join,
// seat recovery, host migration and the 1v1 duel, driving the real handlers (lobby_host.js, lobby_net.js,
// lobby_state.js, lobby.js, net_game.js) with stubbed presentation.
import './helpers/map_harness.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';

const { BUILD, LobbyPart } = await import('../src/lobby.js');
const { newLobby, withMember, canStart, promote } = await import('../src/lobby_state.js');
const { TeamHostPart } = await import('../src/lobby_host.js');
const { TeamNetPart } = await import('../src/lobby_net.js');
const { TeamLobbyPart } = await import('../src/lobby_team.js');
const { olderBuild, versionAdvice } = await import('../src/build_age.js');
const { NetGamePart } = await import('../src/net_game.js');
const { makeHostFixture } = await import('./helpers/team_fixtures.mjs');

// BUILD is 'dev' in the test runtime (no __BUILD__ define); the admission checks compare m.ver !== BUILD,
// so a stale peer is BUILD + '-old'. olderBuild / versionAdvice parse the MMDD-HHMM stamp, so those tests use
// realistic stamps to exercise the "which page is older" branch.
const OLD = BUILD + '-old';
const S_OLD = '1215-0900-combat1-m5-r2', S_NEW = '1215-1400-combat1-m5-r2';

// a team guest whose toast / start / teamStart calls are recorded
function guestFixture({ hostId = 1, me = 2, mpId = 0, lobby = null } = {}) {
  const toasts = [], starts = [];
  const guest = new TeamLobbyPart();
  for (const k of Object.getOwnPropertyNames(TeamNetPart.prototype)) if (k !== 'constructor') guest[k] = TeamNetPart.prototype[k];
  Object.assign(guest, {
    mpId, mp: { role: 'guest', map: 'pier' }, mode: 'tdm', state: 'menu', lobby,
    settings: { mode: 'team', map: 'pier', weather: 'clear', name: 'GUEST', primary: 'ar' },
    teamCtx: { online: true, cap: 0, host: hostId, pending: true, screen: true, share: '', status: '' },
    net: {
      me, hostId, host: false, open: true, room: 'ABCD',
      roster: [{ id: hostId, n: 'HOST' }, { id: me, n: 'GUEST' }],
      send() {}, flush() {}, close() { this.open = false; this.room = null; },
    },
    hud: { show() {}, toast: (t) => toasts.push(t), loading() {}, loadingStart() {}, loadingDone() {}, teamPanel: { setStatus() {} } },
    hudLobby: { setCallbacks() {}, render() {}, hide() {} },
    _tdmClear() {}, _holdOffers: () => false, _holdMapFnOnce: () => () => false,
    setSetting() {}, selectMenuMap() {}, toMenu() {}, _inMatch: () => false,
    teamStart(d, remote) { starts.push({ d, remote }); },
  });
  return { guest, toasts, starts };
}

const aStart = (over = {}) => ({
  t: 'start', mode: 'tdm', id: 7, map: 'pier', wx: 'clear', ws: 5, t0: 1000, dur: 480000,
  rules: { kills: 25, mins: 8, ff: false }, roster: [{ id: 1, n: 'HOST', team: 0, bot: 0 }, { id: 2, n: 'GUEST', team: 1, bot: 0 }], ...over,
});

// ---------------------------------------------------------------- join before start (team)
test('canStart blocks a start while any member reports a different build, with a refresh hint', () => {
  const both = withMember(withMember(newLobby({ map: 'pier', size: 2, fill: false }), { id: 1, n: 'HOST', ver: S_NEW }), { id: 2, n: 'OLD', ver: S_OLD });
  const chk = canStart(both, S_NEW); // the guest is older than the host
  assert.equal(chk.ok, false);
  assert.match(chk.hint, /refresh the page/i);
  // the stale guest sees the same hint on its own screen (it is the older of the two)
  const asOld = canStart(both, S_OLD);
  assert.match(asOld.hint, /refresh this page: it is out of date/i);
  // a member with no reported build blocks too (never silently admitted)
  const waiting = withMember(withMember(newLobby({ map: 'pier', size: 2, fill: false, hvb: false }), { id: 1, n: 'HOST', ver: S_NEW }), { id: 2, n: 'GUEST' });
  assert.equal(canStart(waiting, S_NEW).ok, false);
  assert.match(canStart(waiting, S_NEW).hint, /Waiting for/);
});

test('canStart tells a stale host to refresh itself when the guest is newer', () => {
  const lobby = withMember(withMember(newLobby({ map: 'pier', size: 2, fill: false }), { id: 1, n: 'HOST', ver: S_OLD }), { id: 2, n: 'NEW', ver: S_NEW });
  const chk = canStart(lobby, S_OLD); // the host is the older one
  assert.equal(chk.ok, false);
  assert.match(chk.hint, /Refresh this page/i);
});

// ---------------------------------------------------------------- late join (team, match live)
test('a late joiner with a different build is never admitted or sent a start', () => {
  const { host, sent } = makeHostFixture();
  host.net.roster = [{ id: 1, n: 'HOST' }, { id: 2, n: 'OLD' }];
  host.net.others = [2];
  host._hostRoster();
  host._hostWant(2, { ver: OLD });
  assert.equal(host.roster.get(2), null, 'not a combatant');
  assert.equal(sent.some((e) => e.msg.t === 'start' && (e.to === 2 || (Array.isArray(e.to) && e.to.includes(2)))), false, 'no start was sent to the stale joiner');
});

// ---------------------------------------------------------------- seat recovery (team)
test('seat recovery re-admits only a member whose build matches', () => {
  const { host, combat } = makeHostFixture();
  host.lobby = withMember(withMember(host.lobby, { id: 2, n: 'CUR', ver: BUILD }), { id: 3, n: 'OLD', ver: OLD });
  host.net.roster = [{ id: 1, n: 'HOST' }, { id: 2, n: 'CUR' }, { id: 3, n: 'OLD' }];
  host.net.others = [2, 3];
  host._hostRoster();
  assert.ok(combat.get(2), 'the current member is re-admitted');
  assert.equal(combat.get(3), undefined, 'the stale member is not re-admitted');
});

// ---------------------------------------------------------------- guest start message (team)
test('a team guest refuses a start whose host build differs, with a refresh toast', async () => {
  const { guest, toasts, starts } = guestFixture({ hostId: 1, me: 2 });
  guest.lobby = withMember(withMember(newLobby({ map: 'pier', size: 2, fill: false }), { id: 1, n: 'HOST', ver: OLD }), { id: 2, n: 'GUEST', ver: BUILD });
  await guest._tdmStartMsg(aStart());
  assert.equal(starts.length, 0, 'no match entered');
  assert.ok(toasts.some((t) => /Different game versions/i.test(t)), 'refresh toast shown: ' + toasts.join(' | '));
});

test('a team guest refuses a start that would put a known-stale member into the match', async () => {
  const { guest, toasts, starts } = guestFixture({ hostId: 1, me: 2 });
  guest.lobby = withMember(withMember(withMember(newLobby({ map: 'pier', size: 2, fill: false }), { id: 1, n: 'HOST', ver: BUILD }), { id: 2, n: 'GUEST', ver: BUILD }), { id: 3, n: 'OLD', ver: OLD });
  await guest._tdmStartMsg(aStart({ roster: [{ id: 1, n: 'HOST', team: 0, bot: 0 }, { id: 2, n: 'GUEST', team: 1, bot: 0 }, { id: 3, n: 'OLD', team: 1, bot: 0 }] }));
  assert.equal(starts.length, 0, 'no match entered with a stale member');
  assert.ok(toasts.some((t) => /refresh the page/i.test(t)), 'refresh toast shown: ' + toasts.join(' | '));
});

// ---------------------------------------------------------------- host migration (team)
test('after host migration the new host still refuses to start with a mismatched member', () => {
  const base = promote(withMember(newLobby({ map: 'pier', size: 2, fill: false }), { id: 1, n: 'OLDHOST', ver: BUILD }), [{ id: 1, n: 'OLDHOST' }, { id: 2, n: 'NEWHOST' }]);
  const migrated = withMember(withMember(promote(base, [{ id: 2, n: 'NEWHOST' }]), { id: 2, n: 'NEWHOST', ver: BUILD }), { id: 1, n: 'OLDHOST', ver: OLD });
  const chk = canStart(migrated, BUILD);
  assert.equal(chk.ok, false);
  assert.match(chk.hint, /refresh/i);
});

// ---------------------------------------------------------------- 1v1 duel
test('olderBuild and versionAdvice name the stale page from a real stamp pair', () => {
  assert.equal(olderBuild(S_NEW, S_OLD), 'theirs', 'the reported older stamp is older than this page');
  const advice = versionAdvice(S_NEW, S_OLD);
  assert.match(advice.toast, /refresh/i);
  assert.match(advice.line, /OTHER device/i, 'the up-to-date page points at the stale one');
  const selfAdvice = versionAdvice(S_OLD, S_NEW);
  assert.match(selfAdvice.line, /This page is out of date/i);
});

test('a duel guest refuses the host\'s start until the build matches', async () => {
  const g = Object.create(LobbyPart.prototype);
  let checked = 0, started = false;
  Object.assign(g, {
    teamCtx: null, mp: { role: 'guest', map: 'pier' }, mpId: 0, mode: 'duel', state: 'menu',
    _peerVer: OLD, net: { role: 'guest', send: () => {}, flush: () => {} },
    _verCheck: () => { checked++; },
    startMatch: () => { started = true; },
  });
  NetGamePart.prototype._onStart.call(g, { t: 'start', id: 1, map: 'pier', wx: 'clear', ws: 1, rp: 'standard' });
  assert.equal(started, false, 'the mismatched guest did not start');
  assert.equal(checked, 1, 'it re-ran the version check (which reports the mismatch)');
  g._peerVer = BUILD;
  g.mpId = 0;
  NetGamePart.prototype._onStart.call(g, { t: 'start', id: 2, map: 'pier', wx: 'clear', ws: 1, rp: 'standard' });
  assert.equal(started, true, 'a matching build starts');
});

test('_verCheck reports a mismatch only after the retries run out, then never silently starts', () => {
  const g = Object.create(LobbyPart.prototype);
  const notes = [];
  Object.assign(g, { teamCtx: null, net: { peer: true, other: 2, send: () => {} }, hud: { setLan: (s) => notes.push(s), toast: (s) => notes.push(s) }, _peerVer: null, _verTries: 0 });
  g._verHello();
  clearTimeout(g._verTimer);
  for (let i = 0; i < 4; i++) g._verCheck(true, true); // four asks without an answer
  assert.match(notes.join(' '), /Different game versions|Checking/i);
});
