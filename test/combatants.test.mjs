// Roster of combatants (src/combatants.js): ids, ownership, hostility, targets and the shared ray test.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Roster, LOCAL_ID, BOT_ID0 } from '../src/combatants.js';

// an entity whose hit volume is a point on the -z axis at distance d (hit when the ray points down -z)
const ent = (d, alive = true) => ({
  alive,
  raycast(ox, oy, oz, dx, dy, dz, maxT) {
    if (dz > -0.99 || d > maxT) return null;
    return { t: d, zone: 'body', point: { x: ox, y: oy, z: oz - d } };
  },
});

function teams() {
  const r = new Roster();
  r.reset(1);
  r.add({ id: 1, team: 0, kind: 'local', owner: 1, ent: ent(30) });
  r.add({ id: 2, team: 0, kind: 'remote', owner: 2, ent: ent(10) });
  r.add({ id: 3, team: 1, kind: 'remote', owner: 3, ent: ent(20) });
  r.add({ id: 100, team: 1, kind: 'bot', owner: 1, ent: Object.assign(ent(5), { diff: { dmgMul: 0.6 } }) });
  return r;
}

test('duel roster: offline ids, both sides hostile, foe of each', () => {
  const r = new Roster();
  r.add({ id: LOCAL_ID, kind: 'local', ent: ent(1) });
  r.add({ id: BOT_ID0, kind: 'bot', ent: ent(1) });
  assert.equal(r.localId, LOCAL_ID);
  assert.ok(r.hostile(LOCAL_ID, BOT_ID0) && r.hostile(BOT_ID0, LOCAL_ID));
  assert.equal(r.foeOf(LOCAL_ID).id, BOT_ID0);
  assert.equal(r.foeOf(BOT_ID0).id, LOCAL_ID);
  assert.deepEqual(r.targetsOf(LOCAL_ID).map((c) => c.id), [BOT_ID0]);
});

test('hostility: never yourself, teammates only with friendly fire, no team hurts everyone', () => {
  const r = teams();
  assert.equal(r.hostile(1, 1), false);
  assert.equal(r.hostile(1, 1, true), false);
  assert.equal(r.hostile(1, 2), false);
  assert.equal(r.hostile(1, 2, true), true);
  assert.equal(r.hostile(1, 3), true);
  assert.equal(r.hostile(3, 100), false);
  r.add({ id: 4, team: -1, kind: 'remote', owner: 4, ent: ent(1) });
  assert.equal(r.hostile(4, 2), true);
  assert.equal(r.hostile(2, 4), true);
  r.ff = true;
  assert.equal(r.hostile(1, 2), true, 'roster default follows r.ff');
});

test('targetsOf: excludes self, teammates (FF off) and the dead', () => {
  const r = teams();
  assert.deepEqual(r.targetsOf(1).map((c) => c.id), [3, 100]);
  assert.deepEqual(r.targetsOf(1, true).map((c) => c.id), [2, 3, 100]);
  r.get(100).ent.alive = false;
  assert.deepEqual(r.targetsOf(1).map((c) => c.id), [3]);
  assert.deepEqual(r.targetsOf(3).map((c) => c.id), [1, 2]);
});

test('isMine: the local player and this page\'s bots, not the remote humans', () => {
  const r = teams();
  assert.equal(r.isMine(1), true);
  assert.equal(r.isMine(100), true);
  assert.equal(r.isMine(2), false);
  assert.equal(r.isMine(3), false);
  assert.equal(r.isMine(77), false, 'unknown id');
  r.reset(3);
  r.add({ id: 3, kind: 'local', owner: 3 });
  r.add({ id: 100, kind: 'bot', owner: 1 });
  assert.equal(r.isMine(100), false, 'a guest does not own the host\'s bots');
});

test('rayHit: nearest target only, teammates in front are passed through with FF off', () => {
  const r = teams();
  // from 1: targets 3 (20 m) and 100 (5 m); teammate 2 at 10 m is not tested
  let h = r.rayHit(1, 0, 1, 0, 0, 0, -1, 50);
  assert.equal(h.c.id, 100);
  assert.equal(h.t, 5);
  assert.equal(h.zone, 'body');
  r.get(100).ent.alive = false;
  h = r.rayHit(1, 0, 1, 0, 0, 0, -1, 50);
  assert.equal(h.c.id, 3, 'the teammate at 10 m does not block');
  h = r.rayHit(1, 0, 1, 0, 0, 0, -1, 50, true);
  assert.equal(h.c.id, 2, 'with FF the teammate is the nearest');
  assert.equal(r.rayHit(1, 0, 1, 0, 0, 0, -1, 15), null, 'nothing inside maxT');
  assert.equal(r.rayHit(1, 0, 1, 0, 1, 0, 0, 50), null, 'missed');
});

test('dmgMul: a bot\'s difficulty scale, 1 for humans; life follows the entity', () => {
  const r = teams();
  assert.equal(r.dmgMul(100), 0.6);
  assert.equal(r.dmgMul(1), 1);
  assert.equal(r.dmgMul(3), 1);
  assert.equal(r.get(1).life, 0);
  r.get(1).ent.life = 4;
  assert.equal(r.get(1).life, 4);
  r.remove(3);
  assert.equal(r.get(3), null);
  assert.equal(r.list.length, 3);
});
