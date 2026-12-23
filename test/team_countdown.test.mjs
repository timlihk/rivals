// Team match start (owner's report of 2026-12-18: the bar at 96 % while "Fight" was already said, a pause after
// the start, no 5-4-3-2-1). The countdown rule (src/team_countdown.js), the hold on bots, fire and damage while it
// runs, and the order of a start through the real handlers: the overlay goes before anything of the match is
// heard or shown, and the countdown comes from the shared t0 (late join, recovery and practice have none).
import './helpers/map_harness.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';

const { BUILD } = await import('../src/lobby.js');
const { TEAM } = await import('../src/config_team.js');
const { newLobby, withMember } = await import('../src/lobby_state.js');
const { TeamHostPart } = await import('../src/lobby_host.js');
const { TeamNetPart } = await import('../src/lobby_net.js');
const { TdmPart } = await import('../src/mode_tdm.js');
const { TdmScorePart } = await import('../src/mode_tdm_score.js');
const { NetGamePart } = await import('../src/net_game.js');
const { Roster } = await import('../src/combatants.js');
const CD = await import('../src/team_countdown.js');

const el = () => ({ classList: { add() {}, remove() {} }, appendChild() {} });
globalThis.document.getElementById = () => el();
const MS = TEAM.startCountdown * 1000;

// ---------------------------------------------------------------- the rule
test('TEAM.startCountdown is 5 s', () => {
  assert.equal(TEAM.startCountdown, 5);
});

test('matchT0: a scored start lies startCountdown s ahead, practice starts at once', () => {
  assert.equal(CD.matchT0(1000, false), 1000 + MS);
  assert.equal(CD.matchT0(1000, true), 1000);
});

test('countdownNumber: 5, 4, 3, 2, 1 before t0, 0 from t0 on, never above the configured length', () => {
  const t0 = 10000;
  assert.equal(CD.countdownNumber(t0, t0 - MS), 5);
  assert.equal(CD.countdownNumber(t0, t0 - 4001), 5);
  assert.equal(CD.countdownNumber(t0, t0 - 4000), 4);
  assert.equal(CD.countdownNumber(t0, t0 - 1), 1);
  assert.equal(CD.countdownNumber(t0, t0), 0);
  assert.equal(CD.countdownNumber(t0, t0 + 60000), 0, 'a late joiner: no countdown');
  assert.equal(CD.countdownNumber(t0, t0 - 60000), 5, 'clamped to the configured length');
  for (const bad of [NaN, undefined, null]) assert.equal(CD.countdownNumber(bad, 0), 0);
});

// a game with only what countdownFrame reads
function frameGame({ t0, now = 0, practice = false, online = true } = {}) {
  const seq = [];
  const g = {
    time: now / 1000,
    net: { serverNow: () => g._now },
    _now: now,
    player: { frozen: false },
    tdm: { t0, online, practice: practice ? {} : null, rules: { kills: 20 }, over: null, ...CD.countdownFields(t0, now, practice) },
    hud: { count: (t) => seq.push(['count', t]) },
    audio: { beep: (b) => seq.push(['beep', b]), say: (t) => seq.push(['say', t]) },
    _tdmBanner: () => seq.push(['banner']),
  };
  return { g, seq };
}
const run = (g, fromMs, toMs, stepMs = 16) => { for (let t = fromMs; t <= toMs; t += stepMs) { g._now = t; g.time = t / 1000; CD.countdownFrame(g); } };

test('countdownFrame: banner first, each of 5..1 once with a beep, then FIGHT with the spoken "Fight"', () => {
  const { g, seq } = frameGame({ t0: 1000 + MS, now: 1000 });
  assert.equal(g.tdm.counting, true, 'counting from the start (before the first frame)');
  run(g, 1000, 1000 + MS + 500);
  assert.deepEqual(seq, [
    ['banner'],
    ['count', '5'], ['beep', false], ['count', '4'], ['beep', false], ['count', '3'], ['beep', false],
    ['count', '2'], ['beep', false], ['count', '1'], ['beep', false],
    ['count', 'FIGHT'], ['beep', true], ['say', 'Fight'],
  ]);
  assert.equal(g.tdm.counting, false);
  assert.equal(g.player.frozen, false, 'free to move at FIGHT');
});

test('countdownFrame: the local player stays frozen until t0', () => {
  const { g } = frameGame({ t0: 1000 + MS, now: 1000 });
  run(g, 1000, 1000 + MS - 20);
  assert.equal(g.player.frozen, true);
  assert.equal(g.player.lookFree, true, 'free to look around while frozen');
  assert.equal(CD.teamHeld(g), true, 'bots, fire and damage held');
  run(g, 1000 + MS, 1000 + MS);
  assert.equal(g.player.frozen, false);
  assert.equal(g.player.lookFree, false);
  assert.equal(CD.teamHeld(g), false);
});

test('countdownFrame: a page that finishes loading mid-countdown sees only the remaining numbers', () => {
  const { g, seq } = frameGame({ t0: 1000 + MS, now: 3700 });
  run(g, 3700, 1000 + MS + 100);
  assert.deepEqual(seq.filter((e) => e[0] === 'count').map((e) => e[1]), ['3', '2', '1', 'FIGHT']);
});

test('countdownFrame: a late joiner (after t0) gets no countdown, is never frozen, hears "Fight" once', () => {
  const { g, seq } = frameGame({ t0: 1000, now: 90000 });
  assert.equal(g.tdm.counting, false);
  run(g, 90000, 92000);
  assert.deepEqual(seq, [['banner'], ['say', 'Fight']]);
  assert.equal(g.player.frozen, false);
  assert.equal(CD.teamHeld(g), false);
});

test('countdownFrame: practice has no countdown, banner or announcement (it starts at once)', () => {
  const { g, seq } = frameGame({ t0: 1000, now: 1000, practice: true });
  run(g, 1000, 9000);
  assert.deepEqual(seq, []);
  assert.equal(g.player.frozen, false);
});

test('countdownFrame: offline the game clock drives it (a paused game does not count)', () => {
  const { g, seq } = frameGame({ t0: 1000 + MS, now: 1000, online: false });
  g.time = 1; CD.countdownFrame(g); CD.countdownFrame(g); CD.countdownFrame(g); // no game time passes
  assert.deepEqual(seq.filter((e) => e[0] === 'count').map((e) => e[1]), ['5']);
});

test('teamHeld: practice holds too; no match holds nothing', () => {
  assert.equal(CD.teamHeld({ tdm: { practice: {} } }), true);
  assert.equal(CD.teamHeld({ tdm: null }), false);
  assert.equal(CD.teamHeld({}), false);
});

// ---------------------------------------------------------------- holds during the countdown
test('during the countdown a hit message is ignored (no damage)', () => {
  let looked = 0;
  const g = { tdm: { counting: true }, roster: { get: () => { looked++; return null; } } };
  NetGamePart.prototype._mpHit.call(g, { t: 'hit', v: 1, s: 2, dmg: 30, l: 1 });
  assert.equal(looked, 0, 'returned before any roster lookup');
});

test('during the countdown the host\'s bots are not updated (no movement, no fire)', async () => {
  const { Squad } = await import('../src/bot_squad.js');
  const updated = [], posed = [];
  const bot = (id, remote) => ({ id, kind: 'bot', ent: { remote, alive: true, yaw: 1.5, update: () => updated.push(id), model: { update: (dt, f, s, yaw, p, idle) => posed.push([id, yaw, idle]) } } });
  const g = { tdm: { counting: true }, camera: null, roster: { list: [{ id: 1, kind: 'local', ent: {} }, bot(100, false), bot(101, true)] } };
  const sq = Object.assign(Object.create(Squad.prototype), { game: g, lod: { update() {} }, frame: 0, _off: 0, _roleT: 99, _record() {} });
  sq.update(0.016);
  assert.deepEqual(updated, [101], 'only the remote puppet (another page\'s bot) is interpolated');
  assert.deepEqual(posed, [[100, 1.5, true]], 'the held bot only stands idle at its spawn facing');
  g.tdm.counting = false;
  updated.length = 0;
  sq.update(0.016);
  assert.deepEqual(updated.sort(), [100, 101]);
});

test('during the countdown the local player takes no damage', async () => {
  const { Player } = await import('../src/player.js');
  const p = { alive: true, hp: 100, game: { state: 'live', tdm: { counting: true }, time: 1 } };
  Player.prototype.damage.call(p, 40, 0, 0);
  assert.equal(p.hp, 100);
});

test('the match clock shows the full time while t0 is ahead, and nothing ends early', () => {
  const g = { tdm: { t0: 10000 + MS, dur: 480000, online: true }, net: { serverNow: () => 10000 }, time: 0 };
  for (const k of ['_tdmNow', '_tdmTimeLeft']) g[k] = TdmScorePart.prototype[k];
  assert.equal(g._tdmTimeLeft(), 480000, 'full time, not dur + 5 s');
});

// ---------------------------------------------------------------- the real start flows
function gameParts(g) {
  for (const P of [TdmPart, TeamHostPart, TeamNetPart]) {
    for (const k of Object.getOwnPropertyNames(P.prototype)) if (k !== 'constructor') g[k] = P.prototype[k];
  }
  for (const k of ['_tdmNow', '_tdmTimeLeft']) g[k] = TdmScorePart.prototype[k];
  return g;
}

// a team page (host or guest) with the real start handlers; the presentation logs into seq
function teamPage({ online = true, host = true, me = 1, now = 50000 } = {}) {
  const seq = [], sent = [];
  let lobby = withMember(newLobby({ map: 'pier', size: 2, fill: false }), { id: 1, n: 'ADA', ver: BUILD });
  if (online) lobby = withMember(lobby, { id: 2, n: 'BEN', ver: BUILD });
  const R = new Roster();
  const player = { life: 1, frozen: false, alive: true, body: { x: 0, z: 0 }, yaw: 0, pitch: 0 };
  const g = gameParts({});
  Object.assign(g, {
    isHost: host, state: 'menu', mode: 'tdm', mpId: 0, time: 3, mapKey: 'pier', touchMode: false, noLock: false, timers: [],
    settings: { map: 'pier', primary: 'ar', weather: 'clear' },
    lobby, teamCtx: online ? { online: true, cap: TEAM.maxPlayers, host: 1, screen: true } : { online: false, cap: TEAM.maxPlayers, host: 1, screen: true },
    mp: online ? { role: host ? 'host' : 'guest', map: 'pier' } : null, roster: R, player,
    net: {
      me, hostId: 1, host, role: host ? 'host' : 'guest', open: online, room: online ? 'ABCD' : '', others: online ? [host ? 2 : 1] : [],
      roster: online ? [{ id: 1, n: 'ADA' }, { id: 2, n: 'BEN' }] : [],
      send(m, to) { sent.push({ m: structuredClone(m), to }); }, flush() {}, serverNow: () => g._now,
    },
    _now: now,
    hud: {
      toast() {}, loadingStart() { seq.push(['overlay', 'on']); }, loading(f) { if (f >= 1) seq.push(['bar', 100]); },
      loadingDone() { seq.push(['overlay', 'off']); }, show() {}, setFoe() {}, hideBanner() {},
      banner(t) { seq.push(['banner', t]); }, count(t) { seq.push(['count', t]); }, settingsEl: el(),
    },
    hudLobby: { hide() {} }, hudTeam: { reset() {}, show() {}, end() {}, setMe() {} },
    audio: { init() {}, say(t) { seq.push(['say', t]); }, beep(b) { seq.push(['beep', b]); } },
    input: { resetToggles() {}, lock() {}, setTouchVisible() {}, matchActive: true },
    seek: { reset() {} }, arsenal: { setLoadout() {}, reset() {}, root: { visible: false } },
    weather: { begin() {} }, ballistics: { reset() {} }, trails: { reset() {} }, fx: { reset() {} }, destruct: { reset() {}, sendSet() {} },
    spectate: { end() {} },
    loadMap() { seq.push(['loadMap']); }, _releaseAll() {}, _updateRates() {}, _clearGrenades() {}, _clearProjectiles() {},
    addCombatant(c) { return R.add({ ...c, ent: { remote: c.kind === 'remote', alive: true, life: 1, model: { root: { visible: true } } } }); },
    _tdmStartSpawns() {}, _tdmSendSc() {}, _tdmSnapshot: () => ({ k: [0, 0], tab: [], seq: 1 }), _lobbyRender() {}, _tdmPuppets() {}, _tdmLifeFrame() {}, _tdmHudFrame() {},
    _tdmScoreFrame() { seq.push(['scoreFrame']); },
    prepareMatch: async () => { seq.push(['prepared']); },
    render() { seq.push(['render']); },
    _paintFrame: async () => 0,
  });
  return { g, seq, sent };
}

// frames of the running match after the overlay went, from `from` to `to` ms of shared / game time
function frames(g, from, to, step = 16) {
  for (let t = from; t <= to; t += step) { g._now = t; g.time = t / 1000; g._modeClock(step / 1000, step / 1000); }
}

const firstOf = (seq, pred) => seq.findIndex(pred);
const matchSignal = (e) => e[0] === 'say' || e[0] === 'banner' || e[0] === 'count';

test('online host start: the overlay goes (at 100 %) before any banner, count or announcement; then 5..1, FIGHT', async () => {
  const { g, seq, sent } = teamPage({ online: true, host: true, now: 50000 });
  const run = g._teamStartMatch();
  await new Promise((r) => setImmediate(r));
  NetGamePart.prototype._onReady.call(g, { t: 'ready', id: g._teamPrepId }, 2);
  await run;
  const start = sent.find((e) => e.m.t === 'start');
  assert.ok(start, 'the start went out');
  assert.equal(start.m.t0, 50000 + MS, 't0 lies startCountdown s ahead on the shared clock');
  assert.equal(firstOf(seq, matchSignal), -1, 'nothing of the match before the first frame after the overlay: ' + JSON.stringify(seq));
  const off = firstOf(seq, (e) => e[0] === 'overlay' && e[1] === 'off');
  assert.ok(off > firstOf(seq, (e) => e[0] === 'bar' && e[1] === 100), 'the bar reached 100 % before the overlay went');
  assert.ok(firstOf(seq, (e) => e[0] === 'render') < off, 'the first arena frame was drawn behind the overlay');
  assert.equal(g.player.frozen, true, 'frozen at the spawn');
  frames(g, 50000, 50000 + MS + 200);
  const shown = seq.filter((e) => e[0] === 'count').map((e) => e[1]);
  assert.deepEqual(shown, ['5', '4', '3', '2', '1', 'FIGHT']);
  const fightSay = firstOf(seq, (e) => e[0] === 'say' && e[1] === 'Fight');
  assert.ok(fightSay > firstOf(seq, (e) => e[0] === 'count' && e[1] === 'FIGHT'), '"Fight" is said at zero, not at the start');
  assert.ok(firstOf(seq, (e) => e[0] === 'banner') < firstOf(seq, (e) => e[0] === 'count'), 'the banner opens the countdown');
  assert.equal(seq.filter((e) => e[0] === 'say').length, 1);
  // the score / end authority (and Hold's capture tick, which overrides _tdmScoreFrame) waits for t0
  const firstScore = firstOf(seq, (e) => e[0] === 'scoreFrame');
  assert.ok(firstScore > firstOf(seq, (e) => e[0] === 'count' && e[1] === 'FIGHT'), 'no score frame during the countdown');
  assert.equal(g.player.frozen, false);
});

test('offline start: the countdown runs on the game clock, the overlay goes first', async () => {
  const { g, seq } = teamPage({ online: false, host: true });
  await g._teamStartMatch();
  assert.equal(g.tdm.t0, 3000 + MS, 'offline t0 is the game clock + the countdown');
  assert.equal(firstOf(seq, matchSignal), -1);
  frames(g, 3000, 3000 + MS + 100);
  assert.deepEqual(seq.filter((e) => e[0] === 'count').map((e) => e[1]), ['5', '4', '3', '2', '1', 'FIGHT']);
});

test('Practise together starts at once: t0 now, no countdown, no freeze, no banner or "Fight"', async (t) => {
  // the practice bar (hud_practice.js) builds a few DOM nodes
  const node = () => ({ append() {}, appendChild() {}, addEventListener() {}, remove() {}, hidden: false, textContent: '' });
  const doc = globalThis.document, saved = { createElement: doc.createElement, body: doc.body };
  doc.createElement = node;
  doc.body = node();
  t.after(() => { doc.createElement = saved.createElement; doc.body = saved.body; });
  const { g, seq, sent } = teamPage({ online: true, host: true, now: 70000 });
  g.input.scoreHeld = false;
  g.input.hit = () => false;
  g.paused = false;
  const run = g._teamStartMatch(true);
  await new Promise((r) => setImmediate(r));
  NetGamePart.prototype._onReady.call(g, { t: 'ready', id: g._teamPrepId }, 2);
  await run;
  assert.equal(sent.find((e) => e.m.t === 'start').m.t0, 70000);
  assert.equal(g.tdm.counting, false);
  assert.equal(g.player.frozen, false);
  frames(g, 70000, 76000, 100);
  assert.deepEqual(seq.filter(matchSignal), []);
});

const guestStart = (o = {}) => ({
  t: 'start', mode: 'tdm', id: 5, map: 'pier', wx: 'clear', ws: 7, t0: 50000 + MS, dur: 480000,
  rules: newLobby().rules, roster: [{ id: 1, n: 'ADA', team: 0, bot: 0 }, { id: 2, n: 'BEN', team: 1, bot: 0 }], ...o,
});

test('guest start: overlay off before anything of the match; the shared t0 drives the remaining numbers', async () => {
  const { g, seq } = teamPage({ online: true, host: false, me: 2, now: 52100 });
  await g._tdmStartMsg(guestStart());
  assert.equal(firstOf(seq, matchSignal), -1, JSON.stringify(seq));
  assert.ok(firstOf(seq, (e) => e[0] === 'render') < firstOf(seq, (e) => e[0] === 'overlay' && e[1] === 'off'));
  assert.equal(g.player.frozen, true);
  frames(g, 52100, 50000 + MS + 100);
  assert.deepEqual(seq.filter((e) => e[0] === 'count').map((e) => e[1]), ['3', '2', '1', 'FIGHT'], 'joined 2.1 s in: 3, 2, 1');
});

test('late join after t0: no countdown, not frozen, live at once', async () => {
  const { g, seq } = teamPage({ online: true, host: false, me: 2, now: 200000 });
  await g._tdmStartMsg(guestStart({ sc: { k: [3, 1], tab: [[1, 3, 1, 0]], seq: 4 } }));
  assert.equal(g.tdm.counting, false);
  assert.equal(g.player.frozen, false);
  frames(g, 200000, 203000, 100);
  assert.deepEqual(seq.filter((e) => e[0] === 'count'), []);
  assert.ok(seq.some((e) => e[0] === 'scoreFrame'), 'the match runs');
});

test('a recovery start into the running match changes nothing about the countdown and does not freeze', async () => {
  const { g } = teamPage({ online: true, host: false, me: 2, now: 52100 });
  await g._tdmStartMsg(guestStart());
  frames(g, 52100, 50000 + MS + 100);
  assert.equal(g.player.frozen, false);
  g.resumeTeam = true;
  g._onTeamMatchMsg = () => {};
  g._tdmApplyRos = () => {};
  g._now = 300000;
  await g._tdmStartMsg(guestStart({ sc: { k: [0, 0], tab: [[1, 0, 0, 0]], seq: 1 } }));
  assert.equal(g.player.frozen, false);
  assert.equal(g.tdm.counting, false);
});

test('the late-join start a host sends during the countdown carries the same future t0', async () => {
  const { g, sent } = teamPage({ online: true, host: true, now: 50000 });
  const run = g._teamStartMatch();
  await new Promise((r) => setImmediate(r));
  NetGamePart.prototype._onReady.call(g, { t: 'ready', id: g._teamPrepId }, 2);
  await run;
  g._now = 51000;
  g._tdmSendStart(2);
  const late = sent.filter((e) => e.m.t === 'start').pop();
  assert.equal(late.m.t0, 50000 + MS);
});

test('_tdmBanner: Hold shows its own banner, Team Deathmatch its own', () => {
  const seen = [];
  const g = { mode: 'hold', tdm: { rules: { kills: 20 } }, roster: { local: { team: 1 } }, hud: { banner: (t, s) => seen.push([t, s]) }, _holdUi() { seen.push(['HOLD']); } };
  TdmPart.prototype._tdmBanner.call(g);
  g.mode = 'tdm';
  TdmPart.prototype._tdmBanner.call(g);
  assert.deepEqual(seen, [['HOLD'], ['TEAM DEATHMATCH', 'First to 20 · you are RED']]);
});
