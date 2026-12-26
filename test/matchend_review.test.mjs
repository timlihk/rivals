// Review of the match-end screen: scripted matches with known events (team, Hold, duel), and the bugs the
// review found (each test failed before its fix).
import './helpers/map_harness.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { Roster } from '../src/combatants.js';
import { MatchendPart } from '../src/matchend_part.js';
import { setMatchendLang, MATCHEND_TEXT } from '../src/matchend_text.js';
import { evaluatePersonalBest, emptyPersonalBests } from '../src/matchend_pb.js';
import { pickAwards } from '../src/matchend_awards.js';
import { sortBoardRows } from '../src/matchend_stats.js';
import { applyKill, newMatch } from '../src/tdm_rules.js';

const ent = (x, alive = true) => ({ alive, life: 1, hp: 100, body: { x, y: 0, z: 0 } });

function teamGame({ isHost = true, myId = 1, mode = 'tdm', people }) {
  const g = Object.create(MatchendPart.prototype);
  const roster = new Roster();
  roster.reset(myId);
  for (const p of people) roster.add({ id: p.id, team: p.team, kind: p.id === myId ? 'local' : p.bot ? 'bot' : 'remote', owner: p.bot ? 1 : p.id, ent: ent(p.x || 0) });
  const names = new Map(people.map((p) => [p.id, { n: p.n, team: p.team, bot: !!p.bot }]));
  Object.assign(g, {
    isHost, mode, state: 'live', time: 0, roster,
    tdm: { names, score: newMatch(), over: null, counting: false, practice: false },
    _tdmTeamOf: (id) => names.get(id)?.team ?? -1,
    _statRows: () => [],
    hud: { medals: { snapshot: () => ({ medals: {} }) } },
  });
  Object.defineProperty(g, 'myId', { get: () => myId });
  g._meReset(mode);
  return g;
}

// what the host's score code does for a death: the scoreboard, then the match-end tracker
function kill(g, v, s, l = 1, w) {
  const next = applyKill(g.tdm.score, { v, s, l, vTeam: g._tdmTeamOf(v), sTeam: g._tdmTeamOf(s) });
  if (next === g.tdm.score) return;
  g.tdm.score = next;
  g._meOnKill({ v, s, l, w });
}
function hit(g, v, s, dmg = 30, zone = 'body') {
  const c = g.roster.get(v), hp0 = c.ent.hp;
  c.ent.hp = Math.max(0, hp0 - dmg);
  g._meOnHit(c, s, zone, hp0, true);
  if (c.ent.hp === 0) c.ent.hp = 100;
}
const rowsOf = (g, meId) => Object.entries(g.tdm.score.tab).map(([id, r]) => {
  const n = g.tdm.names.get(Number(id));
  return { id: Number(id), name: n.n, team: n.team, bot: n.bot, me: Number(id) === meId, k: r.k, d: r.d };
});
const byId = (rows) => Object.fromEntries(rows.map((r) => [r.id, r]));

test('scripted team match: kills, deaths, assists, streaks, friendly fire, self kill, late joiner, leaver', () => {
  setMatchendLang('en');
  const people = [
    { id: 1, n: 'ADA', team: 0, x: 0 }, { id: 2, n: 'BEN', team: 0, x: 4 },
    { id: 100, n: 'ACE', team: 1, bot: true, x: 30 }, { id: 101, n: 'HAWK', team: 1, bot: true, x: 60 },
  ];
  const g = teamGame({ people });
  g._meTickAlive(10);                         // 10 s, everyone alive
  hit(g, 100, 2); g.time = 2; kill(g, 100, 1, 1); // BEN hurt ACE, ADA kills it: assist BEN, ADA 30 m
  g.time = 3; kill(g, 101, 1, 1);             // ADA again: streak 2, 60 m
  hit(g, 2, 1);                               // friendly fire hit (ff off: not hostile, ignored)
  g.time = 4; kill(g, 1, 1, 1);               // ADA's own grenade: a death, no kill, streak ends
  g.time = 30; hit(g, 100, 2); g.time = 41.5; kill(g, 100, 1, 2); // BEN's hit is 11.5 s old: no assist
  g.time = 42; kill(g, 2, 2, 1);              // BEN falls: a death, no kill
  // a late joiner replaces nobody: JO joins team 1, kills BEN, then leaves
  g.roster.add({ id: 3, team: 1, kind: 'remote', owner: 3, ent: ent(10) });
  g.tdm.names.set(3, { n: 'JO', team: 1, bot: false });
  g._meTickAlive(5);
  g.time = 50; kill(g, 2, 3, 2);
  g.roster.remove(3);
  g._meTickAlive(5);                          // JO gone: no more time alive for JO

  const x = Object.fromEntries(g._meExtraRows().map((r) => [r[0], r]));
  // [id, assists, longest, bestStreak, aliveS, cap, def, holdS]
  assert.deepEqual(x[1], [1, 0, 60, 2, 20, 0, 0, 0]);
  assert.deepEqual(x[2], [2, 1, 0, 0, 20, 0, 0, 0]);
  assert.deepEqual(x[3], [3, 0, 6, 1, 5, 0, 0, 0], 'late joiner: own kill and only the time it was there');
  const model = g._meTeamModel({ win: 0, myTeam: 0, score: [3, 1], rows: rowsOf(g, 1) });
  const r = byId(model.rows);
  assert.deepEqual([r[1].k, r[1].d, r[1].a], [3, 1, 0]);
  assert.deepEqual([r[2].k, r[2].d, r[2].a], [0, 2, 1]);
  assert.deepEqual([r[3].k, r[3].d], [1, 0], 'the leaver keeps a row');
  assert.deepEqual([r[100].d, r[101].d], [2, 1]);
  setMatchendLang(null);
});

test('mx rows keep the combatants of the host stat rows when more than 16 ever played', () => {
  const people = [];
  for (let i = 1; i <= 10; i++) people.push({ id: i, n: 'P' + i, team: i % 2 });
  for (let i = 0; i < 8; i++) people.push({ id: 100 + i, n: 'B' + i, team: i % 2, bot: true });
  const g = teamGame({ people });
  const st = people.slice(2).map((p) => [p.id, 0, 0, 0, 0]); // the host's st dropped the two oldest leavers
  g._statRows = () => st;
  const ids = g._meExtraRows().map((r) => r[0]);
  assert.deepEqual(ids, st.map((r) => r[0]));
});

test('scripted Hold match: captures, defends and time on point come from the host board', () => {
  const people = [{ id: 1, n: 'ADA', team: 0 }, { id: 100, n: 'ACE', team: 1, bot: true }];
  const g = teamGame({ people, mode: 'hold' });
  g.dom = { board: { byId: { 1: { cap: 2, def: 1, time: 37.6 }, 100: { cap: 1, def: 0, time: 4.2 } } } };
  const x = Object.fromEntries(g._meExtraRows().map((r) => [r[0], r]));
  assert.deepEqual(x[1].slice(5), [2, 1, 38]);
  assert.deepEqual(x[100].slice(5), [1, 0, 4]);
});

function duelGame({ mp = null, myId = 1, foeId = 100 } = {}) {
  const g = Object.create(MatchendPart.prototype);
  Object.assign(g, {
    mode: 'duel', state: 'live', time: 0, round: 1, score: [0, 0], winsNeeded: 5, mp,
    player: { body: { x: 0, y: 0, z: 0 } }, bot: { id: foeId, body: { x: 20, y: 0, z: 0 } },
    arsenal: { shots: 0, hits: 0, heads: 0, dealt: 0 }, sent: [],
  });
  g.net = { send: (m) => g.sent.push(m), flush() {}, serverNow: () => 1000 };
  Object.defineProperty(g, 'myId', { get: () => myId });
  Object.defineProperty(g, 'isHost', { get: () => !mp || mp.role === 'host' });
  g._meReset('duel');
  return g;
}
const duelRows = (g) => Object.fromEntries(g._meDuelHostRows().map((r) => [r[0], r]));

test('duel: a self kill (own grenade, offline) is a death but not a kill for the opponent', () => {
  const g = duelGame();
  g._meOnDuelRoundEnd('bot', { weapon: 'grenade', by: 1 });
  g._meOnDuelRoundEnd('player', { weapon: 'ar' });
  const r = duelRows(g);
  assert.equal(r[100][1], 0, 'the soldier did not kill anyone');
  assert.equal(r[1][2], 1, 'my death still counts');
  assert.equal(r[1][1], 1);
});

test('duel online: a death flagged self (info.self) is not the other player\'s kill', () => {
  const g = duelGame({ mp: { role: 'host' }, foeId: 2 });
  g._meOnDuelRoundEnd('player', { weapon: 'grenade', self: true });
  assert.equal(duelRows(g)[1][1], 0);
  assert.equal(duelRows(g)[2][2], 1);
});

test('duel guest: a host table naming other ids, or sent while not in a duel, is ignored', () => {
  const g = duelGame({ mp: { role: 'guest' }, myId: 2, foeId: 1 });
  const good = [[1, 5, 1, 500, 20, 10, 2, 30, 3, 100], [2, 1, 5, 120, 20, 5, 0, 10, 1, 80]];
  g._meOnDuelEndMsg({ t: 'me', rows: [[7, 9, 9, 9, 9, 9, 9, 9, 9, 9]] });
  assert.equal(g._me.hostDuel, null, 'unknown ids');
  g.mode = 'tdm';
  g._meOnDuelEndMsg({ t: 'me', rows: good });
  assert.equal(g._me.hostDuel, null, 'not a duel');
  g.mode = 'duel';
  g._meOnDuelEndMsg({ t: 'me', rows: good });
  assert.deepEqual(g._me.hostDuel, good);
});

test('duel guest: host tables faster than the honest resend gap are dropped', () => {
  const g = duelGame({ mp: { role: 'guest' }, myId: 2, foeId: 1 });
  let now = 5000;
  g._meNow = () => now;
  const a = [[1, 1, 0, 0, 0, 0, 0, 0, 0, 0]], b = [[1, 2, 0, 0, 0, 0, 0, 0, 0, 0]], c = [[1, 3, 0, 0, 0, 0, 0, 0, 0, 0]];
  g._meOnDuelEndMsg({ t: 'me', rows: a });
  now += 50; g._meOnDuelEndMsg({ t: 'me', rows: b });
  assert.deepEqual(g._me.hostDuel, a);
  now += 250; g._meOnDuelEndMsg({ t: 'me', rows: c });
  assert.deepEqual(g._me.hostDuel, c);
});

test('personal bests: one forged or absurd match cannot store absurd records', () => {
  const res = evaluatePersonalBest(emptyPersonalBests(), { k: 1e6, dmg: 1e6, heads: 1e6, longest: 9999, bestStreak: 1e6, aliveS: 86400, a: 1e6, shots: 1e6, hits: 1e6 }, { mode: 'duel', lang: 'en' });
  const b = res.nextPb.byMode.duel.best;
  for (const [k, v] of Object.entries(b)) assert.ok(v < 1e5, k + ' capped (' + v + ')');
  assert.ok(b.longest <= 2000);
});

test('personal bests: accuracy needs enough shots (one lucky shot is not a 100% record)', () => {
  const res = evaluatePersonalBest(emptyPersonalBests(), { k: 1, shots: 1, hits: 1 }, { mode: 'tdm', lang: 'en' });
  assert.equal(res.nextPb.byMode.tdm.best.acc, 0);
});

test('awards: no text counts a player\'s deaths (nothing that shames a struggling player)', () => {
  for (const lang of ['en', 'zh']) {
    const { awards } = pickAwards([{ id: 1, name: 'BEN', team: 0, k: 0, d: 12 }, { id: 100, name: 'ACE', team: 1, bot: true, k: 12, d: 0, dmg: 1200 }], { mode: 'tdm', lang });
    const row = awards.find((a) => a.playerId === 1);
    assert.ok(row, 'the beginner gets an award');
    assert.ok(!row.proof.includes('12'), row.proof);
  }
  for (const t of Object.values(MATCHEND_TEXT)) for (const [k, v] of Object.entries(t)) assert.ok(!/\{d\}/.test(v), k);
});

test('scoreboard ties sort the same in every browser locale (code points, then id)', () => {
  const rows = [{ id: 2, name: 'amy', k: 1, d: 1, dmg: 0, a: 0 }, { id: 1, name: 'Zed', k: 1, d: 1, dmg: 0, a: 0 }];
  // localeCompare depends on the browser's language (an English and a Chinese page could differ)
  assert.deepEqual(sortBoardRows(rows).map((r) => r.id), [1, 2]);
});

test('Play again takes the keyboard focus only after a pause (a held Space or Enter from play cannot press it)', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const g = teamGame({ people: [{ id: 1, n: 'ADA', team: 0 }, { id: 100, n: 'ACE', team: 1, bot: true }] });
  const model = g._meTeamModel({ win: 0, myTeam: 0, score: [1, 0], rows: rowsOf(g, 1) });
  let focused = 0;
  const btn = { disabled: false, focus: () => { focused++; }, closest: () => null };
  model.focus(btn);
  assert.equal(focused, 0, 'not at once');
  t.mock.timers.tick(1600);
  assert.equal(focused, 1, 'after the pause');
  model.focus(btn); t.mock.timers.tick(1600);
  assert.equal(focused, 1, 'once per match');
});

test('host: a hit on a remote player\'s drone is not a hit on the player (no assist from it)', async () => {
  const { NetGamePart } = await import('../src/net_game.js');
  const g = Object.create(NetGamePart.prototype), seen = [];
  const roster = new Roster();
  roster.reset(1);
  roster.add({ id: 1, team: 0, kind: 'local', owner: 1, ent: ent(0) });
  roster.add({ id: 2, team: 0, kind: 'remote', owner: 2, ent: ent(5) });
  roster.add({ id: 3, team: 1, kind: 'remote', owner: 3, ent: ent(9) });
  Object.assign(g, { roster, state: 'live', time: 5, isHost: true, mode: 'tdm', tdm: null, hud: null,
    specials: { hurtDrone() {} }, netSync: { acceptHit: () => false }, _meOnRemoteHit: (c, s) => seen.push([c.id, s]) });
  g._mpHit({ v: 3, s: 2, l: 1, dmg: 20, w: 'ar', dk: 1, x: 0, z: 0 });
  assert.deepEqual(seen, []);
  g._mpHit({ v: 3, s: 2, l: 1, dmg: 20, w: 'ar', x: 0, z: 0 });
  assert.deepEqual(seen, [[3, 2]]);
});

test('duel row: a real 0 kills is shown as 0, not replaced by the rounds the other side lost', async () => {
  const { buildDuelRow } = await import('../src/matchend_rows.js');
  const foe = buildDuelRow({ id: 100, name: 'S', team: 1, bot: true, me: false, data: { k: 0, d: 5 }, snap: null, score: [5, 1], taken: 0, hostSynced: false });
  assert.deepEqual([foe.k, foe.d], [0, 5], 'my own grenade won the soldier a round, not a kill');
  const none = buildDuelRow({ id: 100, name: 'S', team: 1, bot: true, me: false, data: {}, snap: null, score: [5, 1], taken: 0, hostSynced: false });
  assert.deepEqual([none.k, none.d], [1, 5], 'no table yet: the rounds stand in');
});

test('drone grenade: a kill is the pilot\'s (score, streak) but not a Longest Shot from the pilot\'s body', () => {
  setMatchendLang('en');
  const people = [{ id: 1, n: 'ADA', team: 0, x: 0 }, { id: 100, n: 'ACE', team: 1, bot: true, x: 150 },
    { id: 101, n: 'HAWK', team: 1, bot: true, x: 20 }];
  const g = teamGame({ people });
  g.time = 1; kill(g, 100, 1, 1, 'dronebomb');
  g.time = 2; kill(g, 101, 1, 1, 'ar');
  assert.equal(g.tdm.score.tab[1].k, 2, 'both kills are the pilot\'s');
  const x = Object.fromEntries(g._meExtraRows().map((r) => [r[0], r]));
  assert.equal(x[1][3], 2, 'the drone grenade kill keeps the streak going');
  assert.equal(x[1][2], 20, 'longest is the rifle kill, not the 150 m from the pilot to the drone grenade victim');
  const d = duelGame();
  d._meOnDuelRoundEnd('player', { weapon: 'dronebomb', by: 1 });
  const r = duelRows(d);
  assert.deepEqual([r[1][1], r[100][2], r[1][7]], [1, 1, 0], 'duel: a kill and a death, no distance');
});

test('host: a drone grenade hit on a soldier (no dk) still counts toward assists', async () => {
  const { NetGamePart } = await import('../src/net_game.js');
  const g = Object.create(NetGamePart.prototype), seen = [];
  const roster = new Roster();
  roster.reset(1);
  roster.add({ id: 1, team: 0, kind: 'local', owner: 1, ent: ent(0) });
  roster.add({ id: 2, team: 0, kind: 'remote', owner: 2, ent: ent(5) });
  roster.add({ id: 3, team: 1, kind: 'remote', owner: 3, ent: ent(9) });
  Object.assign(g, { roster, state: 'live', time: 5, isHost: true, mode: 'tdm', tdm: null, hud: null,
    specials: { hurtDrone() {}, bombHit: () => true }, netSync: { acceptHit: () => false }, _meOnRemoteHit: (c, s) => seen.push([c.id, s]) });
  g._mpHit({ v: 3, s: 2, l: 1, dmg: 60, w: 'dronebomb', x: 0, z: 0 });
  assert.deepEqual(seen, [[3, 2]]);
});

test('friendly fire on: damage to a teammate is not DMG, not Heavy Hitter, not an assist', async () => {
  const { TdmStatsPart } = await import('../src/mode_tdm_stats.js');
  const people = [{ id: 1, n: 'ADA', team: 0 }, { id: 2, n: 'BEN', team: 0 }, { id: 100, n: 'ACE', team: 1, bot: true }];
  const g = teamGame({ people });
  g.roster.ff = true;
  g.tdm.dmgTo = {}; g.tdm.shots = {};
  const statHit = (v, s, dmg) => {
    const c = g.roster.get(v), hp0 = c.ent.hp;
    c.ent.hp = hp0 - dmg;
    TdmStatsPart.prototype._statHit.call(g, c, s, 'body', hp0, true);
    g._meOnHit(c, s, 'body', hp0, true);
    c.ent.hp = 100;
  };
  statHit(1, 100, 25);                       // the enemy bot hurts me: its damage
  statHit(1, 2, 40);                         // BEN hits me (friendly fire on): not BEN's damage
  assert.deepEqual(g.tdm.dmgTo, { 100: 25 });
  g._meOnRemoteHit(g.roster.get(1), 2);       // a teammate's hit seen by the host
  g.time = 2; kill(g, 1, 100, 1);
  const x = Object.fromEntries(g._meExtraRows().map((r) => [r[0], r]));
  assert.equal(x[2][1], 0, 'hurting a teammate before an enemy kills them is no assist');
});

test('Team Spirit with one assist reads "1 assist", not "1 assists"', () => {
  const rows = [{ id: 1, name: 'A', team: 0, k: 9, d: 1, dmg: 900, shots: 20, hits: 10 }, { id: 2, name: 'B', team: 0, k: 7, d: 2, a: 3, dmg: 700 },
    { id: 3, name: 'BEN', team: 1, k: 0, d: 5, a: 1 }];
  const row = pickAwards(rows, { mode: 'tdm', lang: 'en' }).awards.find((a) => a.playerId === 3);
  assert.ok(row);
  assert.ok(!/\b1 assists\b/.test(row.proof), row.proof);
});
