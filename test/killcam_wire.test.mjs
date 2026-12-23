// The kill replay's only wire field, the host's switch `kc: false` in the lobby rules, against the checklist of
// the design notes: shape (good, each bad value, prototype keys, no growth), authority (host only, through
// net_validate.js senderOk and net_validate_lobby.js cleanLobbyMsg), compatibility (an old host sends no field:
// replay on) and the context (it only decides what the victim's own page shows).
import './helpers/map_harness.mjs'; // maps.js imports embedded assets: stub them in Node
import test from 'node:test';
import assert from 'node:assert/strict';

const { cleanLobbyMsg, cleanRules } = await import('../src/net_validate_lobby.js');
const { senderOk } = await import('../src/net_validate.js');
const { killcamOn } = await import('../src/killcam_plan.js');

const HOST = 1, GUEST = 2;
const lobbyOf = (rules) => ({
  t: 'lobby', seq: 3, mode: 'tdm', map: 'pier', wx: 'random', size: 2, fill: true, diff: ['normal', 'easy'],
  rules, members: [{ id: 1, n: 'ADA', team: 0, ready: true, ver: 'B' }], bots: [], live: false, nb: 100, ts: 5,
});
const base = { kills: 25, mins: 8, ff: false };

test('shape: kc false travels, kc true or 1 means on (no field), every other value drops the message', () => {
  assert.equal(cleanLobbyMsg(lobbyOf({ ...base, kc: false }), HOST, HOST).rules.kc, false);
  assert.equal(cleanLobbyMsg(lobbyOf({ ...base, kc: 0 }), HOST, HOST).rules.kc, false);
  for (const on of [true, 1]) assert.equal('kc' in cleanLobbyMsg(lobbyOf({ ...base, kc: on }), HOST, HOST).rules, false);
  for (const bad of ['no', 2, -1, null, {}, [], 'false', NaN]) {
    assert.equal(cleanLobbyMsg(lobbyOf({ ...base, kc: bad }), HOST, HOST), null, 'kc ' + JSON.stringify(bad));
  }
});

test('shape: prototype keys and unknown keys in the rules do not survive', () => {
  const rules = JSON.parse('{"kills":25,"mins":8,"ff":false,"__proto__":{"kc":false},"constructor":{"kc":false},"x":1}');
  const out = cleanRules(rules);
  assert.ok(out, 'the known fields are still valid');
  assert.equal('kc' in out, false, 'kc from the prototype is not read');
  assert.equal(Object.hasOwn(out, '__proto__') || Object.hasOwn(out, 'constructor') || Object.hasOwn(out, 'x'), false);
  assert.equal(Object.getPrototypeOf(out), Object.prototype);
});

test('shape: the cleaned copy is never larger than four times the input plus 400 bytes', () => {
  const d = lobbyOf({ ...base, kc: false }), out = cleanLobbyMsg(d, HOST, HOST);
  assert.ok(JSON.stringify(out).length <= 4 * JSON.stringify(d).length + 400);
});

test('authority: only the host may send the rules that carry the switch', () => {
  const d = lobbyOf({ ...base, kc: false });
  assert.equal(cleanLobbyMsg(d, GUEST, HOST), null, 'a guest cannot switch the replay off for everyone');
  assert.equal(cleanLobbyMsg(d, 7, HOST), null, 'nor a stranger');
  assert.equal(senderOk(d, HOST, null, HOST), true);
  assert.equal(senderOk(d, GUEST, null, HOST), false);
  assert.equal(senderOk({ t: 'start', rules: { ...base, kc: false } }, GUEST, null, HOST), false);
});

test('compatibility and context: an old host (no field) means on; the switch only gates the victim page', () => {
  assert.equal('kc' in cleanLobbyMsg(lobbyOf(base), HOST, HOST).rules, false);
  assert.equal(killcamOn({}, cleanRules(base), 'tdm'), true);
  assert.equal(killcamOn({}, cleanRules({ ...base, kc: false }), 'tdm'), false);
  assert.equal(killcamOn({}, cleanRules(base), 'duel'), false, 'never in the duel, whatever the host says');
});
