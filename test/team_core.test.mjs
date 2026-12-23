// Team-mode combat core with several enemies and teammates (stub games): flame cone, lightning target choice,
// blast self rule, an AI bot's default foe, per-puppet snapshot buffers and the network rates by room size.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { flameDamage } from '../src/flame.js';
import { arcEnd } from '../src/arc_beam.js';
import { selfShare } from '../src/blast.js';
import { Roster } from '../src/combatants.js';
import { SnapBuffer } from '../src/net_interp.js';
import { NET, netRates } from '../src/config_net.js';
import { WEAPONS } from '../src/config.js';

// a soldier standing at (x, 0, z): chest 1.2 m, eye 1.6 m
const soldier = (x, z, alive = true) => ({
  alive, body: { x, y: 0, z },
  chest(o) { return o.set(this.body.x, 1.2, this.body.z); },
  eye(o) { return o.set(this.body.x, 1.6, this.body.z); },
});

// the shooter (id 1, blue) at the origin facing -z; mate 2 (blue), enemies 3, 4 (red), bot 100 (red)
function arena() {
  const roster = new Roster(); roster.reset(1);
  roster.add({ id: 1, team: 0, kind: 'local', owner: 1, ent: soldier(0, 0) });
  roster.add({ id: 2, team: 0, kind: 'remote', owner: 2, ent: soldier(0.3, -3) });
  roster.add({ id: 3, team: 1, kind: 'remote', owner: 3, ent: soldier(-0.3, -4) });
  roster.add({ id: 4, team: 1, kind: 'remote', owner: 4, ent: soldier(0, -2.5) });
  roster.add({ id: 100, team: 1, kind: 'bot', owner: 1, ent: soldier(0, 4) });
  const hits = [];
  const game = {
    state: 'live', roster, time: 0, get myId() { return 1; },
    arsenal: { hits: 0, dealt: 0 }, fx: { spawn() {}, S: {} },
    physics: { los: () => true, raycast: () => false },
    hit(v, dmg, zone, point, w, s) { hits.push({ v, dmg, w, s }); },
  };
  return { game, hits, roster };
}
const EYE = new THREE.Vector3(0, 1.5, 0), AHEAD = new THREE.Vector3(0, 0, -1);

test('flame: every enemy in the cone burns, the teammate in it does not, nothing behind', () => {
  const { game, hits } = arena();
  const d = flameDamage(game, 1, EYE, AHEAD, WEAPONS.flamer);
  assert.deepEqual(hits.map((h) => h.v).sort(), [3, 4]);
  assert.ok(d > 0 && d < 3, 'nearest burn distance');
  assert.ok(hits.every((h) => h.s === 1 && h.w === 'flamer' && h.dmg > 0));
});

test('flame: friendly fire on burns the teammate too; a dead enemy is skipped', () => {
  const { game, hits, roster } = arena();
  roster.ff = true; roster.get(4).ent.alive = false;
  flameDamage(game, 1, EYE, AHEAD, WEAPONS.flamer);
  assert.deepEqual(hits.map((h) => h.v).sort(), [2, 3]);
});

test('lightning snaps to the nearest enemy, never to the nearer teammate', () => {
  const { game, roster } = arena();
  roster.get(4).ent.alive = false;
  const a = arcEnd(game, 1, EYE, AHEAD, WEAPONS.tesla);
  assert.equal(a.c && a.c.id, 3, 'the teammate at 3 m is ignored');
  roster.get(4).ent.alive = true;
  assert.equal(arcEnd(game, 1, EYE, AHEAD, WEAPONS.tesla).c.id, 4, 'nearest enemy');
  const back = arcEnd(game, 1, EYE, new THREE.Vector3(1, 0, 0), WEAPONS.tesla);
  assert.equal(back.c, null); assert.equal(back.target, false);
});

test('a red bot\'s lightning targets the blue team only', () => {
  const { game } = arena();
  game.roster.get(100).ent.body.z = -6;
  const a = arcEnd(game, 100, new THREE.Vector3(0, 1.5, -6), new THREE.Vector3(0, 0, 1), WEAPONS.tesla);
  assert.ok(a.c && (a.c.id === 2 || a.c.id === 1), 'blue target');
});

test('blast self rule: humans take selfMul of their own blast, AI bots none', () => {
  assert.equal(selfShare({ kind: 'local' }, 0.5), 0.5);
  assert.equal(selfShare({ kind: 'bot' }, 0.5), 0);
});

test('an AI bot fights the first living enemy, else the first enemy', () => {
  const { roster } = arena();
  assert.equal(roster.liveFoeOf(100).id, 1);
  roster.get(1).ent.alive = false;
  assert.equal(roster.liveFoeOf(100).id, 2);
  roster.get(2).ent.alive = false;
  assert.equal(roster.liveFoeOf(100).id, 1, 'all dead: the first one');
  assert.equal(roster.liveFoeOf(3).id, 1);
});

test('each puppet has its own snapshot buffer: senders never mix', () => {
  const a = new SnapBuffer(NET), b = new SnapBuffer(NET), out = {};
  const s = (ts, x) => ({ ts, x, y: 0, z: 0, vx: 0, vy: 0, vz: 0, yaw: 0, pitch: 0, g: 1, w: 'ar', fx: 0, hp: 100, a: 1 });
  for (let i = 0; i < 10; i++) { a.push(s(1000 + i * 40, i), 50 + i * 40); b.push(s(9000 + i * 40, 50 + i), 60 + i * 40); }
  a.sample(450, out); const ax = out.x;
  b.sample(450, out); const bx = out.x;
  assert.ok(ax >= 0 && ax <= 9, `a ${ax}`);
  assert.ok(bx >= 50 && bx <= 59, `b ${bx}`);
  b.reset();
  assert.equal(b.size, 0); assert.ok(a.size > 0, 'resetting one leaves the other');
});

test('netRates: the duel keeps its rates; team rooms 30 / 25 / 20 Hz by size, maxSendHz = stateHz + 2', () => {
  assert.deepEqual(netRates(2, false), { stateHz: NET.stateHz, maxSendHz: NET.maxSendHz });
  assert.deepEqual(netRates(2), { stateHz: 30, maxSendHz: 32 });
  assert.deepEqual(netRates(3), { stateHz: 25, maxSendHz: 27 });
  assert.deepEqual(netRates(4), { stateHz: 25, maxSendHz: 27 });
  assert.deepEqual(netRates(5), { stateHz: 20, maxSendHz: 22 });
  assert.deepEqual(netRates(8), { stateHz: 20, maxSendHz: 22 });
  assert.deepEqual(netRates(12), { stateHz: 20, maxSendHz: 22 });
});
