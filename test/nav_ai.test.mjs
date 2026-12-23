import test from 'node:test';
import assert from 'node:assert/strict';
import { Physics } from '../src/physics.js';
import { Nav } from '../src/nav.js';

const box = (minX, minY, minZ, maxX, maxY, maxZ) => ({ minX, minY, minZ, maxX, maxY, maxZ, surface: 'concrete' });
// 20 x 20 yard: a tall wall at x = 4, a waist-high block at z = -5, a tall pillar nobody can climb
const world = () => {
  const phys = new Physics([
    box(4, 0, -1, 4.6, 3, 3),        // tall wall
    box(-3, 0, -5.4, 0, 1.25, -4.8), // low cover (crate stack, 1.25 m)
    box(5, 0, -6.4, 8, 1.0, -5.8),   // waist-high barrier (1.0 m)
    box(7, 0, 7, 9, 4, 9),           // pillar: its top is walkable but unreachable
  ]);
  return { phys, nav: new Nav(phys, { minX: -10, maxX: 10, minZ: -10, maxZ: 10 }, 0.5) };
};
const seq = () => { let i = 0; return () => ((i++ * 0.618034) % 1); };

test('main component excludes unreachable spots; random spots come from it', () => {
  const { nav } = world();
  const top = nav.nodeAt(8, 4, 8, 0);
  assert.ok(top && top.h === 4, 'pillar top is a node');
  assert.equal(nav.main[top.id], 0);
  assert.equal(nav.main[nav.nodeAt(0, 0, 0).id], 1);
  for (let i = 0; i < 50; i++) assert.equal(nav.main[nav.randomSpot().id], 1);
});

test('findCover finds a spot behind the wall hidden from the threat', () => {
  const { nav, phys } = world();
  const out = {};
  // threat far to the -x side at eye height; bot near the wall on the threat side
  const n = nav.findCover(2.5, 0, 1, -8, 1.6, 1, 6, 1.62, 1.0, out, 32, seq());
  assert.ok(n, 'found cover');
  assert.equal(phys.los(-8, 1.6, 1, n.x, n.h + 1.0, n.z), false);
  if (!out.low) assert.equal(phys.los(-8, 1.6, 1, n.x, n.h + 1.62, n.z), false);
});

test('findCover reports low cover when only a crouched eye is hidden', () => {
  const { nav, phys } = world();
  const out = {};
  // threat to the -z side, only the low block nearby
  const n = nav.findCover(-1.5, 0, -6, -1.5, 1.6, 2, 2.5, 1.62, 1.0, out, 32, seq());
  assert.ok(n);
  assert.equal(out.low, true);
  assert.equal(phys.los(-1.5, 1.6, 2, n.x, n.h + 1.0, n.z), false);
  assert.equal(phys.los(-1.5, 1.6, 2, n.x, n.h + 1.62, n.z), true);
  // behind the waist-high barrier only the crouched chest is hidden
  const m = nav.findCover(6.5, 0, -7, 6.5, 1.6, 2, 1.5, 1.62, 1.0, out, 32, seq());
  assert.ok(m);
  assert.equal(out.low, true); assert.equal(out.partial, true);
  assert.equal(phys.los(6.5, 1.6, 2, m.x, m.h + 0.8, m.z), false);
});

test('findPeek steps out to a spot that sees the target; findPath is bounded', () => {
  const { nav, phys } = world();
  const n = nav.findPeek(5.5, 0, 1, -6, 1.2, 1, 3.5, 1.62, 24, seq());
  assert.ok(n);
  assert.equal(phys.los(n.x, n.h + 1.62, n.z, -6, 1.2, 1), true);
  assert.ok(nav.findPath(-8, 0, -8, 8, 0, -8), 'normal path');
  assert.equal(nav.findPath(-8, 0, -8, 8, 0, -8, 20), null, 'gives up after maxExpand nodes');
});

test('path warm-up preserves query results, physics scratch and the random stream', async () => {
  const { preparePaths } = await import('../src/match_paths.js');
  const { nav, phys } = world(), cold = world().nav;
  phys.ray.fill(3);
  const before = phys.ray.slice(), random = Math.random;
  try {
    Math.random = () => assert.fail('warm-up consumed random');
    preparePaths(nav);
  } finally { Math.random = random; }
  assert.equal(nav.tick, 0);
  assert.deepEqual(phys.ray, before);
  for (const arr of ['stamp', 'closed', 'g', 'from']) assert.deepEqual(nav[arr], cold[arr]);
  for (let i = -8; i <= 8; i++) {
    assert.deepEqual(nav.findPath(i, 0, -8, -i, 0, 8), cold.findPath(i, 0, -8, -i, 0, 8));
  }
  preparePaths(nav);
  assert.equal(nav.tick, cold.tick);
});

test('directed reachability only excludes impossible paths and keeps one-way drops', () => {
  const { nav } = world(), floor = nav.nodeAt(0, 0, 0), top = nav.nodeAt(8, 4, 8);
  // The pillar is isolated in the generated graph. Give it one explicit
  // outgoing edge so the two directions have different answers.
  // (the flat graph, src/nav_store.js: the pillar's links are copied to the end with the new one added)
  const lo = nav.linkTop;
  for (let k = nav.linkLo[top.id]; k < nav.linkHi[top.id]; k++) nav.addLink(nav.linkTo[k], nav.linkFlags[k]);
  nav.addLink(floor.id, 0);
  nav.linkLo[top.id] = lo; nav.linkHi[top.id] = nav.linkTop;
  nav.main = nav._mainComponent();
  assert.ok(nav.findPath(top.x, top.h, top.z, floor.x, floor.h, floor.z));
  assert.ok(nav.routeExcluded(floor, top));
  assert.ok(!nav.routeExcluded(top, floor));
  assert.ok(!nav.routeExcluded(null, floor));
  for (const a of [floor, top, nav.nodeAt(-2, 1.25, -5)]) {
    for (let id = 0; id < nav.count; id++) {
      const b = nav.node(id);
      if (!nav.routeExcluded(a, b)) continue;
      assert.equal(nav.findPath(a.x, a.h, a.z, b.x, b.h, b.z), null);
    }
  }
});
