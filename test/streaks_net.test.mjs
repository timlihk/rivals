// Kill-streak messages against the design notes: the cleaner ('ks', 'ku'), who may send them, the reward
// weapons' damage caps and hit costs, and the rate limits (a flood is cut, honest use passes).
import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanMsg, senderOk, maxDamage } from '../src/net_validate.js';
import { shotCost } from '../src/net_rate.js';
import { encodeKs, cleanKs } from '../src/streaks_wire.js';
import { request } from '../src/streaks_host.js';
import { NET_LIMITS as L } from '../src/config_net.js';
import { STRIKE, SENTRY, STREAK_NET } from '../src/config_streaks.js';

const turret = (i) => ({ id: i, owner: i, team: i % 2, x: 1, y: 0, z: 2, yaw: 0.5, aim: 0.4, pitch: 0, hp: 100, left: 30, tgt: 0, firing: false, spot: 0 });
const crate = (i) => ({ id: 50 + i, owner: i, team: 0, x: 3, y: 0, z: 4, age: 1, used: Array.from({ length: L.ksUsed }, (_, k) => k + 1) });
const strike = (i) => ({ id: 90 + i, owner: i, team: 1, x: 5, y: 0, z: 6, yaw: 1, t0: 1e12 });
const fullState = () => ({ seq: 7, rows: Object.fromEntries(Array.from({ length: L.ksRows }, (_, i) => [i + 1, { n: 5, t3: true, t5: true }])),
  turrets: Array.from({ length: L.ksTurrets }, (_, i) => turret(i + 1)), crates: Array.from({ length: L.ksCrates }, (_, i) => crate(i + 1)),
  strikes: Array.from({ length: L.ksStrikes }, (_, i) => strike(i + 1)) });
const ks = (d) => ({ t: 'ks', m: 3, d, ts: 1e12 });

test('ks: the largest honest snapshot passes and stays small; one entry over a cap refuses it whole', () => {
  const d = encodeKs(fullState()), c = cleanMsg(ks(d));
  assert.ok(c && c.d.t.length === L.ksTurrets && c.d.c[0].used.length === L.ksUsed);
  assert.ok(JSON.stringify(c).length < 4 * JSON.stringify(ks(d)).length + 400);
  for (const k of ['p', 't', 'c', 'a']) assert.equal(cleanKs({ ...d, [k]: [...d[k], d[k][0]] }), null, k + ' over its cap');
  assert.equal(cleanKs({ ...d, c: [[...d.c[0].slice(0, 7), [...d.c[0][7], 1]]] }), null, 'a used list over its cap');
});

test('ks: every bad field drops the snapshot; unknown and prototype keys do not survive', () => {
  const d = encodeKs(fullState());
  const bad = [
    { ...d, q: -1 }, { ...d, q: 1.5 }, { ...d, p: 'x' }, { ...d, p: [[0, 1, 0]] }, { ...d, p: [[1, 100, 0]] }, { ...d, p: [[1, 1, 4]] },
    { ...d, t: [[...d.t[0].slice(0, 3), NaN, ...d.t[0].slice(4)]] }, { ...d, t: [[...d.t[0].slice(0, 9), SENTRY.hp + 1, ...d.t[0].slice(10)]] },
    { ...d, t: [[d.t[0][0], L.id + 1, ...d.t[0].slice(2)]] }, { ...d, t: [d.t[0].slice(0, 13)] }, { ...d, t: [[...d.t[0].slice(0, 2), 2, ...d.t[0].slice(3)]] },
    { ...d, c: [[...d.c[0].slice(0, 3), L.pos + 1, ...d.c[0].slice(4)]] }, { ...d, c: [[...d.c[0].slice(0, 7), ['1']]] },
    { ...d, a: [[...d.a[0].slice(0, 7), -5]] }, { ...d, a: [[...d.a[0].slice(0, 6), Infinity, d.a[0][7]]] },
  ];
  for (const b of bad) assert.equal(cleanMsg(ks(b)), null, JSON.stringify(b).slice(0, 80));
  assert.equal(cleanMsg({ t: 'ks', m: -1, d, ts: 1 }), null, 'match id');
  const evil = JSON.parse('{"q":1,"p":[],"t":[],"c":[],"a":[],"__proto__":{"x":1},"constructor":1,"extra":2}');
  const c = cleanKs(evil);
  assert.deepEqual(Object.keys(c).sort(), ['a', 'c', 'p', 'q', 't']);
  assert.equal(({}).x, undefined);
});

test('ku: kinds, ranges and types; unknown fields dropped', () => {
  assert.deepEqual(cleanMsg({ t: 'ku', k: 'strike', p: [1, 2, 3], y: 0.5, ts: 1, zzz: 1 }), { t: 'ku', k: 'strike', p: [1, 2, 3], y: 0.5, ts: 1 });
  for (const b of [{ k: 'nuke' }, { k: 'strike', p: [1, 2] }, { k: 'strike', p: [1e9, 0, 0] }, { k: 'take', i: 0 }, { k: 'take', i: 'a' },
    { k: 'hurt', dmg: -1 }, { k: 'hurt', dmg: 1e9 }, { k: 'hurt', w: 'laser' }, { k: 'hurt', o: L.id + 1 }, { k: 'strike', y: NaN }]) {
    assert.equal(cleanMsg({ t: 'ku', ts: 1, ...b }), null, JSON.stringify(b));
  }
});

test('who may send: ks the host only; ku a member about itself; sentry hits the host only', () => {
  const roster = { get: (id) => ({ 1: { owner: 1 }, 2: { owner: 2 }, 100: { owner: 1 } })[id] || null };
  const d = cleanMsg(ks(encodeKs(fullState())));
  assert.equal(senderOk(d, 1, roster, 1), true);
  assert.equal(senderOk(d, 2, roster, 1), false, 'a guest');
  assert.equal(senderOk({ t: 'ku', k: 'crate', ts: 1 }, 2, roster, 1), true);
  assert.equal(senderOk({ t: 'ku', k: 'crate', ts: 1 }, 7, roster, 1), false, 'a stranger');
  const hit = (w, s) => ({ t: 'hit', v: 2, s, l: 1, dmg: 9, w, x: 0, z: 0, ts: 1 });
  assert.equal(senderOk(hit('sentry', 2), 1, roster, 1), true, 'the host for any owner');
  assert.equal(senderOk(hit('sentry', 2), 2, roster, 1), false, 'never the owner itself');
  assert.equal(senderOk(hit('airstrike', 2), 2, roster, 1), true, 'the caller owns its shells');
  assert.equal(senderOk(hit('airstrike', 2), 1, roster, 1), false);
});

test('reward weapons: damage caps and hit costs', () => {
  assert.ok(maxDamage('airstrike') >= STRIKE.dmg && maxDamage('airstrike') < STRIKE.dmg * 1.1);
  assert.ok(maxDamage('sentry') >= SENTRY.dmg && maxDamage('sentry') < SENTRY.dmg * 1.1);
  assert.ok(Math.abs(shotCost('airstrike', STRIKE.dmg) - STRIKE.gap) < 0.01);
  assert.ok(Math.abs(shotCost('sentry', SENTRY.dmg) - SENTRY.interval) < 0.01);
  // an honest sentry stream (a round every interval, all hitting) costs about 1 s per s: inside the hit budget
  assert.ok(shotCost('sentry', SENTRY.dmg) / SENTRY.interval <= L.hitRate);
  assert.equal(cleanMsg({ t: 'hit', v: 2, s: 1, l: 1, dmg: 50, w: 'airstrike', x: 0, z: 0, pressure: 0.5, ts: 1 }).w, 'airstrike');
});

function host() {
  const mk = (id, team) => ({ id, team, kind: id >= 100 ? 'bot' : 'remote', ent: { alive: true, yaw: 0, body: { x: 0, y: 0, z: 0 }, eyePos: (o) => o.set(0, 1.6, 0) } });
  const list = [mk(1, 0), mk(2, 1)];
  const g = { isHost: true, time: 100, myId: 1, roster: { list, me: 1, get: (id) => list.find((c) => c.id === id) || null, teamOf: (id) => list.find((c) => c.id === id)?.team ?? -1 }, physics: null };
  const turrets = [{ id: 9, owner: 1, team: 0, x: 0, y: 0, z: -5, yaw: 0, aim: 0, pitch: 0, hp: 1e6, left: 30, tgt: 0, firing: false, spot: 0 }];
  return { g, S: { rows: {}, seq: 0, turrets, crates: [], strikes: [] }, lastReq: new Map(), reqBudget: new Map(), hurtBudget: new Map(), botMemo: new Map(), nextId: 0, now: () => g.time * 1000 };
}

test('rate: a flood of requests is cut, honest use passes; strangers are refused before any budget', () => {
  const sk = host();
  let rate = 0;
  for (let i = 0; i < 100; i++) if (request(sk, 2, { k: 'take', i: 1 }) === 'rate') rate++;
  assert.ok(rate >= 100 - L.kuBurst, `flood cut (${rate} of 100 refused)`);
  const sk2 = host();
  for (let i = 0; i < 20; i++) { sk2.g.time += 0.5; assert.notEqual(request(sk2, 2, { k: 'take', i: 1 }), 'rate', 'a take every 0.5 s'); }
  assert.equal(request(sk2, 55, { k: 'crate' }), 'who');
  assert.equal(sk2.reqBudget.size, 1, 'one budget entry per member');
  sk2.g.time += STREAK_NET.reqGap / 2;
  assert.equal(request(sk2, 2, { k: 'crate' }), 'held');
  sk2.g.time += STREAK_NET.reqGap / 4;
  assert.equal(request(sk2, 2, { k: 'crate' }), 'rate', 'uses spaced reqGap apart');
});

test('rate: damage to a sentry is limited to what the named weapon can fire', () => {
  const sk = host();
  let ok = 0;
  for (let i = 0; i < 200; i++) if (request(sk, 2, { k: 'hurt', o: 1, s: 2, dmg: 36, w: 'ar' }) === 'ok') ok++;
  const most = Math.ceil(L.hitBurst / shotCost('ar', 36)) + 1;
  assert.ok(ok <= most && ok < 200, `200 instant KR-7 hits: ${ok} accepted (at most ${most}: the hit budget's burst of ${L.hitBurst} s)`);
  const sk2 = host();
  let refused = 0;
  for (let i = 0; i < 100; i++) { sk2.g.time += 0.1; if (request(sk2, 2, { k: 'hurt', o: 1, s: 2, dmg: 36, w: 'ar' }) !== 'ok') refused++; }
  assert.equal(refused, 0, 'a KR-7 burst at its real rate is never refused');
});
