// Boundary checks of in-match network messages (src/net_validate.js): shapes, ranges, sender rule, damage cap.
import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanMsg, senderOk, maxDamage, LOBBY_TYPES } from '../src/net_validate.js';
import { Roster } from '../src/combatants.js';
import { WEAPONS, GRENADE } from '../src/config.js';
import { NET_LIMITS } from '../src/config_net.js';

const ST = { t: 'st', x: 1.5, y: 0, z: -3.25, vx: 1, vy: 0, vz: 0, yaw: 0.5, pitch: -0.1, g: 1, hp: 80, a: 1, w: 'ar', r: 2, l: 3, fx: 0, ts: 123456 };

test('st: a good state passes as a new object with only known fields', () => {
  const d = cleanMsg({ ...ST, evil: '<script>', __proto__x: 1 });
  assert.ok(d && d !== ST);
  assert.equal(d.evil, undefined);
  assert.equal(d.x, 1.5); assert.equal(d.w, 'ar'); assert.equal(d.l, 3); assert.equal(d.r, 2);
});

test('st: missing optional fields get their defaults (trimmed states), required ones are needed', () => {
  const d = cleanMsg({ t: 'st', x: 1, y: 2, z: 3, yaw: 0, w: 'ar', l: 1, ts: 5 });
  assert.deepEqual([d.vx, d.vy, d.vz, d.pitch, d.g, d.hp, d.a, d.fx], [0, 0, 0, 0, 1, 100, 1, 0]);
  for (const k of ['x', 'y', 'z', 'yaw', 'w', 'l', 'ts']) {
    const bad = { ...ST }; delete bad[k];
    assert.equal(cleanMsg(bad), null, 'without ' + k);
  }
});

test('st: non-finite, out-of-range, wrong-type and unknown-weapon values are refused', () => {
  for (const [k, v] of [['x', NaN], ['x', Infinity], ['x', 1e7], ['y', '1'], ['vx', 1e4], ['pitch', 9], ['hp', -1], ['hp', 1e6],
    ['a', 2], ['g', 'yes'], ['w', 'nuke'], ['w', 'constructor'], ['l', 1.5], ['l', -1], ['fx', 1 << 20], ['fx', 0.5], ['pg', -5]]) {
    assert.equal(cleanMsg({ ...ST, [k]: v }), null, `${k} = ${String(v)}`);
  }
  assert.equal(cleanMsg(null), null);
  assert.equal(cleanMsg('st'), null);
  assert.equal(cleanMsg({ t: 'nope' }), null);
  assert.equal(cleanMsg({ t: 'hasOwnProperty' }), null);
});

test('S: entries are cleaned one by one, bad ones dropped, size capped, every entry gets the bundle ts', () => {
  const e = (i, extra) => ({ i, x: 1, y: 0, z: 2, yaw: 0, w: 'shotgun', l: 1, ...extra });
  const d = cleanMsg({ t: 'S', ts: 99, a: [e(100), e(101, { x: NaN }), e(5), e(102, { w: 'x' }), e(103)] });
  assert.deepEqual(d.a.map((x) => x.i), [100, 103]);
  assert.ok(d.a.every((x) => x.ts === 99 && x.hp === 100));
  const many = cleanMsg({ t: 'S', ts: 1, a: Array.from({ length: 50 }, (_, k) => e(100 + k)) });
  assert.equal(many.a.length, NET_LIMITS.bundle, 'a full bundle keeps every valid entry');
  assert.deepEqual(many.a.map((x) => x.i), Array.from({ length: 16 }, (_, k) => 100 + k));
  assert.equal(cleanMsg({ t: 'S', ts: 1, a: 'x' }), null);
  assert.equal(cleanMsg({ t: 'S', ts: 1, a: [e(5)] }), null, 'nothing valid left');
});

test('fire / proj / nade / stk / booms: vectors of three, known ids, shooter needed, batches capped', () => {
  const v = [1, 2, 3];
  assert.ok(cleanMsg({ t: 'fire', w: 'shotgun', m: v, e: Array(9).fill(v), s: 2, ts: 1 }));
  assert.equal(cleanMsg({ t: 'fire', w: 'shotgun', m: v, e: Array(40).fill(v), s: 2, ts: 1 }), null);
  assert.equal(cleanMsg({ t: 'fire', w: 'ar', m: [1, 2], e: [], s: 2, ts: 1 }), null);
  assert.equal(cleanMsg({ t: 'fire', w: 'ar', m: v, e: [[1, 2, 'x']], s: 2, ts: 1 }), null);
  assert.equal(cleanMsg({ t: 'fire', w: 'ar', m: v, e: [] , ts: 1 }), null, 'no shooter');
  const p = cleanMsg({ t: 'proj', k: 'homing', w: 'homing', p: v, v, id: 4, tg: 3, lk: 1, s: 2, ts: 1 });
  assert.equal(p.tg, 3); assert.equal(p.lk, undefined);
  assert.equal(cleanMsg({ t: 'proj', k: 'laser', w: 'homing', p: v, v, id: 4, s: 2, ts: 1 }), null);
  assert.ok(cleanMsg({ t: 'nade', p: v, v, id: 1, s: 2, ts: 1 }));
  assert.ok(cleanMsg({ t: 'nade', p: v, v, k: 'gl', id: 1, s: 2, ts: 1 }));
  assert.equal(cleanMsg({ t: 'nade', p: v, v, k: 'zzz', id: 1, s: 2, ts: 1 }), null);
  assert.ok(cleanMsg({ t: 'stk', p: v, v, id: 1, s: 2, ts: 1 }));
  for (const t of ['boom', 'pboom', 'stkb']) {
    assert.ok(cleanMsg({ t, id: 1, p: v, s: 2, ts: 1 }), t);
    assert.equal(cleanMsg({ t, id: -1, p: v, s: 2, ts: 1 }), null, t);
  }
});

test('hit: victim, shooter, life and a finite damage; flags become booleans', () => {
  const h = { t: 'hit', v: 3, s: 2, l: 1, dmg: 36, w: 'ar', head: false, lethal: false, x: 1, z: 2, vt: 1000, ts: 1 };
  const d = cleanMsg(h);
  assert.equal(d.dmg, 36); assert.equal(d.head, false);
  assert.equal(cleanMsg({ ...h, dmg: NaN }), null);
  assert.equal(cleanMsg({ ...h, dmg: -1 }), null);
  assert.equal(cleanMsg({ ...h, v: 'x' }), null);
  assert.equal(cleanMsg({ ...h, w: 'gun' }), null);
  assert.ok(cleanMsg({ ...h, w: 'grenade' }), 'a frag');
});

test('duel messages keep working; lobby types pass through untouched for the lobby code', () => {
  assert.ok(cleanMsg({ t: 'start', id: 2, map: 'pier', wx: 'clear', ws: 7, ts: 1 }));
  assert.ok(cleanMsg({ t: 'round', n: 1, flip: false, ia: 0, ib: 2, ts: 1 }));
  assert.ok(cleanMsg({ t: 'end', w: 'host', info: { weapon: 'ar', head: true }, n: 1, ts: 1 }));
  assert.equal(cleanMsg({ t: 'end', w: 'everyone', n: 1, ts: 1 }), null);
  assert.ok(cleanMsg({ t: 'kill', info: { weapon: 'ar' }, r: 1, v: 1, s: 2, l: 1, ts: 1 }));
  assert.ok(cleanMsg({ t: 'dead', info: { weapon: 'ar' }, r: 1, v: 2, s: 1, l: 1, ts: 1 }));
  assert.ok(cleanMsg({ t: 'ver', v: 'dev', ts: 1 }));
  assert.ok(cleanMsg({ t: 'again', ts: 1 }) && cleanMsg({ t: 'quit', ts: 1 }));
  const info = cleanMsg({ t: 'end', w: 'host', info: { weapon: '<b>', head: 'x', lethal: true, evil: 1 }, n: 1, ts: 1 }).info;
  assert.deepEqual(info, { lethal: true }, 'bad info fields are left out');
  for (const t of LOBBY_TYPES) { const m = { t, anything: [1] }; assert.equal(cleanMsg(m), m, t); }
  const st = cleanMsg({ t: 'start', mode: 'tdm', id: 1, map: 'pier', roster: [{ id: 1, n: 'A', team: 0, bot: 0 }, { id: 'x' }], ts: 1 });
  assert.deepEqual(st.roster.map((r) => r.id), [1]);
});

function room() {
  const r = new Roster();
  r.reset(1);
  r.add({ id: 1, team: 0, kind: 'local', owner: 1 });
  r.add({ id: 2, team: 0, kind: 'remote', owner: 2 });
  r.add({ id: 3, team: 1, kind: 'remote', owner: 3 });
  r.add({ id: 100, team: 1, kind: 'bot', owner: 1 });
  return r;
}

test('senderOk: a message speaks only for what its sender owns; host-only types come from the host', () => {
  const r = room(), host = 1;
  assert.ok(senderOk({ t: 'st' }, 2, r, host));
  assert.ok(!senderOk({ t: 'st' }, 9, r, host), 'not in the roster');
  assert.ok(senderOk({ t: 'hit', s: 2, v: 3 }, 2, r, host));
  assert.ok(!senderOk({ t: 'hit', s: 3, v: 2 }, 2, r, host), 'spoofed shooter');
  assert.ok(!senderOk({ t: 'fire', s: 100 }, 2, r, host), 'only the host speaks for its bots');
  assert.ok(senderOk({ t: 'fire', s: 100 }, 1, r, host));
  for (const t of ['proj', 'nade', 'stk', 'boom', 'pboom', 'stkb']) assert.ok(!senderOk({ t, s: 3 }, 2, r, host), t);
  assert.ok(senderOk({ t: 'kill', v: 3, s: 2 }, 3, r, host), 'tdm: the victim\'s owner reports the kill');
  assert.ok(!senderOk({ t: 'kill', v: 3, s: 2 }, 2, r, host));
  assert.ok(senderOk({ t: 'kill', v: 1, s: 2 }, 2, r, host, 'duel'), 'duel: the killer reports');
  assert.ok(senderOk({ t: 'dead', v: 2, s: 1 }, 2, r, host, 'duel'));
  for (const t of ['start', 'round', 'end', 'S']) { assert.ok(senderOk({ t }, 1, r, host), t); assert.ok(!senderOk({ t }, 2, r, host), t); }
  assert.ok(!senderOk({ t: 'st' }, undefined, r, host));
  assert.ok(senderOk({ t: 'ver' }, 3, r, host));
});

test('maxDamage: body damage x head x pellets, blasts at their centre, lethal only for a backstab', () => {
  const expected = (d) => d.dmg * Math.max(1, d.head || 1, d.limb || 1) * Math.max(1, d.pellets || 1) * NET_LIMITS.dmgSlack + 0.1;
  assert.equal(maxDamage('ar'), expected(WEAPONS.ar));
  assert.equal(maxDamage('shotgun'), expected(WEAPONS.shotgun));
  assert.equal(maxDamage('grenade'), GRENADE.dmg * NET_LIMITS.dmgSlack + 0.1);
  assert.equal(maxDamage('bazooka'), expected(WEAPONS.bazooka));
  assert.equal(maxDamage('knife', true), 999);
  assert.equal(maxDamage('ar', true), 0);
  assert.equal(maxDamage('nope'), 0);
  assert.ok(maxDamage('ar') < 200, 'a carbine never does 200 in one hit');
  for (const id of Object.keys(WEAPONS)) {
    if (WEAPONS[id].cat === 'specials' && !(WEAPONS[id].dmg > 0)) continue;
    assert.ok(maxDamage(id) > 0, id);
  }
});

test("'ps' (a team client's stats report): cleaned by match_stats.js, from a member other than the host, about itself", () => {
  const ok = cleanMsg({ t: 'ps', sh: 12, hi: 5, hd: 1, dm: [[1, 40], [100, 25]], ts: 9, junk: 1 });
  assert.deepEqual(ok, { t: 'ps', ts: 9, sh: 12, hi: 5, hd: 1, dm: { 1: 40, 100: 25 } });
  assert.equal(cleanMsg({ t: 'ps', sh: 12, hi: 5, hd: 1 }), null, 'no ts');
  assert.equal(cleanMsg({ t: 'ps', sh: -1, hi: 0, hd: 0, ts: 1 }), null);
  assert.equal(cleanMsg({ t: 'ps', sh: 1, hi: 0, hd: 0, dm: [[1, Infinity]], ts: 1 }), null);
  const r = new Roster();
  r.reset(1);
  r.add({ id: 1, team: 0, kind: 'local', owner: 1 });
  r.add({ id: 2, team: 1, kind: 'remote', owner: 2 });
  r.add({ id: 100, team: 1, kind: 'bot', owner: 1 });
  assert.ok(senderOk({ t: 'ps' }, 2, r, 1));
  assert.ok(!senderOk({ t: 'ps' }, 1, r, 1), 'the host keeps its own stats');
  assert.ok(!senderOk({ t: 'ps' }, 9, r, 1), 'not in the roster');
});
