// Capture the Flag on the wire: the host-only snapshot, the 'start' fields (bases, caps, a late joiner's
// snapshot), the lobby's mode and capture-limit settings.
import './helpers/map_harness.mjs'; // maps.js imports embedded assets: stub them in Node
import test from 'node:test';
import assert from 'node:assert/strict';
import { createState, step } from '../src/ctf_rules.js';
import { encode, CTF_WIRE } from '../src/ctf_wire.js';
import { CTF } from '../src/config_ctf.js';

const { cleanMsg, senderOk } = await import('../src/net_validate.js');
const { cleanLobbyMsg } = await import('../src/net_validate_lobby.js');
const { newLobby, applySet } = await import('../src/lobby_state.js');
const HOST = 1;
const bases = [[-40, 0, 0], [40, 2, 0]];
const snap = () => { const st = createState({ bases, rules: { caps: 3, dur: 480 } }); step(st, [{ id: 5, team: 0, x: 40, y: 2, z: 0, alive: true, can: true }], 0.05, () => null); return encode(st); };
const roster = [{ id: 1, n: 'ADA', team: 0, bot: 0 }, { id: 5, n: 'BEN', team: 0, bot: 0 }];
const start = (over = {}) => ({ t: 'start', mode: 'ctf', id: 2, map: 'port', wx: 'rain', ws: 9, t0: 1e12, dur: 480000, rules: { kills: 25, mins: 8, ff: false, caps: 5 }, roster, bases, caps: 5, ts: 1, ...over });

test('ctf snapshot: well-formed passes; wrong length, bad slots and non-numbers are dropped', () => {
  const d = cleanMsg({ t: 'ctf', d: snap(), m: 2, ts: 3 });
  assert.ok(d && d.d.length === CTF_WIRE.len);
  assert.equal(cleanMsg({ t: 'ctf', d: snap().slice(0, 10), m: 2, ts: 3 }), null);
  const bad = snap(); bad[0] = 99; assert.equal(cleanMsg({ t: 'ctf', d: bad, m: 2, ts: 3 }), null, 'unknown version');
  const nan = snap(); nan[7] = 'x'; assert.equal(cleanMsg({ t: 'ctf', d: nan, m: 2, ts: 3 }), null);
  const huge = snap(); huge[8] = 1e12; assert.equal(cleanMsg({ t: 'ctf', d: huge, m: 2, ts: 3 }), null, 'position out of range');
});

test('ctf snapshot: only the host may send it (a client cannot claim a pickup)', () => {
  const d = cleanMsg({ t: 'ctf', d: snap(), m: 2, ts: 3 });
  const ros = { get: (id) => roster.find((r) => r.id === id) };
  assert.equal(senderOk(d, HOST, ros, HOST, 'ctf'), true);
  assert.equal(senderOk(d, 5, ros, HOST, 'ctf'), false);
});

test('start: ctf with bases, caps and a late joiner snapshot is cleaned; bad bases refuse it', () => {
  const c = cleanLobbyMsg(start({ ctf: snap() }), HOST, HOST);
  assert.equal(c.mode, 'ctf'); assert.deepEqual(c.bases, bases); assert.equal(c.caps, 5); assert.equal(c.ctf.length, CTF_WIRE.len);
  assert.equal(cleanLobbyMsg(start({ bases: [[0, 0, 0]] }), HOST, HOST), null, 'one base');
  assert.equal(cleanLobbyMsg(start({ bases: [[0, 0, 0], [1e9, 0, 0]] }), HOST, HOST), null, 'off the map');
  assert.equal(cleanLobbyMsg(start({ ctf: [1, 2, 3] }), HOST, HOST), null, 'a broken snapshot');
  assert.equal(cleanLobbyMsg(start({ caps: 999 }), HOST, HOST).caps, CTF.caps, 'an out-of-range limit falls back');
  assert.equal(cleanLobbyMsg(start(), 5, HOST), null, 'not from the host');
});

test('the team match keeps the capture limit through its rules (tdm_rules normRules)', async () => {
  const { normRules } = await import('../src/tdm_rules.js');
  assert.equal(normRules({ kills: 25, mins: 8, caps: 5 }).caps, 5);
  assert.equal(normRules({ kills: 25, mins: 8 }).caps, undefined, 'other modes unchanged');
});

test('lobby: Capture the Flag is a team mode with its own capture limit', () => {
  const l = newLobby({ mode: 'ctf', map: 'pier' });
  assert.equal(l.mode, 'ctf');
  const t = applySet(newLobby({ map: 'peak' }), 'mode', 'ctf');
  assert.equal(t && t.mode, 'ctf');
  const c = applySet(l, 'caps', CTF.capsOptions[0]);
  assert.equal(c.rules.caps, CTF.capsOptions[0]);
  assert.equal(applySet(l, 'caps', 4321).rules.caps, undefined, 'not an offered limit');
  const lob = cleanLobbyMsg({ t: 'lobby', seq: 1, mode: 'ctf', map: 'pier', wx: 'random', size: 4, fill: true, diff: ['normal', 'normal'],
    rules: { kills: 25, mins: 8, ff: false, caps: 5 }, members: [{ id: 1, n: 'ADA', team: 0, ready: true, ver: 'B' }], bots: [], live: false, nb: 100, ts: 1 }, HOST, HOST);
  assert.equal(lob.mode, 'ctf'); assert.equal(lob.rules.caps, 5);
});

test('ctf snapshot: a missing match id, prototype keys and extra keys do not survive the cleaner', () => {
  assert.equal(cleanMsg({ t: 'ctf', d: snap(), ts: 3 }), null, 'no match id');
  const d = cleanMsg(JSON.parse(`{"t":"ctf","m":2,"ts":3,"d":${JSON.stringify(snap())},"__proto__":{"x":1},"extra":5}`));
  assert.ok(d);
  assert.equal(Object.hasOwn(d, 'extra'), false);
  assert.equal(Object.getPrototypeOf(d), Object.prototype);
  const id = snap(); id[7] = 1000; assert.equal(cleanMsg({ t: 'ctf', d: id, m: 2, ts: 3 }), null, 'carrier id past NET_LIMITS.id');
  const far = snap(); far[8] = (1001) * 100; assert.equal(cleanMsg({ t: 'ctf', d: far, m: 2, ts: 3 }), null, 'past NET_LIMITS.pos');
});

test('ctf snapshot context: this match, not older than the last, known carriers, flags on the map', async () => {
  const { snapshotFits, basesFit } = await import('../src/ctf_net.js');
  const v = snap(), has = (id) => id === 5, bounds = { minX: -60, maxX: 60, minZ: -30, maxZ: 30 };
  assert.equal(v[6 + 9], 1, 'the red flag is carried (FLAG.carried)'); assert.equal(v[6 + 9 + 1], 5);
  const ok = { m: 2, id: 2, ts: 10, lastTs: 9, has, bounds };
  assert.equal(snapshotFits(v, ok), true);
  assert.equal(snapshotFits(v, { ...ok, m: 1 }), false, 'another match');
  assert.equal(snapshotFits(v, { ...ok, ts: 8 }), false, 'older than the last one taken');
  assert.equal(snapshotFits(v, { ...ok, has: () => false }), false, 'a carrier nobody knows');
  assert.equal(snapshotFits(v, { ...ok, bounds: { minX: -10, maxX: 10, minZ: -10, maxZ: 10 } }), false, 'a flag off the map');
  assert.equal(basesFit(bases, bounds), true);
  assert.equal(basesFit([[-40, 0, 0], [400, 0, 0]], bounds), false);
});

test('ctf snapshot rate: honest snapshots pass, a flood from one sender is cut, another sender has its own budget', async () => {
  const { rateOk } = await import('../src/ctf_net.js');
  const { NET_LIMITS: L } = await import('../src/config_net.js');
  const b = new Map();
  let ok = 0, sent = 0;
  for (let t = 0; t < 60000; t += 1000 / 6) { sent++; ok += rateOk(b, 1, t) ? 1 : 0; } // 6 a second for a minute: the busiest honest rate
  assert.equal(ok, sent, 'honest use is never refused');
  const f = new Map();
  let pass = 0;
  for (let i = 0; i < 1000; i++) pass += rateOk(f, 9, 1000 + i) ? 1 : 0; // 1000 in one second
  assert.ok(pass <= L.ctfBurst + L.ctfRate, `flood cut to ${pass}`);
  assert.equal(rateOk(f, 1, 1500), true, 'a second sender is not charged for the first');
});

test('Capture the Flag is offered only on CTF_CAPABLE_MAPS (lobby, lobby message, start message)', async () => {
  const { CTF_CAPABLE_MAPS } = await import('../src/config_ctf.js');
  const { offersCtf } = await import('../src/lobby_state.js');
  for (const k of ['hkcentral', 'oceanpark', 'town', 'namwai']) {
    assert.equal(CTF_CAPABLE_MAPS.has(k), false);
    assert.equal(offersCtf(k), false);
    assert.equal(newLobby({ mode: 'ctf', map: k }).mode, 'tdm', `${k}: a new lobby falls back`);
    assert.equal(applySet(newLobby({ map: k }), 'mode', 'ctf').mode, 'tdm', `${k}: cannot pick it`);
    assert.equal(cleanLobbyMsg(start({ map: k }), HOST, HOST), null, `${k}: a start is refused`);
  }
  const l = newLobby({ mode: 'ctf', map: 'port' });
  assert.equal(l.mode, 'ctf');
  const moved = applySet(l, 'map', 'hkcentral');
  assert.equal(moved && moved.map, 'hkcentral'); assert.equal(moved.mode, 'tdm', 'moving to a map without CTF goes back to Team Deathmatch');
  for (const k of CTF_CAPABLE_MAPS) assert.equal(newLobby({ mode: 'ctf', map: k }).mode, 'ctf', k);
  const lob = (map) => ({ t: 'lobby', seq: 1, mode: 'ctf', map, wx: 'random', size: 4, fill: true, diff: ['normal', 'normal'],
    rules: { kills: 25, mins: 8, ff: false, caps: 5 }, members: [{ id: 1, n: 'ADA', team: 0, ready: true, ver: 'B' }], bots: [], live: false, nb: 100, ts: 1 });
  assert.ok(cleanLobbyMsg(lob('port'), HOST, HOST));
  assert.equal(cleanLobbyMsg(lob('oceanpark'), HOST, HOST), null);
});
