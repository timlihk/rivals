// Full bullet pipeline (src/ballistics.js) against the real collision code with stub fx and a roster
// (src/combatants.js) of the local player (id 1) and a target bot (id 100).
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Ballistics } from '../src/ballistics.js';
import { Physics } from '../src/physics.js';
import { WEAPONS, BALLISTICS } from '../src/config.js';
import { Roster } from '../src/combatants.js';
import { matchRules } from '../src/rules.js';

const box = (minX, minY, minZ, maxX, maxY, maxZ, surface) => ({ minX, minY, minZ, maxX, maxY, maxZ, surface, bulletPass: false });

function world(cover) {
  const hits = [];
  const target = { x: 0, y: 1.2, z: -30 }; // a 0.6 m target box 30 m down -z
  const game = {
    state: 'live',
    physics: new Physics(cover ? [cover] : []),
    fx: { impact() {}, sparks() {}, tracer() {} },
    audio: { whiz() {} },
    arsenal: { hits: 0, heads: 0, dealt: 0 },
    roster: new Roster(),
    get myId() { return this.roster.localId; },
    bot: {
      alive: true,
      raycast(ox, oy, oz, dx, dy, dz, maxT) {
        const t = (target.z + 0.3 - oz) / dz;
        if (!(t > 0) || t > maxT) return null;
        const x = ox + dx * t, y = oy + dy * t;
        if (Math.abs(x - target.x) > 0.35 || Math.abs(y - target.y) > 0.5) return null;
        return { t, zone: 'body', point: new THREE.Vector3(x, y, target.z + 0.3) };
      },
    },
    hit(victimId, dmg, zone) { if (victimId === 100) hits.push({ dmg, zone, time: game.t }); },
    t: 0,
  };
  game.roster.add({ id: 1, kind: 'local', owner: 1, ent: { alive: true, raycast: () => null } });
  game.roster.add({ id: 100, kind: 'bot', owner: 1, ent: game.bot });
  game.ballistics = new Ballistics(game);
  game.ballistics.rnd = () => 0; // smallest deflection, fixed direction
  return { game, hits };
}

function shoot(w, cover, secs = 0.5) {
  const { game, hits } = world(cover);
  const o = new THREE.Vector3(0, 1.2, 0), d = new THREE.Vector3(0, 0, -1);
  game.ballistics.fire({ origin: o, dir: d, def: WEAPONS[w], owner: 1, muzzle: o });
  for (let i = 0; i < secs * 60; i++) { game.t += 1 / 60; game.ballistics.update(1 / 60); }
  return hits;
}

test('a rifle round reaches 30 m after the expected flight time with full damage', () => {
  const hits = shoot('ar', null);
  assert.equal(hits.length, 1);
  assert.ok(Math.abs(hits[0].dmg - WEAPONS.ar.dmg) < 1e-6);
  assert.ok(hits[0].time >= 0.03 && hits[0].time <= 0.05, `arrived at ${hits[0].time}`);
});

test('a rifle round through a 1 m wooden crate still hurts, but less', () => {
  const hits = shoot('ar', box(-0.5, 0, -10.5, 0.5, 1.5, -9.5, 'wood'));
  assert.equal(hits.length, 1);
  assert.ok(hits[0].dmg < WEAPONS.ar.dmg * 0.8 && hits[0].dmg > WEAPONS.ar.dmg * 0.5, `dmg ${hits[0].dmg}`);
});

test('nothing gets through a concrete block', () => {
  for (const w of ['ar', 'sniper', 'revolver']) assert.equal(shoot(w, box(-0.5, 0, -10.5, 0.5, 1.5, -9.5, 'concrete')).length, 0, w);
});

test('revolver stops in the crate and thick container steel stops every rifle', () => {
  assert.equal(shoot('revolver', box(-0.5, 0, -10.5, 0.5, 1.5, -9.5, 'wood')).length, 0);
  assert.equal(shoot('ar', box(-3, 0, -11.2, 3, 2.6, -8.8, 'metal')).length, 0);
  assert.equal(shoot('sniper', box(-3, 0, -11.2, 3, 2.6, -8.8, 'metal')).length, 0);
});

test('bullets are pooled and retired', () => {
  const { game } = world(null);
  const o = new THREE.Vector3(0, 1.2, 0), d = new THREE.Vector3(0, 0.2, -1).normalize();
  for (let i = 0; i < BALLISTICS.pool + 10; i++) game.ballistics.fire({ origin: o, dir: d, def: WEAPONS.ar, owner: 2, muzzle: o }); // another player's: visual only
  assert.equal(game.ballistics.live, BALLISTICS.pool);
  for (let i = 0; i < 200; i++) game.ballistics.update(1 / 60);
  assert.equal(game.ballistics.live, 0);
});

test('whiz sound is suppressed behind blocking cover in realistic but preserved in standard', () => {
  const runCase = (rules) => {
    const whizzes = [], nearMisses = [];
    const wall = box(0.4, 0, -18, 0.8, 3, -12, 'concrete');
    const game = {
      state: 'live',
      time: 1,
      matchRules: rules,
      physics: new Physics(wall ? [wall] : []),
      fx: { impact() {}, sparks() {}, tracer() {} },
      audio: { whiz(pan, dist, x, y, z, speed) { whizzes.push({ pan, dist, x, y, z, speed }); } },
      roster: new Roster(),
      get myId() { return this.roster.localId; },
    };
    const localEnt = {
      alive: true, yaw: 0,
      head: (out) => out.set(1.2, 1.5, -15),
      nearMiss: (k) => nearMisses.push(k),
      raycast: () => null,
    };
    game.roster.add({ id: 1, kind: 'local', owner: 1, ent: localEnt });
    game.roster.add({ id: 100, kind: 'bot', owner: 1, ent: { alive: true, raycast: () => null } });
    game.ballistics = new Ballistics(game);
    const o = new THREE.Vector3(0, 1.5, 0), d = new THREE.Vector3(0, 0, -1);
    game.ballistics.fire({ origin: o, dir: d, def: WEAPONS.ar, owner: 100, muzzle: o });
    for (let i = 0; i < 6; i++) game.ballistics.update(1 / 60);
    return { whizzes, nearMisses };
  };

  const std = runCase(undefined);
  assert.equal(std.whizzes.length, 1, 'standard keeps existing whiz behind cover');
  assert.equal(std.nearMisses.length, 0, 'standard still blocks nearMiss camera punch behind cover');

  const realBlocked = runCase(matchRules('realistic'));
  assert.equal(realBlocked.whizzes.length, 0, 'realistic suppresses whiz when LOS from closest point to head is blocked');
  assert.equal(realBlocked.nearMisses.length, 0);

  // Clear LOS in realistic fires both whiz and nearMiss exactly once
  const whizzes = [], nearMisses = [];
  const game = {
    state: 'live', time: 1, matchRules: matchRules('realistic'),
    physics: new Physics([]),
    fx: { impact() {}, sparks() {}, tracer() {} },
    audio: { whiz(pan, dist) { whizzes.push({ pan, dist }); } },
    roster: new Roster(),
    get myId() { return this.roster.localId; },
  };
  game.roster.add({ id: 1, kind: 'local', owner: 1, ent: { alive: true, yaw: 0, head: (out) => out.set(1.2, 1.5, -15), nearMiss: (k) => nearMisses.push(k), raycast: () => null } });
  game.roster.add({ id: 100, kind: 'bot', owner: 1, ent: { alive: true, raycast: () => null } });
  game.ballistics = new Ballistics(game);
  const o = new THREE.Vector3(0, 1.5, 0), d = new THREE.Vector3(0, 0, -1);
  game.ballistics.fire({ origin: o, dir: d, def: WEAPONS.ar, owner: 100, muzzle: o });
  for (let i = 0; i < 10; i++) game.ballistics.update(1 / 60);
  assert.equal(whizzes.length, 1);
  assert.equal(nearMisses.length, 1);
});
