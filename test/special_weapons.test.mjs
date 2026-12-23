import test from 'node:test';
import assert from 'node:assert/strict';
import { SpinState } from '../src/spin_math.js';
import { flameReach, flameExposure, flameTick } from '../src/flame_math.js';
import { dropAt, lobAngle, bounce, stepGrenade } from '../src/arc_math.js';
import { WEAPONS } from '../src/config.js';

const MG = WEAPONS.minigun, FL = WEAPONS.flamer, GL = WEAPONS.gl, XB = WEAPONS.crossbow;

test('minigun only fires after spinning up, slows the carrier, and winds down when released', () => {
  const s = new SpinState(MG);
  assert.equal(s.ready, false);
  assert.equal(s.moveMul(), 1);
  let t = 0;
  while (!s.ready && t < 5) { s.update(1 / 60, true); t += 1 / 60; }
  assert.ok(Math.abs(t - MG.spinUp) < 0.05, 'reaches full speed after spinUp seconds, got ' + t.toFixed(3));
  assert.ok(Math.abs(s.moveMul() - MG.spinMoveMul) < 1e-9);
  s.update(MG.spinDown / 2, false);
  assert.equal(s.ready, false, 'lets go: no longer at firing speed');
  assert.ok(s.spin > 0.4 && s.spin < 0.6);
  s.update(MG.spinDown, false);
  assert.equal(s.spin, 0);
  assert.equal(s.moveMul(), 1);
  s.reset();
  assert.equal(s.spin, 0);
});

test('minigun barrels turn one barrel per shot at full speed', () => {
  const s = new SpinState(MG);
  s.spin = 1;
  const a0 = s.angle;
  s.update(MG.interval, true);
  assert.ok(Math.abs(s.angle - a0 - (Math.PI * 2) / MG.spinBarrels) < 1e-9);
});

test('flame cone: inside range and cone only, padded by target radius', () => {
  const r = FL.flame.range, c = FL.flame.cone;
  assert.ok(flameReach(0, 0, 0, 0, 0, -1, 0, 0, -5, r, c) === 5);
  assert.equal(flameReach(0, 0, 0, 0, 0, -1, 0, 0, -(r + 0.5), r, c), -1, 'beyond range');
  assert.equal(flameReach(0, 0, 0, 0, 0, -1, 0, 0, 3, r, c), -1, 'behind the nozzle');
  const edge = 6 * Math.tan(c * Math.PI / 180);
  assert.ok(flameReach(0, 0, 0, 0, 0, -1, edge * 0.95, 0, -6, r, c) > 0);
  assert.equal(flameReach(0, 0, 0, 0, 0, -1, edge * 1.2, 0, -6, r, c), -1, 'outside the cone');
  assert.ok(flameReach(0, 0, 0, 0, 0, -1, edge * 1.2, 0, -6, r, c, 0.4) > 0, 'target radius widens it');
});

test('flame exposure needs a clear line to at least one body point and picks the nearest', () => {
  const o = { x: 0, y: 1.6, z: 0 }, d = { x: 0, y: 0, z: -1 };
  const pts = [{ x: 0, y: 1.6, z: -8 }, { x: 0, y: 1.2, z: -8 }];
  assert.ok(Math.abs(flameExposure(o, d, pts, FL, () => true) - 8) < 1e-9);
  assert.equal(flameExposure(o, d, pts, FL, () => false), -1, 'a wall in the way blocks it');
  assert.ok(flameExposure(o, d, pts, FL, (p) => p.y < 1.4) > 0, 'only the head is behind cover');
});

test('flame damage per tick falls off with distance and a full tank burns for several seconds', () => {
  assert.equal(flameTick(FL, 2), FL.dmg);
  assert.ok(flameTick(FL, FL.flame.range) < FL.dmg * 0.6);
  const dps = FL.dmg / FL.interval;
  assert.ok(dps > 40 && dps < 90, 'close-range dps in a fair band, got ' + dps);
  assert.ok(FL.mag * FL.interval >= 4, 'tank lasts at least 4 s of fire');
  assert.ok(FL.flame.range <= 14, 'short range');
});

test('crossbow bolt drops noticeably at range; lob angle hits the target', () => {
  assert.ok(dropAt(30, XB.speed, XB.gravity) > 0.5, 'more than half a metre at 30 m');
  assert.ok(dropAt(10, XB.speed, XB.gravity) < 0.15, 'nearly flat up close');
  for (const [dx, dy] of [[10, 0], [25, -1], [18, 2]]) {
    const a = lobAngle(dx, dy, GL.speed, GL.gravity);
    assert.ok(a !== null);
    const vx = Math.cos(a) * GL.speed, vy = Math.sin(a) * GL.speed, t = dx / vx;
    assert.ok(Math.abs(vy * t - 0.5 * GL.gravity * t * t - dy) < 1e-6);
  }
  assert.equal(lobAngle(500, 0, GL.speed, GL.gravity), null, 'out of reach');
  assert.ok(Math.abs(lobAngle(10, 1, 50, 0) - Math.atan2(1, 10)) < 1e-12, 'no gravity: straight line');
});

test('grenade bounce reflects with restitution and friction; never moves into the surface', () => {
  const v = { x: 4, y: -10, z: 0 };
  const imp = bounce(v, 0, 1, 0, 0.5, 0.7);
  assert.equal(imp, 10);
  assert.ok(Math.abs(v.y - 5) < 1e-12);
  assert.ok(Math.abs(v.x - 2.8) < 1e-12);
  assert.equal(bounce(v, 0, 1, 0, 0.5, 0.7), 0, 'moving away: no bounce');
});

test('grenade step: falls, bounces on a floor, settles, and the 40 mm fuse is short', () => {
  const floorRay = (x, y, z, dx, dy, dz, max, hit) => {
    if (dy >= 0) return false;
    const t = y / -dy;
    if (t > max) return false;
    hit.t = t; hit.nx = 0; hit.ny = 1; hit.nz = 0;
    return true;
  };
  const g = { pos: { x: 0, y: 2, z: 0 }, vel: { x: 3, y: 0, z: 0 } };
  const o = { gravity: GL.gravity, restitution: GL.restitution, friction: GL.friction, raycast: floorRay, hit: {}, floorY: 0 };
  let bounces = 0, minY = 9;
  for (let i = 0; i < 600; i++) { if (stepGrenade(g, 1 / 60, o) > 0.5) bounces++; minY = Math.min(minY, g.pos.y); }
  assert.ok(bounces >= 2, 'bounced at least twice, got ' + bounces);
  assert.ok(minY >= 0, 'never below the floor');
  assert.ok(g.pos.y < 0.1 && Math.abs(g.vel.y) < 1, 'settled on the floor');
  assert.ok(g.pos.x > 0.5, 'rolled forward');
  assert.ok(GL.fuse > 0.5 && GL.fuse < 2.5);
  assert.equal(GL.mag, 6);
});
