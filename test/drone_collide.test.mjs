// Drone collision: the sphere sweep (src/drone_sweep.js), the drone-only hull (src/drone_hull.js), the world
// it collides with (src/drone_world.js) and the swept movement (src/special_drone_move.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { DRONE, DRONE_HULL } from '../src/config_specials.js';
import { paneContact, pushOut, sweepBoxes } from '../src/drone_sweep.js';
import { collectHull, DroneHull } from '../src/drone_hull.js';
import { mergeCells, voxelKey } from '../src/drone_hull_merge.js';
import { boundsWalls, createDroneWorld, softMaterial } from '../src/drone_world.js';
import { keepLimits, launchPoint, moveBody, sweptTo } from '../src/special_drone_move.js';
import { droneSignal, droneStep } from '../src/special_drone.js';
import { Physics } from '../src/physics.js';
import { floorBelow } from '../src/specials_play_fx.js';

const R = DRONE.radius;
const box = (minX, minY, minZ, maxX, maxY, maxZ, o = {}) => ({ minX, minY, minZ, maxX, maxY, maxZ, surface: 'concrete', bulletPass: false, ...o });
const FLOOR = box(-50, -1, -50, 50, 0, 50);
const WALL = box(-5, 0, -0.1, 5, 4, 0.1); // a 20 cm wall across z = 0
const out = () => ({ t: 0, nx: 0, ny: 0, nz: 0 });

// a fake BufferGeometry: non-indexed triangles in world space
function geo(tris) {
  const a = new Float32Array(tris.flat(2));
  return { attributes: { position: { count: a.length / 3, getX: (i) => a[i * 3], getY: (i) => a[i * 3 + 1], getZ: (i) => a[i * 3 + 2] } }, index: null };
}
const mat = (key) => ({ userData: { fakeKey: key } });

function worldOf(solids, extra = {}) {
  return createDroneWorld({ physics: new Physics(solids), map: { bounds: { minX: -40, maxX: 40, minZ: -40, maxZ: 40 } }, ...extra });
}

test('sweepBoxes: the sphere stops its radius short of a face and reports the face normal', () => {
  const o = out();
  assert.equal(sweepBoxes([WALL], 1, 0, 1, 2, R, 0, 0, -1, 5, o), true);
  assert.ok(Math.abs(o.t - (2 - 0.1 - R)) < 1e-9);
  assert.deepEqual([o.nx, o.ny, o.nz], [0, 0, 1]);
  assert.equal(sweepBoxes([WALL], 1, 0, 1, 2, R, 0, 0, -1, 1, o), false, 'out of reach is a miss');
  assert.equal(sweepBoxes([WALL], 1, 0, 1, 2, R, 0, 0, 1, 5, o), false, 'moving away is a miss');
  // a centre ray that would pass just over the top still catches the sphere's underside
  assert.equal(sweepBoxes([WALL], 1, 0, 4 + R * 0.5, 2, R, 0, 0, -1, 5, o), true);
  assert.deepEqual([o.nx, o.ny, o.nz], [0, 0, 1]);
});

test('sweepBoxes: a sphere already overlapping may leave but not go deeper', () => {
  const o = out();
  assert.equal(sweepBoxes([WALL], 1, 0, 1, 0.2, R, 0, 0, -1, 1, o), true);
  assert.equal(o.t, 0);
  assert.equal(o.nz, 1);
  assert.equal(sweepBoxes([WALL], 1, 0, 1, 0.2, R, 0, 0, 1, 1, o), false);
  assert.equal(sweepBoxes([WALL], 1, 0, 1, 0.3 + R, R, 1, 0, 0, 1, o), false, 'gliding along a touched face is free');
});

test('pushOut takes the shortest way out and paneContact stops r from the plane', () => {
  const p = pushOut([WALL], 1, { x: 0, y: 1, z: 0.15 }, R, 0.02);
  assert.equal(p.moved, true);
  assert.ok(Math.abs(p.z - (0.1 + R + 0.02)) < 1e-9 && p.x === 0 && p.y === 1);
  assert.equal(pushOut([WALL], 1, { x: 0, y: 1, z: 1 }, R, 0.02).moved, false);
  assert.ok(Math.abs(paneContact(2, R, 1) - (2 - R)) < 1e-12);
  assert.ok(Math.abs(paneContact(2, R, 0.5) - (2 - 2 * R)) < 1e-12);
  assert.equal(paneContact(0.1, R, 1), 0);
});

test('mergeCells merges a slab of voxels into one box', () => {
  const cells = new Set();
  for (let x = 0; x < 4; x++) for (let z = 0; z < 3; z++) for (let y = 0; y < 2; y++) cells.add(voxelKey(x, y, z));
  cells.add(voxelKey(-3, 5, -7));
  const boxes = mergeCells(cells, 0.25);
  assert.equal(boxes.length, 2);
  const big = boxes.find((b) => b.maxX - b.minX > 0.5);
  assert.deepEqual([big.minX, big.maxX, big.minY, big.maxY, big.minZ, big.maxZ], [0, 1, 0, 0.5, 0, 0.75]);
  const one = boxes.find((b) => b !== big);
  assert.deepEqual([one.minX, one.minY, one.minZ], [-0.75, 1.25, -1.75]);
});

test('drone hull: a pitched roof over a box gets drone-only boxes, trim on a wall does not', () => {
  const house = box(0, 0, 0, 6, 3, 6);
  const roof = [[[0, 3, 0], [6, 3, 0], [3, 5, 3]], [[0, 3, 6], [3, 5, 3], [6, 3, 6]]];
  const trim = [[[0, 1, -0.05], [6, 1, -0.05], [6, 2, -0.05]]]; // a facade drawn 5 cm off the wall box
  const batches = new Map([[mat('roof'), [geo(roof)]], [mat('plaster'), [geo(trim)]], [mat('leaf'), [geo([[[20, 1, 20], [24, 1, 20], [22, 4, 22]]])]]]);
  const src = collectHull(batches, [FLOOR, house], { skip: (m) => softMaterial(m) });
  assert.equal(src.count, 2, 'only the two roof triangles are kept');
  const hull = new DroneHull(src);
  assert.equal(hull.complete, false);
  const list = [];
  const n = hull.boxesIn(-1, -1, 7, 7, list);
  assert.ok(n > 0);
  for (let i = 0; i < n; i++) assert.equal(list[i].droneOnly, true);
  const o = out();
  // straight down onto the roof ridge: stopped above the eaves box, well over its top at y = 3
  assert.equal(sweepBoxes(list, n, 3, 8, 3, R, 0, -1, 0, 10, o), true);
  assert.ok(8 - o.t > 4.3, 'stopped near the ridge, got y ' + (8 - o.t));
  while (hull.warm(0, 0, 50)) { /* build the rest */ }
  assert.equal(hull.complete, true);
});

test('drone hull: nothing above the highest floor plus the altitude limit is kept', () => {
  const tower = [[[0, 80, 0], [5, 80, 0], [5, 90, 0]]];
  const src = collectHull(new Map([[mat('cladding'), [geo(tower)]]]), [FLOOR], {});
  assert.equal(src.count, 0);
  assert.ok(src.ceiling < 80 && src.ceiling > DRONE.maxAlt);
});

test('softMaterial: glass, see-through, cut-out and foliage are not solid for the drone', () => {
  assert.equal(softMaterial({ transparent: true, userData: {} }), true);
  assert.equal(softMaterial({ alphaTest: 0.5, userData: {} }), true);
  assert.equal(softMaterial(mat('window glass')), true);
  assert.equal(softMaterial(mat('leafMat')), true);
  assert.equal(softMaterial(mat('roof tiles')), false);
  const M = { tiles: { userData: {} } };
  assert.equal(softMaterial(M.tiles, M, new Map([[M.tiles, 'tiles']])), false);
});

test('drone world: bullet-passable railings, the bounds and unbroken glass stop the drone', () => {
  const rail = box(-3, 0, 4.95, 3, 1.1, 5.05, { bulletPass: true });
  const w = worldOf([FLOOR, rail]);
  const hit = w.sweep(0, 0.8, 7, R, 0, 0, -1, 5);
  assert.ok(hit && Math.abs(hit.t - (7 - 5.05 - R)) < 1e-9, 'a railing bullets fly through still stops the drone');
  const edge = w.sweep(38, 5, 0, R, 1, 0, 0, 5);
  assert.ok(edge && Math.abs(edge.t - (2 - R)) < 1e-9, 'the bounds are a wall');
  assert.equal(boundsWalls(null).length, 0);
  const panes = { firstPane(x, y, z, dx, dy, dz, max, h) { const t = (z - 2) / -dz; if (!(t >= 0 && t <= max)) return false; h.t = t; h.nx = 0; h.ny = 0; h.nz = 1; return true; } };
  const g = worldOf([FLOOR], { destruct: panes });
  const p = g.sweep(0, 1, 4, R, 0, 0, -1, 5);
  assert.ok(p && Math.abs(p.t - (2 - R)) < 1e-9, 'unbroken pane');
  assert.equal(worldOf([FLOOR]).sweep(0, 1, 4, R, 0, 0, -1, 1), null);
  const free = w.unstick(0, 0.1, 0, R);
  assert.ok(free && free.y >= R, 'unstick lifts a sphere sunk into the floor');
  assert.equal(w.unstick(0, 2, 0, R), null);
});

test('moveBody slides along a wall it meets at an angle and keeps most of the speed along it', () => {
  const w = worldOf([FLOOR, WALL]);
  let p = { x: -2, y: 1, z: 0.5 }, v = { x: 8, y: 0, z: -1.2 };
  for (let i = 0; i < 30; i++) ({ pos: p, vel: v } = moveBody(p, v, 1 / 60, w.sweep, false));
  assert.ok(p.z >= 0.1 + R - 1e-6, 'never inside the wall: z ' + p.z);
  assert.ok(p.x > 1.5, 'slid along it: x ' + p.x);
  assert.ok(Math.abs(v.z) < 1e-9 && v.x === 8, 'no speed into the wall, the sideways speed kept');
  // a hard head-on hit springs back a little, a soft touch does not
  const hard = moveBody({ x: 0, y: 1, z: 0.5 }, { x: 0, y: 0, z: -10 }, 0.1, w.sweep, false);
  assert.ok(hard.vel.z > 0 && hard.vel.z <= 10 * DRONE.bounce + 1e-9);
  const soft = moveBody({ x: 0, y: 1, z: 0.4 }, { x: 0, y: 0, z: -1 }, 0.5, w.sweep, false);
  assert.equal(soft.vel.z, 0);
});

test('a big frame step does not tunnel through a thin wall', () => {
  const w = worldOf([FLOOR, box(-5, 0, -0.02, 5, 4, 0.02)]);
  const r = moveBody({ x: 0, y: 1, z: 3 }, { x: 0, y: 0, z: -16 }, 0.5, w.sweep, false);
  assert.ok(r.pos.z > 0.02 + R - 1e-6, 'z ' + r.pos.z);
});

test('launch from a pilot pressed against a wall stays on the pilot side', () => {
  const w = worldOf([FLOOR, WALL, box(-5, 2.3, 0.1, 5, 2.5, 3)]); // and a low ceiling over the pilot
  const eye = { x: 0, y: 1.6, z: 0.45 };
  const p = launchPoint(eye, { x: 0, y: 0, z: -1 }, w.sweep, w.unstick);
  assert.ok(p.z >= 0.1 + R - 1e-6, 'z ' + p.z);
  assert.ok(p.y <= 2.3 - R + 1e-6, 'y ' + p.y);
  const s = droneStep(null, { deploy: true, eye, pilot: { x: 0, y: 0, z: 0.45 }, lookYaw: 0, lookPitch: 0, sweep: w.sweep, unstick: w.unstick }, 1 / 60);
  assert.ok(s.pos.z >= 0.1 + R - 1e-6);
});

test('altitude and range corrections are swept, never through a surface', () => {
  const w = worldOf([FLOOR, box(-5, 2, -5, 5, 2.2, 5)]);
  // a floor probe that says the floor is the slab overhead must not lift the drone through it
  const lim = keepLimits({ x: 0, y: 1, z: 0 }, { x: 0, y: 0, z: 0 }, { floorY: 2.2, sweep: w.sweep }, false, droneSignal);
  assert.ok(lim.pos.y <= 2 - R + 1e-6, 'y ' + lim.pos.y);
  const wall = worldOf([FLOOR, box(-5, 0, -0.1, 5, 30, 0.1)]);
  const back = keepLimits({ x: 0, y: 1, z: -2 }, { x: 0, y: 0, z: -1 }, { pilot: { x: 0, y: 1, z: DRONE.maxRange - 3 }, sweep: wall.sweep }, false, droneSignal);
  assert.ok(back.pos.z <= -0.1 - R + 1e-6, 'pulled back toward the pilot but stopped at the wall: z ' + back.pos.z);
  assert.equal(sweptTo({ x: 0, y: 1, z: 0 }, { x: 0, y: 1, z: 0 }, wall.sweep).blocked, false);
});

test('floorBelow never reports a floor above the point asked about', () => {
  const physics = new Physics([FLOOR, box(-5, 2, -5, 5, 2.05, 5)]);
  const sp = { g: { physics }, _phit: {} };
  assert.ok(floorBelow(sp, 0, 1, 0) <= 1);
  assert.equal(floorBelow(sp, 0, 1, 0), 0);
});

test('the drone hull tuning stays inside what the sweep relies on', () => {
  assert.ok(DRONE_HULL.covered >= DRONE.radius, 'trim closer than the radius is caught by the box it sits on');
  assert.ok(DRONE_HULL.sample <= DRONE_HULL.cell);
  assert.ok(DRONE.subStep < 2 * DRONE.radius, 'a sub-step cannot jump a zero-thickness hull plane');
});

test('pushOut: wedged between two boxes it takes the near free exit, never a long way through a box', () => {
  const house = box(0, 0, -6, 10, 9, 6), sign = box(-0.45, 1.5, -1, -0.3, 2.5, 1);
  const p = pushOut([house, sign], 2, { x: -0.13, y: 2, z: 0 }, R, 0.02);
  assert.ok(Math.abs(p.x + 0.13) + Math.abs(p.y - 2) + Math.abs(p.z) <= 2 * R + 0.02 + 1e-9, 'moved at most a diameter');
  const lone = pushOut([house], 1, { x: -0.13, y: 2, z: 0 }, R, 0.02);
  assert.ok(Math.abs(lone.x - (-R - 0.02)) < 1e-9, 'with room, straight out of the face');
});
