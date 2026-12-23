// Integration tests for match-end wire validation and host/guest stat parity across TDM, Hold, and Duel.
import './helpers/map_harness.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanMsg, senderOk } from '../src/net_validate.js';
import { Roster } from '../src/combatants.js';
import { MatchendPart } from '../src/matchend_part.js';
import { setMatchendLang } from '../src/matchend_text.js';

const { cleanLobbyMsg } = await import('../src/net_validate_lobby.js');

function makeRoster(me, entries) {
  const r = new Roster();
  r.reset(me);
  for (const e of entries) r.add(e);
  return r;
}

test('net_validate accepts host-only duel match-end message "me" and rejects bad or guest ones', () => {
  const rows = [[1, 5, 2, 510, 30, 15, 3, 44, 3, 120], [2, 2, 5, 230, 25, 10, 1, 22, 1, 95]];
  const msg = { t: 'me', ts: 1234567, rows, extra: 'ignored' };
  assert.deepEqual(cleanMsg(msg), { t: 'me', ts: 1234567, rows });
  assert.equal(cleanMsg({ t: 'me', ts: 123, rows: [[1, -1, 0, 0, 0, 0, 0, 0, 0, 0]] }), null);
  const r = makeRoster(1, [
    { id: 1, team: -1, kind: 'local', owner: 1, name: 'HOST' },
    { id: 2, team: -1, kind: 'remote', owner: 2, name: 'GUEST' },
  ]);
  assert.equal(senderOk({ t: 'me' }, 1, r, 1, 'duel'), true);
  assert.equal(senderOk({ t: 'me' }, 2, r, 1, 'duel'), false, 'guest cannot send host-only me');
});

test('net_validate_lobby validates optional mx rows on team/Hold end and sc messages', () => {
  const sc = { k: [10, 6], tab: [[1, 6, 2, 10], [2, 4, 3, 25], [100, 6, 10, 0]], seq: 12 };
  const st = [[1, 640, 40, 20, 4], [2, 420, 30, 12, 1], [100, 610, 50, 18, 2]];
  const mx = [[1, 2, 58, 4, 180, 0, 0, 0], [2, 4, 32, 2, 165, 0, 0, 0], [100, 1, 41, 3, 150, 0, 0, 0]];
  const cleanEnd = cleanLobbyMsg({ t: 'end', mode: 'tdm', win: 0, sc, st, mx }, 1, 1);
  assert.deepEqual(cleanEnd.mx, mx);
  assert.deepEqual(cleanEnd.st, st);
  const cleanSc = cleanLobbyMsg({ t: 'sc', ...sc, st, mx }, 1, 1);
  assert.deepEqual(cleanSc.mx, mx);
  // Bad mx drops the whole message
  assert.equal(cleanLobbyMsg({ t: 'end', mode: 'tdm', win: 0, sc, st, mx: [[1, -1, 0, 0, 0, 0, 0, 0]] }, 1, 1), null);
  assert.equal(cleanLobbyMsg({ t: 'sc', ...sc, mx: [[1, 0, 0]] }, 1, 1), null);
});

test('host and guest produce identical scoreboard rows and awards from host st + mx', () => {
  setMatchendLang('en');
  const names = new Map([
    [1, { n: 'ADA', team: 0, bot: false }],
    [2, { n: 'BEN', team: 0, bot: false }],
    [100, { n: 'ACE', team: 1, bot: true }],
    [101, { n: 'HAWK', team: 1, bot: true }],
  ]);
  const st = [
    [1, 820, 36, 18, 4],
    [2, 90, 20, 4, 0],
    [100, 650, 40, 16, 2],
    [101, 400, 32, 10, 1],
  ];
  const scoreTab = { 1: { k: 8, d: 2 }, 2: { k: 0, d: 5 }, 100: { k: 5, d: 4 }, 101: { k: 2, d: 4 } };

  const mkGame = (isHost, myId) => {
    const g = Object.create(MatchendPart.prototype);
    const list = [
      { id: 1, team: 0, kind: myId === 1 ? 'local' : 'remote', owner: 1, ent: { alive: true, life: 1, body: { x: 0, y: 0, z: 0 } } },
      { id: 2, team: 0, kind: myId === 2 ? 'local' : 'remote', owner: 2, ent: { alive: true, life: 1, body: { x: 5, y: 0, z: 0 } } },
      { id: 100, team: 1, kind: 'bot', owner: 1, ent: { alive: true, life: 1, body: { x: 45, y: 0, z: 0 } } },
      { id: 101, team: 1, kind: 'bot', owner: 1, ent: { alive: true, life: 1, body: { x: 20, y: 0, z: 0 } } },
    ];
    Object.assign(g, {
      isHost, myId, mode: 'tdm', state: 'live', time: 10,
      roster: makeRoster(myId, list),
      tdm: { names, score: { tab: scoreTab }, over: null, counting: false, practice: false },
      _tdmTeamOf: (id) => names.get(id)?.team ?? -1,
      _statRows: () => st,
      hud: { medals: { snapshot: () => ({ medals: {} }) } },
    });
    g._meReset('tdm');
    return g;
  };

  const host = mkGame(true, 1);
  // Ben hurts ACE, then Ada kills ACE from 45m -> Ben gets 1 assist, Ada gets 45m kill & streak 1
  host._meOnRemoteHit(host.roster.get(100), 2);
  host.time = 13;
  host._meOnKill({ v: 100, s: 1, l: 1 });
  host._meTickAlive(120);

  const mx = host._meExtraRows();
  const guest = mkGame(false, 2);
  guest._meTakeExtra(mx);

  const baseRows = (meId) => [
    { id: 1, name: 'ADA', team: 0, k: 8, d: 2, bot: false, me: meId === 1 },
    { id: 2, name: 'BEN', team: 0, k: 0, d: 5, bot: false, me: meId === 2 },
    { id: 100, name: 'ACE', team: 1, k: 5, d: 4, bot: true, me: false },
    { id: 101, name: 'HAWK', team: 1, k: 2, d: 4, bot: true, me: false },
  ];

  const hostModel = host._meTeamModel({ win: 0, myTeam: 0, score: [8, 7], rows: baseRows(1), mvp: 1 });
  const guestModel = guest._meTeamModel({ win: 0, myTeam: 0, score: [8, 7], rows: baseRows(2), mvp: 1 });

  const stripMe = (rows) => rows.map(({ me, ...rest }) => rest);
  assert.deepEqual(stripMe(hostModel.rows), stripMe(guestModel.rows), 'host and guest see identical numeric rows');
  assert.deepEqual(
    hostModel.awards.map((a) => [a.id, a.playerId, a.proof]),
    guestModel.awards.map((a) => [a.id, a.playerId, a.proof]),
    'host and guest see identical awards',
  );
  // Verify BEN (0 kills, 1 assist) got a positive award
  assert.ok(guestModel.byPlayer[2]?.length >= 1, 'BEN received a positive award');
  setMatchendLang(null);
});
