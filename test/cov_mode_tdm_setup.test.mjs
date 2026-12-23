// Match set-up on TdmPart (src/mode_tdm.js): the class methods rosterOf's file cannot reach.
// Collider builds are not needed; the asset hook only lets the map module load.
import test from 'node:test';
import assert from 'node:assert/strict';
import './helpers/map_harness.mjs';

const { TdmPart } = await import('../src/mode_tdm.js');
const { TEAM } = await import('../src/config_team.js');
const { Roster, LOCAL_ID } = await import('../src/combatants.js');

const el = () => ({ classList: { add() {}, remove() {} }, appendChild() {} });
globalThis.document.getElementById = () => el();

function game(over = {}) {
  const roster = new Roster();
  const calls = [];
  const g = Object.create(TdmPart.prototype);
  Object.assign(g, {
    net: {
      open: false, room: null, host: true, me: LOCAL_ID, hostId: LOCAL_ID, role: 'host',
      send() { calls.push('send'); }, flush() {}, serverNow: () => 4000,
    },
    settings: { map: 'pier', primary: 'ar', weather: 'clear' },
    // the arena currently built is not the one the settings name, so a start has to load the settings' map
    player: { life: 1 }, roster, mpId: 3, isHost: true, time: 2, mapKey: 'town',
    touchMode: false, noLock: true,
    audio: { init() {}, say() {} },
    weather: { begin(w) { g.weatherAt = w; } },
    ballistics: { reset() {} }, trails: { reset() {} }, fx: { reset() {} },
    destruct: { reset(id) { g.destructId = id; } },
    spectate: { end() {} },
    hudTeam: { reset() {}, show() {}, end() {}, setMe() {} },
    input: { resetToggles() {}, lock() {}, setTouchVisible() {}, matchActive: true },
    seek: { reset() {} },
    arsenal: { setLoadout() {}, reset() {}, root: { visible: false } },
    hud: { show() {}, setFoe() {}, hideBanner() {}, banner() {}, settingsEl: el() },
    hudLobby: { hide() {} },
    teamCtx: { screen: true },
    timers: [1],
    paused: true,
    timeScale: 0,
    loadMap(key) { calls.push('load:' + key); g.mapKey = key; },
    _releaseAll() { calls.push('release'); },
    _updateRates() { calls.push('rates'); },
    _clearGrenades() {}, _clearProjectiles() {},
    toMenu() { g.menu = true; },
    addCombatant(c) {
      if (c.id === 40) return null;
      const remote = c.kind === 'remote';
      const ent = { remote, life: 1, hasView: false, model: { root: { visible: true } } };
      return roster.add({ ...c, ent });
    },
    _tdmStartSpawns(list, seed, late) { g.started = { n: list.length, seed, late }; },
    _tdmSendSc() { g.sentSc = (g.sentSc || 0) + 1; },
    _onTeamMatchMsg(d) { g.replayed = [...(g.replayed || []), d.t]; },
    _tdmLifeFrame() { calls.push('life'); },
    _tdmScoreFrame() { calls.push('score'); },
    _tdmHudFrame() { calls.push('hud'); },
    _roundClock() { calls.push('round'); },
  }, over);
  g.calls = calls;
  return g;
}

const me = (id = LOCAL_ID, team = 0) => ({ id, team, n: 'ME' });

test('teamStart refuses a roster with no living local human, including hostile shapes', () => {
  const g = game();
  assert.equal(g.teamStart({ roster: null }, false), false);
  assert.equal(g.teamStart({ roster: { __proto__: { admin: true } } }, false), false);
  assert.equal(Object.prototype.admin, undefined);
  assert.equal(g.teamStart({ roster: [{ id: LOCAL_ID, team: 0, bot: 1 }] }, false), false);
  const guest = game({
    net: { open: true, room: 'r', host: false, me: 4, hostId: 9, role: 'guest', send() { throw new Error('sent'); }, flush() {}, serverNow: () => 0 },
  });
  assert.equal(guest.teamStart({ roster: [me(4)] }, false), false);
  assert.equal(guest.state, undefined);
});

test('an offline start is deterministic for a fixed seed and keeps a non-negative, friendly-fire-off score', () => {
  const spec = {
    map: 'not-a-map', dur: NaN, wx: 'clear', ws: 11,
    rules: { kills: 1e9, mins: -1, ff: true, __proto__: { pwn: 1 } },
    roster: [{ id: LOCAL_ID, team: 0, n: '' }, { id: 2, team: 1, bot: 1, n: '<i>Z</i>' }],
  };
  const a = game(), b = game();
  assert.equal(a.teamStart(spec, false), true);
  assert.equal(b.teamStart(spec, false), true);
  assert.equal(a.tdm.wx, b.tdm.wx);
  assert.equal(a.tdm.ws, b.tdm.ws);
  assert.equal(a.tdm.score.rules.ff, false);
  assert.ok(a.tdm.score.k.every((n) => n >= 0));
  assert.equal(a.mode, 'tdm');
  assert.equal(a.state, 'live');
  assert.equal(a.started.late, false);
  assert.equal(a.sentSc, 1);
  assert.ok(a.calls.includes('load:pier'));
  assert.equal(a.calls.includes('send'), false);
  assert.equal(a.roster.local.team, 0);
  assert.equal(Object.prototype.pwn, undefined);
});

test('a random weather roll is the same when the random source is the same', () => {
  const rand = Math.random;
  Math.random = () => 0.25;
  try {
    const spec = { roster: [me()], rules: { kills: 25, mins: 10 } };
    const a = game(), b = game();
    a.teamStart(spec, false);
    b.teamStart(spec, false);
    assert.equal(a.tdm.ws, b.tdm.ws);
    assert.equal(a.tdm.wx, b.tdm.wx);
    assert.equal(Number.isInteger(a.tdm.ws) && a.tdm.ws >= 0, true);
  } finally {
    Math.random = rand;
  }
});

test('the host broadcasts one start; a late guest applies only a valid non-negative snapshot', () => {
  const sent = [];
  const host = game({
    isHost: true,
    net: {
      open: true, room: 'r', host: true, me: 4, hostId: 4, role: 'host',
      send(m) { sent.push(m); }, flush() { sent.push('flush'); }, serverNow: () => 5000,
    },
  });
  const roster = [me(4), { id: 5, team: 1, n: 'RED' }];
  assert.equal(host.teamStart({ roster, wx: 'clear', ws: 3, rules: { kills: 15, mins: 8, ff: true }, dur: 0 }, false), true);
  assert.equal(sent[0].t, 'start');
  assert.equal(sent[0].rules.ff, false);
  assert.equal(sent.at(-1), 'flush');
  // t0 (when the match goes live) lies the start countdown ahead of the host's shared clock (src/team_countdown.js)
  assert.equal(host.tdm.t0, 5000 + TEAM.startCountdown * 1000);
  assert.equal(sent[0].t0, host.tdm.t0, 'the start carries the same t0');
  assert.ok(host.tdm.score.k.every((n) => n >= 0));

  const guest = game({
    isHost: false,
    net: { open: true, room: 'r', host: false, me: 4, hostId: 9, role: 'guest', send() { throw new Error('sent'); }, flush() {}, serverNow: () => 0 },
  });
  guest._tdmQueue = [{ t: 'ros' }];
  const bad = guest.teamStart({
    id: 8, map: 'pier', wx: 'clear', ws: 3, t0: 50, dur: 90000,
    rules: { kills: 15, mins: 8 },
    roster,
    sc: { k: [-3, 9], tab: [[4, -1, 0, 0]], seq: 99 },
  }, true);
  assert.equal(bad, true);
  assert.deepEqual(guest.tdm.score.k, [0, 0]);
  assert.equal(guest.started.late, true);
  assert.equal(guest.sentSc, undefined);
  assert.deepEqual(guest.replayed, ['ros']);
  assert.deepEqual(guest._tdmQueue, []);

  const guest2 = game({
    isHost: false,
    net: { open: true, room: 'r', host: false, me: 4, hostId: 9, role: 'guest', send() {}, flush() {}, serverNow: () => 0 },
  });
  guest2.teamStart({
    id: 8, map: 'pier', wx: 'clear', ws: 1, t0: 50, dur: 90000,
    rules: { kills: 15, mins: 8 }, roster,
    sc: { k: [2, 1], tab: [[4, 2, 0, 0], [5, 1, 1, 0]], seq: 99 },
  }, true);
  assert.deepEqual(guest2.tdm.score.k, [2, 1]);
  assert.ok(guest2.tdm.score.k.every((n) => n >= 0));
  assert.equal(guest2.tdm.dur, 90000);
});

// _tdmAdd ran addPlayer even when addCombatant returned null, so a refused combatant (a bad id, no soldier
// left in the pool) still got a name and a scoreboard row and moved seq. Not reached for a rosterOf() list.
test('a refused combatant does not get a score row or a name (src/mode_tdm.js:123)', () => {
  const g = game();
  assert.equal(g.teamStart({ roster: [me()], wx: 'clear', ws: 1, rules: { kills: 15, mins: 5 } }, false), true);
  const score = g.tdm.score, seq = score.seq, names = g.tdm.names;
  assert.equal(g._tdmAdd({ id: 40, team: 0, n: 'NO', bot: 0 }), null, 'addCombatant refuses id 40 in this stub');
  assert.equal(g.tdm.score, score, 'the score state is the same object');
  assert.equal(g.tdm.score.seq, seq, 'no seq bump');
  assert.equal(g.tdm.score.tab[40], undefined, 'no score row');
  assert.equal(g.tdm.names, names);
  assert.equal(g.tdm.names.has(40), false, 'no name');
  assert.equal(g.roster.get(40), null);
  // a real combatant still gets both
  const c = g._tdmAdd({ id: 80, team: 1, n: 'LATE', bot: 0 });
  assert.ok(c);
  assert.deepEqual(g.tdm.score.tab[80], { k: 0, d: 0 });
  assert.equal(g.tdm.names.get(80).n, 'LATE');
  assert.ok(g.tdm.score.seq > seq);
  // and so does a bot
  const bot = g._tdmAdd({ id: 81, team: 0, n: 'B', bot: 1 });
  assert.equal(bot.kind, 'bot');
  assert.deepEqual(g.tdm.score.tab[81], { k: 0, d: 0 });
  assert.equal(g.tdm.names.get(81).bot, true);
});

test('the roster cap holds for a huge list, and a joiner after the start updates the score', () => {
  const g = game();
  const roster = Array.from({ length: 10000 }, (_, i) => ({ id: i + 1, team: i % 2, n: 'P' + i }));
  assert.equal(g.teamStart({ roster, wx: 'clear', ws: 1, rules: { kills: 15, mins: 5 } }, false), true);
  assert.equal(g.roster.list.length, TEAM.maxPlayers);
  assert.equal(g.started.n, TEAM.maxPlayers);
  const seq = g.tdm.score.seq;
  assert.equal(g._tdmAdd({ id: 40, team: 0, n: 'NO', bot: 0 }), null); // a refused combatant adds nothing
  const added = g._tdmAdd({ id: 80, team: 1, n: 'LATE', bot: 0 });
  assert.equal(added.ent.remote, true);
  assert.equal(added.ent.model.root.visible, false);
  assert.equal(added.seen, false);
  assert.equal(g.tdm.names.get(80).n, 'LATE');
  assert.ok(g.tdm.score.k.every((n) => n >= 0));
  assert.ok(g.tdm.score.seq > seq);
  const bot = g._tdmAdd({ id: 81, team: 0, n: 'B', bot: 1 });
  assert.equal(bot.kind, 'bot');
  assert.equal(bot.ent.model.root.visible, true);
});

test('a remote puppet stays hidden until its first state, and the clock dispatches only in a team match', () => {
  const g = game();
  g.teamStart({ roster: [me(), { id: 2, team: 1, n: 'R' }], wx: 'clear', ws: 1, rules: { kills: 15, mins: 5 } }, false);
  const puppet = g.roster.list.find((c) => c.id === 2);
  g._tdmPuppets();
  assert.equal(puppet.seen, false);
  assert.equal(puppet.ent.model.root.visible, false);
  puppet.ent.hasView = true;
  g._tdmPuppets();
  assert.equal(puppet.seen, true);
  assert.equal(puppet.ent.model.root.visible, true);
  g._tdmPuppets();
  assert.equal(puppet.seen, true);

  g.mode = 'duel';
  g._modeClock(0.016, 0.016);
  assert.ok(g.calls.includes('round'));
  g.mode = 'tdm';
  g.tdm = null;
  const n = g.calls.length;
  g._modeClock(0, NaN);
  assert.equal(g.calls.length, n);
  g.tdm = { id: 1 };
  g.state = 'matchEnd';
  g._modeClock(0, 0);
  assert.ok(g.calls.includes('life') && g.calls.includes('score'));
  assert.equal(g.calls.includes('hud'), false);
  g.state = 'live';
  g._modeClock(0, 0);
  assert.ok(g.calls.includes('hud'));
});

test('messages that arrive while soldiers load are queued, not applied, and stopping clears the match', () => {
  const g = game();
  assert.equal(g._tdmDefer({ t: 'sc', p: [NaN] }), false);
  g._tdmLoading = true;
  const prev = [{ t: 'old' }];
  g._tdmQueue = prev;
  assert.equal(g._tdmDefer({ t: 'kill' }), true);
  assert.equal(prev.length, 1);
  assert.deepEqual(g._tdmQueue.map((d) => d.t), ['old', 'kill']);

  g.teamStart({ roster: [me()], wx: 'clear', ws: 1, rules: { kills: 15, mins: 5 } }, false);
  g.net = { open: true, room: 'r' };
  g.mp = { role: 'host' };
  g.teamStop();
  assert.equal(g.tdm, null);
  assert.equal(g.menu, true);
  assert.deepEqual(g.mp, { role: 'host' });
  assert.equal(g.input.matchActive, false);

  const offline = game();
  offline.teamStart({ roster: [me()], wx: 'clear', ws: 1, rules: { kills: 15, mins: 5 } }, false);
  offline.teamStop();
  assert.equal(offline.mp, null);
  assert.equal(offline.tdm, null);
});

// The first map build of a page can happen inside teamStart: a guest that joined while the menu's arena
// preview was still loading has no arena yet (lobby_team.js), so loadMap takes the lazy path
// (main.js loadMap -> ensureArena), and ensureArena's toMenu resets the mode and the duel roster
// (hits.js _syncRoster) after teamStart has already said 'tdm'. The match then ran as a duel on the guest.
test('teamStart keeps the match in tdm when its first map build resets the mode', () => {
  const g = game();
  let built = 0;
  g.loadMap = (key) => { built++; g.calls.push('load:' + key); g.mapKey = key; g.mode = 'duel'; };
  assert.equal(g.teamStart({ map: 'hkcentral', roster: [me(), { id: 100, team: 1, n: 'BOT', bot: 1 }] }, true), true);
  assert.equal(built, 1);
  assert.equal(g.mode, 'tdm');
  assert.equal(g.state, 'live');
  assert.deepEqual(g.roster.list.map((c) => c.id).sort((a, b) => a - b), [LOCAL_ID, 100]);
});
