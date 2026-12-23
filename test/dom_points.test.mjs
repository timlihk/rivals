// Hold mode point placement (src/dom_points.js): synthetic grid rules (the all-maps check runs in
// test/maps.test.mjs via test/helpers/map_suites/dom_points_maps.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import { placePoints, validatePoints, mirrorAxis, pathField, navPathLen, OFFER } from '../src/dom_points.js';
import { PLACE } from '../src/dom_config.js';

// --- a fake nav grid: a lattice of walkable nodes, so the placement can be checked without a real map -------
function lattice({ minX, maxX, minZ, maxZ, step = 2, blocked = () => false }) {
  const nx = Math.round((maxX - minX) / step), nz = Math.round((maxZ - minZ) / step);
  const nodes = [], cells = new Map();
  const key = (ix, iz) => ix * 10007 + iz;
  for (let iz = 0; iz <= nz; iz++) {
    for (let ix = 0; ix <= nx; ix++) {
      const x = minX + ix * step, z = minZ + iz * step;
      if (blocked(x, z)) continue;
      const n = { id: nodes.length, x, z, h: 0, ix, iz, links: [], costs: [], jump: [] };
      nodes.push(n);
      cells.set(key(ix, iz), n);
    }
  }
  for (const n of nodes) {
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dz) continue;
      const m = cells.get(key(n.ix + dx, n.iz + dz));
      if (!m) continue;
      n.links.push(m.id);
      n.costs.push(Math.hypot(dx, dz) * step);
      n.jump.push(false);
    }
  }
  // the flat link layout of src/nav_store.js that pathField reads
  const linkLo = new Int32Array(nodes.length), linkHi = new Int32Array(nodes.length), linkTo = [], cost = [];
  for (const n of nodes) {
    linkLo[n.id] = linkTo.length;
    for (let k = 0; k < n.links.length; k++) { linkTo.push(n.links[k]); cost.push(n.costs[k]); }
    linkHi[n.id] = linkTo.length;
  }
  const nav = {
    nodes, count: nodes.length, linkLo, linkHi, linkTo,
    linkCost: (id, k) => cost[k],
    nodeAt(x, y, z, maxR = 2) {
      let best = null, bd = Infinity;
      const ix = Math.round((x - minX) / step), iz = Math.round((z - minZ) / step);
      for (let r = 0; r <= maxR; r++) {
        for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
          const m = cells.get(key(ix + dx, iz + dz));
          if (!m) continue;
          const d = Math.hypot(m.x - x, m.z - z) + Math.abs(m.h - y) * 1.5;
          if (d < bd) { bd = d; best = m; }
        }
      }
      return best;
    },
  };
  return nav;
}

const box = (minX, maxX, minZ, maxZ, minY = 0, maxY = 3) => ({ minX, maxX, minZ, maxZ, minY, maxY });
const OPEN = { bounds: { minX: -100, maxX: 100, minZ: -60, maxZ: 60 }, colliders: [] };
const SPAWNS = { A: [[-80, 0, -20], [-80, 0, 0], [-80, 0, 20]], B: [[80, 0, -20], [80, 0, 0], [80, 0, 20]] };
const setup = (o = {}) => {
  const bounds = o.bounds || OPEN.bounds;
  const nav = lattice({ ...bounds, step: o.step || 2, blocked: o.blocked });
  return {
    bounds, colliders: o.colliders || [], spawns: o.spawns || SPAWNS,
    nodeAt: (x, y, z, c) => nav.nodeAt(x, y, z, c), pathLen: navPathLen(nav), nav,
  };
};

test('pathField and navPathLen measure ground travel, not straight lines', () => {
  const nav = lattice({ minX: 0, maxX: 20, minZ: 0, maxZ: 20, step: 1, blocked: (x, z) => x === 10 && z !== 20 });
  const f = pathField(nav, [0, 0, 0]);
  const to = nav.nodeAt(20, 0, 0, 1);
  assert.ok(f[to.id] > 30 && f[to.id] < 60, `around the wall: ${f[to.id]} m, not the 20 m a straight line says`);
  const open = lattice({ minX: 0, maxX: 20, minZ: 0, maxZ: 20, step: 1 });
  assert.ok(Math.abs(navPathLen(open)([0, 0, 0], [20, 0, 20]) - 28.284) < 0.01, 'the open diagonal');
  assert.equal(navPathLen(open)([0, 0, 0], [500, 0, 500]), null, 'off the grid is unreachable');
});

test('mirrorAxis finds the plane the two spawn ends mirror about, and refuses a lopsided map', () => {
  assert.deepEqual(mirrorAxis([[-10, 0, 0], [-10, 0, 5]], [[10, 0, 0], [10, 0, 5]]), { x: 0 });
  assert.deepEqual(mirrorAxis([[-10, 0, 0]], [[14, 0, 0]]), { x: 2 }, 'an offset pair mirrors about its midpoint');
  assert.equal(mirrorAxis([[-10, 0, 0]], [[10, 0, 30]]), null, 'not mirrored in z');
  assert.equal(mirrorAxis([[-10, 0, 0], [-10, 0, 8]], [[10, 0, 0], [14, 0, 8]]), null, 'one end is longer');
  assert.equal(mirrorAxis([], [[10, 0, 0]]), null);
});

test('an open symmetric map gets A, B, C: mirrored, fair and clear of every spawn', () => {
  const o = setup();
  const r = placePoints(o);
  assert.equal(r.ok, true, JSON.stringify(r.fairness));
  assert.deepEqual(r.points.map((p) => p.name), ['A', 'B', 'C']);
  assert.equal(r.fairness.mirrored, true);
  assert.equal(r.fairness.mirrorX, 0);
  assert.deepEqual(validatePoints(o, r.points), []);
  const by = Object.fromEntries(r.points.map((p) => [p.name, p]));
  assert.ok(by.A.x < by.B.x && by.B.x < by.C.x, 'A on blue side, C on red side');
  assert.ok(Math.abs(by.B.x) <= 2, `B near the middle: x=${by.B.x}`);
  assert.ok(r.fairness.balanceB <= PLACE.fairTol, `B travel fair: ${r.fairness.balanceB}`);
  assert.ok(Math.abs(by.A.x + by.C.x) <= 2, 'C mirrors A about x = 0');
  assert.equal(by.A.z, by.C.z);
  const again = placePoints(setup());
  assert.deepEqual(again.points, r.points, 'deterministic');
  assert.deepEqual(again.fairness, r.fairness);
});

test('points keep clear of walls and of every base spawn', () => {
  // a wall across the middle of the map, and a shed near where B would otherwise sit
  const colliders = [box(-2, 2, -60, 60), box(20, 40, -10, 10)];
  const o = setup({ colliders });
  const r = placePoints(o);
  assert.equal(r.ok, true, JSON.stringify(r.fairness));
  for (const p of r.points) {
    for (const c of colliders) {
      const dx = p.x < c.minX ? c.minX - p.x : p.x > c.maxX ? p.x - c.maxX : 0;
      const dz = p.z < c.minZ ? c.minZ - p.z : p.z > c.maxZ ? p.z - c.maxZ : 0;
      assert.ok(Math.hypot(dx, dz) >= PLACE.clear, `${p.name} is ${Math.hypot(dx, dz).toFixed(1)} m from a wall`);
    }
    for (const s of [...SPAWNS.A, ...SPAWNS.B]) {
      assert.ok(Math.hypot(p.x - s[0], p.z - s[2]) >= PLACE.minSpawn, `${p.name} is clear of the spawns`);
    }
  }
  assert.deepEqual(validatePoints(o, r.points), []);
});

test('a map that cannot host the mode says why and picks nothing', () => {
  assert.equal(placePoints({ ...setup(), spawns: {} }).reason, OFFER.noTeamSpawns);
  assert.equal(placePoints({ ...setup(), spawns: { A: SPAWNS.A } }).reason, OFFER.noTeamSpawns);
  assert.equal(placePoints({ bounds: OPEN.bounds, spawns: SPAWNS }).reason, OFFER.noNav);
  const close = placePoints(setup({ spawns: { A: [[-20, 0, 0]], B: [[20, 0, 0]] } }));
  assert.equal(close.reason, OFFER.basesTooClose);
  assert.ok(close.fairness.baseSep < PLACE.minBaseSep);
  const walled = placePoints(setup({ colliders: [box(-100, 100, -60, 60)] }));
  assert.equal(walled.reason, OFFER.noGround);
  // a broad central building: no central point, but the sides are untouched
  const blocked = placePoints(setup({
    colliders: [box(-40, 40, -60, 60)],
  }));
  assert.equal(blocked.ok, false);
  assert.ok([OFFER.noCentralPoint, OFFER.noSidePoint].includes(blocked.reason), blocked.reason);
  assert.ok(blocked.fairness.candidates > 0);
});

test('validatePoints names every rule a bad placement breaks', () => {
  const o = setup();
  const good = placePoints(o);
  assert.deepEqual(validatePoints(o, good.points), []);
  const wrong = good.points.map((p) => ({ ...p, x: p.x + 0.1 }));
  assert.deepEqual(validatePoints(o, wrong), [], 'a small move is still fine');
  const onSpawn = good.points.map((p, i) => (i === 0 ? { ...p, x: -80, z: 0 } : p));
  assert.ok(validatePoints(o, onSpawn).some((q) => q.code === 'near-spawn'));
  const together = good.points.map((p) => ({ ...p, x: 0, z: 0 }));
  const codes = validatePoints(o, together).map((q) => q.code);
  assert.ok(codes.includes('points-too-close'));
  assert.ok(validatePoints(o, [good.points[0]]).length === 1, 'a short list is refused');
});
