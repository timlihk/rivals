// Co-op Survival on the wire (src/coop_wire.js, net_validate*.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { COOP, KINDS } from '../src/config_coop.js';
import { createCoop, startWave } from '../src/coop_rules.js';
import { planWave } from '../src/coop_waves.js';
import { COOP_WIRE, encode, decode, cleanCoop, fits, rateOk } from '../src/coop_wire.js';
import { cleanMsg, senderOk } from '../src/net_validate.js';

const state = () => ({
  ...startWave(createCoop(), planWave(7, { humans: 4 })), score: 4350, revives: 2, stand: 12.5,
  men: { 1: { down: true, prog: 0.42, rv: 1, by: 2, wait: 0, sc: false }, 2: { down: false, prog: 0, rv: 0, by: 0, wait: 0 }, 3: { down: false, prog: 0, rv: 3, by: 0, wait: 2 } },
  reds: { 100: 'leader', 101: 'pilot' },
});

test('a snapshot survives the trip', () => {
  const st = state(), d = decode(JSON.parse(JSON.stringify(encode(st))));
  for (const k of ['phase', 'wave', 'kind', 'left', 'total', 'score', 'stand', 'revives', 'reds']) assert.deepEqual(d[k], st[k], k);
  assert.deepEqual(d.men[1], st.men[1]);
  assert.equal(d.men[3].rv, 3);
  assert.ok(d.men[3].wait > 0);
});

test('the second chance travels: its clock, how many were used, and who stands up by it', () => {
  const st = { ...state(), again: 2.5, chance: 1, men: { 1: { down: false, prog: 0, rv: 2, by: 0, wait: 3, sc: true }, 2: { down: false, prog: 0, rv: 1, by: 0, wait: 3, sc: false } } };
  const d = decode(JSON.parse(JSON.stringify(encode(st))));
  assert.equal(d.again, 2.5);
  assert.equal(d.chance, 1);
  assert.equal(d.men[1].sc, true);
  assert.ok(d.men[1].wait > 0);
  assert.equal(d.men[2].sc, false);
  assert.equal(decode(encode(createCoop())).again, 0);
});

test('the biggest state still fits the format', () => {
  const men = Object.fromEntries([1, 2, 3, 4].map((id) => [id, { down: true, prog: 1, rv: 9e9, by: 1, wait: 0 }]));
  const st = { ...createCoop(), phase: 1, wave: COOP.waveMax, left: COOP.size.max, total: COOP.size.max, score: 9e9, stand: 999, clock: 999, men, reds: Object.fromEntries([100, 101, 102, 103].map((id, i) => [id, KINDS[i]])) };
  assert.ok(cleanCoop(encode(st)));
  assert.ok(JSON.stringify(encode(st)).length < 260);
});

test('anything else is refused', () => {
  const good = encode(state()), bad = (i, v) => { const d = [...good]; d[i] = v; return d; };
  for (const d of [null, {}, [], good.slice(1), [...good, 0], bad(0, 1), bad(0, 2), bad(1, 4), bad(1, -1), bad(2, 1000), bad(2, 1.5), bad(3, 9), bad(4, 999), bad(7, 1e9), bad(7, NaN), bad(11, 4), bad(12, 101), bad(31, 9), bad(38, 2), bad(39, '0'), bad(40, 3), bad(41, 1001), bad(42, 9), bad(43, 30001), bad(45, 0.5), bad(46, -1), bad(46, 120001), bad(47, 10)]) assert.equal(cleanCoop(d), null, JSON.stringify(d));
  assert.equal(good.length, COOP_WIRE.len);
});

test('only this match, only newer, only people in the game', () => {
  const v = encode(state()), has = (id) => [1, 2, 3, 100, 101].includes(id), o = { m: 5, id: 5, ts: 100, lastTs: 90, has };
  assert.equal(fits(v, o), true);
  assert.equal(fits(v, { ...o, m: 4 }), false);
  assert.equal(fits(v, { ...o, ts: 80 }), false);
  assert.equal(fits(v, { ...o, has: (id) => id !== 101 }), false);
  const b = new Map(); let ok = 0;
  for (let i = 0; i < 200; i++) if (rateOk(b, 1, 1000)) ok++;
  assert.ok(ok > 5 && ok < 60, 'a flood is cut: ' + ok);
});

test('the boundary takes a co-op snapshot from the host only', () => {
  const m = { t: 'coop', d: encode(state()), m: 3, ts: 1000 };
  assert.deepEqual(cleanMsg({ ...m })?.d, m.d);
  assert.ok(!cleanMsg({ ...m, d: [1, 2, 3] }));
  const roster = { teamOf: () => 0 };
  assert.ok(senderOk(m, 1, roster, 1, 'coop'));
  assert.ok(!senderOk(m, 2, roster, 1, 'coop'));
});
