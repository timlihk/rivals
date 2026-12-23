// Hostile and boundary input for the in-match message boundary (src/net_validate.js).
// test/net_validate.test.mjs covers the shapes and the ranges; this file pushes the same boundary with
// input a real attacker would send: non-finite numbers, wrong types, oversized lists, prototype-pollution
// keys, and checks the invariants the rest of the net code relies on (nothing mutated, no extra fields,
// caps that hold whatever the input size, maxDamage never below a weapon's own worst hit).
import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanMsg, senderOk, maxDamage, LOBBY_TYPES, ST_DEFAULTS } from '../src/net_validate.js';
import { NetSync } from '../src/net_sync.js';
import { NET_LIMITS as L } from '../src/config_net.js';
import { Roster } from '../src/combatants.js';
import { WEAPONS, GRENADE } from '../src/config.js';

const NOW = 1.7e12;
const st = (o = {}) => ({ t: 'st', x: 0, y: 0, z: 0, yaw: 0, w: 'ar', l: 0, ts: NOW, ...o });
const hit = (o = {}) => ({ t: 'hit', v: 2, s: 1, l: 0, dmg: 10, w: 'ar', x: 0, z: 0, ts: NOW, ...o });
const fire = (o = {}) => ({ t: 'fire', w: 'ar', m: [0, 1, 0], e: [], s: 1, ts: NOW, ...o });
const proj = (o = {}) => ({ t: 'proj', k: 'rocket', w: 'bazooka', p: [0, 1, 0], v: [0, 0, -1], id: 1, s: 1, ts: NOW, ...o });

// the wire format of every in-match type: keys a cleaned message may carry (t plus the schema fields)
const WIRE = {
  st: ['t', 'x', 'y', 'z', 'yaw', 'w', 'l', 'ts', 'vx', 'vy', 'vz', 'pitch', 'g', 'hp', 'a', 'fx', 'rl', 'mv', 'r', 'pg'],
  fire: ['t', 'w', 'm', 'e', 's', 'ts'],
  proj: ['t', 'k', 'w', 'p', 'v', 'id', 's', 'ts', 'tg'],
  nade: ['t', 'p', 'v', 'id', 's', 'ts', 'k'],
  stk: ['t', 'p', 'v', 'id', 's', 'ts'],
  boom: ['t', 'id', 'p', 's', 'ts'],
  pboom: ['t', 'id', 'p', 's', 'ts'],
  stkb: ['t', 'id', 'p', 's', 'ts'],
  hit: ['t', 'v', 's', 'l', 'dmg', 'w', 'x', 'z', 'ts', 'head', 'lethal', 'vt', 'r'],
  kill: ['t', 'v', 's', 'ts', 'l', 'w', 'head', 'lethal', 'r', 'info'],
  dead: ['t', 'v', 's', 'ts', 'l', 'r', 'info'],
  start: ['t', 'id', 'map', 'ts', 'wx', 'ws', 'mode', 'roster', 't0', 'dur', 'rules', 'sc'],
  round: ['t', 'n', 'flip', 'ia', 'ib', 'ts'],
  end: ['t', 'w', 'ts', 'n', 'timeout', 'info'],
  ver: ['t', 'v', 'ts'],
  dx: ['t', 'r', 'ts', 'i', 's', 'p', 'a'],
  again: ['t', 'ts'],
  quit: ['t', 'ts'],
  ps: ['t', 'ts', 'sh', 'hi', 'hd', 'dm'],
  S: ['t', 'ts', 'a'],
};

// ------------------------------------------------------------------ what is not a message at all
test('cleanMsg: anything that is not a tagged object is dropped', () => {
  for (const bad of [null, undefined, 0, 1, -1, NaN, Infinity, '', 'st', true, false, [], [1, 2], Symbol('x'), 12n, () => {}]) {
    assert.equal(cleanMsg(bad), null, `${String(bad)}`);
  }
});

test('cleanMsg: t must be an own string naming a known type', () => {
  for (const t of [undefined, null, 0, 1, true, {}, [], ['st'], { toString: () => 'st' }]) {
    assert.equal(cleanMsg({ ...st(), t }), null, `t = ${JSON.stringify(t)}`);
  }
  for (const t of ['ST', 'St', ' st', 'st ', 'st\u0000', 'sts', 'unknown', '', 'ps ', 'S ']) {
    assert.equal(cleanMsg({ ...st(), t }), null, `t = ${JSON.stringify(t)}`);
  }
});

test('cleanMsg: inherited and prototype-ish type names are not types', () => {
  for (const t of ['__proto__', 'constructor', 'prototype', 'toString', 'valueOf', 'hasOwnProperty', 'isPrototypeOf', 'propertyIsEnumerable']) {
    assert.equal(cleanMsg({ ...st(), t }), null, `t = ${t}`);
    assert.equal(cleanMsg({ t, x: 0, y: 0, z: 0, yaw: 0, w: 'ar', l: 0, ts: NOW }), null, `bare t = ${t}`);
  }
});

// ------------------------------------------------------------------ numbers
test('cleanMsg: every numeric field rejects NaN, +-Infinity and numeric strings', () => {
  const REQUIRED = { st: ['x', 'y', 'z', 'yaw', 'l', 'ts'], hit: ['dmg', 'x', 'z', 'v', 's', 'l', 'ts'] };
  const OPTIONAL = { st: ['vx', 'vy', 'vz', 'pitch', 'hp', 'fx', 'r', 'pg'], hit: ['vt', 'r'] };
  const base = { st, hit };
  const BAD = [NaN, Infinity, -Infinity, '1', '0', '', true, false, {}, [], [1], 1n, () => 1];
  for (const [type, fields] of Object.entries(REQUIRED)) {
    for (const f of fields) {
      for (const bad of [...BAD, null, undefined]) assert.equal(cleanMsg(base[type]({ [f]: bad })), null, `${type}.${f} = ${String(bad)}`);
      // the same value on a copy without the key at all
      const raw = base[type](); delete raw[f];
      assert.equal(cleanMsg(raw), null, `${type}.${f} missing`);
    }
  }
  for (const [type, fields] of Object.entries(OPTIONAL)) {
    for (const f of fields) {
      for (const bad of BAD) assert.equal(cleanMsg(base[type]({ [f]: bad })), null, `${type}.${f} = ${String(bad)}`);
      // null and undefined mean "not sent": the message lives on with the field's default (or without it)
      for (const absent of [null, undefined]) assert.ok(cleanMsg(base[type]({ [f]: absent })), `${type}.${f} = ${String(absent)}`);
    }
  }
});

test('cleanMsg: coordinates accept the limit and refuse one step past it', () => {
  for (const f of ['x', 'y', 'z']) {
    assert.ok(cleanMsg(st({ [f]: L.pos })), `${f} = +${L.pos}`);
    assert.ok(cleanMsg(st({ [f]: -L.pos })), `${f} = -${L.pos}`);
    assert.equal(cleanMsg(st({ [f]: L.pos + 0.0001 })), null, `${f} past the limit`);
    assert.equal(cleanMsg(st({ [f]: -L.pos - 0.0001 })), null, `${f} past the limit`);
    assert.equal(cleanMsg(st({ [f]: 1e300 })), null);
  }
  for (const f of ['vx', 'vy', 'vz']) {
    assert.ok(cleanMsg(st({ [f]: L.vel })));
    assert.equal(cleanMsg(st({ [f]: L.vel + 0.0001 })), null);
    assert.equal(cleanMsg(st({ [f]: -L.vel - 0.0001 })), null);
  }
  assert.ok(cleanMsg(st({ yaw: L.yaw })) && cleanMsg(st({ yaw: -L.yaw })));
  assert.equal(cleanMsg(st({ yaw: L.yaw + 1 })), null);
  assert.ok(cleanMsg(st({ pitch: L.pitch })) && cleanMsg(st({ pitch: -L.pitch })));
  assert.equal(cleanMsg(st({ pitch: L.pitch + 0.0001 })), null);
  assert.ok(cleanMsg(st({ hp: 0 })) && cleanMsg(st({ hp: L.hp })));
  assert.equal(cleanMsg(st({ hp: L.hp + 1 })), null);
  assert.equal(cleanMsg(st({ hp: -0.001 })), null, 'hp is not negative');
  assert.ok(cleanMsg(st({ l: 0 })) && cleanMsg(st({ l: L.life })));
  assert.equal(cleanMsg(st({ l: L.life + 1 })), null);
  assert.equal(cleanMsg(st({ l: -1 })), null);
  assert.equal(cleanMsg(st({ l: 1.5 })), null, 'the life counter is a whole number');
  assert.ok(cleanMsg(st({ fx: 0 })) && cleanMsg(st({ fx: L.fx, rl:0 })));
  assert.equal(cleanMsg(st({ fx: L.fx + 1 })), null);
  assert.equal(cleanMsg(st({ fx: -1 })), null);
  assert.ok(cleanMsg(st({ pg: 0 })) && cleanMsg(st({ pg: L.ping - 1 })));
  assert.ok(cleanMsg(st({ pg: L.ping })), 'the boundary itself is inside the range');
  assert.equal(cleanMsg(st({ pg: L.ping + 1 })), null);
  assert.equal(cleanMsg(st({ pg: -1 })), null);
});

test('cleanMsg: bit and boolean fields take only 0, 1, true and false', () => {
  for (const f of ['g', 'a']) {
    for (const ok of [0, 1, true, false]) assert.ok(cleanMsg(st({ [f]: ok })), `${f} = ${ok}`);
    for (const bad of [2, -1, 0.5, '0', '1', null, {}, [], 1.0 + Number.EPSILON]) {
      if (bad === null) continue; // null means "absent" for an optional field
      assert.equal(cleanMsg(st({ [f]: bad })), null, `${f} = ${String(bad)}`);
    }
  }
  for (const f of ['head', 'lethal']) {
    for (const ok of [0, 1, true, false]) assert.ok(cleanMsg(hit({ [f]: ok })), `${f} = ${ok}`);
    for (const bad of [2, -1, 'true', {}, []]) assert.equal(cleanMsg(hit({ [f]: bad })), null, `${f} = ${String(bad)}`);
  }
});

test('cleanMsg: a vector is exactly three finite numbers inside the limit', () => {
  const bad = [[], [0, 0], [0, 0, 0, 0], [0, 0, NaN], [0, 0, Infinity], ['0', 0, 0], [0, 0, null], [0, 0, undefined], 'abc', { 0: 0, 1: 0, 2: 0, length: 3 }, 0, null, true];
  for (const b of bad) assert.equal(cleanMsg(st({ x: 0, y: 0, z: 0 }) && fire({ m: b })), null, `m = ${JSON.stringify(b)}`);
  assert.equal(cleanMsg(proj({ v: [0, 0, L.vel + 1] })), null);
  assert.ok(cleanMsg(proj({ v: [L.vel, -L.vel, 0] })));
  assert.equal(cleanMsg(proj({ p: [0, 0, L.pos + 1] })), null);
  // a three-element array of numbers is copied, never aliased
  const m = [1, 2, 3], out = cleanMsg(fire({ m }));
  assert.deepEqual(out.m, m);
  assert.notEqual(out.m, m);
});

// ------------------------------------------------------------------ ids, weapons, strings
test('cleanMsg: combatant ids are whole numbers 0..NET_LIMITS.id, object ids 0..objId', () => {
  for (const f of ['v', 's']) {
    assert.ok(cleanMsg(hit({ [f]: 0 })), `${f} = 0 (nobody)`);
    assert.ok(cleanMsg(hit({ [f]: L.id })));
    assert.equal(cleanMsg(hit({ [f]: L.id + 1 })), null);
    assert.equal(cleanMsg(hit({ [f]: -1 })), null);
    assert.equal(cleanMsg(hit({ [f]: 1.5 })), null);
    assert.equal(cleanMsg(hit({ [f]: '1' })), null);
  }
  assert.ok(cleanMsg(proj({ id: 0 })) && cleanMsg(proj({ id: L.objId })));
  assert.equal(cleanMsg(proj({ id: L.objId + 1 })), null);
  assert.equal(cleanMsg(proj({ id: -1 })), null);
});

test('cleanMsg: weapon ids must be known; a hit may also name the frag', () => {
  for (const id of Object.keys(WEAPONS)) assert.ok(cleanMsg(st({ w: id })), id);
  for (const bad of ['grenade', 'GR', 'ar ', '', 'toString', '__proto__', 'constructor', 0, 1, null, {}, ['ar']]) {
    assert.equal(cleanMsg(st({ w: bad })), null, `st.w = ${String(bad)}`);
  }
  for (const id of Object.keys(WEAPONS)) assert.ok(cleanMsg(hit({ w: id })), `hit.w = ${id}`);
  assert.ok(cleanMsg(hit({ w: 'grenade' })), 'a frag hit');
  for (const bad of ['frag', 'nade', 'ar ', '']) assert.equal(cleanMsg(hit({ w: bad })), null, `hit.w = ${bad}`);
});

test('cleanMsg: strings are capped by length, not by content', () => {
  assert.ok(cleanMsg({ t: 'ver', v: 'a'.repeat(L.str), ts: NOW }));
  assert.equal(cleanMsg({ t: 'ver', v: 'a'.repeat(L.str + 1), ts: NOW }), null);
  assert.equal(cleanMsg({ t: 'ver', v: 123, ts: NOW }), null);
  assert.equal(cleanMsg({ t: 'ver', v: ['a'], ts: NOW }), null);
  assert.ok(cleanMsg({ t: 'start', id: 1, map: 'x'.repeat(L.str), ts: NOW }));
  assert.equal(cleanMsg({ t: 'start', id: 1, map: 'x'.repeat(L.str + 1), ts: NOW }), null);
});

// ------------------------------------------------------------------ lists
test('cleanMsg: a fire message carries at most NET_LIMITS.ends end points, all or nothing', () => {
  const e = (n, f = () => [0, 1, 0]) => Array.from({ length: n }, (_, i) => f(i));
  assert.ok(cleanMsg(fire({ e: e(L.ends) })), 'exactly the cap');
  assert.equal(cleanMsg(fire({ e: e(L.ends + 1) })), null, 'one over the cap');
  assert.equal(cleanMsg(fire({ e: e(100000) })), null, 'a huge list');
  assert.equal(cleanMsg(fire({ e: e(3, (i) => (i === 1 ? [0, 0, NaN] : [0, 1, 0])) })), null, 'one bad end point drops the message');
  assert.equal(cleanMsg(fire({ e: e(3, (i) => (i === 2 ? [0, 0] : [0, 1, 0])) })), null);
  assert.equal(cleanMsg(fire({ e: 'nope' })), null);
  assert.equal(cleanMsg(fire({ e: { length: 3, 0: [0, 1, 0], 1: [0, 1, 0], 2: [0, 1, 0] } })), null, 'an array-like is not an array');
  assert.deepEqual(cleanMsg(fire({ e: [] })).e, []);
});

test('cleanMsg: the bot bundle keeps at most NET_LIMITS.bundle states and drops the bad ones', () => {
  const bot = (i, o = {}) => ({ i, x: 0, y: 0, z: 0, yaw: 0, w: 'ar', l: 0, ...o });
  const S = (a) => ({ t: 'S', ts: NOW, a });
  assert.equal(cleanMsg(S([])), null, 'an empty bundle is dropped');
  assert.equal(cleanMsg(S(null)), null);
  assert.equal(cleanMsg(S({ 0: bot(100), length: 1 })), null);
  assert.equal(cleanMsg(S([bot(100)])).a.length, 1);
  // more than the cap: the message survives, capped (the loop never walks the whole input)
  const many = cleanMsg(S(Array.from({ length: 5000 }, (_, i) => bot(100 + (i % 900)))));
  assert.ok(many, 'a huge bundle is capped, not dropped');
  assert.equal(many.a.length, L.bundle);
  // every entry is stamped with the bundle clock and carries the state defaults
  const one = cleanMsg(S([bot(100, { hp: 55 })]));
  assert.equal(one.a[0].ts, NOW);
  assert.equal(one.a[0].hp, 55);
  for (const k of Object.keys(ST_DEFAULTS)) assert.ok(k in one.a[0], `default ${k}`);
  // bad entries are dropped one by one
  const mixed = cleanMsg(S([bot(100), bot(99), bot(1000), bot(100, { w: 'nope' }), bot(100, { x: NaN }), bot(101), null, 'x', []]));
  assert.deepEqual(mixed.a.map((b) => b.i), [100, 101]);
  // an entry missing a required field is dropped
  for (const miss of ['x', 'y', 'z', 'yaw', 'w', 'l', 'i']) {
    const b = bot(100); delete b[miss];
    assert.equal(cleanMsg(S([b, bot(101)])).a.length, 1, `missing ${miss}`);
  }
  assert.equal(cleanMsg({ t: 'S', ts: 'x', a: [bot(100)] }), null);
  assert.equal(cleanMsg({ t: 'S', ts: NOW, a: [bot(100)], extra: 1 }).extra, undefined, 'no extra fields');
});

test('cleanMsg: a start roster keeps at most NET_LIMITS.roster entries, bad ones dropped', () => {
  const m = (id, o = {}) => ({ id, team: 0, ...o });
  const start = (roster, o = {}) => ({ t: 'start', id: 1, map: 'pier', ts: NOW, mode: 'tdm', roster, ...o });
  const big = cleanMsg(start(Array.from({ length: 4000 }, (_, i) => m(1 + (i % 900)))));
  assert.ok(big && big.roster.length <= L.roster, 'capped');
  assert.equal(cleanMsg(start([m(0)])), null, 'a tdm start needs a roster');
  assert.equal(cleanMsg(start([])), null);
  assert.equal(cleanMsg(start([m(1), m(1000), m(2, { team: 2 }), m(3, { team: 0.5 }), 'x', null, []])).roster.length, 1);
  assert.deepEqual(cleanMsg(start([m(1, { n: 'BOB' })])).roster[0], { id: 1, team: 0, n: 'BOB', bot: 0 });
  assert.equal(cleanMsg(start([m(1, { n: 'x'.repeat(L.name + 1) })])), null, 'an over-long name drops the whole start');
  // a duel start needs no roster
  assert.ok(cleanMsg({ t: 'start', id: 1, map: 'pier', ts: NOW }));
});

// ------------------------------------------------------------------ info, defaults, extras
test('cleanMsg: a kill info is cleaned field by field, never dropped whole', () => {
  const kill = (info) => ({ t: 'kill', v: 2, s: 1, ts: NOW, info });
  assert.deepEqual(cleanMsg(kill({ weapon: 'ar', head: 1, lethal: 0, timeout: true, self: false, by: 1 })).info,
    { weapon: 'ar', head: true, lethal: false, timeout: true, self: false, by: 1 });
  assert.deepEqual(cleanMsg(kill({ weapon: 'nope', head: 'yes', by: -3 })).info, {}, 'bad fields leave, the message stays');
  assert.deepEqual(cleanMsg(kill({ weapon: 'ar', junk: 1, __proto__: { polluted: 1 } })).info, { weapon: 'ar' });
  // null / undefined / absent: the optional field is simply not there
  for (const absent of [null, undefined]) assert.equal(cleanMsg(kill(absent)).info, undefined, `info = ${String(absent)}`);
  assert.equal(cleanMsg({ t: 'kill', v: 2, s: 1, ts: NOW }).info, undefined, 'no info field at all');
  // a present but wrong-typed info drops the message
  for (const bad of [0, 'x', [], [1], true, 12n]) assert.equal(cleanMsg(kill(bad)), null, `info = ${String(bad)}`);
  assert.deepEqual(cleanMsg(kill({})).info, {}, 'an empty info is kept');
});

test('cleanMsg: a cleaned message has only the fields of its type, and never the sender\'s object', () => {
  for (const [type, keys] of Object.entries(WIRE)) {
    const sample = {
      st, fire, proj, hit,
      nade: () => ({ t: 'nade', p: [0, 1, 0], v: [0, 0, -1], id: 1, s: 1, ts: NOW }),
      stk: () => ({ t: 'stk', p: [0, 1, 0], v: [0, 0, -1], id: 1, s: 1, ts: NOW }),
      boom: () => ({ t: 'boom', id: 1, p: [0, 1, 0], s: 1, ts: NOW }),
      pboom: () => ({ t: 'pboom', id: 1, p: [0, 1, 0], s: 1, ts: NOW }),
      stkb: () => ({ t: 'stkb', id: 1, p: [0, 1, 0], s: 1, ts: NOW }),
      kill: () => ({ t: 'kill', v: 2, s: 1, ts: NOW }),
      dead: () => ({ t: 'dead', v: 2, s: 1, ts: NOW }),
      start: () => ({ t: 'start', id: 1, map: 'pier', ts: NOW }),
      round: () => ({ t: 'round', n: 1, flip: false, ia: 0, ib: 0, ts: NOW }),
      end: () => ({ t: 'end', w: 'host', ts: NOW }),
      ver: () => ({ t: 'ver', v: '1', ts: NOW }),
      dx: () => ({ t: 'dx', r: 1, ts: NOW }),
      again: () => ({ t: 'again', ts: NOW }),
      quit: () => ({ t: 'quit', ts: NOW }),
      ps: () => ({ t: 'ps', ts: NOW, sh: 0, hi: 0, hd: 0 }),
      S: () => ({ t: 'S', ts: NOW, a: [{ i: 100, x: 0, y: 0, z: 0, yaw: 0, w: 'ar', l: 0 }] }),
    }[type]();
    const raw = { ...sample, junk: 1, another: [1, 2, 3], __proto__: { polluted: true } };
    const out = cleanMsg(raw);
    assert.ok(out, type);
    assert.notEqual(out, raw, `${type}: a new object`);
    assert.equal(out.t, type);
    for (const k of Object.keys(out)) assert.ok(keys.includes(k), `${type}.${k} is not part of the wire format`);
    assert.equal(out.junk, undefined);
    assert.equal(out.another, undefined);
    assert.equal({}.polluted, undefined, 'the prototype is clean');
  }
});

test('cleanMsg: optional state fields left out come back as the shared defaults', () => {
  const out = cleanMsg({ t: 'st', x: 1, y: 2, z: 3, yaw: 0.5, w: 'ar', l: 4, ts: NOW });
  for (const [k, v] of Object.entries(ST_DEFAULTS)) assert.equal(out[k], v, k);
  assert.equal(out.r, undefined, 'no round in a trimmed team state');
  assert.equal(out.pg, undefined);
  // an explicit null / undefined optional field is the same as leaving it out
  const nul = cleanMsg({ t: 'st', x: 1, y: 2, z: 3, yaw: 0.5, w: 'ar', l: 4, ts: NOW, hp: null, g: undefined, r: null, pg: null });
  assert.equal(nul.hp, ST_DEFAULTS.hp);
  assert.equal(nul.g, ST_DEFAULTS.g);
  assert.equal(nul.r, undefined);
  assert.equal(nul.pg, undefined);
  // a hit's own defaults
  const h = cleanMsg({ t: 'hit', v: 2, s: 1, l: 0, dmg: 10, w: 'ar', x: 0, z: 0, ts: NOW });
  assert.equal(h.head, false);
  assert.equal(h.lethal, false);
});

test('cleanMsg: does not mutate its input and is deterministic', () => {
  const raw = { t: 'hit', v: 2, s: 1, l: 3, dmg: 12.5, w: 'ar', x: 1, z: 2, ts: NOW, info: { weapon: 'ar' } };
  const before = JSON.stringify(raw);
  const a = cleanMsg(raw), b = cleanMsg(raw);
  assert.equal(JSON.stringify(raw), before, 'input untouched');
  assert.deepEqual(a, b);
  const list = { t: 'fire', w: 'shotgun', m: [0, 1, 0], e: [[1, 1, 1], [2, 2, 2]], s: 1, ts: NOW };
  const snap = JSON.stringify(list);
  cleanMsg(list);
  assert.equal(JSON.stringify(list), snap);
});

test('cleanMsg: lobby types and a team end pass through as the lobby code\'s to check', () => {
  for (const t of LOBBY_TYPES) {
    const raw = { t, anything: [1, 2, 3], nested: { deep: true } };
    assert.equal(cleanMsg(raw), raw, t);
  }
  const end = { t: 'end', mode: 'tdm', win: 0, sc: { k: [1, 2], tab: [] }, st: [] };
  assert.equal(cleanMsg(end), end);
  // a team end goes out untouched: net_validate_lobby.js is the one that checks win / sc / st
  const teamEnd = cleanMsg({ t: 'end', mode: 'tdm', win: 0, w: 'nope', sc: 'junk' });
  assert.equal(teamEnd.w, 'nope');
  assert.equal(teamEnd.sc, 'junk');
  // ... while a duel end is validated here
  assert.equal(cleanMsg({ t: 'end', w: 'nope', ts: NOW }), null);
  for (const w of ['host', 'guest', 'draw']) assert.ok(cleanMsg({ t: 'end', w, ts: NOW }), w);
});

// ------------------------------------------------------------------ ps (match_stats through cleanMsg)
test('cleanMsg: a stats report is dropped unless every count is a whole number in range', () => {
  const ps = (o = {}) => ({ t: 'ps', ts: NOW, sh: 10, hi: 5, hd: 2, dm: [[1, 40]], ...o });
  assert.deepEqual(cleanMsg(ps()).dm, { 1: 40 });
  for (const f of ['sh', 'hi', 'hd']) {
    for (const bad of [NaN, Infinity, -1, 1.5, '1', null, {}, []]) assert.equal(cleanMsg(ps({ [f]: bad })), null, `${f} = ${String(bad)}`);
    assert.equal(cleanMsg(ps({ [f]: 1e6 + 1 })), null, `${f} over STAT_MAX`);
  }
  assert.equal(cleanMsg(ps({ dm: [[1, 40], [1, 50]] })), null, 'a shooter twice');
  assert.equal(cleanMsg(ps({ dm: [[0, 40]] })), null, 'shooter 0 is nobody');
  assert.equal(cleanMsg(ps({ dm: [[1, -1]] })), null);
  assert.equal(cleanMsg(ps({ dm: [[1, 1.5]] })), null);
  assert.equal(cleanMsg(ps({ dm: [[1, 40, 9]] })), null, 'a row is [shooter, damage]');
  assert.equal(cleanMsg(ps({ dm: 'x' })), null);
  assert.equal(cleanMsg(ps({ dm: Array.from({ length: 17 }, (_, i) => [i + 1, 1]) })), null, 'over the row cap');
  assert.deepEqual(cleanMsg(ps({ dm: undefined })).dm, {}, 'no damage list is fine');
  // hits never above shots, heads never above hits
  assert.deepEqual(cleanMsg(ps({ sh: 10, hi: 50, hd: 90 })), { t: 'ps', ts: NOW, sh: 10, hi: 10, hd: 10, dm: { 1: 40 } });
});

// ------------------------------------------------------------------ who may say it
const rosterOf = (list) => { const R = new Roster(); R.reset(1); for (const c of list) R.add(c); return R; };

test('senderOk: the sender id must be a positive whole number', () => {
  const R = rosterOf([{ id: 1, team: 0, kind: 'local', owner: 1 }, { id: 2, team: 1, kind: 'remote', owner: 2 }]);
  for (const f of [0, -1, 1.5, NaN, Infinity, '1', null, undefined, {}, true]) {
    assert.equal(senderOk(st(), f, R, 1), false, `f = ${String(f)}`);
  }
  assert.equal(senderOk(null, 1, R, 1), false);
  assert.equal(senderOk(st(), 1, R, 1), true);
});

test('senderOk: host-only types come from the host alone', () => {
  const R = rosterOf([{ id: 1, team: 0, kind: 'local', owner: 1 }, { id: 2, team: 1, kind: 'remote', owner: 2 }]);
  for (const t of ['start', 'round', 'end', 'S', 'lobby', 'ros', 'sc']) {
    assert.equal(senderOk({ t }, 1, R, 1), true, `${t} from the host`);
    assert.equal(senderOk({ t }, 2, R, 1), false, `${t} from a client`);
    assert.equal(senderOk({ t }, 1, R, 2), false, `${t} from a client (host is 2)`);
  }
});

test('senderOk: a state is the sender\'s own, a shot speaks for its shooter', () => {
  const R = rosterOf([
    { id: 1, team: 0, kind: 'local', owner: 1 },
    { id: 2, team: 1, kind: 'remote', owner: 2 },
    { id: 100, team: 0, kind: 'bot', owner: 1 },
    { id: 101, team: 1, kind: 'bot', owner: 2 },
  ]);
  assert.equal(senderOk(st(), 1, R, 1), true);
  assert.equal(senderOk(st(), 2, R, 1), true);
  assert.equal(senderOk(st(), 3, R, 1), false, 'nobody owns 3');
  for (const t of ['fire', 'proj', 'nade', 'stk', 'boom', 'pboom', 'stkb', 'hit']) {
    assert.equal(senderOk({ t, s: 1 }, 1, R, 1), true, `${t} for my own shooter`);
    assert.equal(senderOk({ t, s: 2 }, 1, R, 1), false, `${t} for someone else's shooter`);
    assert.equal(senderOk({ t, s: 100 }, 1, R, 1), true, `${t} for my bot`);
    assert.equal(senderOk({ t, s: 101 }, 1, R, 1), false, `${t} for another client's bot`);
    assert.equal(senderOk({ t, s: 0 }, 1, R, 1), false, `${t} for nobody`);
    assert.equal(senderOk({ t }, 1, R, 1), false, `${t} with no shooter`);
  }
});

test('senderOk: a kill is reported by the killer in a duel, by the victim\'s owner in team play', () => {
  const R = rosterOf([
    { id: 1, team: 0, kind: 'local', owner: 1 },
    { id: 2, team: 1, kind: 'remote', owner: 2 },
    { id: 100, team: 0, kind: 'bot', owner: 1 },
  ]);
  // duel: the killer (s) reports
  assert.equal(senderOk({ t: 'kill', v: 2, s: 1 }, 1, R, 1, 'duel'), true);
  assert.equal(senderOk({ t: 'kill', v: 1, s: 2 }, 2, R, 1, 'duel'), true);
  assert.equal(senderOk({ t: 'kill', v: 1, s: 2 }, 1, R, 1, 'duel'), false, 'a client cannot claim the other\'s kill');
  // team: the victim's owner (v) reports
  assert.equal(senderOk({ t: 'kill', v: 2, s: 1 }, 2, R, 1, 'tdm'), true);
  assert.equal(senderOk({ t: 'kill', v: 2, s: 1 }, 1, R, 1, 'tdm'), false, 'the shooter cannot report its victim\'s death');
  assert.equal(senderOk({ t: 'kill', v: 100, s: 2 }, 1, R, 1, 'tdm'), true, 'my bot died');
  // a death is always the one who died
  assert.equal(senderOk({ t: 'dead', v: 2, s: 1 }, 2, R, 1, 'duel'), true);
  assert.equal(senderOk({ t: 'dead', v: 2, s: 1 }, 1, R, 1, 'duel'), false);
});

test('senderOk: a stats report is a client\'s, about itself, never the host\'s', () => {
  const R = rosterOf([{ id: 1, team: 0, kind: 'local', owner: 1 }, { id: 2, team: 1, kind: 'remote', owner: 2 }]);
  assert.equal(senderOk({ t: 'ps' }, 2, R, 1), true);
  assert.equal(senderOk({ t: 'ps' }, 1, R, 1), false, 'the host does not report to itself');
  assert.equal(senderOk({ t: 'ps' }, 3, R, 1), false);
  assert.equal(senderOk({ t: 'ps' }, 2, R, 2), false, 'the host, whichever member it is');
});

test('senderOk: a missing roster refuses everything that needs one', () => {
  for (const R of [null, undefined]) {
    assert.equal(senderOk(st(), 1, R, 1), false, `roster ${String(R)}`);
    assert.equal(senderOk({ t: 'fire', s: 1 }, 1, R, 1), false);
    assert.equal(senderOk({ t: 'kill', v: 1, s: 2 }, 1, R, 1, 'duel'), false);
    assert.equal(senderOk({ t: 'dead', v: 1 }, 1, R, 1), false);
    assert.equal(senderOk({ t: 'ps' }, 1, R, 1), false);
    // a host-only type needs no roster at all
    assert.equal(senderOk({ t: 'round' }, 1, R, 1), true);
  }
  // an empty roster: nobody owns anything
  const empty = new Roster();
  assert.equal(senderOk(st(), 1, empty, 1), false);
  assert.equal(senderOk({ t: 'fire', s: 1 }, 1, empty, 1), false);
});

// ------------------------------------------------------------------ the damage cap
test('maxDamage: unknown, inherited and prototype-ish weapon ids cap at 0', () => {
  for (const w of ['nope', '', 'ar ', 'AR', 'toString', 'constructor', '__proto__', 'hasOwnProperty', null, undefined, 0, 1, {}, [], true]) {
    assert.equal(maxDamage(w, false), 0, `${String(w)}`);
    assert.equal(maxDamage(w, true), 0, `${String(w)} (lethal)`);
  }
});

test('maxDamage: only a knife backstab may be lethal', () => {
  assert.equal(maxDamage('knife', true), L.lethal);
  for (const id of Object.keys(WEAPONS)) {
    if (id === 'knife') continue;
    assert.equal(maxDamage(id, true), 0, `${id} lethal`);
  }
  assert.equal(maxDamage('grenade', true), 0);
});

test('maxDamage: covers each weapon\'s own worst single hit and stays inside the message cap', () => {
  for (const [id, d] of Object.entries(WEAPONS)) {
    const worst = d.dmg * Math.max(1, d.head || 1, d.limb || 1) * Math.max(1, d.pellets || 1);
    const cap = maxDamage(id, false);
    const expected = worst * L.dmgSlack + 0.1;
    assert.ok(cap >= worst, `${id}: cap ${cap} covers ${worst}`);
    assert.equal(cap, expected, `${id}: exact cap from the weapon data`);
    assert.ok(cap < L.dmg, `${id}: cap ${cap} is reachable inside the dmg limit ${L.dmg}`);
    // a rounded-up hit (damage is sent to 0.1) is still inside the cap
    assert.ok(Math.ceil(worst * 10) / 10 <= cap, `${id}: a rounded hit fits`);
  }
  assert.ok(maxDamage('grenade', false) >= GRENADE.dmg);
  assert.ok(maxDamage('grenade', false) < L.dmg);
});

test('maxDamage: a hit the cap refuses is refused by the number it is compared with', () => {
  // the receiver compares d.dmg <= maxDamage(w, lethal): the boundary itself must be accepted
  for (const [id, d] of Object.entries(WEAPONS)) {
    const cap = maxDamage(id, false);
    const game = {
      droneId: 'classic', state: 'live', mode: 'tdm', time: 0, round: 0,
      net: { ping: 0, clock: { offset: 0, n: 1 }, serverNow: () => 0 },
      roster: new Roster(),
    };
    game.roster.add({ id: 1, team: 0, kind: 'local', owner: 1, ent: { alive: true, life: 7, protectedUntil: 0 } });
    game.roster.add({ id: 2, team: 1, kind: 'remote', owner: 2, ent: { alive: true, life: 7, protectedUntil: 0 } });
    const sync = new NetSync(game);
    const makeHit = (dmg) => cleanMsg(hit({ w: id, dmg, l: 7 }));
    assert.ok(makeHit(cap), `${id}: a hit at the cap is accepted`);
    assert.equal(sync.acceptHit(makeHit(cap + 0.1), game.roster.get(2)), false, `${id}: a hit just above the cap is refused`);
    assert.equal(sync.acceptHit(makeHit(cap), game.roster.get(2)), true, `${id}: a hit at the cap lands`);
    assert.equal(sync.acceptHit(makeHit(d.dmg), game.roster.get(2)), true, `${id}: a body hit lands`);
  }
});
