// The victim-side hit rules and the link glue of src/net_sync.js (no test covered this module before),
// plus the replication helpers of src/net_bot.js and the shot rules of src/gun_rules.js.
// The invariants checked here are the ones a hostile or lagging peer must not be able to break:
// a dead or protected victim takes nothing, a teammate takes nothing, a hit is never worth more than the
// weapon can do, a hit on a stale pose is refused, and a hit from another life is refused.
import test from 'node:test';
import assert from 'node:assert/strict';
import { NetSync } from '../src/net_sync.js';
import { SnapBuffer } from '../src/net_interp.js';
import { Roster } from '../src/combatants.js';
import { maxDamage, cleanMsg } from '../src/net_validate.js';
import { NET, NET_LIMITS } from '../src/config_net.js';
import { WEAPONS, GRENADE } from '../src/config.js';
import { sendsFor, botFire, botShot, v2 } from '../src/net_bot.js';
import { tracerRound, castThis, ShotCounter } from '../src/gun_rules.js';

// ------------------------------------------------------------------ a stub game
function makeGame(o = {}) {
  const R = new Roster();
  R.reset(o.me || 1);
  const net = {
    ping: o.ping ?? 40, peer: o.peer === undefined ? {} : o.peer, clock: { offset: o.offset === undefined ? 0 : o.offset, n: o.clockN ?? 5 },
    measure: () => { net.measured = (net.measured || 0) + 1; },
    serverNow: () => net.now,
    send: (m) => { (net.sent ||= []).push(m); },
    now: 1_000_000,
  };
  const hud = { setNet: (label, cls) => { (hud.calls ||= []).push([label, cls]); } };
  const ent = (life, alive = true, extra = {}) => ({ life, alive, hp: 100, protectedUntil: 0, snaps: new SnapBuffer(NET), view: {}, ...extra });
  const game = {
    droneId: 'classic',
    net, roster: R, hud, mode: o.mode === undefined ? 'tdm' : o.mode, state: o.state === undefined ? 'live' : o.state, round: o.round ?? 3, time: o.time ?? 100,
    mp: !!o.mp,
  };
  const ns = new NetSync(game);
  game.netSync = ns;
  return { game, net, hud, R, ns, ent };
}

function arena(o = {}) {
  const c = makeGame(o);
  const a = c.ent(7), b = c.ent(7);
  c.R.add({ id: 1, team: 0, kind: 'local', owner: c.R.me, name: 'ME', ent: a });
  c.R.add({ id: 2, team: 1, kind: 'remote', owner: 2, name: 'FOE', ent: b });
  c.R.add({ id: 100, team: 0, kind: 'bot', owner: c.R.me, name: 'MATE', ent: c.ent(7) });
  return { ...c, a, b };
}

const HIT = { v: 2, s: 1, l: 7, dmg: 30, w: 'ar', head: false, lethal: false, x: 0, z: 0, ts: 1_000_000 };
const foe = (c) => c.R.get(2);

// ------------------------------------------------------------------ acceptHit: not applicable
test('acceptHit: nothing lands while the match is not live', () => {
  for (const state of ['countdown', 'roundEnd', 'matchEnd', 'menu', 'lobby', '']) {
    const c = arena({ state });
    assert.equal(c.ns.acceptHit(HIT, foe(c)), false, `state ${state}`);
    assert.equal(c.ns.rejected, 0, 'not counted as a refused hit');
  }
});

test('acceptHit: nothing lands on a dead, missing or entity-less victim', () => {
  const c = arena();
  assert.equal(c.ns.acceptHit(HIT, foe(c)), true, 'the baseline lands');
  foe(c).ent.alive = false;
  assert.equal(c.ns.acceptHit(HIT, foe(c)), false, 'a dead victim');
  assert.equal(c.ns.acceptHit(HIT, null), false, 'no combatant');
  assert.equal(c.ns.acceptHit(HIT, { id: 2, ent: null }), false, 'no entity');
  assert.equal(c.ns.acceptHit(HIT, { id: 2 }), false);
  assert.equal(c.ns.rejected, 0);
});

test('acceptHit: a hit is refused when the victim is still spawn protected', () => {
  const c = arena();
  const v = foe(c);
  v.ent.protectedUntil = c.game.time + 0.001;
  assert.equal(c.ns.acceptHit(HIT, v), false);
  assert.equal(c.ns.rejected, 1, 'counted');
  v.ent.protectedUntil = c.game.time;
  assert.equal(c.ns.acceptHit(HIT, v), true, 'the protection is over at the exact moment');
  v.ent.protectedUntil = 0;
  assert.equal(c.ns.acceptHit(HIT, v), true);
});

// ------------------------------------------------------------------ acceptHit: the rules
test('acceptHit: friendly fire is off and a hit on yourself is refused', () => {
  const c = arena();
  // 1 (blue) shooting 100 (blue): refused
  assert.equal(c.ns.acceptHit({ ...HIT, v: 100, s: 1 }, c.R.get(100)), false);
  assert.equal(c.ns.rejected, 1);
  // 2 (red) shooting 1 (blue): lands
  assert.equal(c.ns.acceptHit({ ...HIT, v: 1, s: 2 }, c.R.get(1)), true);
  // self
  assert.equal(c.ns.acceptHit({ ...HIT, v: 1, s: 1 }, c.R.get(1)), false);
  assert.equal(c.ns.rejected, 2);
  // an unknown shooter is hostile to nobody in particular, but with no team it counts as hostile
  assert.equal(c.ns.acceptHit({ ...HIT, v: 2, s: 999 }, foe(c)), true, 'an unknown shooter has no team');
  // a combatant with no team is hostile to everyone
  c.R.add({ id: 3, team: -1, kind: 'remote', owner: 3, ent: c.ent(7) });
  assert.equal(c.ns.acceptHit({ ...HIT, v: 3, s: 1 }, c.R.get(3)), true);
  assert.equal(c.ns.acceptHit({ ...HIT, v: 2, s: 3 }, foe(c)), true);
});

test('acceptHit: in team play the hit must name the victim\'s current life', () => {
  const c = arena({ mode: 'tdm' });
  const v = foe(c);
  assert.equal(c.ns.acceptHit({ ...HIT, l: 7 }, v), true);
  for (const l of [0, 6, 8, 1e7, -1]) {
    const before = c.ns.rejected;
    assert.equal(c.ns.acceptHit({ ...HIT, l }, v), false, `life ${l}`);
    assert.equal(c.ns.rejected, before + 1, `life ${l} counted`);
  }
  assert.equal(c.ns.acceptHit({ ...HIT, l: undefined }, v), false, 'no life at all');
  assert.equal(c.ns.acceptHit({ ...HIT, l: 7.5 }, v), false, 'not a whole number');
  // a new life: the old life\'s hits no longer land
  v.ent.life = 8;
  assert.equal(c.ns.acceptHit({ ...HIT, l: 7 }, v), false);
  assert.equal(c.ns.acceptHit({ ...HIT, l: 8 }, v), true);
});

test('acceptHit: in a duel the hit must name the current round, if it names one', () => {
  const c = arena({ mode: 'duel', round: 3 });
  const v = foe(c);
  assert.equal(c.ns.acceptHit({ ...HIT, r: 3 }, v), true);
  assert.equal(c.ns.acceptHit({ ...HIT, r: 2 }, v), false, 'a late hit from the last round');
  assert.equal(c.ns.acceptHit({ ...HIT, r: 4 }, v), false, 'a hit from a round that has not begun');
  assert.equal(c.ns.acceptHit({ ...HIT }, v), true, 'no round named: accepted');
  assert.equal(c.ns.rejected, 0, 'a wrong round is not counted as a refused hit');
  // the life field is not looked at in a duel
  assert.equal(c.ns.acceptHit({ ...HIT, l: 999, r: 3 }, v), true);
  // team play has no rounds: r is ignored
  const t = arena({ mode: 'tdm' });
  assert.equal(t.ns.acceptHit({ ...HIT, r: 42 }, foe(t)), true);
});

test('acceptHit: a hit on a pose older than NET.hitWindow is refused', () => {
  const c = arena();
  const v = foe(c);
  c.net.now = 1_000_000;
  assert.equal(c.ns.acceptHit({ ...HIT, vt: 1_000_000 - NET.hitWindow }, v), true, 'exactly the limit');
  assert.equal(c.ns.acceptHit({ ...HIT, vt: 1_000_000 - NET.hitWindow - 1 }, v), false, 'one ms older');
  assert.equal(c.ns.rejected, 1);
  assert.equal(c.ns.acceptHit({ ...HIT, vt: 1_000_000 }, v), true, 'now');
  assert.equal(c.ns.acceptHit({ ...HIT, vt: 1_000_000 + 5000 }, v), true, 'a clock ahead of ours is not stale');
  assert.equal(c.ns.acceptHit({ ...HIT, vt: NaN }, v), true, 'a non-finite vt is not looked at');
  assert.equal(c.ns.acceptHit({ ...HIT, vt: null }, v), true);
  assert.equal(c.ns.rejected, 1, 'only the stale one counted');
});

test('acceptHit: a stale victim pose also feeds the "hits are not registering" warning', () => {
  const c = arena();
  const v = foe(c);
  c.net.now = 1_000_000;
  for (let i = 0; i < 3; i++) c.ns.acceptHit({ ...HIT, vt: 1_000_000 - NET.hitWindow - 1 }, v);
  assert.equal(c.ns.stale.staleVt, 3, 'each stale-pose refusal is counted');
  assert.equal(c.ns._staleHits(), 3, 'and it counts toward the dropped-hit warning window');
  assert.equal(c.ns.rejected, 3, 'alongside the refusal counter');
});

test('acceptHit: before the relay clock is known, a hit is aged by half our round trip', () => {
  const c = arena({ offset: null, ping: 200 });
  const v = foe(c);
  // age = ping / 2 = 100 ms, whatever the vt says
  assert.equal(c.ns.acceptHit({ ...HIT, vt: 0 }, v), true);
  assert.equal(c.ns.acceptHit({ ...HIT, vt: 1e15 }, v), true, 'an absurd vt is still only 100 ms old');
  const d = arena({ offset: null, ping: 4000 });
  assert.equal(d.ns.acceptHit({ ...HIT, vt: 0 }, d.R.get(2)), false, 'half of 4000 ms is past the limit');
  const e = arena({ offset: null, ping: 2000 });
  assert.equal(e.ns.acceptHit({ ...HIT, vt: 0 }, e.R.get(2)), true, 'half of 2000 ms is inside hitWindow');
});

test('acceptHit: no hit is worth more than its weapon can do', () => {
  const c = arena();
  const v = foe(c);
  for (const [id, d] of Object.entries(WEAPONS)) {
    const cap = maxDamage(id, false);
    const base = { ...HIT, w: id };
    c.ns._hitBudgets = null; // a fresh rate budget per weapon: this checks the per-hit cap (test/netsec_hit_rate.test.mjs)
    assert.equal(c.ns.acceptHit({ ...base, dmg: cap }, v), true, `${id}: exactly the cap`);
    assert.equal(c.ns.acceptHit({ ...base, dmg: cap + 0.1 }, v), false, `${id}: one tenth over`);
    assert.equal(c.ns.acceptHit({ ...base, dmg: cap * 2 }, v), false, `${id}: double`);
    assert.equal(c.ns.acceptHit({ ...base, dmg: 2000 }, v), 2000 <= cap, `${id}: the message maximum`);
    assert.ok(d.dmg <= cap, id);
  }
  const cap = maxDamage('grenade', false);
  assert.equal(c.ns.acceptHit({ ...HIT, w: 'grenade', dmg: cap }, v), true);
  assert.equal(c.ns.acceptHit({ ...HIT, w: 'grenade', dmg: cap + 0.1 }, v), false);
  assert.ok(cap >= GRENADE.dmg);
  // an unknown weapon caps at 0: any real damage is refused
  assert.equal(c.ns.acceptHit({ ...HIT, w: 'nope', dmg: 1 }, v), false);
  assert.equal(c.ns.acceptHit({ ...HIT, w: 'nope', dmg: 0 }, v), true, 'and 0 damage is not a hit');
  // NaN and Infinity never pass the comparison
  for (const dmg of [NaN, Infinity]) assert.equal(c.ns.acceptHit({ ...HIT, dmg }, v), false, `dmg ${dmg}`);
});

test('acceptHit and cleanMsg agree: no hit that reaches the victim carries damage outside 0..cap', () => {
  const c = arena();
  const v = foe(c);
  const raw = { t: 'hit', v: 2, s: 1, l: 7, dmg: 0, w: 'ar', x: 0, z: 0, ts: 1_000_000 };
  // what the boundary drops, the victim never sees
  for (const dmg of [-1, -0.001, -Infinity, NaN, Infinity, 2000.1, 2001, '30', null, undefined, true, {}]) {
    assert.equal(cleanMsg({ ...raw, dmg }), null, `dmg ${String(dmg)} is dropped at the boundary`);
  }
  const missing = { ...raw }; delete missing.dmg;
  assert.equal(cleanMsg(missing), null, 'a hit with no dmg at all');
  // what it lets through is inside the cap the victim then applies
  for (const dmg of [0, 0.1, 1, 36, maxDamage('ar', false), 2000]) {
    const d = cleanMsg({ ...raw, dmg });
    assert.ok(d, `dmg ${dmg} passes the boundary`);
    assert.equal(c.ns.acceptHit(d, v), dmg <= maxDamage('ar', false), `dmg ${dmg}`);
  }
});

// The victim-side cap was !(d.dmg <= maxDamage(...)), which is true for every negative dmg, so a hit worth -50
// was accepted and Player.damage's `this.hp -= amount` would have added 50 hp. cleanMsg drops those on the wire;
// the victim's own check now refuses them too.
test('acceptHit refuses a negative dmg on its own', () => {
  const c = arena();
  const v = foe(c);
  const cap = maxDamage('ar', false);
  for (const dmg of [-1, -0.001, -50, -cap, -cap * 2, -1e9, -Infinity]) {
    const before = c.ns.rejected;
    assert.equal(c.ns.acceptHit({ ...HIT, dmg }, v), false, `dmg ${dmg}`);
    assert.equal(c.ns.rejected, before + 1, `dmg ${dmg} is counted as refused`);
  }
  // anything that is not a number is not a damage either
  for (const dmg of ['30', null, undefined, true, {}, [30]]) {
    assert.equal(c.ns.acceptHit({ ...HIT, dmg }, v), false, `dmg ${String(dmg)}`);
  }
  // the valid range is unchanged: 0 up to the weapon's cap
  assert.equal(c.ns.acceptHit({ ...HIT, dmg: 0 }, v), true);
  assert.equal(c.ns.acceptHit({ ...HIT, dmg: 0.1 }, v), true);
  assert.equal(c.ns.acceptHit({ ...HIT, dmg: cap }, v), true);
  assert.equal(c.ns.acceptHit({ ...HIT, dmg: cap + 0.1 }, v), false);
});

test('acceptHit: only a knife backstab may be lethal, and only up to NET_LIMITS.lethal', () => {
  const c = arena();
  const v = foe(c);
  assert.equal(c.ns.acceptHit({ ...HIT, w: 'knife', lethal: true, dmg: NET_LIMITS.lethal }, v), true);
  assert.equal(c.ns.acceptHit({ ...HIT, w: 'knife', lethal: true, dmg: NET_LIMITS.lethal + 0.1 }, v), false);
  for (const id of Object.keys(WEAPONS)) {
    if (id === 'knife') continue;
    assert.equal(c.ns.acceptHit({ ...HIT, w: id, lethal: true, dmg: 50 }, v), false, `${id} lethal`);
    assert.equal(c.ns.acceptHit({ ...HIT, w: 'grenade', lethal: true, dmg: 50 }, v), false);
    assert.equal(c.ns.acceptHit({ ...HIT, w: id, lethal: true, dmg: 0 }, v), true, `${id} lethal with no damage is not a hit`);
  }
});

test('acceptHit: every refusal reason is counted, and no accepted hit is', () => {
  const c = arena({ mode: 'tdm' });
  const v = foe(c);
  const cases = [
    [{ ...HIT, l: 1 }, 'life'],
    [{ ...HIT, vt: 0 }, 'stale pose'],
    [{ ...HIT, v: 100, s: 1 }, 'friendly fire'],
    [{ ...HIT, dmg: 5000 }, 'over the cap'],
  ];
  let n = 0;
  for (const [d, why] of cases) {
    const target = d.v === 100 ? c.R.get(100) : v;
    c.net.now = 1_000_000;
    assert.equal(c.ns.acceptHit(d, target), false, why);
    assert.equal(c.ns.rejected, ++n, why);
  }
  v.ent.protectedUntil = c.game.time + 1;
  assert.equal(c.ns.acceptHit(HIT, v), false, 'protected');
  assert.equal(c.ns.rejected, ++n);
  // every refused hit counts, however often it is repeated
  assert.equal(c.ns.acceptHit(HIT, v), false);
  assert.equal(c.ns.rejected, ++n);
  // an accepted hit never counts
  v.ent.protectedUntil = 0;
  assert.equal(c.ns.acceptHit(HIT, v), true);
  assert.equal(c.ns.rejected, n);
});

// ------------------------------------------------------------------ the link helpers
test('age: half our round trip until the relay clock is known, then server time minus the stamp', () => {
  const c = arena({ offset: null, ping: 60 });
  assert.equal(c.ns.age(12345), 30);
  assert.equal(c.ns.age(NaN), 30, 'a non-finite stamp');
  c.net.clock.offset = 500;
  c.net.now = 10_000;
  assert.equal(c.ns.age(9_000), 1000);
  assert.equal(c.ns.age(10_500), -500, 'a stamp from the future');
});

test('ffSeconds: a remote shot is flown forward by its age, clamped to 0..NET.ffMax', () => {
  const c = arena({ offset: 0, ping: 0 });
  c.net.now = 1_000_000;
  assert.equal(c.ns.ffSeconds({ ts: 1_000_000 }), 0);
  assert.equal(c.ns.ffSeconds({ ts: 1_000_000 - 100 }), 0.1);
  assert.equal(c.ns.ffSeconds({ ts: 1_000_000 - NET.ffMax }), NET.ffMax / 1000);
  assert.equal(c.ns.ffSeconds({ ts: 1_000_000 - 10 * NET.ffMax }), NET.ffMax / 1000, 'clamped');
  assert.equal(c.ns.ffSeconds({ ts: 1_000_000 + 5000 }), 0, 'never backwards');
  // an unknown clock still gives a usable number
  const u = arena({ offset: null, ping: 80 });
  assert.equal(u.ns.ffSeconds({ ts: 1 }), 0.04);
});

test('pingField: my round trip once a second, and only once', () => {
  const c = arena({ ping: 41.6, clockN: 0 });
  assert.equal(c.ns.pingField(), undefined, 'nothing before the first measurement');
  c.ns.tick(NET.pingEvery / 1000 + 0.001);
  assert.equal(c.ns.pingField(), undefined, 'no relay clock samples yet');
  c.net.clock.n = 5;
  assert.equal(c.ns.pingField(), 42, 'rounded');
  assert.equal(c.ns.pingField(), undefined, 'and only once');
  c.ns.tick(NET.pingEvery / 1000 + 0.001);
  assert.equal(c.ns.pingField(), 42);
});

test('tick: pings the relay every NET.pingEvery and labels the readout', () => {
  const c = arena({ ping: 30, clockN: 5, mode: 'tdm' });
  c.ns.pingT = 0;
  c.ns.tick(0.1);
  assert.equal(c.net.measured, undefined, 'not yet due');
  assert.equal(c.hud.calls, undefined);
  c.ns.tick(NET.pingEvery / 1000);
  assert.equal(c.net.measured, 1);
  assert.deepEqual(c.hud.calls.at(-1), ['NET  30 MS', '']);
  // the thresholds
  const warn = arena({ ping: NET.pingWarn + 1, clockN: 5, mode: 'tdm' });
  warn.ns.tick(1);
  assert.deepEqual(warn.hud.calls.at(-1), [`NET  ${NET.pingWarn + 1} MS`, 'warn']);
  const bad = arena({ ping: NET.pingBad + 1, clockN: 5, mode: 'tdm' });
  bad.ns.tick(1);
  assert.deepEqual(bad.hud.calls.at(-1), [`NET  ${NET.pingBad + 1} MS`, 'bad']);
  // no peer or no clock: the label only
  const none = arena({ ping: 30, clockN: 0, mode: 'tdm' });
  none.ns.tick(1);
  assert.deepEqual(none.hud.calls.at(-1), ['NET', '']);
  const nop = arena({ ping: 30, clockN: 5, mode: 'tdm', peer: null });
  nop.ns.tick(1);
  assert.deepEqual(nop.hud.calls.at(-1), ['NET', '']);
});

test('rtt: team play is my own round trip, a duel adds the opponent\'s', () => {
  const t = arena({ ping: 30, mode: 'tdm' });
  assert.equal(t.ns.rtt, 30);
  const d = arena({ ping: 30, mode: 'duel' });
  d.R.get(2).ping = 70;
  assert.equal(d.ns.peerPing, 70);
  assert.equal(d.ns.rtt, 100);
  assert.equal(d.ns.buf, d.R.get(2).ent.snaps);
  d.R.get(2).ping = NaN;
  assert.equal(d.ns.peerPing, null);
  assert.equal(d.ns.rtt, 30, 'an unknown peer ping adds nothing');
});

test('onState: a state goes into its puppet\'s buffer, and only a sane ping is kept', () => {
  const c = arena();
  const v = foe(c), buf = v.ent.snaps;
  const snap = (o = {}) => ({ ts: 1000, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, yaw: 0, pitch: 0, g: 1, w: 'ar', fx: 0, hp: 100, a: 1, l: 7, ...o });
  c.ns.onState(v, snap());
  assert.equal(buf.size, 1);
  c.ns.onState(v, snap({ ts: 1033, x: 1, pg: 55 }));
  assert.equal(buf.size, 2);
  assert.equal(v.ping, 55);
  for (const pg of [NaN, Infinity, -1, NET_LIMITS.ping, NET_LIMITS.ping + 1, '50', null, undefined]) {
    const before = v.ping;
    c.ns.onState(v, snap({ ts: 1066 + Math.random(), pg }));
    assert.equal(v.ping, before, `pg ${String(pg)}`);
  }
  // a combatant without a puppet buffer is simply not recorded
  const bare = { id: 5, ent: null };
  assert.doesNotThrow(() => c.ns.onState(bare, snap({ ts: 2000 })));
});

test('frame / renderTs: no view until the first snapshot is drawn', () => {
  const c = arena();
  const v = foe(c), bot = v.ent;
  assert.equal(c.ns.frame(bot), null);
  assert.equal(bot.hasView, false);
  assert.equal(c.ns.renderTs(bot), undefined);
  assert.equal(c.ns.renderTs(null), undefined);
  c.ns.onState(v, { ts: 1000, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, yaw: 0, pitch: 0, g: 1, w: 'ar', fx: 0, hp: 100, a: 1, l: 7 });
  c.ns.onState(v, { ts: 1033, x: 1, y: 0, z: 0, vx: 0, vy: 0, vz: 0, yaw: 0, pitch: 0, g: 1, w: 'ar', fx: 0, hp: 100, a: 1, l: 7 });
  const view = c.ns.frame(bot);
  assert.ok(view, 'a view once there is something to draw');
  assert.equal(bot.hasView, true);
  const rt = c.ns.renderTs(bot);
  assert.ok(Number.isInteger(rt), `renderTs ${rt}`);
});

test('reset: every puppet starts again from its first snapshot; resetPuppet can keep the link', () => {
  const c = arena();
  const push = (bot, n) => { for (let i = 0; i < n; i++) c.ns.onState(c.R.get(bot.id), { ts: 1000 + i * 33, x: i, y: 0, z: 0, vx: 0, vy: 0, vz: 0, yaw: 0, pitch: 0, g: 1, w: 'ar', fx: 0, hp: 100, a: 1, l: 7 }); };
  for (const id of [1, 2, 100]) push(c.R.get(id), 5);
  c.ns.reset();
  for (const id of [1, 2, 100]) {
    const bot = c.R.get(id).ent;
    assert.equal(bot.snaps.size, 0, `puppet ${id}`);
    assert.equal(bot.hasView, false);
  }
  push(c.R.get(2), 5);
  const foeBot = c.R.get(2).ent;
  foeBot.hasView = true;
  const offs = foeBot.snaps.offs.length;
  c.ns.resetPuppet(foeBot, true);
  assert.equal(foeBot.snaps.size, 0);
  assert.equal(foeBot.hasView, false);
  assert.equal(foeBot.snaps.offs.length, offs, 'the link estimate is kept for the same sender');
  push(c.R.get(2), 5);
  c.ns.resetPuppet(foeBot, false);
  assert.equal(foeBot.snaps.offs.length, 0, 'a new sender starts from nothing');
});

// ------------------------------------------------------------------ src/net_bot.js
test('sendsFor: only an AI bot of this client, in an online match', () => {
  const c = arena({ mp: true });
  assert.equal(sendsFor(c.game, 100), true, 'my bot');
  assert.equal(sendsFor(c.game, 1), false, 'my player');
  assert.equal(sendsFor(c.game, 2), false, 'a remote human');
  assert.equal(sendsFor(c.game, 999), false, 'nobody');
  const off = arena({ mp: false });
  assert.equal(sendsFor(off.game, 100), false, 'offline: nothing is sent');
  // a bot owned by another client
  const other = arena({ mp: true });
  other.R.get(100).owner = 2;
  assert.equal(sendsFor(other.game, 100), false);
});

test('v2 rounds a position to centimetres and botFire / botShot queue only a bot\'s own shots', () => {
  assert.deepEqual(v2({ x: 1.23456, y: -0.005, z: 10 }), [1.23, -0, 10]);
  const c = arena({ mp: true });
  const bot = { id: 100, game: c.game };
  botFire(bot, { id: 'ar' }, { x: 1, y: 2, z: 3 }, [[1, 1, 1]]);
  assert.deepEqual(c.net.sent.at(-1), { t: 'fire', w: 'ar', m: [1, 2, 3], e: [[1, 1, 1]], s: 100 });
  botFire(bot, { id: 'shotgun' }, { x: 0, y: 0, z: 0 });
  assert.deepEqual(c.net.sent.at(-1).e, [], 'no end points: an empty list');
  botShot(c.game, 100, { t: 'nade' });
  botShot(c.game, 1, { t: 'nade' });
  botShot(c.game, 2, { t: 'nade' });
  assert.equal(c.net.sent.filter((m) => m.t === 'nade').length, 1, 'only the bot\'s');
  const off = arena({ mp: false });
  botShot(off.game, 100, { t: 'nade' });
  assert.equal(off.net.sent, undefined);
});

// ------------------------------------------------------------------ src/gun_rules.js
test('tracerRound: every n-th round of a gun, only the first pellet of a shell', () => {
  assert.equal(tracerRound({ id: 'ar' }, 1, 0), false);
  assert.equal(tracerRound({ id: 'ar' }, 3, 0), true, 'the 3rd round');
  assert.equal(tracerRound({ id: 'ar' }, 6, 0), true);
  assert.equal(tracerRound({ id: 'ar' }, 3, 1), false, 'a later pellet of the same shot');
  assert.equal(tracerRound({ id: 'ar' }, 3, 8), false);
  assert.equal(tracerRound({ id: 'revolver' }, 3, 0), false, 'tracer 0: never');
  assert.equal(tracerRound({ id: 'knife' }, 3, 0), false);
  assert.equal(tracerRound({ id: 'sniper' }, 1, 0), true, 'every round');
  assert.equal(tracerRound({ id: 'sniper' }, 2, 0), true);
  // an unknown gun falls back to the definition's own tracerEvery
  assert.equal(tracerRound({ id: 'nope', tracerEvery: 2 }, 2, 0), true);
  assert.equal(tracerRound({ id: 'nope', tracerEvery: 2 }, 3, 0), false);
  assert.equal(tracerRound({ id: 'nope' }, 3, 0), false);
  // the count is a whole number of rounds: 0 and 1 both mean "every round", anything else every n-th
  assert.equal(tracerRound({ id: 'nope', tracerEvery: 1 }, 7, 0), true);
  assert.equal(tracerRound({ id: 'nope', tracerEvery: 4 }, 8, 0), true);
  assert.equal(tracerRound({ id: 'nope', tracerEvery: 4 }, 7, 0), false);
});

test('castThis: the minigun keeps fewer cases on the lower presets', () => {
  const gun = { castEvery: { low: 3, medium: 2, high: 1, ultra: 1 } };
  assert.equal(castThis(gun, 'high', () => 0.99), true);
  assert.equal(castThis(gun, 'ultra', () => 0.99), true);
  assert.equal(castThis(gun, 'low', () => 0.1), true);
  assert.equal(castThis(gun, 'low', () => 0.5), false);
  assert.equal(castThis(gun, 'medium', () => 0.49), true);
  assert.equal(castThis(gun, 'medium', () => 0.51), false);
  // no castEvery, or an unknown preset: every case
  for (const g of [null, undefined, {}, { castEvery: {} }]) {
    assert.equal(castThis(g, 'low', () => 0.99), true);
    assert.equal(castThis(g, 'nope', () => 0.99), true);
  }
  assert.equal(castThis(gun, 'nope', () => 0.99), true, 'an unknown preset keeps them all');
  assert.equal(castThis({ castEvery: { low: 0 } }, 'low', () => 0.99), true, 'a zero count is treated as 1');
});

test('ShotCounter: one running count per shooter, cleared between rounds', () => {
  const n = new ShotCounter();
  assert.equal(n.next(1), 1);
  assert.equal(n.next(2), 1, 'a second shooter starts at 1');
  assert.equal(n.next(1), 2);
  assert.equal(n.next(1), 3);
  assert.equal(n.next(2), 2);
  n.clear();
  assert.equal(n.next(1), 1);
  assert.equal(n.next(1), 2);
  // the key is the shooter's combatant id; anything else gets a count of its own
  assert.equal(n.next('1'), 1);
  assert.equal(n.next(NaN), 1);
  assert.equal(n.next(1), 3);
  assert.equal(n.next(undefined), 1);
});
