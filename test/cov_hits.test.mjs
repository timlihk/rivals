// Damage routing on the roster (src/hits.js CombatPart): the one way damage lands, and what it must
// never do. Invariants: a dead or protected or not-in-a-live-match victim takes nothing, a hit by someone
// other than the local player gives no feedback, a flame's ticks are summed into one number, and a
// remote puppet's hit is told to its owner rather than applied here.
import test from 'node:test';
import assert from 'node:assert/strict';
import { PerspectiveCamera } from 'three';
import { CombatPart } from '../src/hits.js';
import { Roster, LOCAL_ID, BOT_ID0 } from '../src/combatants.js';
import { WEAPONS, PLAYER } from '../src/config.js';
import { GRENADE } from '../src/config.js';

function makeGame(o = {}) {
  const R = new Roster();
  R.reset(o.me || LOCAL_ID);
  const calls = { hud: [], audio: [], chill: [], foe: [], hear: [], sent: [], stat: [] };
  const g = Object.create(CombatPart.prototype);
  const player = {
    body: { x: 0, y: 0, z: 0 }, yaw: o.yaw ?? 0, hp: o.hp ?? 100, alive: o.alive ?? true, life: 3,
    protectedUntil: o.protected ?? 0, frozen: false,
    damage(amount, fx, fz, silent, soft) {
      if (!this.alive || g.state !== 'live') return;
      this.hp -= amount;
      calls.playerDamage = (calls.playerDamage || []).concat([[amount, fx, fz, silent, soft]]);
      if (this.hp <= 0) { this.hp = 0; this.alive = false; }
    },
  };
  const mkBot = (id, extra = {}) => ({
    id, body: { x: 5, y: 0, z: 5 }, hp: extra.hp ?? 100, alive: extra.alive ?? true, life: extra.life ?? 1,
    protectedUntil: extra.protected ?? 0, remote: !!extra.remote, diff: extra.diff || null,
    damage(amount, zone, point, weaponId, lethal, shooterId) {
      if (!this.alive) return;
      this.hp -= amount;
      calls.botDamage = (calls.botDamage || []).concat([[this.id, amount, zone, weaponId, lethal, shooterId]]);
      if (this.hp <= 0) { this.hp = 0; this.alive = false; }
    },
    hear(x, y, z, loud, src) { calls.hear.push([this.id, x, y, z, loud, src]); },
    ...extra,
  });
  Object.assign(g, {
    roster: R, time: o.time ?? 10, state: o.state ?? 'live', mode: o.mode ?? 'tdm', mp: !!o.mp, tdm: o.tdm === undefined ? {} : o.tdm,
    camera:new PerspectiveCamera(), physics:{los:()=>true},
    player, _bot: null, taken: 0, lastHurtInfo: null, _tickSum: 0, _tickT: -9,
    net: { host: o.host ?? true, me: R.me, other: 0, send: (m) => calls.sent.push(m), flush() {} },
    hud: {
      num: (p, n, head) => calls.hud.push(['num', n, head]),
      hitmarker: (k) => calls.hud.push(['hitmarker', k]),
      flashHurt: (a) => calls.hud.push(['flashHurt', a]),
      damageDir: (d) => calls.hud.push(['damageDir', d]),
    },
    audio: {
      hit: (h) => calls.audio.push(['hit', h]), kill: () => calls.audio.push(['kill']), hurt: () => calls.audio.push(['hurt']),
      pin: () => calls.audio.push(['pin']), gunshot: () => calls.audio.push(['gunshot']), land: () => calls.audio.push(['land']),
      loop: () => ({ set() {} }),
    },
    gadgets: {
      chillHit: (id) => calls.chill.push(id), lock: { locking: false, locked: false },
      stickies: { boom() {}, spawn: () => ({}), advance() {} }, reset() {},
    },
    nades: { spawn: (p, v, owner, def, id) => ({ id: id || 77, owner }), clear() { calls.cleared = (calls.cleared || 0) + 1; } },
    proj: { spawn: (k, p, v, def, owner, tg, id) => ({ id: id || 88, owner, kind: k }), clear() { calls.cleared = (calls.cleared || 0) + 1; } },
    fx: { shot() {} },
    _statHit: (c, s, zone, hp0, alive0) => calls.stat.push([c.id, s, zone, hp0, alive0]),
    onFoeKilled: (c, info) => calls.foe.push([c.id, info]),
    _releaseAll() {}, _claim() {}, _updateRates() {},
  });
  g.camera.position.set(0,1,5); g.camera.updateMatrixWorld();
  R.add({ id: LOCAL_ID, team: 0, kind: 'local', owner: R.me, name: 'ME', ent: player });
  const foe = mkBot(2, o.foe);
  R.add({ id: 2, team: 1, kind: 'remote', owner: o.foeOwner ?? 2, name: 'FOE', ent: foe });
  const mate = mkBot(BOT_ID0, o.mate);
  R.add({ id: BOT_ID0, team: 0, kind: 'bot', owner: R.me, name: 'MATE', ent: mate });
  return { g, R, player, foe, mate, calls };
}

const hit = (g, o = {}) => g.hit(o.v ?? 2, o.dmg ?? 30, o.zone ?? 'body', o.point ?? { x: 0, y: 1, z: 0 }, o.w ?? 'ar', o.s ?? LOCAL_ID, o.opts);

// ------------------------------------------------------------------ who takes nothing
test('hit: an unknown victim or one without an entity is not touched', () => {
  const { g, calls } = makeGame();
  hit(g, { v: 999 });
  hit(g, { v: 0 });
  hit(g, { v: 'two' });
  hit(g, { v: NaN });
  g.hit(undefined, 30, 'body', { x: 0, y: 1, z: 0 }, 'ar', LOCAL_ID);
  g.hit(null, 30, 'body', { x: 0, y: 1, z: 0 }, 'ar', LOCAL_ID);
  g.hit({}, 30, 'body', { x: 0, y: 1, z: 0 }, 'ar', LOCAL_ID);
  assert.deepEqual(calls.botDamage, undefined);
  assert.deepEqual(calls.playerDamage, undefined);
  assert.deepEqual(calls.hud, []);
  assert.deepEqual(calls.stat, []);
});

test('hit: spawn protection stops a hit on a combatant this client owns, before anything else', () => {
  const { g, player, calls } = makeGame({ protected: 20, mate: { protected: 20 } });
  hit(g, { v: LOCAL_ID, dmg: 40 });
  hit(g, { v: BOT_ID0, dmg: 40 });
  assert.equal(player.hp, 100);
  assert.deepEqual(calls.botDamage, undefined);
  assert.deepEqual(calls.stat, [], 'no stat row either');
  // ... and only for the ones this client owns: a remote puppet's protection is its owner's to check
  const r = makeGame({ foe: { protected: 1e9 } });
  hit(r.g, { v: 2, dmg: 40 });
  assert.equal(r.foe.hp, 60, 'a puppet is hit; its owner refuses it in net_sync.acceptHit');
  // the protection ends at the exact moment
  g.time = 20;
  hit(g, { v: LOCAL_ID, dmg: 40 });
  assert.equal(player.hp, 60);
});

test('hit: a dead victim takes nothing and gives no feedback', () => {
  const { g, foe, calls } = makeGame({ foe: { alive: false, hp: 0 }, mate: { alive: false, hp: 0 } });
  hit(g, { v: 2, dmg: 50 });
  hit(g, { v: BOT_ID0, dmg: 50 });
  assert.equal(foe.hp, 0);
  assert.deepEqual(calls.botDamage, undefined);
  assert.deepEqual(calls.hud, []);
  assert.deepEqual(calls.audio, []);
  assert.deepEqual(calls.foe, []);
  // the local player's own guard
  const d = makeGame({ alive: false, hp: 0 });
  hit(d.g, { v: LOCAL_ID, dmg: 50 });
  assert.equal(d.player.hp, 0);
  assert.deepEqual(d.calls.playerDamage, undefined);
});

test('hit: nothing lands while the match is not live', () => {
  for (const state of ['countdown', 'roundEnd', 'matchEnd', 'menu', '']) {
    const { g, player, foe, calls } = makeGame({ state });
    hit(g, { v: 2, dmg: 50 });
    hit(g, { v: LOCAL_ID, dmg: 50 });
    assert.equal(foe.hp, 100, `state ${state}`);
    assert.equal(player.hp, 100, `state ${state}`);
    assert.deepEqual(calls.hud, []);
  }

test('hit: the stat hook is told the hp and alive flag from before the hit, whatever the match state', () => {
  // the live / hostile / over filters live in mode_tdm_stats._statHit (see cov_mode_tdm.test.mjs)
  for (const state of ['live', 'roundEnd']) {
    const { g, calls } = makeGame({ state, foe: { hp: 40 } });
    hit(g, { v: 2, dmg: 10, s: LOCAL_ID });
    assert.deepEqual(calls.stat, [[2, LOCAL_ID, 'body', 40, true]], `state ${state}`);
  }
});
});

test('hit: a kill cannot be reported twice for the same death', () => {
  const { g, foe, calls } = makeGame({ foe: { hp: 20 } });
  hit(g, { v: 2, dmg: 50 });
  assert.equal(foe.alive, false);
  const kills = calls.foe.length;
  hit(g, { v: 2, dmg: 50 });
  hit(g, { v: 2, dmg: 50 });
  assert.equal(calls.foe.length, kills, 'a dead puppet is not killed again');
});

// ------------------------------------------------------------------ feedback
test('hit: only the local player\'s own shots give feedback', () => {
  const { g, calls } = makeGame();
  hit(g, { v: 2, dmg: 10, s: 2 });
  hit(g, { v: 2, dmg: 10, s: BOT_ID0 });
  hit(g, { v: 2, dmg: 10, s: 999 });
  assert.deepEqual(calls.hud, []);
  assert.deepEqual(calls.audio, []);
  hit(g, { v: 2, dmg: 10, s: LOCAL_ID });
  assert.deepEqual(calls.hud, [['num', 10, false], ['hitmarker', 'hit']]);
  assert.deepEqual(calls.audio, [['hit', false]]);
});

test('hit: a head hit and a kill are marked as such', () => {
  const h = makeGame();
  hit(h.g, { v: 2, dmg: 10, zone: 'head' });
  assert.deepEqual(h.calls.hud, [['num', 10, true], ['hitmarker', 'head']]);
  assert.deepEqual(h.calls.audio, [['hit', true]]);
  const k = makeGame({ foe: { hp: 20 } });
  hit(k.g, { v: 2, dmg: 50, zone: 'head' });
  assert.deepEqual(k.calls.hud.at(-1), ['hitmarker', 'kill']);
  assert.deepEqual(k.calls.audio.at(-1), ['kill']);
  assert.deepEqual(k.calls.foe, [[2, { weapon: 'ar', head: true, lethal: undefined }]], 'no opts: lethal is not set');
  // a lethal flag counts as a head hit for the report
  const l = makeGame({ foe: { hp: 20 } });
  hit(l.g, { v: 2, dmg: 50, w: 'knife', opts: { lethal: true } });
  assert.deepEqual(l.calls.foe, [[2, { weapon: 'knife', head: true, lethal: true }]]);
});

test('hit: a flame\'s ticks are summed into one number a few times a second', () => {
  const { g, calls } = makeGame({ foe: { hp: 1000 } });
  const nums = () => calls.hud.filter((c) => c[0] === 'num');
  // the first tick of a burst shows at once (nothing has been shown for a while)
  g.time = 10;
  hit(g, { v: 2, dmg: 4, w: 'flamer' });
  assert.deepEqual(nums(), [['num', 4, false]]);
  // the next ticks, inside the 0.3 s window, only add up
  for (let i = 0; i < 4; i++) hit(g, { v: 2, dmg: 4, w: 'flamer' });
  assert.equal(nums().length, 1, 'still one number');
  g.time = 10.2;
  for (let i = 0; i < 5; i++) hit(g, { v: 2, dmg: 4, w: 'flamer' });
  assert.equal(nums().length, 1, 'still inside the window');
  // past the window the whole sum is flushed: 4 (first) + 4 x 9 ticks = 40
  g.time = 10.4;
  hit(g, { v: 2, dmg: 4, w: 'flamer' });
  assert.deepEqual(nums().at(-1), ['num', 40, false]);
  assert.equal(nums().length, 2);
  // the sum starts again from zero
  g.time = 11;
  hit(g, { v: 2, dmg: 4, w: 'flamer' });
  assert.deepEqual(nums().at(-1), ['num', 4, false]);
  // an arc caster sums the same way
  const a = makeGame({ foe: { hp: 1000 } });
  a.g.time = 10;
  for (let i = 0; i < 3; i++) hit(a.g, { v: 2, dmg: 5, w: 'tesla' });
  assert.equal(a.calls.hud.filter((c) => c[0] === 'num').length, 1);
  // an ordinary gun shows its number at once
  const b = makeGame({ foe: { hp: 1000 } });
  hit(b.g, { v: 2, dmg: 36, w: 'ar' });
  hit(b.g, { v: 2, dmg: 36, w: 'ar' });
  assert.deepEqual(b.calls.hud.filter((c) => c[0] === 'num'), [['num', 36, false], ['num', 36, false]]);
});

test('hit: the damage number shown is capped at 100 however much was summed', () => {
  const { g, calls } = makeGame({ foe: { hp: 100000 } });
  g.time = 10;
  for (let i = 0; i < 40; i++) hit(g, { v: 2, dmg: 20, w: 'flamer' });
  const nums = calls.hud.filter((c) => c[0] === 'num');
  assert.ok(nums.length >= 1);
  for (const n of nums) assert.ok(n[1] <= 100, `number ${n[1]}`);
});

test('hit: lastHurtInfo records what hurt the local player, only while it is alive in a live match', () => {
  const { g } = makeGame();
  hit(g, { v: LOCAL_ID, dmg: 10, zone: 'head', w: 'sniper', s: 2 });
  assert.deepEqual(g.lastHurtInfo, { weapon: 'sniper', head: true, lethal: false, by: 2 });
  hit(g, { v: LOCAL_ID, dmg: 10, zone: 'body', w: 'knife', s: 0, opts: { lethal: true } });
  assert.deepEqual(g.lastHurtInfo, { weapon: 'knife', head: true, lethal: true, by: 0 }, 'by 0: nobody');
  // a hit on a bot does not overwrite it
  hit(g, { v: 2, dmg: 10, w: 'ar', s: 2 });
  assert.equal(g.lastHurtInfo.weapon, 'knife');
  // not while dead, not outside a live match
  const d = makeGame({ alive: false, hp: 0 });
  hit(d.g, { v: LOCAL_ID, dmg: 10, s: 2 });
  assert.equal(d.g.lastHurtInfo, null);
  const n = makeGame({ state: 'roundEnd' });
  hit(n.g, { v: LOCAL_ID, dmg: 10, s: 2 });
  assert.equal(n.g.lastHurtInfo, null);
});

test('hit: a flame burn and a chill go through their own paths', () => {
  const { g, player, calls } = makeGame();
  hit(g, { v: LOCAL_ID, dmg: 4, w: 'flamer', s: 2, opts: { flame: true, from: { x: 3, z: 4 } } });
  assert.deepEqual(calls.playerDamage.at(-1), [4, 3, 4, false, true], 'soft: a burn does not flinch the view much');
  assert.equal(player.hp, 96);
  hit(g, { v: LOCAL_ID, dmg: 12, w: 'freeze', s: 2, opts: { chill: true } });
  assert.deepEqual(calls.chill, [LOCAL_ID]);
  assert.equal(player.hp, 84);
  // a chill on a bot
  hit(g, { v: 2, dmg: 12, w: 'freeze', s: LOCAL_ID, opts: { chill: true } });
  assert.deepEqual(calls.chill, [LOCAL_ID, 2]);
  // an ordinary hit never chills
  hit(g, { v: 2, dmg: 12, w: 'ar', s: LOCAL_ID });
  assert.equal(calls.chill.length, 2);
  // outside a live match the local player's chill is not applied
  const n = makeGame({ state: 'roundEnd' });
  hit(n.g, { v: LOCAL_ID, dmg: 12, w: 'freeze', s: 2, opts: { chill: true } });
  assert.deepEqual(n.calls.chill, []);
});

test('hit: the end-screen stat row gets the hp before the hit and whether the victim was alive', () => {
  const { g, calls } = makeGame({ foe: { hp: 40 } });
  hit(g, { v: 2, dmg: 10, s: LOCAL_ID });
  assert.deepEqual(calls.stat, [[2, LOCAL_ID, 'body', 40, true]]);
  hit(g, { v: 2, dmg: 100, s: LOCAL_ID });
  assert.deepEqual(calls.stat.at(-1), [2, LOCAL_ID, 'body', 30, true]);
  // no tdm, no stat row
  const d = makeGame({ tdm: null });
  hit(d.g, { v: 2, dmg: 10, s: LOCAL_ID });
  assert.deepEqual(d.calls.stat, []);
  // a refused hit leaves no row (the mate is owned here, so its protection is ours to honour)
  const p = makeGame({ mate: { protected: 1e9 } });
  hit(p.g, { v: BOT_ID0, dmg: 10, s: 2 });
  assert.deepEqual(p.calls.stat, []);
  assert.equal(p.mate.hp, 100);
});

test('damageBot routes to hit on the duel opponent', () => {
  const { g, foe, calls } = makeGame();
  g.damageBot(25, 'head', { x: 0, y: 1, z: 0 }, 'sniper', true);
  assert.equal(foe.hp, 75);
  assert.deepEqual(calls.botDamage, [[2, 25, 'head', 'sniper', true, LOCAL_ID]]);
});

// ------------------------------------------------------------------ ids, geometry, noise
test('cid: a number is itself, the legacy names map to the local player and the duel opponent', () => {
  const { g, foe } = makeGame();
  assert.equal(g.cid(7), 7);
  assert.equal(g.cid(0), 0);
  assert.equal(g.cid('player'), LOCAL_ID);
  assert.equal(g.cid('bot'), 2);
  assert.equal(g.cid('remote'), 2);
  assert.equal(g.cid(true), 2);
  assert.equal(g.cid(undefined), 2);
  assert.equal(g.cid('anything else'), 2);
  // with no opponent at all there is no id
  const solo = makeGame();
  solo.R.remove(2);
  solo.g._bot = null;
  assert.equal(solo.g.cid('bot'), 0);
  assert.equal(solo.g.bot, null);
});

test('puppet: the entity of a combatant, or the duel opponent', () => {
  const { g, player, foe, mate } = makeGame();
  assert.equal(g.puppet(LOCAL_ID), player);
  assert.equal(g.puppet(2), foe);
  assert.equal(g.puppet(BOT_ID0), mate);
  assert.equal(g.puppet(999), foe, 'an unknown id falls back to the opponent');
});

test('myId and isHost', () => {
  const { g } = makeGame();
  assert.equal(g.myId, LOCAL_ID);
  assert.equal(g.isHost, true, 'offline is always the host');
  const online = makeGame({ mp: true, host: false });
  assert.equal(online.g.isHost, false);
  const hosting = makeGame({ mp: true, host: true });
  assert.equal(hosting.g.isHost, true);
  // with no local combatant the id is this client's member id
  const none = makeGame();
  none.R.remove(LOCAL_ID);
  assert.equal(none.g.myId, none.R.me);
});

test('panTo and distTo: the pan follows the listener\'s yaw and never exceeds +-0.8', () => {
  const { g } = makeGame({ yaw: 0 });
  assert.equal(g.distTo(3, 4), 5);
  assert.equal(g.distTo(0, 0), 0);
  // panTo is the left / right component of the direction, so a source dead ahead or dead behind is centred
  assert.ok(Math.abs(g.panTo(0, -10)) < 1e-9, 'dead ahead is centred');
  assert.ok(Math.abs(g.panTo(0, 10)) < 1e-9, 'dead behind is centred');
  assert.ok(Math.abs(g.panTo(10, 0) - 0.8) < 1e-9, 'hard right is +0.8');
  assert.ok(Math.abs(g.panTo(-10, 0) + 0.8) < 1e-9, 'hard left is -0.8');
  // turning the view moves the pan with it
  g.player.yaw = Math.PI / 2;
  assert.ok(Math.abs(g.panTo(0, -10) - 0.8) < 1e-9, 'turned to face -x: what was ahead is now on the right');
  assert.ok(Math.abs(g.panTo(-10, 0)) < 1e-9, 'and -x is dead ahead');
  for (const yaw of [0, 1, -2, Math.PI, 5]) {
    g.player.yaw = yaw;
    for (let a = 0; a < 6.3; a += 0.3) {
      const p = g.panTo(Math.sin(a) * 20, Math.cos(a) * 20);
      assert.ok(p >= -0.8 - 1e-9 && p <= 0.8 + 1e-9, `pan ${p}`);
      assert.ok(Number.isFinite(p));
    }
  }
  // a source exactly where the listener stands does not divide by zero
  assert.ok(Number.isFinite(g.panTo(g.player.body.x, g.player.body.z)));
});

test('noise: every entity that can hear is told, with the source id', () => {
  const { g, calls } = makeGame();
  g.noise(1, 2, 3, 60, 2);
  assert.deepEqual(calls.hear, [[2, 1, 2, 3, 60, 2], [BOT_ID0, 1, 2, 3, 60, 2]], 'not the local player: it has no hear()');
  // an entity without hear() is skipped
  g.roster.get(2).ent.hear = null;
  g.noise(0, 0, 0, 10, 0);
  assert.equal(calls.hear.length, 3);
  // no roster at all
  const bare = Object.create(CombatPart.prototype);
  bare.roster = null;
  assert.doesNotThrow(() => bare.noise(0, 0, 0, 1, 1));
});

test('onPlayerHurt: the total taken grows and the direction is relative to the view', () => {
  const { g, calls } = makeGame({ yaw: 0 });
  g.onPlayerHurt(10, 0, -5);
  g.onPlayerHurt(5, 0, -5);
  assert.equal(g.taken, 15);
  assert.deepEqual(calls.hud.filter((c) => c[0] === 'flashHurt'), [['flashHurt', 10], ['flashHurt', 5]]);
  const dirs = calls.hud.filter((c) => c[0] === 'damageDir');
  assert.equal(dirs.length, 2);
  for (const [, d] of dirs) assert.ok(Number.isFinite(d) && Math.abs(d) <= 180);
  // dead ahead (the source at -z, yaw 0) is 0 degrees
  assert.ok(Math.abs(dirs[0][1]) < 1e-9, `ahead is 0, got ${dirs[0][1]}`);
});

// ------------------------------------------------------------------ grenades and projectiles
test('spawnGrenade / spawnProjectile: an owned bot\'s shot is replicated, the local player\'s is not', () => {
  const { g, calls } = makeGame({ mp: true });
  const pos = { x: 1.234, y: 1, z: -2 }, vel = { x: 0, y: 3, z: -17 };
  g.spawnGrenade(pos, vel, BOT_ID0, null, 0);
  assert.deepEqual(calls.sent.at(-1), { t: 'nade', p: [1.23, 1, -2], v: [0, 3, -17], k: undefined, id: 77, s: BOT_ID0 });
  g.spawnGrenade(pos, vel, BOT_ID0, WEAPONS.gl, 0);
  assert.equal(calls.sent.at(-1).k, 'gl', 'a 40 mm round names its launcher');
  g.spawnGrenade(pos, vel, LOCAL_ID, null, 0);
  assert.equal(calls.sent.length, 2, 'the local player\'s own throw is not replicated');
  // a copy that arrived from the network (an id given) is never re-sent
  g.spawnGrenade(pos, vel, 2, null, 5);
  assert.equal(calls.sent.length, 2);
  // offline: nothing goes out at all
  const off = makeGame({ mp: false });
  off.g.spawnGrenade(pos, vel, BOT_ID0, null, 0);
  off.g.spawnProjectile('rocket', pos, vel, WEAPONS.bazooka, BOT_ID0);
  assert.deepEqual(off.calls.sent, []);
});

test('spawnProjectile: the owner and the homing target are combatant ids', () => {
  const { g, calls } = makeGame({ mp: true });
  const pos = { x: 0, y: 1, z: 0 }, vel = { x: 0, y: 0, z: -20 };
  g.spawnProjectile('rocket', pos, vel, WEAPONS.bazooka, BOT_ID0);
  assert.deepEqual(calls.sent.at(-1), { t: 'proj', k: 'rocket', w: 'bazooka', p: [0, 1, 0], v: [0, 0, -20], tg: undefined, id: 88, s: BOT_ID0 });
  assert.equal(calls.sent.length, 1);
  g.spawnProjectile('homing', pos, vel, WEAPONS.homing, BOT_ID0, 2);
  assert.equal(calls.sent.at(-1).tg, 2);
  assert.equal(calls.sent.length, 2);
  // a target given as a legacy name
  g.spawnProjectile('homing', pos, vel, WEAPONS.homing, BOT_ID0, 'player');
  assert.equal(calls.sent.at(-1).tg, LOCAL_ID);
  assert.equal(calls.sent.length, 3);
  // the legacy "the remote one" owner resolves to the duel opponent's id
  assert.equal(g.spawnProjectile('bolt', pos, vel, WEAPONS.plasma, true).owner, 2);
  // ... which is a remote human, so its shot is not replicated
  assert.equal(calls.sent.length, 3);
  // the default owner is the local player
  assert.equal(g.spawnProjectile('bolt', pos, vel, WEAPONS.plasma).owner, LOCAL_ID);
  assert.equal(calls.sent.length, 3, 'the local player\'s own shot is not replicated');
  // a copy that arrived from the network keeps its id and is never re-sent
  assert.equal(g.spawnProjectile('rocket', pos, vel, WEAPONS.bazooka, BOT_ID0, null, 42).id, 42);
  assert.equal(calls.sent.length, 3);
});

test('_clearGrenades / _clearProjectiles empty the pools', () => {
  const { g, calls } = makeGame();
  g._clearGrenades();
  assert.equal(calls.cleared, 1);
  g._clearProjectiles();
  assert.equal(calls.cleared, 2);
});

test('_syncRoster: the duel roster is the local player and one opponent', () => {
  const { g, R, player } = makeGame();
  const bot = { id: 5, team: 1, remote: false, body: { x: 0, y: 0, z: 0 }, glint: { hide() {} }, arcT: 0, flameT: 0, game: g };
  g._bot = bot;
  g.mp = false;
  g._syncRoster();
  assert.equal(g.mode, 'duel');
  assert.equal(R.list.length, 2);
  assert.equal(R.local.ent, player);
  assert.equal(R.get(LOCAL_ID).kind, 'local');
  const foe = R.get(BOT_ID0);
  assert.ok(foe, 'offline the opponent is a bot at the first bot id');
  assert.equal(foe.kind, 'bot');
  assert.equal(foe.owner, R.me);
  assert.equal(bot.id, BOT_ID0, 'the entity takes the roster id');
  assert.equal(bot.remote, false);
  // online: the opponent is the other human's puppet, with its relay member id
  const o = makeGame({ mp: true });
  const ob = { id: 5, team: 1, remote: false, body: { x: 0, y: 0, z: 0 }, glint: { hide() {} }, arcT: 0, flameT: 0, game: o.g };
  o.g._bot = ob;
  o.g.net.me = 3;
  o.g.net.other = 4;
  o.g._syncRoster();
  assert.equal(o.R.list.length, 2);
  assert.equal(o.R.get(3).kind, 'local');
  assert.equal(o.R.get(4).kind, 'remote');
  assert.equal(o.R.get(4).owner, 4);
  assert.equal(ob.remote, true);
  assert.equal(ob.id, 4);
  // with no opponent entity at all: just the player
  const s = makeGame();
  s.g._bot = null;
  s.g._syncRoster();
  assert.equal(s.R.list.length, 1);
});
