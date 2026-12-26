// Kill-streak runtime logic without a browser: the HUD model, where rewards may go (src/streaks_place.js) and the
// host's checks of every request (src/streaks_host.js) on a flat test world.
import test from 'node:test';
import assert from 'node:assert/strict';
import { hudModel, st } from '../src/streaks_hud.js';
import { setLang } from '../src/menu_text.js';
import { sentrySpot, callSpot, floorAt } from '../src/streaks_place.js';
import { hostKill, request, hostStep } from '../src/streaks_host.js';
import { STREAK_TEXT } from '../src/streaks_text.js';
import { STRIKE, CRATE, STREAK_NET } from '../src/config_streaks.js';
import { fallTime } from '../src/streaks_crate.js';

// a flat floor at y 0, optionally with a wall plane x = wallX that blocks rays and boxes
function flat(wallX = Infinity) {
  return {
    raycast(ox, oy, oz, dx, dy, dz, max, hit) {
      let t = Infinity;
      if (dy < 0 && oy >= 0) t = -oy / dy;
      if (dx !== 0 && Number.isFinite(wallX)) { const tw = (wallX - ox) / dx; if (tw >= 0 && tw < t) t = tw; }
      if (!(t <= max)) return false;
      if (hit) hit.t = t;
      return true;
    },
    los(ax, ay, az, bx, by, bz) { return !Number.isFinite(wallX) || (ax - wallX) * (bx - wallX) > 0; },
    boxFree(x) { return !Number.isFinite(wallX) || Math.abs(x - wallX) > 0.4; },
  };
}

function world(physics = flat()) {
  const mk = (id, team, kind, x = 0, z = 0) => ({ id, team, kind, ent: { alive: true, yaw: 0, hp: 100, body: { x, y: 0, z, vx: 0, vz: 0 }, eyePos: (o) => o.set(x, 1.6, z), chest: (o) => o.set(x, 1.2, z) } });
  const list = [mk(1, 0, 'local'), mk(2, 1, 'remote', 0, -20), mk(100, 0, 'bot', 3, 0), mk(101, 1, 'bot', 0, -30)];
  const roster = { list, me: 1, get: (id) => list.find((c) => c.id === id) || null, teamOf: (id) => list.find((c) => c.id === id)?.team ?? -1 };
  const g = { isHost: true, time: 10, roster, physics, myId: 1 };
  return { g, S: { rows: {}, seq: 0, turrets: [], crates: [], strikes: [] }, lastReq: new Map(), reqBudget: new Map(), hurtBudget: new Map(), botMemo: new Map(), nextId: 0, now: () => g.time * 1000 };
}
const kill = (sk, s, v, w = 'ar') => hostKill(sk, { s, v, w });
const give = (sk, id, n) => { for (let i = 0; i < n; i++) kill(sk, id, id === 1 ? 2 : 1); };

test('hud model: hidden when off; pips, ready text and hints by state', () => {
  setLang('en');
  assert.equal(hudModel({ on: false }).show, false);
  const m = hudModel({ on: true, row: { n: 3, t3: true, t5: false } });
  assert.equal(m.pips.filter((p) => p.on).length, 3);
  assert.match(m.ready, /AIR STRIKE/); assert.match(m.press, /T/);
  assert.match(hudModel({ on: true, row: { n: 3, t3: true }, key: 'V' }).press, /V/, 'the bound key');
  assert.match(hudModel({ on: true, row: { n: 0, t3: false, t5: true }, touch: true }).press, /REWARD/);
  assert.match(hudModel({ on: true, row: { n: 1, t3: true }, mode: 'call', bad: 'badSpot' }).hint, /No room.*FIRE/);
  assert.equal(hudModel({ on: true, row: { n: 0 }, warn: 'enemy' }).warn, st('incoming'));
});

test('text: Chinese has every English key', () => {
  assert.deepEqual(Object.keys(STREAK_TEXT.zh).sort(), Object.keys(STREAK_TEXT.en).sort());
  setLang('zh'); assert.equal(st('streak'), '连杀'); setLang('en');
});

test('place: sentry fits on open floor, not against a wall; strike spot is the first surface in range', () => {
  const P = flat();
  assert.equal(floorAt(P, 1, 0.2, 1), 0);
  const ok = sentrySpot(P, { x: 0, y: 0, z: 0 }, 0);
  assert.ok(ok.ok); assert.ok(Math.abs(ok.z + 1.6) < 1e-9);
  assert.equal(sentrySpot(flat(-1.6), { x: 0, y: 0, z: 0 }, Math.PI / 2).ok, false, 'a wall where the tripod would stand');
  const s = callSpot(P, { x: 0, y: 1.6, z: 0 }, { x: 0, y: -0.2, z: -0.98 });
  assert.ok(s.ok && Math.abs(s.y) < 1e-9 && s.z < -7);
  assert.equal(callSpot(P, { x: 0, y: 1.6, z: 0 }, { x: 0, y: 0.1, z: -1 }).ok, false, 'sky: nothing in range');
});

test('host: streaks from kills, rewards spent once, refused when not held or out of range', () => {
  const sk = world();
  give(sk, 1, 3);
  assert.deepEqual(sk.S.rows[1], { n: 3, t3: true, t5: false });
  assert.equal(request(sk, 1, { k: 'sentry', y: 0 }), 'held', 'no sentry at 3');
  sk.g.time += 1;
  assert.equal(request(sk, 1, { k: 'strike', p: [0, 0, -(STRIKE.range + 20)], y: 0 }), 'range');
  sk.g.time += 1;
  assert.equal(request(sk, 1, { k: 'strike', p: [0, 0, -20], y: 0 }), 'ok');
  assert.equal(sk.S.strikes.length, 1); assert.equal(sk.S.rows[1].t3, false);
  sk.g.time += 1;
  assert.equal(request(sk, 1, { k: 'crate' }), 'held', 'the small reward is either, not both');
});

test('host: line of sight, rate limit, dead players and remote senders', () => {
  const sk = world(flat(-5));
  give(sk, 1, 3);
  sk.g.roster.get(1).ent.yaw = Math.PI / 2;
  assert.equal(request(sk, 1, { k: 'strike', p: [-10, 0, 0], y: 0 }), 'sight', 'behind a wall');
  assert.equal(request(sk, 1, { k: 'crate' }), 'rate', 'too soon after the last request');
  sk.g.time += STREAK_NET.reqGap;
  sk.g.roster.get(1).ent.alive = false;
  assert.equal(request(sk, 1, { k: 'crate' }), 'dead');
  sk.g.isHost = false;
  assert.equal(request(sk, 1, { k: 'crate' }), 'host');
});

test('host: crate is taken once per team-mate, never by an enemy; refills a bot', () => {
  const sk = world();
  give(sk, 1, 3);
  assert.equal(request(sk, 1, { k: 'crate' }), 'ok');
  const id = sk.S.crates[0].id;
  sk.g.time += 1;
  assert.equal(request(sk, 1, { k: 'take', i: id }), 'refused', 'still falling');
  hostStep(sk, fallTime() + 0.1, sk.now());
  sk.g.time += 1;
  assert.equal(request(sk, 1, { k: 'take', i: id }), 'ok');
  sk.g.time += 1;
  assert.equal(request(sk, 1, { k: 'take', i: id }), 'refused', 'once');
  const enemy = sk.g.roster.get(2); enemy.ent.body.z = 0;
  sk.g.time += 1;
  assert.equal(request(sk, 2, { k: 'take', i: id }), 'refused', 'enemies cannot use it');
  const bot = sk.g.roster.get(100); bot.ent.body.x = 0.5; bot.ent.hp = 20;
  sk.g.time += 1;
  assert.equal(request(sk, 100, { k: 'take', i: id }), 'ok');
  assert.equal(bot.ent.hp, CRATE.heal);
});

test('host: sentry placed in front, damage only from enemies, owner leaving removes everything', () => {
  const sk = world();
  give(sk, 1, 5);
  assert.equal(request(sk, 1, { k: 'sentry', y: 0 }), 'ok');
  assert.equal(sk.S.turrets.length, 1);
  assert.equal(request(sk, 1, { k: 'hurt', o: 1, s: 100, dmg: 30, w: 'ar' }), 'refused', 'a team-mate');
  assert.equal(request(sk, 2, { k: 'hurt', o: 1, s: 101, dmg: 30, w: 'ar' }), 'refused', 'a guest cannot speak for a bot');
  assert.equal(request(sk, 2, { k: 'hurt', o: 1, s: 2, dmg: 9999, w: 'ar' }), 'refused', 'more than one round can do');
  assert.equal(request(sk, 2, { k: 'hurt', o: 1, s: 2, dmg: 30, w: 'ar' }), 'ok');
  assert.ok(sk.S.turrets[0].hp < 150);
  sk.g.roster.list.splice(0, 1);
  hostStep(sk, 0.1, sk.now());
  assert.equal(sk.S.turrets.length, 0); assert.equal(sk.S.rows[1], undefined);
});

test('rewards stay off during the start countdown and the warm-up draws their meshes', async () => {
  const { Streaks } = await import('../src/streaks_play.js');
  const { prepareDrawResources } = await import('../src/match_draw.js');
  const THREE = await import('three');
  const T = { id: 1, over: false, practice: false, counting: true, rules: {} };
  const self = { g: { tdm: T, mode: 'tdm', state: 'live' } };
  assert.equal(Streaks.prototype.active.call(self), false, 'held at the spawn: no rewards yet');
  T.counting = false;
  assert.equal(Streaks.prototype.active.call(self), true, 'live: rewards on');
  const scene = new THREE.Scene(), root = new THREE.Group();
  assert.deepEqual(Streaks.prototype.drawRoots.call({ models: { root } }), [root]);
  assert.deepEqual(prepareDrawResources({ scene, streaks: { drawRoots: () => [root] } }), [root]);
});

test('match end: a reward kill is the caller\'s kill but not a kill in a row nor a long shot; rewards run in CTF', async () => {
  const { createTracker, noteTrackKill } = await import('../src/matchend_stats.js');
  const { MATCHEND } = await import('../src/config_matchend.js');
  const { Streaks } = await import('../src/streaks_play.js');
  for (const w of ['airstrike', 'sentry']) { assert.ok(MATCHEND.noStreakWeapons.includes(w)); assert.ok(MATCHEND.noRangeWeapons.includes(w)); }
  const teamOf = (id) => (id < 100 ? 0 : 1);
  let s = createTracker();
  s = noteTrackKill(s, { victim: 100, shooter: 1, life: 1, time: 1, distM: 10, hostile: true, teamOf });
  s = noteTrackKill(s, { victim: 101, shooter: 1, life: 1, time: 2, distM: 0, hostile: true, teamOf, streak: false });
  s = noteTrackKill(s, { victim: 102, shooter: 1, life: 1, time: 3, distM: 12, hostile: true, teamOf });
  assert.equal(s.kills[1], 3); assert.equal(s.bestStreak[1], 2); assert.equal(s.longest[1], 12);
  const self = { g: { tdm: { id: 1, over: false, practice: false, counting: false, rules: {} }, mode: 'ctf', state: 'live' } };
  assert.equal(Streaks.prototype.active.call(self), true);
});

test('the reward-ready line shows for a while, then only in short pulses and when a wave starts', async () => {
  const { readyShown, READY_LINE: R } = await import('../src/streaks_hud.js');
  assert.equal(readyShown(0), true);
  assert.equal(readyShown(R.show - 0.1), true);
  assert.equal(readyShown(R.show + 1), false, 'gone after its first seconds');
  assert.equal(readyShown(R.show + R.every - R.pulse + 0.1), true, 'back for a pulse');
  assert.equal(readyShown(R.show + R.every + 0.1), false);
  assert.equal(readyShown(R.show + 2 * R.every - 0.1), true, 'and every time after');
  assert.equal(readyShown(R.show + 5, 0.5), true, 'a wave has just started');
  assert.equal(readyShown(R.show + 5, R.pulse + 0.1), false);
  assert.equal(readyShown(NaN), false);
  assert.equal(readyShown(500, Infinity, { show: Infinity, every: 30, pulse: 2 }), true, 'show: Infinity keeps it up, as before');
  assert.equal(hudModel({ on: true, row: { n: 3, t3: true }, wave: 4 }).wave, 4);
});
