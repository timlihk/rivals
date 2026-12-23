// The end-of-match stats of a team match in which more than TEAM.scRowsMax combatants played (humans and bots
// replacing each other): the rows are capped, and the cap must never cost a combatant that is still in the match
// its row. Two places bound the history: the host's rows (mode_tdm_stats.js _statRows) and a client's damage
// report (match_stats.js psMsg). Drives the real parts and the guest's own check (net_validate_lobby.js).
import './helpers/map_harness.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { TEAM } from '../src/config_team.js';
import { Roster, LOCAL_ID } from '../src/combatants.js';
import { psMsg, cleanPs, cleanStatRows } from '../src/match_stats.js';

const { TdmStatsPart } = await import('../src/mode_tdm_stats.js');
const { TdmScorePart } = await import('../src/mode_tdm_score.js');
const { cleanLobbyMsg } = await import('../src/net_validate_lobby.js');
const { newMatch, addPlayer } = await import('../src/tdm_rules.js');

const mix = (g) => {
  for (const P of [TdmStatsPart, TdmScorePart]) {
    for (const k of Object.getOwnPropertyNames(P.prototype)) {
      if (k !== 'constructor') Object.defineProperty(g, k, Object.getOwnPropertyDescriptor(P.prototype, k));
    }
  }
  return g;
};

// 17 combatants over the match: two humans and fifteen bots; the last eight are still playing.
// The scoreboard still holds every row (an 'sc' has not gone out since the last leaver left, so _tdmSnapshot
// has not dropped them yet), exactly as mode_tdm_score.js _tdmCheckEnd finds it: rows first, snapshot second.
const IDS = [LOCAL_ID, 2, ...Array.from({ length: 15 }, (_, i) => TEAM.botId0 + i)];
const PRESENT = IDS.slice(-8);

function hostAtEnd() {
  const R = new Roster();
  R.reset(LOCAL_ID);
  R.add({ id: LOCAL_ID, team: 0, kind: 'local', owner: LOCAL_ID, name: 'ME', ent: { alive: true } });
  for (const id of PRESENT) {
    if (id === LOCAL_ID) continue;
    R.add({ id, team: id % 2, kind: id >= TEAM.botId0 ? 'bot' : 'remote', owner: id >= TEAM.botId0 ? LOCAL_ID : id, name: 'P' + id, ent: { alive: true } });
  }
  let score = newMatch({ kills: 25, mins: 8 });
  for (const id of IDS) score = addPlayer(score, id);
  score = { ...score, k: [3, 1] };
  const sent = [];
  const g = mix(Object.assign({}, {
    isHost: true, myId: LOCAL_ID, mode: 'tdm', state: 'live', time: 100, mp: { role: 'host' },
    roster: R,
    net: { ping: 20, host: true, serverNow: () => 60000, send: (m) => sent.push(m), flush() {} },
    tdm: {
      id: 1, online: true, over: null, score, t0: 0, dur: 60000,
      names: new Map(IDS.map((id) => [id, { n: 'P' + id, team: id % 2, bot: id >= TEAM.botId0 }])),
      shots: {}, dmgTo: {}, reports: {}, st: null,
    },
    arsenal: { shots: 0, hits: 0, heads: 0 },
  }));
  g._statLocal = () => ({ sh: 0, hi: 0, hd: 0 });
  g._tdmEnd = () => {};
  return { g, R, sent };
}

test('the host end rows keep every combatant still in the roster when the scoreboard still holds the leavers', () => {
  const { g } = hostAtEnd();
  const st = g._statRows();
  assert.ok(st.length <= TEAM.scRowsMax, 'the cap still holds (' + st.length + ' rows)');
  assert.deepEqual(cleanStatRows(st), st, 'and the guest accepts them');
  const ids = st.map((r) => r[0]);
  for (const id of PRESENT) assert.ok(ids.includes(id), 'combatant ' + id + ' is still playing and keeps its row');
});

test('the host end message passes the guest check and carries every row of the combatants still playing', () => {
  const { g, sent } = hostAtEnd();
  g._tdmCheckEnd();
  const end = sent.find((m) => m.t === 'end');
  assert.ok(end, 'the host sent its end');
  assert.ok(cleanLobbyMsg(end, LOCAL_ID, LOCAL_ID), 'the guest accepts the whole message');
  const ids = end.st.map((r) => r[0]);
  for (const id of PRESENT) assert.ok(ids.includes(id), 'combatant ' + id + ' keeps its stats row');
});

// a client that 17 different shooters hit over the match; the newest three bots and the human are still playing
const SHOOTERS = [2, ...Array.from({ length: 16 }, (_, i) => TEAM.botId0 + i)];
const STILL_HITTING = [2, TEAM.botId0 + 13, TEAM.botId0 + 14, TEAM.botId0 + 15];
const tally = Object.fromEntries(SHOOTERS.map((id) => [id, 10]));

test('a client report keeps the damage of the shooters that are still in the match', () => {
  const m = psMsg({ sh: 3, hi: 1, hd: 0 }, tally, STILL_HITTING);
  assert.ok(cleanPs(m), 'the host accepts the report');
  assert.ok(m.dm.length <= TEAM.scRowsMax, 'the cap still holds');
  const ids = m.dm.map((r) => r[0]);
  for (const id of STILL_HITTING) assert.ok(ids.includes(id), 'shooter ' + id + ' is still playing and keeps its damage');
});

test('a client sends that report when the match ends', () => {
  const R = new Roster();
  R.reset(2);
  R.add({ id: 2, team: 1, kind: 'local', owner: 2, name: 'ME', ent: { alive: true } });
  for (const id of STILL_HITTING) if (id !== 2) R.add({ id, team: 0, kind: id >= TEAM.botId0 ? 'bot' : 'remote', owner: LOCAL_ID, name: 'P' + id, ent: { alive: true } });
  const sent = [];
  const g = Object.assign(Object.create(TdmStatsPart.prototype), {
    isHost: false, myId: 2, mp: { role: 'guest' }, time: 100, roster: R,
    net: { send: (m) => sent.push(m) },
    tdm: { online: true, psLast: null, psAt: -9, dmgTo: tally, stats: { shots: 1, hits: 0, heads: 0 } },
    arsenal: { shots: 2, hits: 1, heads: 0 },
  });
  g._statReport(true);
  assert.equal(sent.length, 1);
  assert.ok(cleanPs(sent[0]), 'the host accepts the report');
  const ids = sent[0].dm.map((r) => r[0]);
  for (const id of STILL_HITTING) assert.ok(ids.includes(id), 'shooter ' + id + ' keeps its damage');
});

test('a short report is left as it was', () => {
  assert.deepEqual(psMsg({ sh: 0, hi: 0, hd: 0 }, { 3: 25.46, 101: 74.9 }).dm, [[3, 25], [101, 75]]);
  assert.deepEqual(psMsg({ sh: 0, hi: 0, hd: 0 }, { 3: 25, 101: 75 }, [101]).dm, [[3, 25], [101, 75]]);
});
