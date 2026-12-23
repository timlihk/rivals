// The 'vo' message (src/voice_wire.js) and its boundary checks (src/net_validate.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { encodeVo, acceptVo, wireKind, voSendOk } from '../src/voice_wire.js';
import { cleanMsg, senderOk } from '../src/net_validate.js';
import { Roster } from '../src/combatants.js';
import { WIRE_KINDS, VOICE_KINDS, VOICE } from '../src/config_voice.js';
import { NET_LIMITS } from '../src/config_net.js';

const HOST = 1;
function roster() {
  const R = new Roster(); R.me = 2;
  R.add({ id: 1, team: 0, kind: 'remote', owner: 1 });
  R.add({ id: 2, team: 0, kind: 'local', owner: 2 });
  R.add({ id: 101, team: 0, kind: 'bot', owner: 1, ent: { alive: true } });
  R.add({ id: 102, team: 1, kind: 'bot', owner: 2, ent: { alive: true } });
  R.add({ id: 103, team: 0, kind: 'bot', owner: 1, ent: { alive: false } });
  return R;
}

test('only perception kinds travel; positions are rounded', () => {
  assert.equal(wireKind('spot'), 0);
  assert.equal(wireKind('reload'), -1);
  assert.equal(encodeVo('reload', 101, null), null);
  const m = encodeVo('spot', 101, { x: 1.234, y: 3.06, z: -7.99 });
  assert.deepEqual(m, { t: 'vo', s: 101, k: 0, m: 0, p: [1.2, 3.1, -8] });
  assert.equal(encodeVo('spot', 101, null, 7).m, 7, 'the match id travels');
  assert.equal(encodeVo('clear', 101, null).p, undefined);
  for (let k = 0; k < WIRE_KINDS; k++) assert.equal(wireKind(VOICE_KINDS[k]), k);
});

test('boundary: shape and ranges, host only', () => {
  const ok = cleanMsg({ ...encodeVo('spot', 101, { x: 1, y: 2, z: 3 }, 7), ts: 5, extra: 'x' });
  assert.deepEqual(ok, { t: 'vo', s: 101, k: 0, m: 7, p: [1, 2, 3], ts: 5 });
  assert.equal(cleanMsg({ t: 'vo', s: 101, k: WIRE_KINDS, m: 7, ts: 5 }), null, 'a non-wire kind');
  assert.equal(cleanMsg({ t: 'vo', s: 101, k: -1, m: 7, ts: 5 }), null);
  assert.equal(cleanMsg({ t: 'vo', s: 'x', k: 0, m: 7, ts: 5 }), null);
  assert.equal(cleanMsg({ t: 'vo', s: 101, k: 0, p: [1, 2], m: 7, ts: 5 }), null);
  assert.equal(cleanMsg({ t: 'vo', s: 101, k: 0, p: [1e9, 0, 0], m: 7, ts: 5 }), null);
  assert.equal(cleanMsg({ t: 'vo', s: 101, k: 0.5, m: 7, ts: 5 }), null);
  const R = roster();
  assert.equal(senderOk(ok, HOST, R, HOST), true);
  assert.equal(senderOk(ok, 2, R, HOST), false, 'a client cannot speak for a bot');
});

const BOUNDS = { minX: -50, maxX: 50, minZ: -40, maxZ: 40 };
const ctx = (over = {}) => ({ roster: roster(), hostId: HOST, from: HOST, last: new Map(), budget: new Map(),
  now: 10, matchId: 7, live: true, bounds: BOUNDS, ...over });
const msg = (over = {}) => cleanMsg({ ...encodeVo('spot', 101, { x: 1, y: 2, z: 3 }, 7), ts: 5, ...over });

test('boundary: the match id is required and bounded; prototype keys do not survive', () => {
  assert.equal(cleanMsg({ t: 'vo', s: 101, k: 0, ts: 5 }), null, 'no match id');
  assert.equal(cleanMsg({ t: 'vo', s: 101, k: 0, m: -1, ts: 5 }), null);
  assert.equal(cleanMsg({ t: 'vo', s: 101, k: 0, m: 'x', ts: 5 }), null);
  const evil = JSON.parse('{"t":"vo","s":101,"k":0,"m":7,"ts":5,"__proto__":{"x":1},"constructor":1}');
  const c = cleanMsg(evil);
  assert.deepEqual(Object.keys(c).sort(), ['k', 'm', 's', 't', 'ts']);
  assert.equal(Object.getPrototypeOf(c), Object.prototype);
  const big = cleanMsg({ t: 'vo', s: NET_LIMITS.id, k: WIRE_KINDS - 1, m: 1e9, p: [NET_LIMITS.pos, -NET_LIMITS.pos, NET_LIMITS.pos], ts: 1e15 });
  assert.ok(big, 'the largest valid values pass the boundary');
});

test('accept: the speaker must be a living bot the host owns, at a bounded rate', () => {
  const c = ctx(), d = msg();
  assert.deepEqual(acceptVo(d, c), { kind: 'spot', speaker: 101, pos: { x: 1, y: 2, z: 3 } });
  assert.equal(acceptVo(d, { ...c, now: 10 + VOICE.wireMinGap / 2 }), null, 'too fast for one bot');
  assert.ok(acceptVo(d, { ...c, now: 10 + VOICE.wireMinGap + 0.01 }));
  assert.equal(acceptVo({ ...d, s: 102 }, ctx()), null, 'not owned by the host');
  assert.equal(acceptVo({ ...d, s: 103 }, ctx()), null, 'a dead bot does not speak');
  assert.equal(acceptVo({ ...d, s: 1 }, ctx()), null, 'a human, not a bot');
  assert.equal(acceptVo({ ...d, s: 555 }, ctx()), null, 'unknown');
  assert.equal(acceptVo({ ...d, k: 9 }, ctx()), null);
  assert.equal(acceptVo(d, ctx({ from: 2 })), null, 'only from the host (relay-stamped sender)');
});

test('accept: context: this match, live play, a position inside the map', () => {
  assert.equal(acceptVo(msg({ m: 6 }), ctx()), null, 'another match');
  assert.equal(acceptVo(msg(), ctx({ live: false })), null, 'not in live play');
  assert.equal(acceptVo(msg({ p: [500, 0, 0] }), ctx()), null, 'outside the map');
  assert.deepEqual(acceptVo(msg({ p: undefined }), ctx()).pos, null, 'no position is fine');
  assert.ok(acceptVo(msg(), ctx({ bounds: null })), 'a map without bounds: the wire box is the check');
});

test('rate: a flood from the host is cut by the per-sender budget; honest use passes', () => {
  const c = ctx();
  // honest: every bot of a full team (NET_LIMITS.roster) once per wireMinGap is far above what the director sends
  let ok = 0;
  for (let i = 0; i < 200; i++) {
    const now = 10 + i * (1 / NET_LIMITS.voRate);
    if (acceptVo(msg(), { ...c, now, last: new Map() })) ok++;
  }
  assert.equal(ok, 200, 'one message per 1 / voRate s always passes');
  const f = ctx(); let passed = 0;
  for (let i = 0; i < 1000; i++) if (acceptVo(msg(), { ...f, now: 10 + i * 1e-4, last: new Map() })) passed++;
  assert.ok(passed <= NET_LIMITS.voBurst + 1, `a flood is cut at the burst (${passed})`);
});

test('send side: the host never sends faster than the receivers accept', async () => {
  const { voSendOk } = await import('../src/voice_wire.js');
  const b = new Map(); let sent = 0;
  for (let i = 0; i < 1000; i++) if (voSendOk(b, 10 + i * 1e-3)) sent++; // 1 s of tries
  assert.ok(sent <= NET_LIMITS.voBurst + NET_LIMITS.voRate + 1, `sent ${sent}`);
});

test('send side: the start-of-match burst of spots (every bot sees every enemy at once) is never cut by the budget', async () => {
  // the pier failure: 8 bots spotting 4 enemies each inside a second spent the host's burst of 12, so a later
  // line (the one a client should hear) was not sent. The host now sends one line of a kind per team per gap.
  const { voKindOk } = await import('../src/voice_wire.js');
  const kinds = new Map(), budget = new Map();
  let sent = 0, cut = 0;
  for (let i = 0; i < 32; i++) {
    const now = 10 + i / 32;
    if (voKindOk(kinds, i % 2, 'spot', now)) { if (voSendOk(budget, now)) sent++; else cut++; }
  }
  assert.equal(cut, 0, 'no honest line refused by the budget');
  assert.equal(sent, 2, 'one spot per team');
  assert.equal(voKindOk(kinds, 0, 'spot', 10 + VOICE.wireKindGap + 0.01), true, 'the next one after the gap');
  assert.equal(voKindOk(kinds, 0, 'nadeWarn', 10.5), true, 'another kind is not held back');
});
