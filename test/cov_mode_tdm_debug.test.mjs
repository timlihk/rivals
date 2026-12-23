// Unit tests for src/mode_tdm_debug.js: teamDebug() JSON snapshot, roster sorting/sanitization, and tdmTestScore().
import test from 'node:test';
import assert from 'node:assert/strict';
import { TdmDebugPart } from '../src/mode_tdm_debug.js';
import { mixin } from '../src/mixin.js';

class StubGame {
  constructor(overrides = {}) {
    this.mode = 'tdm';
    this.state = 'live';
    this.isHost = true;
    this.mp = false;
    this.time = 10;
    this.mapKey = 'pier';
    this.net = { open: false, room: null, me: 1, hostId: 1, ping: 42.345 };
    this.hudLobby = { open: false };
    this.lobby = { map: 'pier', rules: { kills: 20 } };
    this.roster = { localId: 1, list: [] };
    this.tdm = null;
    this.spectate = { active: false, target: 0 };
    this.netRate = { stateHz: 20 };
    this.params = new URLSearchParams();
    Object.assign(this, overrides);
  }
  _tdmTimeLeft() { return this.tdm ? Math.max(0, 300 - this.time) : 0; }
}
mixin(StubGame, TdmDebugPart);

test('teamDebug returns JSON-safe defaults when no match is active', () => {
  const g = new StubGame({ mapKey: '', netRate: null, lobby: null, spectate: null });
  const snap = g.teamDebug();
  assert.equal(snap.online, false);
  assert.equal(snap.me, 1);
  assert.equal(snap.hostId, 1);
  assert.equal(snap.room, null);
  assert.equal(snap.map, null);
  assert.equal(snap.lobby, null);
  assert.equal(snap.t0, null);
  assert.equal(snap.timeLeft, null);
  assert.deepEqual(snap.score, [0, 0]);
  assert.equal(snap.scSeq, 0);
  assert.equal(snap.over, null);
  assert.deepEqual(snap.kills, []);
  assert.deepEqual(snap.spawns, []);
  assert.equal(snap.dom, null);
  assert.equal(snap.dead, false);
  assert.equal(snap.respawnIn, 0);
  assert.equal(snap.respawnHold, false);
  assert.equal(snap.respawnDeploy, false);
  assert.equal(snap.respawnMaxIn, 0);
  assert.equal(snap.spectating, 0);
  assert.equal(snap.net.stateHz, null);
  assert.equal(snap.countdown, 0);
  assert.equal(snap.counting, false);
  assert.doesNotThrow(() => JSON.stringify(snap));
});

test('teamDebug clones nested data and exposes online, death, hold and spectate fields', () => {
  const g = new StubGame({
    mp: true,
    time: 12.345,
    net: { open: true, room: 'ABCD', me: 2, hostId: 1, ping: 18.765, serverNow: () => 5000 },
    hudLobby: { open: true },
    spectate: { active: true, target: 3 },
    tdm: {
      online: true,
      t0: 8000,
      dur: 300000,
      counting: true,
      practice: false,
      rules: { limit: 25 },
      score: { k: [7, 4], seq: 9, tab: { 2: { k: 5, d: 2 } } },
      over: { win: 0 },
      kills: [{ v: 3, s: 2, w: 'ar', head: true, l: 1 }],
      spawns: [{ id: 2, life: 1, x: 1, z: 2, near: true, seen: false, t: 1 }],
      dead: { until: 15.1, hold: { held: true, deploy: false, maxAt: 20.5 } },
    },
    _holdDebug() { return { phase: 'live', pts: [0, 0, 0] }; },
  });

  const snap = g.teamDebug();
  assert.equal(snap.online, true);
  assert.equal(snap.me, 2);
  assert.equal(snap.hostId, 1);
  assert.equal(snap.room, 'ABCD');
  assert.equal(snap.lobbyOpen, true);
  assert.deepEqual(snap.score, [7, 4]);
  assert.equal(snap.scSeq, 9);
  assert.deepEqual(snap.over, { win: 0 });
  assert.deepEqual(snap.dom, { phase: 'live', pts: [0, 0, 0] });
  assert.equal(snap.dead, true);
  assert.equal(snap.respawnIn, 2.75);
  assert.equal(snap.respawnHold, true);
  assert.equal(snap.respawnDeploy, false);
  assert.equal(snap.respawnMaxIn, 8.15);
  assert.equal(snap.spectating, 3);
  assert.equal(snap.countdown, 3);
  assert.equal(snap.counting, true);

  // Mutating the snapshot must not mutate live game state
  snap.score[0] = 99;
  snap.rules.limit = 999;
  snap.kills[0].w = 'knife';
  assert.equal(g.tdm.score.k[0], 7);
  assert.equal(g.tdm.rules.limit, 25);
  assert.equal(g.tdm.kills[0].w, 'ar');
});

test('teamDebug sorts roster by id, sanitizes non-finite numbers and computes protection/ping', () => {
  const g = new StubGame({
    mp: true,
    time: 10,
    net: { open: true, room: 'WXYZ', me: 2, hostId: 1, ping: 33.336 },
    tdm: {
      t0: 0, dur: 1000, practice: true, rules: {},
      score: { k: [1, 0], seq: 1, tab: { 2: { k: 3, d: 1 } } },
      kills: [], spawns: [],
    },
    roster: {
      localId: 2,
      list: [
        { id: 5, name: 'Bot', team: 1, kind: 'bot', owner: 1, ping: NaN, ent: null },
        {
          id: 2, name: 'Me', team: 0, kind: 'local', owner: 2, ping: 999,
          ent: { alive: true, hp: 85.126, life: 2, protectedUntil: 12, body: { x: 1.234, y: Infinity, z: -4.567 } },
        },
      ],
    },
  });

  const snap = g.teamDebug();
  assert.equal(snap.countdown, 0, 'practice mode skips countdown');
  assert.deepEqual(snap.roster.map((r) => r.id), [2, 5]);
  assert.deepEqual(snap.roster[0], {
    id: 2, name: 'Me', team: 0, kind: 'local', owner: 2,
    alive: true, hp: 85.13, life: 2, k: 3, d: 1, ping: 33.34,
    x: 1.23, y: null, z: -4.57, protected: true,
  });
  assert.deepEqual(snap.roster[1], {
    id: 5, name: 'Bot', team: 1, kind: 'bot', owner: 1,
    alive: false, hp: null, life: 0, k: 0, d: 0, ping: 0,
    x: null, y: null, z: null, protected: false,
  });
});

test('tdmTestScore validates ?test flag, host authority, match state and tuple shape', () => {
  const make = (over = {}) => new StubGame({
    params: new URLSearchParams('test=1'),
    tdm: { score: { k: [0, 0], seq: 2, tab: {} }, over: null },
    ...over,
  });

  // Valid update truncates to ints and increments seq immutably
  const g = make();
  const prevScore = g.tdm.score;
  assert.equal(g.tdmTestScore([14.9, 8.2]), true);
  assert.notEqual(g.tdm.score, prevScore);
  assert.deepEqual(g.tdm.score.k, [14, 8]);
  assert.equal(g.tdm.score.seq, 3);

  // Rejected cases
  assert.equal(make({ params: new URLSearchParams() }).tdmTestScore([1, 2]), false);
  assert.equal(make({ isHost: false }).tdmTestScore([1, 2]), false);
  assert.equal(make({ tdm: null }).tdmTestScore([1, 2]), false);
  assert.equal(make({ tdm: { score: { k: [0, 0], seq: 0 }, over: { win: 0 } } }).tdmTestScore([1, 2]), false);
  assert.equal(make().tdmTestScore([1]), false);
  assert.equal(make().tdmTestScore([1, 2, 3]), false);
  assert.equal(make().tdmTestScore('1,2'), false);
});
