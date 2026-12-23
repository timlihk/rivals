// Unit tests for src/net_game.js: _onNet validation/dispatch, _mpHit, _tdmKill, duel verdicts, _mpFire and _netTick slot reuse.
import test from 'node:test';
import assert from 'node:assert/strict';
import { NetGamePart } from '../src/net_game.js';
import { mixin } from '../src/mixin.js';
import { BUILD } from '../src/lobby.js';
import { Roster } from '../src/combatants.js';

function makePuppet(id, over = {}) {
  return {
    id,
    remote: true,
    alive: true,
    hp: 100,
    life: 1,
    yaw: 0,
    recoil: 0,
    protectedUntil: 0,
    body: { x: 0, y: 0, z: 0, vx: 0, vz: 0 },
    model: { state: { corpse: { receiveRest: (p) => { bot._restPose = p; } } } },
    revive(d) { this.life = d.l; this.alive = true; this.revived = (this.revived || 0) + 1; },
    die(...a) { this.alive = false; this.diedWith = a; },
    _pushFrom() { return null; },
    ...over,
  };
}
let bot;

class StubNetGame {
  constructor(over = {}) {
    this.mode = 'duel';
    this.state = 'live';
    this.isHost = true;
    this.myId = 1;
    this.round = 1;
    this.mpId = 1;
    this.time = 10;
    this.mp = { role: 'host', map: 'pier' };
    this._peerVer = BUILD;
    this._netT = 0;
    this.sent = [];
    this.flushed = 0;
    this.hits = [];
    this.endedRounds = [];
    this.toasts = [];
    this.noises = [];
    this.tracers = [];
    this.ballisticsFired = [];
    this.allyHurts = [];
    this.remoteDeaths = [];
    this.foeKills = [];
    this.net = {
      peer: true,
      host: true,
      hostId: 1,
      me: 1,
      other: 2,
      room: 'ABCD',
      roster: [{ id: 1, n: 'A' }, { id: 2, n: 'B' }],
      outbox: [],
      serverNow: () => 1234,
      stalePresentation: () => false,
      send: (m, to) => this.sent.push({ m, to }),
      flush: () => { this.flushed++; },
    };
    this.roster = new Roster();
    this.roster.me = 1;
    this.player = { id: 1, alive: true, hp: 100, life: 1, remote: false, body: { x: 0, y: 0, z: 0, vx: 0, vz: 0 } };
    bot = makePuppet(2);
    this.bot = bot;
    this.roster.add({ id: 1, team: 0, kind: 'local', owner: 1, ent: this.player });
    this.roster.add({ id: 2, team: 1, kind: 'remote', owner: 2, ent: this.bot });
    this.netSync = {
      acceptHit: () => true,
      onState: (c, d) => { this.syncedState = { c, d }; },
      tick: (dt) => { this.netSyncDt = dt; },
    };
    this.hud = {
      toast: (msg) => this.toasts.push(msg),
      medals: { noteAllyHurt: (o) => this.allyHurts.push(o) },
    };
    this.fx = {
      tracer: (...a) => this.tracers.push(a),
      shot: (o) => { this.lastShot = { ...o }; },
    };
    this.ballistics = { fire: (f) => this.ballisticsFired.push({ ...f }) };
    this.audio = {
      swish: () => { this.swished = true; },
      gunshot: (w) => { this.lastGunshot = w; },
    };
    Object.assign(this, over);
  }
  _inMatch() { return this.state === 'live' || this.state === 'countdown'; }
  _onLobbyMsg() { return false; }
  _teamVer() { return false; }
  _verCheck() { this.verChecked = true; }
  _holdBad() { this.holdBadCount = (this.holdBadCount || 0) + 1; }
  startMatch() { this.started = true; }
  toMenu() { this.state = 'menu'; }
  endRound(w, info) { this.endedRounds.push({ w, info }); }
  hit(...a) { this.hits.push(a); }
  puppet(id) { return this.roster.get(id)?.ent || this.bot; }
  noise(...a) { this.noises.push(a); }
  distTo() { return 5; }
  panTo() { return 0; }
  onRemoteDeath(c, info) { this.remoteDeaths.push({ id: c.id, info }); }
  onFoeKilled(c, info) { this.foeKills.push({ id: c.id, info }); }
  _tdmKillEvent(k) { this.lastKillEvent = k; return true; }
  _statReport() { this.statReported = (this.statReported || 0) + 1; }
}
mixin(StubNetGame, NetGamePart);

test('_onNet drops malformed messages, counts bad dom packets, and handles ver/again/quit/ready', () => {
  const g = new StubNetGame();

  // Bad dom packet increments _holdBad
  g._onNet({ t: 'dom', d: 'not-valid' }, 1);
  assert.equal(g.holdBadCount, 1);

  // Version hello with query replies with BUILD
  g._onNet({ t: 'ver', v: BUILD, q: 1, ts: 1234 }, 2);
  assert.equal(g._peerVer, BUILD);
  assert.equal(g.verChecked, true);
  assert.ok(g.sent.some((s) => s.m.t === 'ver' && s.m.v === BUILD));

  // Rematch toast
  g._onNet({ t: 'again', ts: 1234 }, 2);
  assert.ok(g.toasts.some((t) => t.includes('rematch')));

  // Ready marks duel gate ready
  let readyKey = null;
  g._duelGate = { markReady: (k) => { readyKey = k; } };
  g._onReady({ id: 1 }, 2);
  assert.equal(readyKey, 'peer');

  // Quit returns duel to menu
  g._onNet({ t: 'quit', ts: 1234 }, 2);
  assert.equal(g.state, 'menu');
});

test('_onStart enforces build version and strictly increasing match id', () => {
  const g = new StubNetGame({ mpId: 5, _peerVer: 'old-build' });
  g._onStart({ id: 6, map: 'pier', wx: 'clear', ws: 1 });
  assert.equal(g.started, undefined);
  assert.equal(g.verChecked, true);

  g._peerVer = BUILD;
  g._onStart({ id: 5, map: 'pier', wx: 'clear', ws: 1 });
  assert.equal(g.started, undefined, 'duplicate/older mpId ignored');

  g._onStart({ id: 6, map: 'pier', wx: 'rain', ws: 2, rp: 'realistic' });
  assert.equal(g.started, true);
  assert.equal(g.mpId, 6);
  assert.equal(g.mp.rp, 'realistic');
});

test('_mpHit respects teamHeld, records ally SAVIOUR hurt, routes specials and applies regular damage', () => {
  const g = new StubNetGame({ mode: 'tdm' });
  // During countdown/practice, hits are dropped
  g.tdm = { practice: true };
  g._mpHit({ v: 1, s: 2, l: 1, dmg: 20, w: 'ar', x: 0, z: 0 });
  assert.equal(g.hits.length, 0);
  g.tdm = null;

  // Unowned teammate hurt triggers medal noteAllyHurt without damaging local player
  const ally = makePuppet(3);
  g.roster.add({ id: 3, team: 0, kind: 'remote', owner: 3, ent: ally });
  g._mpHit({ v: 3, s: 2, l: 1, dmg: 25, w: 'ar', x: 0, z: 0 });
  assert.equal(g.allyHurts.length, 1);
  assert.equal(g.allyHurts[0].by, 2);
  assert.equal(g.hits.length, 0);

  // Special routing: dk -> hurtDrone, grapple/shrink -> onNetHit, drone splash rejected when pose invalid
  const spCalls = { hurtDrone: 0, onNetHit: 0 };
  g.specials = {
    hurtDrone: () => { spCalls.hurtDrone++; },
    onNetHit: () => { spCalls.onNetHit++; },
    splashOkFromLastPose: () => false,
  };
  g._mpHit({ v: 1, s: 2, l: 1, dmg: 20, w: 'ar', dk: 1, x: 0, z: 0 });
  g._mpHit({ v: 1, s: 2, l: 1, dmg: 10, w: 'grapple', x: 0, z: 0 });
  g._mpHit({ v: 1, s: 2, l: 1, dmg: 40, w: 'drone', x: 0, z: 0 });
  assert.equal(spCalls.hurtDrone, 1);
  assert.equal(spCalls.onNetHit, 1);
  assert.equal(g.hits.length, 0);

  // Standard weapon hit reaches g.hit with zone and flags
  g._mpHit({ v: 1, s: 2, l: 1, dmg: 30, w: 'ar', head: true, x: 3, z: -4 });
  assert.equal(g.hits.length, 1);
  assert.equal(g.hits[0][2], 'head');
});

test('_tdmKill, _mpDead and _mpEnd enforce life ordering, deduplication and host/guest verdict perspective', () => {
  const g = new StubNetGame({ mode: 'tdm' });
  // Stale life ignored
  g.bot.life = 3;
  g._tdmKill({ v: 2, s: 1, w: 'ar', head: true, l: 2 });
  assert.equal(g.remoteDeaths.length, 0);

  // Current life kills puppet once and fires onFoeKilled for local shooter
  g._tdmKill({ v: 2, s: 1, w: 'ar', head: true, l: 3 });
  assert.equal(g.remoteDeaths.length, 1);
  assert.equal(g.foeKills.length, 1);
  // Duplicate for same life does not fire onRemoteDeath twice
  g._puppetDied(g.roster.get(2), { s: 1, w: 'ar' });
  assert.equal(g.remoteDeaths.length, 1);

  // Duel host verdicts
  const duelHost = new StubNetGame({ mode: 'duel', round: 2, mp: { role: 'host' } });
  duelHost._mpDead({ t: 'dead', r: 1 }); // wrong round ignored
  assert.equal(duelHost.endedRounds.length, 0);
  duelHost._mpDead({ t: 'dead', r: 2, info: { weapon: 'ar' } });
  assert.equal(duelHost.endedRounds[0].w, 'player');
  assert.equal(duelHost.sent.at(-1).m.w, 'host');

  // Duel guest perspective flips host/guest verdict
  const duelGuest = new StubNetGame({ mode: 'duel', round: 2, mp: { role: 'guest' } });
  duelGuest._mpEnd({ w: 'host', n: 2 });
  assert.equal(duelGuest.endedRounds[0].w, 'bot');
  duelGuest._mpEnd({ w: 'draw', n: 2, timeout: true });
  assert.equal(duelGuest.endedRounds[1].w, 'draw');
  assert.equal(duelGuest.endedRounds[1].info.timeout, true);
});

test('_mpFire handles knife, railgun beams and ballistic rifles; _netSlot reuses non-queued buffers', () => {
  const g = new StubNetGame();
  g._mpFire({ s: 2, w: 'knife', m: [0, 1, 0], e: [] });
  assert.equal(g.swished, true);
  assert.equal(g.bot.recoil, 1);

  g._mpFire({ s: 2, w: 'railgun', m: [0, 1, 0], e: [[0, 1, -20]] });
  assert.equal(g.tracers.length, 2, 'railgun emits dual beam tracers');

  g._mpFire({ s: 2, w: 'ar', m: [0, 1, 0], e: [[0, 1, -20]] });
  assert.equal(g.ballisticsFired.length, 1);
  assert.equal(g.lastGunshot, 'ar');

  // _netSlot allocates a second buffer if first is still in outbox, then reuses once flushed
  const s1 = g._netSlot(0, () => ({ id: 1 }));
  g.net.outbox.push(s1);
  const s2 = g._netSlot(0, () => ({ id: 2 }));
  assert.notEqual(s1, s2);
  g.net.outbox.length = 0;
  assert.equal(g._netSlot(0, () => ({ id: 3 })), s1);
});
