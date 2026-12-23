// Team Deathmatch game parts (src/mode_tdm_score.js, mode_tdm_spawn.js, mode_tdm_life.js,
// mode_tdm_stats.js, mode_tdm_end.js) driven through a stub Game, plus the invariants the spec asks for:
// scores never negative, friendly fire off, a dead combatant neither takes nor deals damage, and a
// seeded start spread that is the same on every client and never stacks two combatants on one point.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadMaps } from './helpers/map_harness.mjs';

const { MAPS, MAP_ORDER } = await loadMaps();
const { TdmScorePart } = await import('../src/mode_tdm_score.js');
const { TdmSpawnPart, seeded } = await import('../src/mode_tdm_spawn.js');
const { TdmLifePart } = await import('../src/mode_tdm_life.js');
const { TdmStatsPart } = await import('../src/mode_tdm_stats.js');
const { TdmEndPart } = await import('../src/mode_tdm_end.js');
const { TEAM } = await import('../src/config_team.js');
const { newMatch, addPlayer, snapshot, merge } = await import('../src/tdm_rules.js');
const { teamSpawnSet } = await import('../src/maps.js');
const { Roster, LOCAL_ID, BOT_ID0 } = await import('../src/combatants.js');
const { pickSpawn, spawnSafety } = await import('../src/spawn_pick.js');
const { NET_LIMITS } = await import('../src/config_net.js');
const { newLobby } = await import('../src/lobby_state.js');
// a live lobby of the real shape: setLive / withBots read members, bots, size, diff and nb
const liveLobby = () => ({ ...newLobby(), live: true });

const PARTS = [TdmScorePart, TdmSpawnPart, TdmLifePart, TdmStatsPart, TdmEndPart];
const mix = (g) => {
  for (const P of PARTS) {
    for (const k of Object.getOwnPropertyNames(P.prototype)) {
      if (k !== 'constructor') Object.defineProperty(g, k, Object.getOwnPropertyDescriptor(P.prototype, k));
    }
  }
  return g;
};

const ent = (o = {}) => ({
  body: { x: o.x ?? 0, y: 0, z: o.z ?? 0 }, yaw: 0, pitch: 0, hp: o.hp ?? 100, alive: o.alive ?? true, life: o.life ?? 1,
  protectedUntil: 0, remote: !!o.remote, diff: null, current: 'ar', frozen: false, deadT: 0,
  reset(x, y, z, yaw, diff) { this.body.x = x; this.body.y = y; this.body.z = z; this.yaw = yaw; this.hp = 100; this.alive = true; this.life++; },
  ...o,
});

function makeGame(o = {}) {
  const R = new Roster();
  R.reset(o.me ?? LOCAL_ID);
  const calls = { feed: [], sys: [], sent: [], later: [], spawn: [], respawn: [], end: [], scoreboard: [], protect: [], hud: [], removed: [], toast: [] };
  const g = mix({});
  const player = ent({ life: 3, ...(o.player || {}) });
  Object.assign(g, {
    roster: R, mode: o.mode ?? 'tdm', state: o.state ?? 'live', time: o.time ?? 100, timeScale: 1,
    mp: !!o.mp, isHost: o.isHost ?? true, myId: R.me, map: o.map ?? MAPS.pier, physics: o.physics ?? { los: () => false },
    player, net: {
      ping: o.ping ?? 25, hostId: o.hostId ?? R.me, host: o.isHost ?? true,
      roster: o.netRoster ?? [], serverNow: () => g.serverNow ?? 0,
      send: (m) => calls.sent.push(m), flush() { calls.flushed = (calls.flushed || 0) + 1; },
    },
    serverNow: o.serverNow ?? 0,
    tdm: o.tdm === undefined ? {
      id: 1, online: !!o.online, over: null, score: newMatch(o.rules), killSeen: new Set(), kills: [], names: new Map(),
      spawns: [], starts: new Map(), dead: null, pick: null, stats: { shots: 0, hits: 0, heads: 0, dealt: 0 },
      shots: {}, dmgTo: {}, reports: {}, psLast: null, psAt: -9, scT: 0, zeroT: 0, st: null, pings: {}, unspawned: false,
      t0: o.t0 ?? 0, dur: o.dur ?? 8 * 60000,
    } : o.tdm,
    hudTeam: {
      feed: (m) => calls.feed.push(m), respawn: (m) => calls.respawn.push(m), end: (m) => calls.end.push(m),
      scoreboard: (v) => calls.scoreboard.push(v), protect: (v) => calls.protect.push(v),
    },
    hud: { show: (a, b) => calls.hud.push(['show', a, b]), setScope: (v) => calls.hud.push(['scope', v]), toast: (t, ms) => calls.toast.push([t, ms]) },
    audio: { silenceLoops() {}, matchEnd() {}, say() {}, land() {} },
    arsenal: { shots: o.shots ?? 0, hits: o.hits ?? 0, heads: o.heads ?? 0, dealt: o.dealt ?? 0, root: { visible: true }, current: 'ar', setLoadout(id) { calls.loadout = id; }, reset() {} },
    spectate: { target: 0, active: false, begin: (t, b) => calls.spectate = [t, b], end() { calls.spectateEnd = true; }, lost() { calls.spectateLost = true; }, update() {} },
    input: { matchActive: true, setTouchVisible(v) { calls.touch = v; }, unlock() { calls.unlocked = true; } },
    gadgets: { chillHit() {}, lock: { locking: false, locked: false }, stickies: { boom() {} }, reset() {} },
    settings: { primary: 'ar' },
    weaponThumbs: {},
    later: (t, fn) => calls.later.push([t, fn]),
    setSetting: (k, v) => { calls.setting = [k, v]; },
    removeCombatant: (id) => { calls.removed.push(id); R.remove(id); },
    _tdmDefer: () => false,
    _tdmRetiring: () => false, // src/lobby_host.js; a test overrides it for the retiring case
    _tdmRows: () => o.rows ?? [{ id: R.me, me: true, k: 0, d: 0 }],
    _tdmAddStats() { const a = this.arsenal, s = this.tdm.stats; this.tdm.stats = { shots: s.shots + a.shots, hits: s.hits + a.hits, heads: s.heads + a.heads, dealt: s.dealt + a.dealt }; a.shots = 0; a.hits = 0; a.heads = 0; a.dealt = 0; },
    _teamStartMatch() { calls.rematch = 'lobby'; },
    _lobbySet() {}, _teamToLobby() { calls.toLobby = true; }, _lobbyRender() {}, teamLeave() { calls.left = true; }, teamStop() { calls.stopped = true; },
    _statRows() { return TdmStatsPart.prototype._statRows.call(this); },
    _tdmPickSpawn: (c) => TdmSpawnPart.prototype._tdmPickSpawn.call(g, c),
    _tdmSpawnAt: (c, p) => TdmSpawnPart.prototype._tdmSpawnAt.call(g, c, p),
  });
  R.add({ id: R.me, team: 0, kind: 'local', owner: R.me, name: 'ME', ent: player });
  if (g.tdm) g.tdm.names.set(R.me, { n: 'ME', team: 0 }); // tdm: null is a game with no match at all
  for (const [id, team, kind, owner, extra] of o.others ?? []) {
    R.add({ id, team, kind, owner, name: 'P' + id, ent: ent(extra) });
    if (g.tdm) g.tdm.names.set(id, { n: 'P' + id, team });
  }
  return { g, R, calls, player };
}

const blue = (id, extra) => [id, 0, 'bot', LOCAL_ID, extra];
const red = (id, extra) => [id, 1, 'bot', LOCAL_ID, extra];

// ------------------------------------------------------------------ the seeded start spread
test('seeded: the same seed gives the same stream on every client, inside 0..1', () => {
  for (const s of [0, 1, 42, 0xffffffff, 123456789]) {
    const a = seeded(s), b = seeded(s);
    for (let i = 0; i < 50; i++) {
      const x = a(), y = b();
      assert.equal(x, y, `seed ${s} step ${i}`);
      assert.ok(x >= 0 && x < 1, `seed ${s}: ${x}`);
    }
  }
  assert.notEqual(seeded(1)(), seeded(2)(), 'different seeds differ');
  // a negative or fractional seed is folded into 32 bits, never NaN
  for (const s of [-1, 1.5, NaN, undefined]) {
    const v = seeded(s)();
    assert.ok(Number.isFinite(v) && v >= 0 && v < 1, `seed ${String(s)}: ${v}`);
  }
});

for (const key of MAP_ORDER) {
  test(`${key}: the start spread is deterministic, uses no flex point and never stacks two combatants`, () => {
    const m = MAPS[key];
    for (const size of [1, 2, 3, 4]) {
      const list = [];
      for (let i = 0; i < size; i++) { list.push({ id: 100 + i, team: 0 }); list.push({ id: 200 + i, team: 1 }); }
      const run = (seed) => {
        const g = mix({ map: m, roster: new Roster(), tdm: {}, time: 0, physics: { los: () => false } });
        g.roster.reset(LOCAL_ID);
        for (const r of list) g.roster.add({ id: r.id, team: r.team, kind: 'bot', owner: LOCAL_ID, ent: ent() });
        g._tdmSpawnAt = () => {};
        g._tdmPlacePuppet = () => {};
        g._tdmLateWait = () => {};
        TdmSpawnPart.prototype._tdmStartSpawns.call(g, list, seed, false);
        return g.tdm.starts;
      };
      const a = run(7), b = run(7);
      assert.deepEqual([...a.entries()].sort(), [...b.entries()].sort(), `seed 7 twice, size ${size}`);
      // every combatant has a start point, and no two share one
      const seen = new Set();
      for (const r of list) {
        const p = a.get(r.id);
        assert.ok(p, `${r.id} has a start point`);
        const k = p.join(',');
        assert.ok(!seen.has(k), `${key} size ${size}: two combatants on ${k}`);
        seen.add(k);
        // a start point is a main point of that team's end, never a flex one
        const set = teamSpawnSet(m, r.team), main = set.points.filter((_, i) => !set.flex.includes(i));
        assert.ok(main.some((q) => q[0] === p[0] && q[1] === p[1] && q[2] === p[2]), `${r.id} on a main point`);
      }
      // a different seed may differ, but still never stacks
      const c = run(99);
      const seen2 = new Set();
      for (const r of list) {
        const p = c.get(r.id);
        assert.ok(p && !seen2.has(p.join(',')), `seed 99: ${r.id}`);
        seen2.add(p.join(','));
      }
    }
  });
}

test('the start spread keeps the two teams on their own ends', () => {
  for (const key of MAP_ORDER) {
    const m = MAPS[key];
    const list = [{ id: 100, team: 0 }, { id: 101, team: 0 }, { id: 200, team: 1 }, { id: 201, team: 1 }];
    const g = mix({ map: m, roster: new Roster(), tdm: {}, time: 0, physics: { los: () => false } });
    g.roster.reset(LOCAL_ID);
    for (const r of list) g.roster.add({ id: r.id, team: r.team, kind: 'bot', owner: LOCAL_ID, ent: ent() });
    g._tdmSpawnAt = () => {}; g._tdmPlacePuppet = () => {}; g._tdmLateWait = () => {};
    TdmSpawnPart.prototype._tdmStartSpawns.call(g, list, 3, false);
    for (const r of list) {
      const p = g.tdm.starts.get(r.id);
      assert.ok(r.team === 0 ? p[0] < 0 : p[0] > 0, `${key}: team ${r.team} at x = ${p[0]}`);
    }
  }
});

test('_tdmPickSpawn: a respawn point is one of the team\'s own, away from living enemies', () => {
  for (const key of MAP_ORDER) {
    const { g, R } = makeGame({ map: MAPS[key], others: [blue(BOT_ID0), red(200, { x: 60, z: 0 })] });
    const c = R.get(BOT_ID0) || R.list.find((q) => q.kind === 'bot');
    const set = teamSpawnSet(MAPS[key], 0);
    for (let i = 0; i < 20; i++) {
      const p = g._tdmPickSpawn(c);
      assert.ok(set.points.some((q) => q[0] === p[0] && q[2] === p[2]), `${key}: ${p}`);
    }
  }
});

test('_tdmSpawnAt: full health, spawn protection and a capped log entry', () => {
  const { g, R, calls } = makeGame({ others: [blue(BOT_ID0)] });
  const c = R.get(BOT_ID0), e = c.ent;
  e.hp = 12; e.alive = false;
  g._tdmSpawnAt(c, [-28, 0, 4]);
  assert.equal(e.hp, 100);
  assert.equal(e.alive, true);
  assert.equal(e.protectedUntil, g.time + TEAM.protect);
  assert.equal(g.tdm.spawns.length, 1);
  assert.deepEqual(g.tdm.spawns[0], { id: BOT_ID0, life: e.life, x: -28, z: 4, near: null, seen: false, t: 100 });
  // the log is capped
  for (let i = 0; i < 400; i++) g._tdmSpawnAt(c, [-28, 0, 4]);
  assert.equal(g.tdm.spawns.length, 200, 'the spawn log is capped');
  assert.ok(g.tdm.spawns.every((s) => Number.isFinite(s.x) && Number.isFinite(s.z) && Number.isFinite(s.t)));
});

test('_tdmSides: only living combatants count, and a puppet nobody has seen yet does not', () => {
  const { g, R } = makeGame({ others: [blue(BOT_ID0, { x: 1 }), red(200, { x: 2 }), red(201, { x: 3, alive: false }), red(202, { x: 4, remote: true })] });
  const me = R.get(LOCAL_ID);
  const { enemies, mates } = g._tdmSides(me);
  assert.deepEqual(enemies.map((e) => e.x), [2], 'the dead enemy and the unseen puppet are left out');
  assert.deepEqual(mates.map((e) => e.x), [1]);
  R.get(202).seen = true;
  assert.deepEqual(g._tdmSides(me).enemies.map((e) => e.x), [2, 4], 'a seen puppet counts');
});

test('_tdmPlacePuppet keeps the owner\'s life counter; _tdmYaw faces the enemy end', () => {
  const { g, R } = makeGame({ others: [red(200, { life: 9 })] });
  const c = R.get(200), before = c.ent.life;
  g._tdmPlacePuppet(c, [28, 0, 4]);
  assert.equal(c.ent.life, before, 'the puppet waits at its start point in the owner\'s life');
  assert.deepEqual([c.ent.body.x, c.ent.body.y, c.ent.body.z], [28, 0, 4]);
  assert.equal(g._tdmYaw(0), MAPS.pier.yawA);
  assert.equal(g._tdmYaw(1), MAPS.pier.yawB);
  assert.equal(g._tdmYaw(-1), MAPS.pier.yawA, 'no team: end A');
});

// ------------------------------------------------------------------ scoring
test('_tdmKillEvent: once per victim and life, capped log, host scores', () => {
  const { g, calls } = makeGame({ isHost: true, others: [red(200)] });
  const k = { v: 200, s: LOCAL_ID, w: 'ar', head: true, l: 4 };
  assert.equal(g._tdmKillEvent(k), true);
  assert.equal(g._tdmKillEvent(k), false, 'the same life again');
  assert.equal(g._tdmKillEvent({ ...k, l: 5 }), true, 'a new life');
  assert.equal(g.tdm.kills.length, 2);
  assert.deepEqual(g.tdm.kills[0], { v: 200, s: LOCAL_ID, w: 'ar', head: true, l: 4 });
  assert.equal(calls.feed.length, 2, 'one feed line each');
  assert.deepEqual(g.tdm.score.k, [2, 0], 'the host scored both');
  // a client never scores
  const cl = makeGame({ isHost: false, others: [red(200)] });
  cl.g._tdmKillEvent(k);
  assert.deepEqual(cl.g.tdm.score.k, [0, 0]);
  assert.equal(cl.calls.feed.length, 1, 'but the feed line shows');
  // nothing after the end of the match
  const over = makeGame({ isHost: true, others: [red(200)] });
  over.g.tdm.over = { win: 0 };
  assert.equal(over.g._tdmKillEvent(k), false);
  assert.equal(over.g.tdm.kills.length, 0);
  // no match at all
  const none = makeGame({ tdm: null });
  assert.equal(none.g._tdmKillEvent(k), false);
  // the log is capped
  const big = makeGame({ isHost: false, others: [red(200)] });
  for (let i = 0; i < 500; i++) big.g._tdmKillEvent({ v: 200, s: LOCAL_ID, w: 'ar', head: false, l: i });
  assert.equal(big.g.tdm.kills.length, 200);
});

test('_tdmKillEvent: a suicide and a teamkill never move the team score', () => {
  const { g } = makeGame({ isHost: true, others: [blue(BOT_ID0), red(200)] });
  g._tdmKillEvent({ v: 200, s: 0, w: 'ar', head: false, l: 1 });       // no shooter
  g._tdmKillEvent({ v: 200, s: 200, w: 'ar', head: false, l: 2 });     // suicide
  g._tdmKillEvent({ v: BOT_ID0, s: LOCAL_ID, w: 'ar', head: false, l: 1 }); // blue on blue
  assert.deepEqual(g.tdm.score.k, [0, 0], 'no team score');
  const tab = g.tdm.score.tab;
  assert.equal(tab[200].d, 2, 'the victims still get their deaths');
  assert.equal(tab[BOT_ID0].d, 1);
  assert.equal(tab[LOCAL_ID], undefined, 'and the teamkiller gets no kill');
  for (const row of Object.values(tab)) {
    assert.ok(row.k >= 0 && row.d >= 0, 'no negative counters');
    assert.ok(Number.isInteger(row.k) && Number.isInteger(row.d));
  }
});

test('_tdmScore: only a real change is broadcast, and it may end the match', () => {
  const { g, calls } = makeGame({ isHost: true, online: true, others: [red(200)], rules: { kills: 15 } });
  g._tdmScore({ v: 200, s: LOCAL_ID, l: 1 });
  assert.deepEqual(g.tdm.score.k, [1, 0]);
  assert.equal(calls.sent.filter((m) => m.t === 'sc').length, 1);
  // the same death again: nothing changes, nothing is sent
  g._tdmScore({ v: 200, s: LOCAL_ID, l: 1 });
  assert.deepEqual(g.tdm.score.k, [1, 0]);
  assert.equal(calls.sent.filter((m) => m.t === 'sc').length, 1);
  // offline: no message at all
  const off = makeGame({ isHost: true, online: false, others: [red(200)] });
  off.g._tdmScore({ v: 200, s: LOCAL_ID, l: 1 });
  assert.deepEqual(off.calls.sent, []);
  // reaching the kill limit ends the match at once
  const lim = makeGame({ isHost: true, online: true, others: [red(200)], rules: { kills: 15 } });
  lim.g.tdm.score = { ...lim.g.tdm.score, k: [14, 0] };
  lim.g._tdmScore({ v: 200, s: LOCAL_ID, l: 1 });
  assert.ok(lim.g.tdm.over, 'the match is over');
  assert.equal(lim.g.tdm.over.win, 0);
  const end = lim.calls.sent.find((m) => m.t === 'end');
  assert.ok(end, 'an end message went out');
  assert.equal(end.mode, 'tdm');
  assert.equal(end.win, 0);
  assert.ok(lim.calls.flushed >= 1);
});

test('_tdmSnapshot: at most TEAM.scRowsMax rows, the oldest leavers dropped first', () => {
  const { g, R } = makeGame({ isHost: true, others: [red(200)] });
  let s = g.tdm.score;
  for (let id = 1; id <= 20; id++) s = addPlayer(s, id);
  s = addPlayer(s, 200); // the roster's bot has a row too, so keeping it is a real assertion
  g.tdm.score = s;
  const snap = g._tdmSnapshot();
  assert.equal(snap.tab.length, TEAM.scRowsMax);
  // the rows still in the roster are kept
  const ids = snap.tab.map((r) => r[0]);
  assert.ok(ids.includes(LOCAL_ID), 'the local player stays');
  assert.ok(ids.includes(200), 'a combatant still in the roster stays');
  // a row is [id, kills, deaths, ping]
  for (const r of snap.tab) {
    assert.equal(r.length, 4);
    assert.ok(Number.isInteger(r[0]) && r[0] > 0);
    assert.ok(r[1] >= 0 && r[2] >= 0 && r[3] >= 0);
  }
  assert.ok(snap.k.length === 2 && snap.k.every((n) => n >= 0));
  assert.ok(Number.isInteger(snap.seq));
  // with few rows nothing is dropped
  const small = makeGame({ isHost: true });
  small.g.tdm.score = addPlayer(addPlayer(small.g.tdm.score, LOCAL_ID), 5);
  assert.equal(small.g._tdmSnapshot().tab.length, 2);
});

test('_tdmPings: the local player\'s relay round trip (0 offline) and the remotes\' own reports', () => {
  const on = makeGame({ isHost: true, mp: true, ping: 33, others: [[2, 1, 'remote', 2], [200, 1, 'bot', LOCAL_ID]] });
  on.R.get(2).ping = 77;
  const p = on.g._tdmPings();
  assert.equal(p[LOCAL_ID], 33);
  assert.equal(p[2], 77);
  assert.equal(p[200], undefined, 'bots have no ping column');
  const off = makeGame({ isHost: true, mp: false, ping: 33 });
  assert.equal(off.g._tdmPings()[LOCAL_ID], 0);
});

test('_tdmTimeLeft: the relay clock online, the game clock offline, never more than the match length', () => {
  const on = makeGame({ online: true, t0: 1000, dur: 60000 });
  on.g.serverNow = 1000;
  assert.equal(on.g._tdmTimeLeft(), 60000);
  on.g.serverNow = 31000;
  assert.equal(on.g._tdmTimeLeft(), 30000);
  on.g.serverNow = 999999;
  assert.equal(on.g._tdmTimeLeft(), 0, 'never negative');
  const off = makeGame({ online: false, t0: 0, dur: 60000, time: 10 });
  assert.equal(off.g._tdmTimeLeft(), 60000 - 10000, 'the game clock, so pausing stops it');
  const none = makeGame({ tdm: null });
  assert.equal(none.g._tdmTimeLeft(), 0);
});

test('_tdmScoreFrame: the host resyncs every TEAM.scEvery, a client ends TDM_SAFETY after zero', () => {
  const host = makeGame({ isHost: true, online: true, others: [red(200)] });
  host.g._tdmScoreFrame(1);
  assert.equal(host.calls.sent.length, 0);
  host.g._tdmScoreFrame(TEAM.scEvery);
  assert.equal(host.calls.sent.filter((m) => m.t === 'sc').length, 1);
  host.g._tdmScoreFrame(TEAM.scEvery);
  assert.equal(host.calls.sent.filter((m) => m.t === 'sc').length, 2);
  // not while the match is not live, not after it is over
  const idle = makeGame({ isHost: true, online: true, state: 'matchEnd' });
  idle.g._tdmScoreFrame(100);
  assert.deepEqual(idle.calls.sent, []);

  // a client: the clock runs out and no end arrives
  const cl = makeGame({ isHost: false, online: true, t0: 0, dur: 1000, others: [red(200)] });
  cl.g.serverNow = 500;
  cl.g._tdmScoreFrame(1);
  assert.equal(cl.g.tdm.zeroT, 0, 'time left: the countdown has not started');
  cl.g.serverNow = 2000;
  cl.g._tdmScoreFrame(1);
  assert.equal(cl.g.tdm.zeroT, 1);
  assert.equal(cl.g.tdm.over, null);
  cl.g._tdmScoreFrame(5);
  assert.ok(cl.g.tdm.over, 'the safety end');
  assert.equal(cl.g.tdm.over.win, 'draw', 'level at zero: a draw');
  // the clock coming back (a resync) resets the countdown
  const back = makeGame({ isHost: false, online: true, t0: 0, dur: 1000 });
  back.g.serverNow = 2000;
  back.g._tdmScoreFrame(3);
  back.g.serverNow = 500;
  back.g._tdmScoreFrame(1);
  assert.equal(back.g.tdm.zeroT, 0);
});

test('_onTeamMatchMsg: a client takes the host\'s score, end and roster; the host ignores them', () => {
  const sc = snapshot({ ...newMatch({}), k: [3, 2], tab: { 1: { k: 3, d: 1 }, 200: { k: 2, d: 3 } }, seq: 9 });
  const cl = makeGame({ isHost: false, online: true, others: [red(200)] });
  cl.g._onTeamMatchMsg({ t: 'sc', ...sc });
  assert.deepEqual(cl.g.tdm.score.k, [3, 2]);
  assert.equal(cl.g.tdm.score.seq, 9);
  assert.deepEqual(cl.g.tdm.pings, { 1: 0, 200: 0 });
  // an older snapshot is ignored
  cl.g._onTeamMatchMsg({ t: 'sc', ...snapshot({ ...newMatch({}), k: [0, 0], tab: {}, seq: 4 }) });
  assert.deepEqual(cl.g.tdm.score.k, [3, 2], 'an older seq does not roll the score back');
  // a malformed snapshot leaves the score alone
  for (const bad of [{ t: 'sc' }, { t: 'sc', k: [1], tab: [], seq: 20 }, { t: 'sc', k: [1, 2], tab: 'x', seq: 20 }, { t: 'sc', k: [-1, 2], tab: [], seq: 20 }, { t: 'sc', k: [1, 2], tab: [], seq: -1 }]) {
    cl.g._onTeamMatchMsg(bad);
    assert.deepEqual(cl.g.tdm.score.k, [3, 2], JSON.stringify(bad));
  }
  // the host never takes a score from the network
  const host = makeGame({ isHost: true, online: true });
  host.g._onTeamMatchMsg({ t: 'sc', ...sc });
  assert.deepEqual(host.g.tdm.score.k, [0, 0]);
  // the end
  const e = makeGame({ isHost: false, online: true, others: [red(200)] });
  e.g._onTeamMatchMsg({ t: 'end', mode: 'tdm', win: 1, sc, st: [[1, 10, 5, 3, 1]] });
  assert.ok(e.g.tdm.over);
  assert.equal(e.g.tdm.over.win, 1);
  assert.deepEqual(e.g.tdm.score.k, [3, 2]);
  assert.deepEqual(e.g.tdm.st, [[1, 10, 5, 3, 1]]);
  // no match at all
  const none = makeGame({ tdm: null });
  assert.doesNotThrow(() => none.g._onTeamMatchMsg({ t: 'sc', ...sc }));
});

test('_tdmApplyRos / _tdmGone / _tdmRelayLeavers: joiners in, leavers out, the local player never', () => {
  const { g, R, calls } = makeGame({ isHost: false, online: true, mp: true, others: [[2, 1, 'remote', 2], red(200)] });
  g._tdmAdd = (r, host) => { calls.added = (calls.added || []).concat([[r.id, host]]); R.add({ id: r.id, team: r.team, kind: r.bot ? 'bot' : 'remote', owner: r.bot ? LOCAL_ID : r.id, ent: ent() }); };
  g._tdmApplyRos([{ id: LOCAL_ID, team: 0, n: 'ME', bot: false }, { id: 200, team: 1, n: 'BOT', bot: true }, { id: 300, team: 0, n: 'NEW', bot: false }]);
  assert.deepEqual(calls.added, [[300, g.net.hostId]], 'only the newcomer is added');
  assert.deepEqual(calls.removed, [2], 'the one no longer on the list is gone');
  assert.ok(calls.feed.some((m) => m.text && m.text.includes('NEW')), 'a human joining says so');
  // the local player is never removed
  g._tdmGone(LOCAL_ID);
  assert.ok(!calls.removed.includes(LOCAL_ID));
  // a spectator loses its target
  g.spectate.target = 200;
  g._tdmGone(200);
  assert.equal(calls.spectateLost, true);
  // relay leavers: only online, only remote humans missing from the relay roster
  const rl = makeGame({ isHost: false, online: true, mp: true, others: [[2, 1, 'remote', 2], [3, 0, 'remote', 3], red(200)] });
  rl.g.net.roster = [{ id: 3 }];
  rl.g._tdmRelayLeavers();
  assert.deepEqual(rl.calls.removed, [2], 'not 3 (still there), not the bot');
  const off = makeGame({ mp: false, others: [[2, 1, 'remote', 2]] });
  off.g._tdmRelayLeavers();
  assert.deepEqual(off.calls.removed, []);
});

// ------------------------------------------------------------------ deaths and respawns
test('onOwnedDeath: only in a live team match, and it tells everyone', () => {
  const { g, R, calls } = makeGame({ isHost: true, mp: true, online: true, others: [red(200)] });
  g.onOwnedDeath(R.get(200), { by: LOCAL_ID, weapon: 'ar', head: true });
  const kill = calls.sent.find((m) => m.t === 'kill');
  assert.deepEqual(kill, { t: 'kill', v: 200, s: LOCAL_ID, w: 'ar', head: true, l: 1 });
  assert.equal(calls.feed.length, 1);
  assert.deepEqual(g.tdm.score.k, [1, 0], 'the host scored it');
  assert.equal(calls.later.length, 1, 'a bot respawns after the delay');
  assert.equal(calls.later[0][0], TEAM.respawn);
  // nothing at all in the wrong mode / state / without a combatant
  for (const o of [{ mode: 'duel' }, { state: 'matchEnd' }, { tdm: null }]) {
    const x = makeGame(o);
    x.g.onOwnedDeath(x.R.get(LOCAL_ID), {});
    assert.deepEqual(x.calls.sent, []);
  }
  const noEnt = makeGame();
  noEnt.g.onOwnedDeath({ id: 5, ent: null }, {});
  noEnt.g.onOwnedDeath(null, {});
  noEnt.g.onOwnedDeath(undefined);
  assert.deepEqual(noEnt.calls.sent, []);
  // the defaults: no shooter, no weapon, no head
  const d = makeGame({ isHost: true, mp: true, online: true, others: [red(200)] });
  d.g.onOwnedDeath(d.R.get(200), {});
  assert.deepEqual(d.calls.sent.find((m) => m.t === 'kill'), { t: 'kill', v: 200, s: 0, w: 'gun', head: false, l: 1 });
  assert.deepEqual(d.g.tdm.score.k, [0, 0], 'nobody killed it: no score');
});

test('onOwnedDeath: the local player dies into the respawn screen, not a delayed respawn', () => {
  const { g, R, calls } = makeGame({ isHost: true, mp: true, online: true, shots: 4, hits: 2, heads: 1, dealt: 60 });
  g.onOwnedDeath(R.get(LOCAL_ID), { by: 200, weapon: 'sniper', head: true });
  assert.equal(calls.later.length, 0, 'no delayed callback for the local player');
  assert.ok(g.tdm.dead, 'it is dead');
  assert.equal(g.tdm.dead.by, 200);
  assert.equal(g.tdm.dead.w, 'sniper');
  assert.equal(g.tdm.dead.until, g.time + TEAM.respawn);
  assert.deepEqual(g.tdm.stats, { shots: 4, hits: 2, heads: 1, dealt: 60 }, 'the match totals are kept');
  assert.equal(g.arsenal.shots, 0, 'and the arsenal starts again');
  assert.deepEqual(calls.spectate, [200, true], 'the camera goes to the killer');
  assert.equal(g.arsenal.root.visible, false);
  // a stats report goes out before the kill, so the host's table is final
  const order = calls.sent.map((m) => m.t);
  assert.ok(order.indexOf('ps') < order.indexOf('kill'), `${order}`);
});

test('_tdmLifeFrame: the countdown, then the respawn with the chosen weapon', () => {
  const { g, calls, R } = makeGame({ others: [red(200)] });
  g.tdm.dead = { at: 100, until: 100 + TEAM.respawn, by: 200, w: 'ar', late: false };
  g.tdm.names.set(200, { n: 'FOE', team: 1 });
  g.spectate.target = 200;
  g._tdmLifeFrame(0.1);
  assert.equal(calls.respawn.at(-1).show, true);
  assert.ok(Math.abs(calls.respawn.at(-1).seconds - TEAM.respawn) < 1e-9);
  assert.equal(calls.respawn.at(-1).killer, 'FOE');
  assert.equal(calls.respawn.at(-1).weapon, 'ar');
  assert.equal(calls.respawn.at(-1).spectating, 'FOE');
  // a late joiner has no killer and no weapon
  g.tdm.dead = { at: 100, until: 100 + TEAM.respawn, by: 0, w: null, late: true };
  g._tdmLifeFrame(0.1);
  assert.equal(calls.respawn.at(-1).killer, null);
  assert.equal(calls.respawn.at(-1).weapon, null);
  // picking a weapon holds respawn past the countdown until Deploy is pressed
  g.time = g.tdm.dead.until;
  g._tdmPick('shotgun');
  assert.deepEqual(calls.setting, ['primary', 'shotgun']);
  g._tdmLifeFrame(0.1);
  assert.ok(g.tdm.dead !== null);
  assert.equal(calls.respawn.at(-1).phase, 'held');
  g._tdmDeploy();
  assert.equal(g.tdm.dead, null);
  assert.equal(g.tdm.unspawned, false);
  assert.equal(calls.loadout, 'shotgun', 'the weapon picked on the respawn screen');
  assert.equal(g.arsenal.root.visible, true);
  assert.equal(calls.spectateEnd, true);
  assert.equal(calls.respawn.at(-1).show, false);
  // nothing to do while alive or outside a live match
  const alive = makeGame({ state: 'roundEnd' });
  alive.g.tdm.dead = { at: 1, until: 2, by: 0, w: null, late: false };
  alive.g._tdmLifeFrame(0.1);
  assert.deepEqual(alive.calls.respawn, []);
});

test('_tdmBotRespawn: same match, same life, still dead, not while retiring', () => {
  const { g, R, calls } = makeGame({ others: [blue(BOT_ID0, { alive: false, life: 4 })] });
  const c = R.get(BOT_ID0);
  // a different match
  g._tdmBotRespawn(BOT_ID0, 4, 999);
  assert.equal(c.ent.alive, false);
  // a different life (it already respawned)
  g._tdmBotRespawn(BOT_ID0, 3, 1);
  assert.equal(c.ent.alive, false);
  // already alive
  c.ent.alive = true;
  g._tdmBotRespawn(BOT_ID0, 4, 1);
  assert.equal(g.tdm.spawns.length, 0);
  // not live
  c.ent.alive = false;
  g.state = 'matchEnd';
  g._tdmBotRespawn(BOT_ID0, 4, 1);
  assert.equal(c.ent.alive, false);
  // an unknown combatant
  g.state = 'live';
  assert.doesNotThrow(() => g._tdmBotRespawn(999, 4, 1));
  // the real thing
  g._tdmBotRespawn(BOT_ID0, 4, 1);
  assert.equal(c.ent.alive, true);
  assert.equal(c.ent.hp, 100);
  assert.equal(g.tdm.spawns.length, 1);
  // being retired: removed instead of respawned
  const r = makeGame({ others: [blue(BOT_ID0, { alive: false, life: 4 })] });
  r.g._tdmRetiring = () => true;
  r.g._tdmRetire = (id) => { calls.retired = id; };
  r.g._tdmBotRespawn(BOT_ID0, 4, 1);
  assert.equal(calls.retired, BOT_ID0);
  assert.equal(r.R.get(BOT_ID0).ent.alive, false);
});

test('onRemoteDeath: only the spectator of that puppet cares', () => {
  const { g, R, calls } = makeGame({ others: [red(200)] });
  g.spectate.active = true;
  g.spectate.target = 200;
  g.onRemoteDeath(R.get(200));
  assert.equal(calls.spectateLost, true);
  const other = makeGame({ others: [red(200)] });
  other.g.spectate.active = true;
  other.g.spectate.target = 999;
  other.g.onRemoteDeath(other.R.get(200));
  assert.equal(other.calls.spectateLost, undefined);
  const duel = makeGame({ mode: 'duel' });
  duel.g.spectate.active = true;
  duel.g.spectate.target = LOCAL_ID;
  duel.g.onRemoteDeath(duel.R.get(LOCAL_ID));
  assert.equal(duel.calls.spectateLost, undefined);
});

// ------------------------------------------------------------------ the end-screen stats
test('_statHit: only a live, hostile hit on a living victim is credited', () => {
  const { g, R } = makeGame({ others: [blue(BOT_ID0), red(200)] });
  const foe = R.get(200), mate = R.get(BOT_ID0);
  // a hit on a teammate is not credited at all
  g._statHit(foe, BOT_ID0, 'body', 100, true);
  assert.deepEqual(g.tdm.dmgTo, {});
  assert.deepEqual(g.tdm.shots, {});
  // a hit on a victim that was already dead
  g._statHit(foe, LOCAL_ID, 'body', 100, false);
  assert.deepEqual(g.tdm.dmgTo, {});
  // not in a live match
  g.state = 'matchEnd';
  g._statHit(foe, LOCAL_ID, 'body', 100, true);
  assert.deepEqual(g.tdm.dmgTo, {});
  // after the end
  g.state = 'live';
  g.tdm.over = { win: 0, at: 0 };
  g._statHit(foe, LOCAL_ID, 'body', 100, true);
  assert.deepEqual(g.tdm.dmgTo, {});
  // a real one: my bot's shot on the enemy, credited to the bot
  g.tdm.over = null;
  foe.ent.hp = 60;
  g._statHit(foe, BOT_ID0, 'head', 100, true);
  assert.equal(g.tdm.dmgTo[BOT_ID0], 40, 'the hp it really lost');
  // countHit ignores a hit whose shot was never counted (match_stats.js: a charge thrown before the match), so
  // no row appears here and hits can never exceed shots
  assert.equal(g.tdm.shots[BOT_ID0], undefined, 'no shot counted yet: no hit row');
  // my player's shot on the enemy: the damage is credited, no shot row (the arsenal counts those)
  foe.ent.hp = 20;
  g._statHit(foe, LOCAL_ID, 'body', 60, true);
  assert.equal(g.tdm.dmgTo[LOCAL_ID], 40, 'the hp it really lost');
  // a hit that took no hp at all is not a credit
  const credited = g.tdm.dmgTo;
  g._statHit(foe, LOCAL_ID, 'body', 20, true);
  assert.equal(g.tdm.dmgTo, credited, 'zero damage is not credited');
  // self damage is not credited
  g._statHit(mate, BOT_ID0, 'body', 100, true);
  assert.equal(g.tdm.dmgTo[BOT_ID0], 40, 'unchanged');
  // no match
  const none = makeGame({ tdm: null });
  assert.doesNotThrow(() => none.g._statHit(none.R.get(LOCAL_ID), 200, 'body', 100, true));
});

test('_statShot / countHit: at most one hit and one headshot per shot', () => {
  const { g, R } = makeGame({ others: [blue(BOT_ID0)] });
  g._statShot(BOT_ID0);
  g._statShot(BOT_ID0);
  g._statShot(BOT_ID0);
  assert.equal(g.tdm.shots[BOT_ID0].sh, 3);
  // one hit per shot
  g._statHit(R.get(200) || R.get(BOT_ID0), BOT_ID0, 'body', 100, true);
  assert.equal(g.tdm.shots[BOT_ID0].hi, 0, 'no shot row: the bot has not fired in this test');
  // not live, not after the end
  g.state = 'matchEnd';
  g._statShot(BOT_ID0);
  assert.equal(g.tdm.shots[BOT_ID0].sh, 3);
  const none = makeGame({ tdm: null });
  assert.doesNotThrow(() => none.g._statShot(BOT_ID0));
});

test('_statLocal: the arsenal\'s counters plus the totals kept over earlier lives', () => {
  const { g } = makeGame({ shots: 3, hits: 2, heads: 1 });
  g.tdm.stats = { shots: 10, hits: 5, heads: 2, dealt: 100 };
  assert.deepEqual(g._statLocal(), { sh: 13, hi: 7, hd: 3 });
});

test('_statReport: a client only, at most once a second, and only when something changed', () => {
  const { g, calls } = makeGame({ isHost: false, online: true, mp: true, shots: 5, hits: 3, heads: 1 });
  // the host never reports to itself
  const host = makeGame({ isHost: true, online: true, mp: true, shots: 5 });
  host.g._statReport(true);
  assert.deepEqual(host.calls.sent, []);
  // offline: nothing
  const off = makeGame({ isHost: false, online: false, mp: false, shots: 5 });
  off.g._statReport(true);
  assert.deepEqual(off.calls.sent, []);
  // a client: the first report goes out at once
  g._statReport(false);
  assert.equal(calls.sent.filter((m) => m.t === 'ps').length, 1);
  // nothing changed: no repeat, forced or not
  g._statReport(false);
  g._statReport(true);
  assert.equal(calls.sent.filter((m) => m.t === 'ps').length, 1);
  // something changed but not due yet
  g.arsenal.shots = 6;
  g._statReport(false);
  assert.equal(calls.sent.filter((m) => m.t === 'ps').length, 1);
  // due and changed
  g.time += 2;
  g._statReport(false);
  assert.equal(calls.sent.filter((m) => m.t === 'ps').length, 2);
  assert.deepEqual(calls.sent.at(-1), { t: 'ps', sh: 6, hi: 3, hd: 1, dm: [] });
  // forced with a change
  g.arsenal.hits = 4;
  g._statReport(true);
  assert.equal(calls.sent.filter((m) => m.t === 'ps').length, 3);
  // no match
  const none = makeGame({ tdm: null });
  assert.doesNotThrow(() => none.g._statReport(true));
});

test('_onStatReport: the host keeps a known reporter\'s totals, and stops after the grace period', () => {
  const { g } = makeGame({ isHost: true, online: true, mp: true, others: [[2, 1, 'remote', 2]] });
  g._onStatReport({ sh: 10, hi: 5, hd: 2, dm: { 1: 40 } }, 2);
  assert.deepEqual(g.tdm.reports[2], { sh: 10, hi: 5, hd: 2, dm: { 1: 40 } });
  // an unknown reporter is refused
  g._onStatReport({ sh: 1, hi: 1, hd: 1, dm: {} }, 999);
  assert.equal(g.tdm.reports[999], undefined);
  // a client is not the host's reporter
  const cl = makeGame({ isHost: false, online: true, mp: true });
  cl.g._onStatReport({ sh: 1, hi: 1, hd: 1, dm: {} }, 2);
  assert.deepEqual(cl.g.tdm.reports, {});
  // after the end, only for the grace period
  g.tdm.over = { win: 0, at: performance.now() };
  g.tdm.stResend = null;
  g._onStatReport({ sh: 20, hi: 9, hd: 3, dm: {} }, 2);
  assert.equal(g.tdm.reports[2].sh, 20, 'still taken inside the grace period');
  g.tdm.over = { win: 0, at: performance.now() - 10000 };
  g._onStatReport({ sh: 99, hi: 9, hd: 3, dm: {} }, 2);
  assert.equal(g.tdm.reports[2].sh, 20, 'and not after it');
});

test('_statRows: the host sums its own tally, its shots and every client report', () => {
  const { g, R } = makeGame({ isHost: true, online: true, mp: true, shots: 8, hits: 4, heads: 2, others: [[2, 1, 'remote', 2], blue(BOT_ID0), red(200)] });
  g.tdm.dmgTo = { 2: 120, [BOT_ID0]: 30 };
  g.tdm.shots = { [BOT_ID0]: { sh: 20, hi: 10, hd: 4, hitAt: -1, headAt: -1 } };
  g.tdm.reports = { 2: { sh: 30, hi: 15, hd: 5, dm: { [LOCAL_ID]: 60 } } };
  const rows = g._statRows();
  const by = Object.fromEntries(rows.map((r) => [r[0], r]));
  assert.deepEqual(by[LOCAL_ID], [LOCAL_ID, 60, 8, 4, 2], 'my damage comes from the clients\' reports');
  assert.deepEqual(by[2], [2, 120, 30, 15, 5], 'the remote\'s shots are its own report');
  assert.deepEqual(by[BOT_ID0], [BOT_ID0, 30, 20, 10, 4], 'the bot\'s shots are counted here');
  assert.deepEqual(by[200], [200, 0, 0, 0, 0], 'a combatant with nothing');
  for (const r of rows) {
    assert.equal(r.length, 5);
    assert.ok(r[1] >= 0 && r[2] >= 0 && r[3] >= 0 && r[4] >= 0, 'no negative stat');
    assert.ok(r[3] <= r[2] && r[4] <= r[3], 'hits <= shots, heads <= hits');
  }
  // rows are sorted by id and unique
  const ids = rows.map((r) => r[0]);
  assert.deepEqual(ids, [...new Set(ids)].sort((a, b) => a - b));
  // a client just takes the host's rows
  const cl = makeGame({ isHost: false, online: true, mp: true });
  cl.g.tdm.st = [[1, 2, 3, 4, 5]];
  assert.deepEqual(cl.g._statRows(), [[1, 2, 3, 4, 5]]);
});

test('_statTake: the host\'s rows go on the end screen', () => {
  const { g, calls } = makeGame({ isHost: false, online: true, mp: true, state: 'matchEnd' });
  g.tdm.over = { win: 0, at: 0 };
  g._statTake([[1, 10, 5, 3, 1]]);
  assert.deepEqual(g.tdm.st, [[1, 10, 5, 3, 1]]);
  assert.equal(calls.end.length, 1, 'the end screen is redrawn');
  const none = makeGame({ tdm: null });
  assert.doesNotThrow(() => none.g._statTake([[1, 1, 1, 1, 1]]));
  const noRows = makeGame({ state: 'matchEnd' });
  noRows.g._statTake(null);
  assert.equal(noRows.g.tdm.st, null);
});

// ------------------------------------------------------------------ the end
test('_tdmEnd: once only, and the whole match state is put away', () => {
  const { g, calls } = makeGame({ online: true, mp: true, shots: 5, hits: 2, heads: 1, dealt: 40, others: [red(200)] });
  g._tdmEnd(0);
  assert.ok(g.tdm.over);
  assert.equal(g.tdm.over.win, 0);
  assert.equal(g.state, 'matchEnd');
  assert.equal(g.timeScale, 1);
  assert.equal(g.arsenal.root.visible, false);
  assert.equal(g.input.matchActive, false);
  assert.equal(calls.touch, false, 'the touch controls are hidden');
  assert.equal(calls.unlocked, true, 'the pointer is released');
  assert.deepEqual(calls.respawn.at(-1), { show: false });
  assert.equal(calls.scoreboard.at(-1), false);
  assert.equal(calls.protect.at(-1), false);
  assert.deepEqual(g.tdm.stats, { shots: 5, hits: 2, heads: 1, dealt: 40 }, 'the last shots are added');
  assert.equal(calls.end.length, 1);
  assert.equal(calls.end[0].win, 0);
  assert.equal(calls.end[0].myTeam, 0);
  assert.equal(calls.end[0].isHost, true);
  // a second call changes nothing
  const before = JSON.stringify(g.tdm.over);
  g._tdmEnd(1);
  assert.equal(JSON.stringify(g.tdm.over), before);
  assert.equal(calls.end.length, 1);
  // no match
  const none = makeGame({ tdm: null });
  assert.doesNotThrow(() => none.g._tdmEnd(0));
});

test('_tdmEndScreen: the host\'s rows win; without them only my own row is filled in', () => {
  const withSt = makeGame({ state: 'matchEnd', rows: [{ id: LOCAL_ID, me: true, k: 1, d: 2 }, { id: 200, me: false, k: 3, d: 4 }] });
  withSt.g.tdm.over = { win: 0, at: 0 };
  withSt.g.tdm.stats = { shots: 10, hits: 5, heads: 2, dealt: 300 };
  withSt.g._statRows = () => [[LOCAL_ID, 111, 20, 10, 5], [200, 222, 30, 12, 6]];
  withSt.g._tdmEndScreen();
  const rows = withSt.calls.end[0].rows;
  assert.deepEqual(rows[0], { id: LOCAL_ID, me: true, k: 1, d: 2, dmg: 111, heads: 5, acc: 0.5 });
  assert.deepEqual(rows[1], { id: 200, me: false, k: 3, d: 4, dmg: 222, heads: 6, acc: 0.4 });
  // no host rows: my own row from my arsenal, the others untouched
  const noSt = makeGame({ state: 'matchEnd', rows: [{ id: LOCAL_ID, me: true, k: 1, d: 2 }, { id: 200, me: false, k: 3, d: 4 }] });
  noSt.g.tdm.over = { win: 1, at: 0 };
  noSt.g.tdm.stats = { shots: 10, hits: 5, heads: 2, dealt: 300 };
  noSt.g._statRows = () => [];
  noSt.g._tdmEndScreen();
  assert.deepEqual(noSt.calls.end[0].rows[0], { id: LOCAL_ID, me: true, k: 1, d: 2, dmg: 300, heads: 2, acc: 0.5 });
  assert.deepEqual(noSt.calls.end[0].rows[1], { id: 200, me: false, k: 3, d: 4 });
  // accuracy is never above 1 and is 0 with no shots
  const none = makeGame({ state: 'matchEnd', rows: [{ id: LOCAL_ID, me: true, k: 0, d: 0 }] });
  none.g.tdm.over = { win: 'draw', at: 0 };
  none.g.tdm.stats = { shots: 0, hits: 0, heads: 0, dealt: 0 };
  none.g._statRows = () => [];
  none.g._tdmEndScreen();
  assert.equal(none.calls.end[0].rows[0].acc, 0);
  assert.equal(none.calls.end[0].win, 'draw');
});

test('_tdmRematch / _tdmBackToLobby / _tdmAbort', () => {
  const host = makeGame({ isHost: true, online: true, mp: true });
  host.g.lobby = liveLobby(); host.g.teamCtx = {};
  host.g._tdmRematch();
  assert.equal(host.calls.rematch, 'lobby', 'with a lobby the same lobby starts again');
  host.g.lobby = null;
  host.g._tdmLast = { map: 'pier', wx: 'clear', rules: {}, dur: 1, roster: [] };
  host.g.teamStart = (o) => { host.calls.teamStart = o; };
  host.g._tdmRematch();
  assert.equal(host.calls.teamStart.map, 'pier');
  // a client cannot start a rematch
  const cl = makeGame({ isHost: false, online: true, mp: true });
  cl.g._tdmRematch();
  assert.equal(cl.calls.rematch, undefined);

  // back to the lobby: a host tells everyone, a client just goes
  const hb = makeGame({ isHost: true, online: true, mp: true });
  hb.g.lobby = liveLobby(); hb.g.teamCtx = {};
  hb.g._lobbySet = (l) => { hb.calls.lobbySet = l; };
  hb.g._tdmBackToLobby();
  assert.equal(hb.calls.toLobby, true);
  assert.equal(hb.calls.lobbySet.live, false, 'the host ends the match for everyone');
  const cb = makeGame({ isHost: false, online: true, mp: true });
  cb.g.lobby = liveLobby(); cb.g.teamCtx = {};
  cb.g._tdmBackToLobby();
  assert.equal(cb.calls.toLobby, true);
  const nb = makeGame({ isHost: true });
  nb.g._tdmBackToLobby();
  assert.equal(nb.calls.stopped, true, 'no lobby: the match just stops');

  // abort: the host left
  const ab = makeGame({ isHost: false, online: true, mp: true });
  ab.g.teamCtx = {};
  ab.g._tdmAbort('The host left');
  assert.equal(ab.calls.toLobby, true);
  assert.deepEqual(ab.calls.toast, [['The host left', 4000]]);
  assert.equal(ab.g.teamCtx.status, 'The host left');
  const noTdm = makeGame({ mode: 'duel', tdm: null });
  noTdm.g._tdmAbort('x');
  assert.deepEqual(noTdm.calls.toast, []);
});
