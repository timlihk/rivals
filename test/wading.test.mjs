// Item 15: wading movement drag, wake ripples (including tablet variant), and bot nav water path cost.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { WADE } from '../src/config_move.js';
import { wadeQuery, wadeSpeedMul, wadePathCostMul, stepWadeWake } from '../src/wade.js';
import { Water } from '../src/water.js';
import { Physics } from '../src/physics.js';
import { Nav } from '../src/nav.js';
import { FX } from '../src/fx.js';
import { TILE } from '../src/fx_atlas.js';

function makeWaterPool(minX, maxX, minZ, maxZ, surfaceY, depth) {
  const world = new THREE.Group();
  const w = maxX - minX, d = maxZ - minZ;
  const geo = new THREE.PlaneGeometry(w, d);
  geo.rotateX(-Math.PI / 2);
  geo.translate((minX + maxX) / 2, surfaceY, (minZ + maxZ) / 2);
  const mat = new THREE.MeshBasicMaterial();
  mat.userData.waterSurface = true;
  mat.userData.waterDepth = depth;
  world.add(new THREE.Mesh(geo, mat));
  return new Water(world, null);
}

test('15: wadeQuery classifies dry, film, ankle and knee water with config speed & path multipliers', () => {
  assert.ok(WADE.ankleMul < 1 && WADE.ankleMul > 0.7);
  assert.ok(WADE.kneeMul < WADE.ankleMul && WADE.kneeMul > 0.55);
  assert.ok(WADE.anklePathCost > 1 && WADE.kneePathCost > WADE.anklePathCost);
  assert.equal(wadeSpeedMul('none'), 1);
  assert.equal(wadeSpeedMul('film'), 1);
  assert.equal(wadeSpeedMul('ankle'), WADE.ankleMul);
  assert.equal(wadeSpeedMul('knee'), WADE.kneeMul);
  assert.equal(wadePathCostMul('knee'), WADE.kneePathCost);

  const ankleWater = makeWaterPool(-4, 4, -4, 4, 0.14, 0.14);
  const kneeWater = makeWaterPool(-4, 4, -4, 4, 0.32, 0.32);

  const dry = wadeQuery(ankleWater, 'namwai', null, 10, 0, 0);
  assert.equal(dry.kind, 'none'); assert.equal(dry.mul, 1);

  const ankle = wadeQuery(ankleWater, 'namwai', null, 0, 0, 0);
  assert.equal(ankle.kind, 'ankle'); assert.equal(ankle.mul, WADE.ankleMul);

  const knee = wadeQuery(kneeWater, 'namwai', null, 0, 0, 0);
  assert.equal(knee.kind, 'knee'); assert.equal(knee.mul, WADE.kneeMul);

  // Walking on a bridge above water stays dry
  const bridge = wadeQuery(kneeWater, 'namwai', null, 0, 1.0, 0);
  assert.equal(bridge.kind, 'none'); assert.equal(bridge.mul, 1);
});

test('15: Nav.markWater raises A* path cost in knee water so bots prefer a dry route when close in length', () => {
  const floor = { minX: -12, maxX: 12, minY: -1, maxY: 0, minZ: -12, maxZ: 12, surface: 'concrete' };
  const phys = new Physics([floor]);
  const bounds = { minX: -10, maxX: 10, minZ: -10, maxZ: 10 };
  const navDry = new Nav(phys, bounds, 0.5);
  const navWet = new Nav(phys, bounds, 0.5);
  // Central knee-deep pool blocking the straight line from (-5, 0) to (5, 0), with dry banks at |z| > 1.5
  const pool = makeWaterPool(-3, 3, -1.5, 1.5, 0.35, 0.35);
  navWet.markWater(pool, 'namwai', null);
  assert.ok(navWet.nodeCostMul, 'navWet allocated nodeCostMul for water nodes');
  const pDry = navDry.findPath(-5, 0, 0, 5, 0, 0);
  const pWet = navWet.findPath(-5, 0, 0, 5, 0, 0);
  assert.ok(pDry && pWet);
  const maxAbsZDry = Math.max(...pDry.map((w) => Math.abs(w.z)));
  const maxAbsZWet = Math.max(...pWet.map((w) => Math.abs(w.z)));
  assert.ok(maxAbsZWet > maxAbsZDry + 0.5, `wet path detours around knee water (${maxAbsZWet.toFixed(2)} > ${maxAbsZDry.toFixed(2)})`);
});

test('15: stepWadeWake emits expanding ripple rings on desktop and cheaper ripple-only wake on tablet', () => {
  const spawned = [];
  const makeFx = (quality) => ({
    quality,
    particles: { spawn: (o) => spawned.push({ tile: o.tile, size0: o.size0, size1: o.size1, y: o.pos.y }) },
    wadeRipple(x, y, z, dk, vx, vz) { FX.prototype.wadeRipple.call(this, x, y, z, dk, vx, vz); },
  });

  const ent = { body: { x: 0, y: 0, z: 0 } };
  const wade = { kind: 'knee', surfaceY: 0.32, depth: 0.32, mul: WADE.kneeMul };

  // Desktop high: emits ripple rings + wake beads when wading briskly
  const fxHigh = makeFx('high');
  stepWadeWake(ent, 0.8, 3.0, 0, wade, fxHigh);
  assert.ok(spawned.filter((s) => s.tile === TILE.ripple).length >= 2, 'desktop emits main + trailing wake ripple');
  assert.ok(spawned.some((s) => s.tile === TILE.drop), 'desktop knee wade emits small beads');

  // Tablet: emits single cheaper ripple ring (no extra droplets), skips below tabletWakeDist
  spawned.length = 0; ent._wadeDist = 0;
  const fxTab = makeFx('tablet');
  stepWadeWake(ent, 1.0, 3.0, 0, wade, fxTab);
  assert.equal(spawned.filter((s) => s.tile === TILE.ripple).length, 1, 'tablet emits single wake ripple');
  assert.equal(spawned.filter((s) => s.tile === TILE.drop).length, 0, 'tablet omits droplet beads');

  // Dry ground: emits nothing
  spawned.length = 0; ent._wadeDist = 0;
  stepWadeWake(ent, 1.0, 3.0, 0, { kind: 'none', surfaceY: 0, mul: 1 }, fxHigh);
  assert.equal(spawned.length, 0);
});
