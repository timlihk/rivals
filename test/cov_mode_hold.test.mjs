// Unit tests for src/mode_hold.js: HoldPart start/validation, host ticking, away-player inputs, wire sync, kill rules and wave respawn.
import test from 'node:test';
import assert from 'node:assert/strict';
import { HoldPart, HOLD_CAPABLE_MAPS } from '../src/mode_hold.js';
import { mixin } from '../src/mixin.js';
import { createState, PHASE } from '../src/dom_rules.js';
import { domSnapshot } from '../src/dom_wire.js';
import { HOLD } from '../src/config_hold.js';

const PTS = [[-20, 0, 0], [0, 0, 0], [20, 0, 0]];

class StubHoldGame {
  constructor(over = {}) {
    this.mode = 'hold';
    this.state = 'live';
    this.isHost = true;
    this.mp = true;
    this.time = 10;
    this.mapKey = 'town';
    this.map = { id: 'town' };
    this.dom = null;
    this.sent = [];
    this.flushed = 0;
    this.toasts = [];
    this.banners = [];
    this.ended = [];
    this.laters = [];
    this.killEvents = [];
    this.hudTeamCalls = { score: [], clock: [], end: [] };
    this.net = {
      recovery: { away: new Set() },
      serverNow: () => 5000,
      send: (m) => this.sent.push(m),
      flush: () => { this.flushed++; },
    };
    this.hud = {
      toast: (msg, ms) => this.toasts.push({ msg, ms }),
      banner: (a, b, c, d) => this.banners.push({ a, b, c, d }),
    };
    this.hudTeam = {
      setScore: (...a) => this.hudTeamCalls.score.push(a),
      setClock: (t) => this.hudTeamCalls.clock.push(t),
      end: (o) => this.hudTeamCalls.end.push(o),
    };
    this.roster = {
      local: { id: 1, team: 0 },
      list: [],
    };
    this.tdm = {
      id: 1,
      dur: 300000,
      rules: { limit: 150 },
      score: { k: [0, 0], seq: 0, tab: {}, seen: new Set() },
      stats: { dealt: 100, heads: 2, shots: 10, hits: 5 },
      over: null,
    };
    this._holdView = { synced: 0, hidden: 0, sync() { this.synced++; }, hide() { this.hidden++; } };
    this._holdPlace = () => PTS;
    Object.assign(this, over);
  }
  teamStop() { this.stopped = true; }
  _tdmTeamOf(id) { return this.roster.list.find((c) => c.id === id)?.team ?? -1; }
  _tdmSendSc() { this.scSent = (this.scSent || 0) + 1; }
  _tdmSnapshot() { return { k: [...this.tdm.score.k], seq: this.tdm.score.seq }; }
  _statRows() { return [[1, 100, 10, 5, 2]]; }
  _tdmRows() { return [{ id: 1, name: 'Me', team: 0, me: true, k: 2, d: 1 }]; }
  _tdmEnd(win) { this.tdm.over = { win }; this.ended.push(win); }
  _tdmKillEvent(k) { this.killEvents.push(k); }
  _tdmBotRespawn(...a) { this.respawned = a; }
  later(delay, fn) { this.laters.push({ delay, fn }); }
}
mixin(StubHoldGame, HoldPart);

test('HOLD_CAPABLE_MAPS and _holdOffers check static map support before arena load', () => {
  const g = new StubHoldGame({ physics: null, nav: null });
  assert.equal(HOLD_CAPABLE_MAPS.has('town'), true);
  assert.equal(HOLD_CAPABLE_MAPS.has('pier'), false);
  assert.equal(g._holdOffers('town'), true);
  assert.equal(g._holdOffers('pier'), false);
  assert.equal(g._holdOffers('nonexistent'), false);

  // _holdMapFnOnce caches the predicate identity
  const fn1 = g._holdMapFnOnce();
  const fn2 = g._holdMapFnOnce();
  assert.equal(fn1, fn2);
  assert.equal(fn1('town'), true);
});

test('_holdBegin validates points on host/guest, builds start fields, UI banner and debug snapshot', () => {
  const g = new StubHoldGame({ _holdPlace: () => null });
  assert.equal(g._holdBegin(), false);
  assert.equal(g.stopped, true);
  assert.equal(g.toasts.length, 1);

  const gHost = new StubHoldGame();
  assert.equal(gHost._holdBegin({ limit: 120 }), true);
  assert.equal(gHost.dom.rules.limit, 120);
  assert.equal(gHost._holdView.synced, 1);

  const startFields = gHost._holdStartFields();
  assert.equal(startFields.limit, 120);
  assert.deepEqual(startFields.pts, PTS);
  assert.ok(startFields.dom);

  gHost._holdUi();
  assert.equal(gHost.banners.length, 1);
  assert.equal(gHost.banners[0].a, 'HOLD');
  assert.ok(gHost.banners[0].b.includes('BLUE'));

  const dbg = gHost._holdDebug();
  assert.equal(dbg.host, true);
  assert.equal(dbg.limit, 120);
  assert.deepEqual(dbg.score, [0, 0]);
  assert.ok(dbg.left > 0);
});

test('_holdRemotePoints accepts valid triples and falls back to local placement on invalid wire points', () => {
  const g = new StubHoldGame({ isHost: false });
  assert.deepEqual(g._holdRemotePoints([[1, 2, 3], [4, 5, 6], [7, 8, 9]]), [[1, 2, 3], [4, 5, 6], [7, 8, 9]]);
  // NaN / out-of-range (> 1e4) / missing point falls back to _holdPlace
  assert.deepEqual(g._holdRemotePoints([[1, NaN, 3], [4, 5, 6], [7, 8, 9]]), PTS);
  assert.deepEqual(g._holdRemotePoints([[20000, 0, 0], [4, 5, 6], [7, 8, 9]]), PTS);
  assert.deepEqual(g._holdRemotePoints([[1, 2, 3]]), PTS);
});

test('_holdInputs excludes unseen or reconnecting-away remote players from holding points', () => {
  const g = new StubHoldGame();
  g._holdBegin();
  g.net.recovery.away.add(30);
  g.roster.list = [
    { id: 1, team: 0, seen: true, owner: 1, ent: { alive: true, remote: false, body: { x: 0, z: 0 } } },
    { id: 2, team: 0, seen: false, owner: 20, ent: { alive: true, remote: true, body: { x: 0, z: 0 } } },
    { id: 3, team: 1, seen: true, owner: 30, ent: { alive: true, remote: true, body: { x: 0, z: 0 } } },
    { id: 4, team: 1, seen: true, owner: 40, ent: { alive: true, remote: true, body: { x: 20, z: 0 } } },
  ];
  g._holdInputs();
  assert.deepEqual(g.dom.inputs.map((p) => p.alive), [true, false, false, true]);
});

test('_domMsg decodes valid snapshots, counts malformed ones and ends match when host declares win', () => {
  const g = new StubHoldGame({ isHost: false });
  g._holdBegin({ pts: PTS });

  // Malformed snapshot increments bad counter
  g._domMsg({ d: 'bad' });
  assert.equal(g.dom.bad, 1);
  g._holdBad(2);
  assert.equal(g.dom.bad, 3);

  // Valid win snapshot updates state and triggers _tdmEnd
  const st = createState({ points: PTS, rules: g.dom.rules });
  st.phase = PHASE.over;
  st.win = 1;
  st.score = [50, 150];
  g._domMsg(domSnapshot(st));
  assert.equal(g.dom.st.phase, PHASE.over);
  assert.deepEqual(g.ended, [1]);

  // Host ignores _domMsg
  const gHost = new StubHoldGame({ isHost: true });
  gHost._holdBegin();
  gHost._domMsg({ d: 'bad' });
  assert.equal(gHost.dom.bad, 0);
});

test('_tdmScore records kills without scoring team points and _holdEnd validates winner and sends end packet', () => {
  const g = new StubHoldGame();
  g._holdBegin();
  g.roster.list = [
    { id: 1, team: 0, ent: { alive: true } },
    { id: 2, team: 1, ent: { alive: true } },
  ];
  g._tdmScore({ v: 2, s: 1, l: 1 });
  assert.deepEqual(g.dom.st.kills, [1, 0]);
  assert.equal(g.scSent, 1);
  assert.ok(g.sent.some((m) => m.t === 'dom'));

  // Invalid winner ignored
  g._holdEnd(2);
  assert.deepEqual(g.ended, []);

  // Valid winner sends end message and flushes
  g._holdEnd(0);
  assert.deepEqual(g.ended, [0]);
  assert.equal(g.flushed, 1);
  assert.ok(g.sent.some((m) => m.t === 'end' && m.mode === 'hold' && m.win === 0));
});

test('onOwnedDeath schedules wave-aligned respawn for bots in Hold and _tdmEndScreen attaches board stats', () => {
  const g = new StubHoldGame({ time: 11 });
  g._holdBegin();
  const botC = { id: 5, kind: 'bot', team: 0, ent: { life: 2 } };
  g.onOwnedDeath(botC, { by: 2, weapon: 'ar', head: true });
  assert.equal(g.killEvents.length, 1);
  assert.equal(g.laters.length, 1);
  assert.ok(g.laters[0].delay >= 0 && g.laters[0].delay <= HOLD.wave + 10);
  g.laters[0].fn();
  assert.deepEqual(g.respawned, [5, 2, 1]);

  g.tdm.over = { win: 0 };
  g._tdmEndScreen();
  assert.equal(g.hudTeamCalls.end.length, 1);
  const endArg = g.hudTeamCalls.end[0];
  assert.equal(endArg.win, 0);
  assert.equal(endArg.rows[0].cap, 0);
  assert.equal(endArg.rows[0].def, 0);
  assert.equal(endArg.rows[0].time, 0);
});
