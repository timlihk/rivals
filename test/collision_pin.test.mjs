// Pinned numbers for the allocation refactor of the collision step and the ragdoll solver. The fixture was
// recorded from the code as it was before the refactor (git HEAD 5604bcf), so every value here is asserted
// exactly: a shared Float64Array scratch or an out-parameter may not change a single moving body.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Physics } from '../src/physics.js';
import { Ragdoll, EQ, LIM, MIN, MAX, hingeSide, capsuleOut } from '../src/soldier_ragdoll.js';
import { RAGDOLL } from '../src/soldier_config.js';
import { MV } from '../src/config_move.js';

const PIN = JSON.parse(readFileSync(new URL('./helpers/collision_pin.json', import.meta.url), 'utf8'));

const solids = [
  { minX: -20, maxX: 20, minY: -1, maxY: 0, minZ: -20, maxZ: 20 },
  { minX: 2, maxX: 2.4, minY: 0, maxY: 3, minZ: -5, maxZ: 5 },
  { minX: -4, maxX: 4, minY: 0, maxY: 0.35, minZ: 1.2, maxZ: 2.6 },
];

function ragdollRun() {
  const rd = new Ragdoll(6, RAGDOLL.solver);
  const start = [[0, 1.6, 0], [0.28, 1.15, 0.1], [0, 1.1, 0.05], [-0.3, 1.5, -0.1], [0.9, 0.8, 0.4], [1.4, 0.5, 0.2]];
  start.forEach((p, i) => { rd.rad[i] = 0.07 + i * 0.01; rd.pos.set(p, i * 3); rd.prev.set(p, i * 3); });
  for (let i = 0; i < 5; i++) rd.stick(i, i + 1, rd.dist(i, i + 1), 0.9, i === 2 ? MIN : i === 3 ? MAX : EQ);
  rd.stick(0, 5, 1.5, 0.4);
  rd.setVelocity(1, 2.5, 1, 0.5, 1 / 60);
  const lim = rd.lim, hinge = [];
  const limits = () => {
    lim[LIM.DX] = 0; lim[LIM.DY] = 0; lim[LIM.DZ] = -1; lim[LIM.MIN] = 0; lim[LIM.K] = 1;
    hingeSide(rd, 0, 1, 2); hinge.push(lim[LIM.PUSH]);
    lim[LIM.DX] = 0; lim[LIM.DY] = 1; lim[LIM.DZ] = 0; lim[LIM.MIN] = 0.05; lim[LIM.K] = 0.7;
    hingeSide(rd, 0, 1, 2); hinge.push(lim[LIM.PUSH]);
    lim[LIM.R] = 0.2; capsuleOut(rd, 4, 0, 3);
    lim[LIM.R] = 0.16; capsuleOut(rd, 5, 1, 2);
  };
  const frames = [];
  for (let i = 0; i < 240; i++) {
    rd.step(1 / 60, solids, limits);
    if (i % 20 === 0) frames.push({ pos: [...rd.pos], prev: [...rd.prev], impact: rd.impact, maxSpeed: rd.maxSpeed, h: rd.h, still: rd.still, asleep: rd.asleep });
  }
  return { frames, hinge, touch: [...rd.touch], final: [rd.impact, rd.maxSpeed, rd.h, rd.still, rd.asleep ? 1 : 0] };
}

test('ragdoll: the pre-refactor trajectory is reproduced exactly', () => {
  const now = ragdollRun();
  assert.equal(now.frames.length, PIN.ragdoll.frames.length);
  for (let f = 0; f < now.frames.length; f++) {
    const a = now.frames[f], b = PIN.ragdoll.frames[f];
    for (let i = 0; i < a.pos.length; i++) assert.equal(a.pos[i], b.pos[i], `frame ${f} pos[${i}]`);
    for (let i = 0; i < a.prev.length; i++) assert.equal(a.prev[i], b.prev[i], `frame ${f} prev[${i}]`);
    assert.deepEqual([a.impact, a.maxSpeed, a.h, a.still, a.asleep], [b.impact, b.maxSpeed, b.h, b.still, b.asleep], `frame ${f}`);
  }
  for (let i = 0; i < now.hinge.length; i++) assert.equal(now.hinge[i], PIN.ragdoll.hinge[i], `hinge push ${i}`);
  assert.deepEqual(now.touch, PIN.ragdoll.touch);
  assert.deepEqual(now.final, PIN.ragdoll.final);
});

test('hingeSide and capsuleOut report the same push they used to return', () => {
  const d = new Ragdoll(4, RAGDOLL.solver);
  [[0, 1, 0], [0, 0.5, 0.2], [0, 0, 0], [0.05, 0.5, 0]].forEach((p, i) => { d.pos.set(p, i * 3); d.prev.set(p, i * 3); });
  d.rad[3] = 0.05;
  const lim = d.lim;
  lim[LIM.DX] = 0; lim[LIM.DY] = 0; lim[LIM.DZ] = -1; lim[LIM.MIN] = 0; lim[LIM.K] = 1;
  assert.equal(hingeSide(d, 0, 1, 2), true);
  assert.equal(lim[LIM.PUSH], PIN.calls.hingeIn);
  lim[LIM.DZ] = 1; lim[LIM.MIN] = -1;
  assert.equal(hingeSide(d, 0, 1, 2), false, 'inside the limit: untouched');
  assert.equal(lim[LIM.PUSH], PIN.calls.hingeOut);
  lim[LIM.R] = 0.15;
  assert.equal(capsuleOut(d, 3, 0, 2), PIN.calls.cap1);
  assert.equal(capsuleOut(d, 3, 0, 2), PIN.calls.cap2);
  for (let i = 0; i < d.pos.length; i++) assert.equal(d.pos[i], PIN.calls.x[i], `particle ${i}`);
});

function physicsRun() {
  const boxes = [
    { minX: -30, maxX: 30, minY: -1, maxY: 0, minZ: -30, maxZ: 30 },
    { minX: 1, maxX: 2, minY: 0, maxY: 0.2, minZ: -2, maxZ: 2 },
    { minX: 4, maxX: 5, minY: 0, maxY: 3, minZ: -2, maxZ: 2 },
    { minX: -2, maxX: 2, minY: 1.9, maxY: 2.4, minZ: -6, maxZ: -4 },
    { minX: -6, maxX: -3, minY: 0, maxY: 0.35, minZ: 3, maxZ: 6 },
  ];
  const phys = new Physics(boxes);
  const body = { x: -3, y: 0.02, z: 0, vx: 3, vy: 0, vz: 0.6, r: 0.3, h: 1.8, onGround: true, hitWall: false };
  const view = {};
  const walk = [];
  for (let i = 0; i < 120; i++) {
    body.vy -= 9.8 / 60;
    phys.move(body, 1 / 60, 0.36, view);
    if (i % 3 === 0) walk.push([body.x, body.y, body.z, body.onGround ? 1 : 0, body.hitWall ? 1 : 0, body.stepped, view.y, body.support ? body.support.maxY : -1]);
  }
  const hit = {}, rays = [];
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2, dy = ((i % 5) - 2) * 0.15;
    const dx = Math.cos(a), dz = Math.sin(a), l = Math.hypot(dx, dy, dz);
    const ok = phys.raycast(0, 1.1, 0, dx / l, dy / l, dz / l, 18, hit);
    rays.push([ok ? 1 : 0, hit.t, hit.solid ? boxes.indexOf(hit.solid) : -1, hit.nx, hit.ny, hit.nz]);
    rays.push([phys.raycast(0, 1.1, 0, dx / l, dy / l, dz / l, 18, null) ? 1 : 0]);
    rays.push([phys.los(0, 1.1, 0, dx * 9, 1.1 + dy * 9, dz * 9) ? 1 : 0]);
  }
  const queries = [
    phys.boxFree(0, 0, 0, 0.3, 1.8) ? 1 : 0, phys.boxFree(1.5, 0.1, 0, 0.3, 1.8) ? 1 : 0,
    phys.groundY(0, 5, 0), phys.groundY(-4, 5, 4),
    phys.supportBelow({ x: 0, y: 0.4, z: 4.5, r: 0.3 }, 0.36, 0.36) ? 1 : 0,
    phys.viewTarget({ x: -2.5, y: 0.02, z: 4.5, vx: 3, vz: 0, r: 0.3, h: 1.8, support: boxes[4] }, { support: boxes[4] }, 0.36),
  ];
  return { walk, rays, queries };
}

test('physics: the pre-refactor walk, ray fan and probes are reproduced exactly', () => {
  const now = physicsRun();
  for (let i = 0; i < now.walk.length; i++) assert.deepEqual(now.walk[i], PIN.walk[i], `walk ${i}`);
  for (let i = 0; i < now.rays.length; i++) assert.deepEqual(now.rays[i], PIN.rays[i], `ray ${i}`);
  assert.deepEqual(now.queries, PIN.queries);
});

test('physics: the hot scratch paths agree with their argument-taking wrappers', () => {
  const boxes = solids.slice();
  const phys = new Physics(boxes);
  const body = { x: 0, y: 0.02, z: 0, vx: 2, vy: 0, vz: 1.4, r: 0.3, h: 1.8, onGround: true, hitWall: false };
  const viaArgs = { ...body }, viaScratch = { ...body };
  for (let i = 0; i < 60; i++) {
    viaArgs.vy -= 9.8 / 60;
    phys.move(viaArgs, 1 / 60, 0.36);
    viaScratch.vy -= 9.8 / 60;
    phys.mv[MV.DT] = 1 / 60; phys.mv[MV.STEP] = 0.36;
    phys.moveScratch(viaScratch);
    assert.deepEqual([viaScratch.x, viaScratch.y, viaScratch.z, viaScratch.stepped], [viaArgs.x, viaArgs.y, viaArgs.z, viaArgs.stepped], `frame ${i}`);
  }
  assert.equal(typeof phys.losVec({ x: 0, y: 1, z: 0 }, { x: 9, y: 1, z: 0 }), 'boolean');
  assert.equal(phys.losVec({ x: 0, y: 1, z: 0 }, { x: 9, y: 1, z: 0 }), phys.los(0, 1, 0, 9, 1, 0));
  phys.mv[MV.STEP] = 0.36;
  phys.mv[MV.SB_DEPTH] = 0.36; phys.mv[MV.SB_RISE] = 0.36; phys.mv[MV.SB_X] = 0; phys.mv[MV.SB_Z] = 0;
  assert.equal(phys.supportBelowStep({ x: 0, y: 0.4, z: 0, r: 0.3 }), phys.supportBelow({ x: 0, y: 0.4, z: 0, r: 0.3 }, 0.36, 0.36));
});
