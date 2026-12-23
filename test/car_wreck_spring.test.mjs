// Item 14 (wreck smoke & tyre spring only): damped bounce on flat tyres + capped thinning wreck smoke with embers.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createTiltSpring, setTiltTarget, stepTiltSpring, wreckSmokeProfile, hoodPoint, tiltFor } from '../src/destruct_vehicle.js';
import { Cars } from '../src/destruct_cars.js';
import { CAR_TYPES } from '../src/vehicle_types.js';
import { DESTRUCT } from '../src/config_world.js';
import { TILE } from '../src/fx_atlas.js';

function makeCarRecord(x = 0, z = 0) {
  const spec = CAR_TYPES.sedan;
  const matrix = new THREE.Matrix4().makeTranslation(x, 0, z);
  const mats = [];
  const mesh = { setMatrixAt(id, m) { mats.push(m.clone()); } };
  const col = { minX: x - spec.L / 2, minY: 0, minZ: z - spec.W / 2, maxX: x + spec.L / 2, maxY: 1.45, maxZ: z + spec.W / 2, surface: 'metal' };
  return { v: { spec, vr: {}, matrix, x, z, ids: [{ mesh, id: 0 }] }, col, mats };
}

test('14: tyre drop uses a short damped bounce (overshoots then settles to exact target)', () => {
  const sp = createTiltSpring();
  const target = tiltFor(CAR_TYPES.sedan, new Set([0]), DESTRUCT.tyreDrop);
  setTiltTarget(sp, target, false);
  assert.equal(sp.active, true);
  assert.equal(sp.dy, 0, 'does not snap instantly on frame 0');

  let minDy = 0, frames = 0;
  for (let i = 0; i < 120 && sp.active; i++) {
    stepTiltSpring(sp, 1 / 60);
    if (sp.dy < minDy) minDy = sp.dy;
    frames++;
  }
  assert.ok(minDy < target.dy - 0.002, `overshoots past target (${minDy.toFixed(4)} < ${target.dy.toFixed(4)})`);
  assert.equal(sp.active, false, `settled within 2s (took ${frames} frames)`);
  assert.ok(frames >= 12 && frames <= 90, `short bounce duration: ${frames} frames`);
  assert.ok(Math.abs(sp.dy - target.dy) < 1e-6 && Math.abs(sp.rx - target.rx) < 1e-6 && Math.abs(sp.rz - target.rz) < 1e-6);

  // Silent (late-joiner / reset) snaps immediately without bouncing
  const sp2 = createTiltSpring();
  setTiltTarget(sp2, target, true);
  assert.equal(sp2.active, false);
  assert.equal(sp2.dy, target.dy);
});

test('14: wreckSmokeProfile emits dense smoke + embers early, thins later, and stops cleanly', () => {
  const W = DESTRUCT.wreckSmoke;
  const early = wreckSmokeProfile(1, W);
  const mid = wreckSmokeProfile(W.emberDur + (W.totalDur - W.emberDur) * 0.5, W);
  const done = wreckSmokeProfile(W.totalDur + 0.1, W);
  assert.equal(early.active, true);
  assert.equal(early.smokeScale, 1);
  assert.ok(early.emberScale > 0.5);
  assert.equal(mid.active, true);
  assert.ok(mid.smokeScale < early.smokeScale && mid.alphaScale < early.alphaScale, 'thins over time');
  assert.equal(mid.emberScale, 0, 'embers die out during thinning');
  assert.equal(done.active, false);

  const h = hoodPoint(CAR_TYPES.sedan, W);
  assert.ok(h.x > 0 && h.y > 0.6 && h.y < 1.5, `hood point above bonnet: ${JSON.stringify(h)}`);
});

test('14: Cars.update animates tyre spring, emits capped wreck smoke + embers via fx.particles, and clears on reset', () => {
  const recs = [makeCarRecord(0, 0), makeCarRecord(10, 0), makeCarRecord(20, 0)];
  const cars = new Cars(recs.map((r) => r.v), recs.map((r) => r.col));
  const spawned = [];
  const fakeFx = {
    quality: 'tablet',
    particles: { normal: { n: 0, limit: 200 }, spawn: (o) => spawned.push({ tile: o.tile, additive: o.additive, vy: o.vel.y, alpha: o.alpha }) },
    sourceWind: () => 1,
    sourceOpen: () => 1,
  };

  // At rest: update does zero work
  cars.update(1 / 60, fakeFx);
  assert.equal(spawned.length, 0);
  assert.equal(recs[0].mats.length, 0);

  // Shoot tyre -> animated over subsequent frames
  const tyre = cars.cars[0].parts.find((p) => p.kind === 'tyre');
  cars.setPart(cars.cars[0], tyre, 1, false);
  cars.update(1 / 60, fakeFx);
  assert.ok(recs[0].mats.length >= 1, 'matrix updated by spring');

  // Wreck all 3 cars on tablet (maxCars.tablet === 2 -> oldest evicted/capped)
  for (const c of cars.cars) cars.startWreckSmoke(c, false, 'tablet');
  const smokingCount = cars.cars.filter((c) => !!c.smoke).length;
  assert.equal(smokingCount, DESTRUCT.wreckSmoke.maxCars.tablet, 'smoking cars capped for tablet');

  for (let i = 0; i < 90; i++) cars.update(1 / 60, fakeFx);
  const smokes = spawned.filter((p) => !p.additive && (p.tile === TILE.billow || p.tile === TILE.vapour));
  const embers = spawned.filter((p) => p.additive && p.tile === TILE.glow);
  assert.ok(smokes.length > 0, `emitted dark rising smoke (${smokes.length})`);
  assert.ok(smokes.every((p) => p.vy > 0), 'smoke rises');
  assert.ok(embers.length > 0, `emitted embers (${embers.length})`);

  // Reset stops all smoke and springs immediately
  cars.reset();
  spawned.length = 0;
  cars.update(1 / 60, fakeFx);
  assert.equal(spawned.length, 0);
  assert.ok(cars.cars.every((c) => !c.smoke && !c.spring.active));
});
