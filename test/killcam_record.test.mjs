// The kill replay's recorder (src/killcam_record.js) on a fake game: the sample rate, poses of the local player,
// bots and puppets (with a drone), items in flight, shots and blasts from the effect events, muting, and no
// growth of the heap structures while it records.
import test from 'node:test';
import assert from 'node:assert/strict';
import { KillcamRecorder } from '../src/killcam_record.js';
import { POSE, poseAt, slotOf, eventsIn, evField, EVF, EV_SHOT, EV_BLAST, itemsAt, F_DRONE, F_ALIVE } from '../src/killcam_ring.js';
import { KILLCAM } from '../src/config_killcam.js';

function fakeFx() {
  const L = {};
  return { on(t, fn) { (L[t] ||= []).push(fn); return () => { L[t] = L[t].filter((f) => f !== fn); }; }, emit(t, e) { for (const f of L[t] || []) f(e); }, L };
}
function fakeGame() {
  const player = { alive: true, yaw: 0.5, pitch: 0.1, crouchT: 0, body: { x: 1, y: 0, z: 2, vx: 0, vz: 0, onGround: true },
    eyePos(o) { return o.set(this.body.x, 1.6, this.body.z); } };
  const bot = { alive: true, yaw: 1, pitch: -0.2, crouchT: 0.5, current: 'sniper', body: { x: 10, y: 0, z: 0, vx: 3, vz: 0, onGround: true },
    model: { root: { position: { x: 10, y: 0.1, z: 0 } } }, eye(o) { return o.set(this.body.x, 1.5, this.body.z); } };
  const g = {
    time: 0, player, arsenal: { current: 'ar' }, nades: { list: [] }, proj: { list: [] },
    roster: { localId: 1, list: [{ id: 1, kind: 'local', ent: player }, { id: 100, kind: 'bot', ent: bot }] },
    specials: { slots: new Map([[100, { drone: { present: true, phase: 'flying', pos: { x: 10, y: 6, z: 0 }, yaw: 2, pitch: -0.5 } }]]), remote: new Map() },
  };
  return { g, bot, player };
}
const pose = () => Object.fromEntries(POSE.map((k) => [k, 0]));

test('samples at the configured rate on game time', () => {
  const { g } = fakeGame(), r = new KillcamRecorder(g);
  for (let i = 0; i <= 60; i++) { g.time = i / 60; r.tick(); }
  assert.ok(Math.abs(r.ring.count - (KILLCAM.rate + 1)) <= 1, 'one second: about rate + 1 samples, got ' + r.ring.count);
});

test('local player, bot with its drone: poses as drawn', () => {
  const { g } = fakeGame(), r = new KillcamRecorder(g);
  g.time = 0; r.tick(); g.time = 0.1; g.roster.list[1].ent.body.x = 11; g.roster.list[1].ent.model.root.position.x = 11; r.tick();
  const R = r.ring, o = pose();
  assert.ok(poseAt(R, slotOf(R, 1), 0.1, o));
  assert.equal(o.ex, 1); assert.ok(Math.abs(o.ey - 1.6) < 1e-6); assert.ok(Math.abs(o.yaw - 0.5) < 1e-6);
  assert.equal(r.gunIds[o.gun], 'ar');
  assert.ok(o.flags & F_ALIVE); assert.equal(o.flags & F_DRONE, 0);
  assert.ok(poseAt(R, slotOf(R, 100), 0.05, o));
  assert.ok(Math.abs(o.x - 10.5) < 1e-6, 'the model root, interpolated');
  assert.ok(Math.abs(o.y - 0.1) < 1e-6);
  assert.equal(r.gunIds[o.gun], 'sniper');
  assert.ok(o.flags & F_DRONE);
  assert.equal(o.dy, 6); assert.ok(Math.abs(o.dyaw - 2) < 1e-6);
});

test('grenades and projectiles in flight are recorded with their owner', () => {
  const { g } = fakeGame(), r = new KillcamRecorder(g);
  g.nades.list.push({ pos: { x: 5, y: 2, z: 1 }, owner: 100, def: null });
  g.proj.list.push({ pos: { x: 6, y: 3, z: 1 }, owner: 100, kind: 'rocket' });
  r.tick();
  const got = [];
  itemsAt(r.ring, 0, (x, y, z, owner, kind) => got.push([x, owner, kind]));
  assert.deepEqual(got, [[5, 100, 0], [6, 100, 2]]);
});

test('shots and blasts come from the effect events; muted while a replay plays them', () => {
  const { g } = fakeGame(), r = new KillcamRecorder(g), fx = fakeFx();
  r.attach(fx);
  g.time = 2;
  fx.emit('shot', { id: 100, weapon: 'sniper', muzzle: { x: 1, y: 2, z: 3 }, dir: { x: 0, y: 0, z: -1 } });
  fx.emit('blast', { pos: { x: 4, y: 0, z: 4 }, owner: 100, big: true });
  r.muted = true; fx.emit('shot', { id: 100, weapon: 'ar', muzzle: { x: 0, y: 0, z: 0 }, dir: { x: 1, y: 0, z: 0 } }); r.muted = false;
  fx.emit('shot', { id: 100 }); // malformed: ignored
  const ev = [];
  eventsIn(r.ring, 0, 5, (R, k) => ev.push([evField(R, k, EVF.type), evField(R, k, EVF.owner), r.gunIds[evField(R, k, EVF.code)], evField(R, k, EVF.dz)]));
  assert.deepEqual(ev[0], [EV_SHOT, 100, 'sniper', -1]);
  assert.equal(ev[1][0], EV_BLAST);
  assert.equal(ev.length, 2);
  r.attach(fx); // the same fx again: no second listener
  assert.equal(fx.L.shot.length, 1);
  r.detach();
  assert.equal(fx.L.shot.length, 0);
});

test('the clock going back (a new match) starts the history again', () => {
  const { g } = fakeGame(), r = new KillcamRecorder(g);
  for (let i = 0; i < 10; i++) { g.time = 5 + i * 0.05; r.tick(); }
  g.time = 0.5; r.tick();
  assert.equal(r.ring.count, 1);
});

test('the ring keeps its size however long it records', () => {
  const { g } = fakeGame(), r = new KillcamRecorder(g), cap = r.ring.cap, len = r.ring.pose.length;
  for (let i = 0; i < 5000; i++) { g.time = i / 60; r.tick(); }
  assert.equal(r.ring.count, cap);
  assert.equal(r.ring.pose.length, len);
});
