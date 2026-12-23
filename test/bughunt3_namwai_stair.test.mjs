// Bughunt3: Nam Wai's roof stairs (0.25 m tread, 0.3 m rise) had no navigation nodes, so bots never used them,
// and the neighbouring edge's parapet collider stood over the stair's way onto the roof (a 0.34 m slot). Now
// each flight carries tread nodes in the main walkable area, a route runs from its foot onto its roof, and a body
// that walks that route (stepping, jumping only where the route says) arrives on the roof.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadMaps } from './helpers/map_harness.mjs';
import { PLAYER } from '../src/config.js';

const H = await loadMaps(), world = H.build('namwai'), nav = world.nav, phys = world.physics;
const FOOT = 2.5; // m in front of the lowest tread, along the flight

// each flight: its treads lowest first (treads of one flight touch the next one up)
function flights() {
  const treads = phys.solids.filter((c) => c.navStep || c.navBridge).sort((a, b) => a.maxY - b.maxY);
  const out = [];
  for (const c of treads) {
    const f = out.find((s) => { const t = s[s.length - 1]; return Math.abs(c.maxY - t.maxY - 0.3) < 0.05 && c.minX < t.maxX + 0.3 && c.maxX > t.minX - 0.3 && c.minZ < t.maxZ + 0.3 && c.maxZ > t.minZ - 0.3; });
    if (f) f.push(c); else out.push([c]);
  }
  return out.filter((s) => s.length >= 10);
}

const mid = (c) => ({ x: (c.minX + c.maxX) / 2, z: (c.minZ + c.maxZ) / 2 });

function walk(path, start) {
  const b = { x: start.x, y: start.y, z: start.z, vx: 0, vy: 0, vz: 0, r: PLAYER.radius, h: PLAYER.height, onGround: true };
  let i = 0;
  for (let f = 0; f < 60 * 40 && i < path.length; f++) {
    const p = path[i], dx = p.x - b.x, dz = p.z - b.z, d = Math.hypot(dx, dz);
    if (d < 0.3 && Math.abs(b.y - p.h) < 0.5) { i++; continue; }
    b.vx = d > 0 ? dx / d * 4 : 0; b.vz = d > 0 ? dz / d * 4 : 0;
    if (p.jump && b.onGround && p.h > b.y + 0.3) b.vy = PLAYER.jumpVel;
    b.vy -= PLAYER.gravity / 60;
    phys.move(b, 1 / 60, PLAYER.stepHeight);
  }
  return b;
}

const list = flights();

test('Nam Wai has its three roof stairs, each marked as steep treads', () => {
  assert.equal(list.length, 3);
});

for (const [k, s] of list.entries()) {
  const lo = s[0], hi = s[s.length - 1], a = mid(lo), b = mid(hi), len = Math.hypot(b.x - a.x, b.z - a.z);
  const foot = { x: a.x - (b.x - a.x) / len * FOOT, z: a.z - (b.z - a.z) / len * FOOT };
  const bridge = s.find((c) => c.navBridge).navBridge, roof = { x: bridge[3], y: bridge[4], z: bridge[5] };

  test(`roof stair ${k}: tread nodes in the main area and a route from the foot onto the roof`, () => {
    let treads = 0;
    for (let i = 0; i < nav.count; i++) {
      const x = nav.x(i), z = nav.z(i);
      if (nav.step[i] && nav.main[i] && s.some((c) => x > c.minX && x < c.maxX && z > c.minZ && z < c.maxZ)) treads++;
    }
    assert.ok(treads >= 10, `${treads} tread nodes in the main area`);
    const footY = nav.node(nav.nodeIdAt(foot.x, lo.maxY, foot.z)).h;
    const path = nav.findPath(foot.x, footY, foot.z, roof.x, roof.y, roof.z);
    assert.ok(path, 'a route from the foot of the stair to the roof');
    const climbed = path.filter((p) => s.some((c) => p.x > c.minX && p.x < c.maxX && p.z > c.minZ && p.z < c.maxZ)).length;
    assert.ok(climbed >= 10, `the route climbs the stair (${climbed} waypoints on it)`);
  });

  test(`roof stair ${k}: a body walking the route arrives on the roof`, () => {
    const footY = nav.node(nav.nodeIdAt(foot.x, lo.maxY, foot.z)).h;
    const path = nav.findPath(foot.x, footY, foot.z, roof.x, roof.y, roof.z);
    assert.ok(path);
    const end = walk(path, { x: foot.x, y: footY, z: foot.z });
    assert.ok(Math.abs(end.y - roof.y) < 0.3 && Math.hypot(end.x - roof.x, end.z - roof.z) < 1,
      `ended at ${end.x.toFixed(2)}, ${end.y.toFixed(2)}, ${end.z.toFixed(2)}; roof ${roof.x.toFixed(2)}, ${roof.y.toFixed(2)}, ${roof.z.toFixed(2)}`);
  });
}
