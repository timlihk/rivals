// Hold mode's wire payload (src/dom_wire.js) and its boundary checks in the existing validator
// (src/net_validate.js): encode/validate/reject, and the host-only rule. The physics of the rules themselves
// is test/dom_rules.test.mjs; the host/guest round trip is test/dom_net_pair.test.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createState, step, encode, decode, noteKill, WIRE_BYTES } from '../src/dom_rules.js';
import { cleanDom, toBytes, domPayload, domSnapshot, domState, DOM_BYTES } from '../src/dom_wire.js';
import { cleanMsg, senderOk } from '../src/net_validate.js';
import { cleanLobbyMsg } from '../src/net_validate_lobby.js';

const POINTS = [[0, 0, -30], [0, 0, 0], [0, 0, 30]];
const RULES = { limit: 5, dur: 120 };
const state = (o = {}) => createState({ points: POINTS, rules: RULES, ...o });
const HOST = 3;

// a state a few steps into a match, so the bytes carry something other than zeroes
function played() {
  const st = state();
  const blue = [{ id: 1, team: 0, alive: true, x: 0, z: -30 }, { id: 2, team: 0, alive: true, x: 0.5, z: -29 }];
  for (let i = 0; i < 60; i++) step(st, blue, 1 / 20);
  noteKill(st, 0, 1);
  return st;
}

test('the snapshot is 18 bytes, version 1, and lossless through its own byte list', () => {
  const st = played();
  const bytes = encode(st);
  assert.equal(WIRE_BYTES, 18);
  assert.equal(DOM_BYTES, 18);
  assert.equal(bytes[0], 1);
  const list = domPayload(st);
  assert.equal(list.length, 18);
  assert.ok(list.every((b) => Number.isInteger(b) && b >= 0 && b <= 255));
  const back = domState(list, { points: POINTS, rules: RULES });
  assert.deepEqual(back.cap, st.cap);
  assert.deepEqual(back.owner, st.owner);
  assert.deepEqual(back.score, st.score);
  assert.deepEqual(back.kills, st.kills);
  assert.equal(back.us, st.us);
});

test('toBytes/cleanDom accept exactly one shape and copy typed arrays', () => {
  const ok = domPayload(played());
  assert.ok(cleanDom(ok));
  const typed = Uint8Array.from(ok);
  assert.ok(cleanDom(typed));
  assert.notEqual(toBytes(ok), ok, 'a plain array is copied, not kept');
  assert.equal(toBytes(typed), typed, 'a Uint8Array is already bytes');
  // every malformed shape is null, never a throw
  const bad = [
    null, undefined, 7, 'dom', {}, [...ok, 0], ok.slice(0, 17), [],
    ok.map((b, i) => (i === 3 ? 1.5 : b)), ok.map((b, i) => (i === 3 ? 256 : b)), ok.map((b, i) => (i === 3 ? -1 : b)),
    ok.map((b, i) => (i === 0 ? 2 : b)), ok.map((b, i) => (i === 0 ? 0 : b)),
  ];
  for (const v of bad) assert.equal(cleanDom(v), null, JSON.stringify(v));
});

test('cleanDom refuses a payload whose fields decode() cannot read', () => {
  const st = played();
  const ok = domPayload(st);
  assert.ok(cleanDom(ok));
  // owner bits 3 (no such team) on point A
  const ownerBad = ok.slice(); ownerBad[12] = (ok[12] & ~3) | 3;
  assert.equal(cleanDom(ownerBad), null);
  // phase 3 (there is no phase 3)
  const phaseBad = ok.slice(); phaseBad[11] = (ok[11] & ~3) | 3;
  assert.equal(cleanDom(phaseBad), null);
  // winner 3 (only 0 / blue / red)
  const winBad = ok.slice(); winBad[11] = (ok[11] & 3) | (3 << 2);
  assert.equal(cleanDom(winBad), null);
});

test("a 'dom' snapshot passes the in-match validator, and only from the host", () => {
  const d = { t: 'dom', d: domPayload(played()), ts: 1e6 };
  const clean = cleanMsg(d);
  assert.equal(clean.t, 'dom');
  assert.equal(clean.d.length, 18);
  assert.equal(clean.ts, 1e6);
  // a bad payload or a missing ts drops the whole message
  assert.equal(cleanMsg({ t: 'dom', d: d.d.slice(1), ts: 1e6 }), null);
  assert.equal(cleanMsg({ t: 'dom', d: d.d }), null);
  assert.equal(cleanMsg({ t: 'dom', d: 'nope', ts: 1e6 }), null);
  // only the host may speak it: a guest's own snapshot is refused
  const roster = { get: () => null };
  assert.equal(senderOk(clean, HOST, roster, HOST, 'hold'), true);
  assert.equal(senderOk(clean, 4, roster, HOST, 'hold'), false);
});

test("a lobby and a 'start' that name Hold are accepted; a broken one is refused", () => {
  const pts = POINTS.map((p) => [...p]);
  const lobby = {
    t: 'lobby', seq: 3, mode: 'hold', map: 'town', wx: 'clear', size: 4, fill: true, diff: ['normal', 'normal'],
    rules: { kills: 25, mins: 8, ff: false, specials: true, limit: 100 }, members: [], bots: [], live: false, nb: 100,
  };
  const okLobby = cleanLobbyMsg(lobby, HOST, HOST);
  assert.equal(okLobby.mode, 'hold');
  assert.equal(okLobby.rules.limit, 100);
  assert.equal(cleanLobbyMsg({ ...lobby, mode: 'koth' }, HOST, HOST), null);
  assert.equal(cleanLobbyMsg({ ...lobby, rules: { ...lobby.rules, limit: 999 } }, HOST, HOST).rules.limit, undefined);

  const start = {
    t: 'start', mode: 'hold', id: 5, map: 'town', wx: 'clear', ws: 12345, t0: 1e6, dur: 480000,
    rules: { kills: 25, mins: 8, ff: false, limit: 100 }, roster: [{ id: HOST, n: 'ACE', team: 0, bot: 0 }],
    pts, limit: 100, dom: domPayload(played()),
  };
  const okStart = cleanLobbyMsg(start, HOST, HOST);
  assert.equal(okStart.mode, 'hold');
  assert.deepEqual(okStart.pts, pts);
  assert.equal(okStart.limit, 100);
  assert.equal(okStart.dom.length, 18);
  // Hold without its points is not a match start
  assert.equal(cleanLobbyMsg({ ...start, pts: undefined }, HOST, HOST), null);
  assert.equal(cleanLobbyMsg({ ...start, pts: [[0, 0], [0, 0], [0, 0]] }, HOST, HOST), null);
  assert.equal(cleanLobbyMsg({ ...start, pts: [[0, 0, 'x'], [0, 0, 0], [0, 0, 0]] }, HOST, HOST), null);
  // a late-join snapshot has to be a real one
  assert.equal(cleanLobbyMsg({ ...start, dom: [1, 2, 3] }, HOST, HOST), null);
  // and only the host may say it
  assert.equal(cleanLobbyMsg(start, 4, HOST), null);
  // Team Deathmatch keeps its own shape (unchanged)
  const tdm = cleanLobbyMsg({ ...start, mode: 'tdm', pts: undefined, dom: undefined, limit: undefined }, HOST, HOST);
  assert.equal(tdm.mode, 'tdm');
  assert.equal(tdm.pts, undefined);
});

test('a guest can never author a Hold snapshot (the relay stamps f, and only the host may)', () => {
  const guest = 4;
  const fake = cleanMsg({ t: 'dom', d: domPayload(played()), ts: 1e6 });
  assert.equal(senderOk(fake, guest, { get: () => ({ owner: guest }) }, HOST, 'hold'), false);
  assert.equal(senderOk({ t: 'dom' }, guest, { get: () => null }, guest, 'hold'), true, 'the host of its own room may');
});

test('decode with the match points, and a mismatch of length is refused', () => {
  const st = played();
  const list = domPayload(st);
  const s = domState(list, { points: POINTS, rules: RULES });
  assert.ok(s);
  assert.equal(s.rules.limit, 5);
  assert.equal(s.rules.dur, 120);
  assert.deepEqual(s.points, POINTS);
  assert.equal(domState(list.slice(0, 10), { points: POINTS, rules: RULES }), null);
  assert.deepEqual(decode([...list], { points: POINTS, rules: RULES }).cap, st.cap);
});
