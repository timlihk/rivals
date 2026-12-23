// Score authority edges: the client 'end' branch, relay leavers, and a score that cannot go negative.
// A raw 'sc' with no tab throws inside _onTeamMatchMsg. The network path drops that message in
// cleanLobbyMsg / validSc before it arrives; the method itself does not. Documented, not asserted as a pass.
import test from 'node:test';
import assert from 'node:assert/strict';
import { TdmScorePart } from '../src/mode_tdm_score.js';
import { newMatch } from '../src/tdm_rules.js';

function part(over = {}) {
  const g = Object.create(TdmScorePart.prototype);
  const ends = [], gone = [];
  Object.assign(g, {
    isHost: false, state: 'live', time: 10, myId: 1, mp: { role: 'client' },
    tdm: { score: newMatch(), over: null, pings: {}, st: null, names: new Map(), online: false, scT: 0, zeroT: 0, dur: 60000, t0: 0 },
    net: { roster: [{ id: 1 }], flush() { g.net.flushed = true; }, ping: 20, send() {}, serverNow: () => 0 },
    roster: { list: [], get() { return null; } },
    _tdmDefer() { return false; },
    _tdmEnd(win) { ends.push(win); },
    _statReport() { g.reported = true; },
    _statTake(st) { g.taken = st; },
    _tdmGone(id) { gone.push(id); },
    _tdmApplyRos() {},
    ...over,
  });
  return { g, ends, gone };
}

test('a client applies the host end, reports, and flushes; a host ignores the same message', () => {
  const { g, ends } = part();
  const sc = { k: [0, 3], tab: [[2, 3, 1, 12]], seq: 1 };
  g._onTeamMatchMsg({ t: 'end', win: 1, sc, st: [{ id: 2 }] });
  assert.deepEqual(g.tdm.score.k, [0, 3]);
  assert.equal(g.tdm.score.tab[2].k, 3);
  assert.equal(g.tdm.score.tab[2].d, 1);
  assert.deepEqual(g.tdm.st, [{ id: 2 }]);
  assert.deepEqual(ends, [1]);
  assert.equal(g.reported, true);
  assert.equal(g.net.flushed, true);
  assert.ok(g.tdm.score.k.every((n) => n >= 0));

  const host = part({ isHost: true });
  host.g._onTeamMatchMsg({ t: 'end', win: 0, sc, st: [] });
  assert.equal(host.ends.length, 0);
  assert.deepEqual(host.g.tdm.score.k, [0, 0]);
});

test('scores never go negative: a bad life, a suicide, and a team kill leave the previous score', () => {
  const { g } = part({ isHost: true });
  g.tdm.names = new Map([[1, { n: 'A', team: 0 }], [2, { n: 'B', team: 1 }], [3, { n: 'C', team: 0 }]]);
  g._tdmSendSc = () => {};
  g._tdmCheckEnd = () => {};
  g._tdmScore({ v: 2, s: 1, l: 1 });
  assert.deepEqual(g.tdm.score.k, [1, 0]);
  const scored = g.tdm.score;
  g._tdmScore({ v: 2, s: 1, l: -1 });
  g._tdmScore({ v: 2, s: 1, l: 1.5 });
  g._tdmScore({ v: 0, s: 1, l: 2 });
  g._tdmScore({ v: 1, s: 1, l: 2 });
  g._tdmScore({ v: 3, s: 1, l: 1 });
  assert.equal(g.tdm.score.k[0], 1);
  assert.equal(g.tdm.score.k[1], 0);
  assert.ok(g.tdm.score.k.every((n) => n >= 0));
  for (const row of Object.values(g.tdm.score.tab)) {
    assert.ok(row.k >= 0 && row.d >= 0);
  }
  assert.notEqual(g.tdm.score, scored);
  g.isHost = false;
  const before = g.tdm.score.k.slice();
  g._onTeamMatchMsg({ t: 'sc', k: [9, 9], tab: [[2, 9, 0, 0]], seq: 0 });
  assert.deepEqual(g.tdm.score.k, before, 'an older snapshot does not rewind the score');
  g._onTeamMatchMsg({ t: 'sc', k: [-1, 5], tab: [[1, -2, 0, 0]], seq: 99 });
  assert.deepEqual(g.tdm.score.k, before, 'a negative snapshot is not a score');
});

test('a valid score snapshot replaces the score and keeps every count non-negative', () => {
  const { g } = part();
  g._onTeamMatchMsg({ t: 'sc', k: [4, 2], tab: [[1, 4, 2, 30], [2, 2, 4, 0]], seq: 3 });
  assert.deepEqual(g.tdm.score.k, [4, 2]);
  assert.equal(g.tdm.pings[1], 30);
  assert.ok(g.tdm.score.k.every((n) => n >= 0));
  assert.ok(Object.values(g.tdm.score.tab).every((r) => r.k >= 0 && r.d >= 0));
});

test('relay leavers drop remote humans who are no longer in the room', () => {
  const remote = { id: 2, kind: 'remote', name: 'B' };
  const { g, gone } = part();
  g.roster = { list: [{ id: 1, kind: 'local' }, remote, { id: 100, kind: 'bot' }], get: (id) => (id === 2 ? remote : null) };
  g.net.roster = [{ id: 1 }];
  g._tdmRelayLeavers();
  assert.deepEqual(gone, [2]);
  g.tdm = null;
  g._tdmRelayLeavers();
  assert.deepEqual(gone, [2]);
  g.tdm = {};
  g.mp = null;
  g._tdmRelayLeavers();
  assert.deepEqual(gone, [2]);
});

// _onTeamMatchMsg read d.tab.map after merge() had already rejected the snapshot, so a direct call threw.
// The score and the pings now stay exactly as they were.
test('a score message with no tab leaves the score and the pings unchanged (src/mode_tdm_score.js:112)', () => {
  const { g } = part();
  g._onTeamMatchMsg({ t: 'sc', k: [4, 2], tab: [[1, 4, 2, 30]], seq: 3 });
  const score = g.tdm.score, pings = g.tdm.pings;
  assert.deepEqual(g.tdm.score.k, [4, 2]);
  const bad = [
    { t: 'sc' },
    { t: 'sc', k: [9, 9], seq: 50 },
    { t: 'sc', k: [9, 9], tab: null, seq: 50 },
    { t: 'sc', k: [9, 9], tab: 'x', seq: 50 },
    { t: 'sc', k: [9, 9], tab: { 1: [1, 9, 0, 0] }, seq: 50 },
    { t: 'sc', k: [9, 9], tab: [[1, 9]], seq: 50 },
    { t: 'sc', k: [9, 9], tab: [[1, -9, 0, 0]], seq: 50 },
    { t: 'sc', k: [-1, 9], tab: [], seq: 50 },
  ];
  for (const d of bad) {
    assert.doesNotThrow(() => g._onTeamMatchMsg(d), JSON.stringify(d));
    assert.equal(g.tdm.score, score, `${JSON.stringify(d)}: the same score state`);
    assert.deepEqual(g.tdm.score.k, [4, 2], JSON.stringify(d));
    assert.equal(g.tdm.pings, pings, `${JSON.stringify(d)}: the pings are not rewritten`);
  }
  // a valid snapshot still replaces both
  g._onTeamMatchMsg({ t: 'sc', k: [7, 1], tab: [[1, 7, 1, 12]], seq: 9 });
  assert.deepEqual(g.tdm.score.k, [7, 1]);
  assert.deepEqual(g.tdm.pings, { 1: 12 });
});
