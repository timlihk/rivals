import test from 'node:test';
import assert from 'node:assert/strict';
import { Ragdoll, EQ, LIM, MIN, MAX, acquireRagdoll, capsuleOut, hingeSide, releaseRagdoll } from '../src/soldier_ragdoll.js';
import { RAGDOLL } from '../src/soldier_config.js';

const near = (a, b, eps = 1e-4) => assert.ok(Math.abs(a - b) < eps, `${a} != ${b}`);
const FLOOR = { minX: -50, maxX: 50, minY: -1, maxY: 0, minZ: -50, maxZ: 50 };
const set = (rd, i, x, y, z) => { rd.pos.set([x, y, z], i * 3); rd.prev.set([x, y, z], i * 3); };

function run(rd, solids, seconds) {
  for (let t = 0; t < seconds && !rd.asleep; t += 1 / 60) rd.step(1 / 60, solids);
}

test('ragdoll: a dropped particle lands on the floor, stops and falls asleep', () => {
  const rd = new Ragdoll(1, RAGDOLL.solver);
  rd.rad[0] = 0.1; set(rd, 0, 0, 2, 0);
  run(rd, [FLOOR], 6);
  assert.ok(rd.asleep, 'asleep');
  near(rd.pos[1], 0.1, 0.01);
  const y = rd.pos[1];
  rd.step(1 / 60, [FLOOR]);
  assert.equal(rd.pos[1], y, 'an asleep body costs nothing and does not move');
  rd.wake();
  assert.equal(rd.asleep, false);
});

test('ragdoll: sticks hold their length through a fall and a landing', () => {
  const rd = new Ragdoll(2, RAGDOLL.solver);
  rd.rad.fill(0.08); set(rd, 0, 0, 1.5, 0); set(rd, 1, 0.5, 1.9, 0);
  rd.stick(0, 1, rd.dist(0, 1));
  const len = rd.dist(0, 1);
  rd.setVelocity(0, 3, 0, 1, 1 / 60);
  for (let i = 0; i < 240; i++) { rd.step(1 / 60, [FLOOR]); assert.ok(Math.abs(rd.dist(0, 1) - len) < 0.03); }
  assert.ok(rd.pos[1] > 0.07 && rd.pos[4] > 0.07, 'neither end sinks into the floor');
});

test('ragdoll: MIN and MAX sticks only act on their side', () => {
  const rd = new Ragdoll(2, { ...RAGDOLL.solver, gravity: 0 });
  set(rd, 0, 0, 0, 0); set(rd, 1, 1, 0, 0);
  rd.stick(0, 1, 0.5, 1, MIN);
  rd.step(1 / 60, []);
  near(rd.dist(0, 1), 1);
  rd.sticks[0].mode = MAX;
  rd.step(1 / 60, []);
  near(rd.dist(0, 1), 0.5, 1e-3);
  rd.sticks[0].mode = EQ; rd.sticks[0].len = 0.8;
  rd.step(1 / 60, []);
  near(rd.dist(0, 1), 0.8, 1e-3);
});

test('ragdoll: a fast particle does not tunnel through a thin wall and friction stops a slide', () => {
  const wall = { minX: 2, maxX: 2.2, minY: 0, maxY: 3, minZ: -5, maxZ: 5 };
  const rd = new Ragdoll(1, RAGDOLL.solver);
  rd.rad[0] = 0.1; set(rd, 0, 0, 0.5, 0);
  rd.setVelocity(0, 14, 0, 0, 1 / 60);
  run(rd, [FLOOR, wall], 5);
  assert.ok(rd.pos[0] < 2, 'stopped by the wall');
  const s = new Ragdoll(1, RAGDOLL.solver);
  s.rad[0] = 0.1; set(s, 0, 0, 0.1, 0);
  s.setVelocity(0, 4, 0, 0, 1 / 60);
  run(s, [FLOOR], 5);
  assert.ok(s.asleep && s.pos[0] < 3, 'slid ' + s.pos[0]);
});

test('ragdoll: a landing reports its impact speed', () => {
  const rd = new Ragdoll(1, RAGDOLL.solver);
  rd.rad[0] = 0.1; set(rd, 0, 0, 1.5, 0);
  let peak = 0;
  for (let i = 0; i < 90; i++) { rd.step(1 / 60, [FLOOR]); peak = Math.max(peak, rd.impact); }
  assert.ok(peak > 3 && peak < 7, 'impact ' + peak); // sqrt(2 g 1.4) = 5.2 m/s less drag
});

test('hingeSide keeps a knee in front; capsuleOut pushes a hand out of the torso', () => {
  const rd = new Ragdoll(4, RAGDOLL.solver);
  const lim = rd.lim;
  set(rd, 0, 0, 1, 0); set(rd, 1, 0, 0.5, 0.2); set(rd, 2, 0, 0, 0); // knee 0.2 behind (z back)
  lim[LIM.DX] = 0; lim[LIM.DY] = 0; lim[LIM.DZ] = -1; lim[LIM.MIN] = 0; lim[LIM.K] = 1;
  assert.equal(hingeSide(rd, 0, 1, 2), true);
  assert.ok(lim[LIM.PUSH] > 0, 'the push it applied');
  assert.ok(rd.pos[5] < 0.2 && rd.pos[2] > 0 && rd.pos[8] > 0, 'knee forward, hip and foot back');
  lim[LIM.DZ] = 1; lim[LIM.MIN] = -1;
  assert.equal(hingeSide(rd, 0, 1, 2), false, 'inside the limit: untouched');
  assert.equal(lim[LIM.PUSH], 0);
  set(rd, 0, 0, 1, 0); set(rd, 2, 0, 0, 0);
  rd.rad[3] = 0.05; set(rd, 3, 0.05, 0.5, 0);
  lim[LIM.R] = 0.15;
  assert.equal(capsuleOut(rd, 3, 0, 2), true);
  near(Math.hypot(rd.pos[9], rd.pos[11]), 0.2, 1e-3);
  assert.equal(capsuleOut(rd, 3, 0, 2), false);
});

test('ragdoll: speed does not depend on the frame rate or on the anti-tunnel sub-steps', () => {
  const fly = (dt) => {
    const rd = new Ragdoll(1, { ...RAGDOLL.solver, gravity: 0, drag: 0 });
    set(rd, 0, 0, 5, 0);
    rd.setVelocity(0, 6, 0, 0, 1 / 60); // above the tunnel speed: sub-steps kick in
    for (let t = 0; t < 1 - 1e-9; t += dt) rd.step(dt, []);
    return rd.pos[0];
  };
  near(fly(1 / 60), 6, 0.05);
  near(fly(1 / 30), 6, 0.05);
  near(fly(1 / 120), 6, 0.05);
});

test('ragdoll pool reuses the same buffers and stick list across releases', () => {
  const cfg = { ...RAGDOLL.solver, gravity: 0 };
  let built = 0;
  const a = acquireRagdoll(3, cfg, (rd) => { built++; rd.stick(0, 1, 1); });
  const pos = a.pos;
  const sticks = a.sticks;
  const b = acquireRagdoll(3, cfg, () => { built++; });
  assert.notEqual(a, b);
  releaseRagdoll(a);
  const c = acquireRagdoll(3, cfg, () => { built++; });
  assert.equal(c, a);
  assert.equal(c.pos, pos);
  assert.equal(c.sticks, sticks);
  assert.equal(built, 2);
  releaseRagdoll(b);
  releaseRagdoll(c);
});

test('a fall carries the swing foot and releases support asymmetrically', async () => {
  const { Corpse } = await import('../src/soldier_death.js');
  const body = new Ragdoll(13, RAGDOLL.solver);
  const foot = (lock,y,x) => ({lock,sampled:true,velocity:{x,y:0,z:0},last:{y}});
  const v={x:3,y:0,z:0}, feet={l:foot(true,.08,0),r:foot(false,.24,5)};
  Corpse.prototype._loseSupport.call({rd:body,root:{rotation:{y:0}}},feet,v,1,1/60);
  assert.equal(body.prev[10*3],0);
  assert.ok(body.prev[12*3]<-3/60);
  assert.ok(body.prev[1*3+1]>body.prev[0*3+1]);
});

test('ragdoll: a body that is down but kept creeping is braked to rest; one still falling is left alone', () => {
  const C = RAGDOLL.solver;
  // something feeds the particle sideways every frame (as overlapping boxes of a rubble heap did): 0.7 m/s for ever
  const rd = new Ragdoll(1, C);
  rd.rad[0] = 0.1; set(rd, 0, 0, 0.1, 0);
  let frames = 0;
  for (; frames < 600 && !rd.asleep; frames++) { rd.pos[0] += 0.7 / 60; rd.step(1 / 60, [FLOOR]); }
  assert.ok(rd.asleep, 'asleep');
  assert.ok(frames / 60 < C.lieTime + C.lieEase + 0.2, `at rest after ${(frames / 60).toFixed(2)} s`);
  // a long fall is faster than lieSpeed almost at once: never braked in the air
  const drop = new Ragdoll(1, C);
  drop.rad[0] = 0.1; set(drop, 0, 0, 12, 0);
  for (let i = 0; i < 84; i++) drop.step(1 / 60, [FLOOR]);
  assert.ok(drop.pos[1] < 12 - 7, `fell ${(12 - drop.pos[1]).toFixed(1)} m in 1.4 s`);
  assert.equal(drop.lying, 0);
  // slow but hanging in the air (held up by something): not lying, so not braked
  const held = new Ragdoll(2, { ...C, gravity: 0 });
  held.rad.fill(0.1); set(held, 0, 0, 3, 0); set(held, 1, 0.5, 3, 0);
  for (let i = 0; i < 120; i++) held.step(1 / 60, [FLOOR]);
  assert.equal(held.lying, 0);
  drop.wake();
  assert.equal(drop.lying, 0);
});
