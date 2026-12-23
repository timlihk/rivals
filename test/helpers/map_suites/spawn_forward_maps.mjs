// Real-map forward respawn checks (shared map builds via test/maps.test.mjs).
import assert from 'node:assert/strict';
import { TEAM } from '../../../src/config_team.js';
import { teamSpawnSet } from '../../../src/maps.js';
import { fightFront, forwardPick, teamCentre } from '../../../src/spawn_forward.js';

const TAU = Math.PI * 2;
const angDiff = (a, b) => { const d = Math.abs(a - b) % TAU; return d > Math.PI ? TAU - d : d; };

function fightNode(W, x, z) {
  const sa = teamSpawnSet(W.map, 0).points[0], sb = teamSpawnSet(W.map, 1).points[0];
  for (let r = 0; r <= 20; r += 2) {
    for (let k = 0; k < 8; k++) {
      const q = W.nav.nodeAt(x + Math.cos(k) * r, 0, z + Math.sin(k) * r, 3);
      if (q && W.nav.findPath(sa[0], sa[1], sa[2], q.x, q.h, q.z, 60000) && W.nav.findPath(sb[0], sb[1], sb[2], q.x, q.h, q.z, 60000)) return q;
    }
  }
  return null;
}

export function registerSpawnForwardMaps(test, { get }) {
  for (const key of ['hkcentral', 'oceanpark', 'peak']) {
    test(`${key}, real nav and colliders: forward points walkable, unseen, rotated, on the own side`, () => {
      const W = get(key), map = W.map;
      const los = (p, e) => W.physics.los(e.x, e.y + 1.6, e.z, p[0], p[1] + 1.6, p[2]);
      const a = teamCentre(map, 0, teamSpawnSet), b = teamCentre(map, 1, teamSpawnSet);
      let fronts = 0;
      for (const t of [0.35, 0.5, 0.65]) {
        const n = fightNode(W, a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t);
        assert.ok(n, `a reachable fight spot at ${t}`);
        const blue = [{ x: n.x - 6, y: n.h, z: n.z }], red = [{ x: n.x + 6, y: n.h, z: n.z }, { x: n.x + 9, y: n.h, z: n.z + 4 }];
        for (const team of [0, 1]) {
          const enemies = team ? blue : red, mates = team ? red : blue, home = team ? b : a;
          const front = fightFront(mates, enemies);
          const pts = [0, 1, 2].map((life) => forwardPick({
            front, home, enemies, mates, los, id: 100, life, nodeAt: (x, y, z, r) => W.nav.nodeAt(x, y, z, r),
            reach: (q) => !!W.nav.findPath(q[0], q[1], q[2], front.x, front.y, front.z),
          }));
          if (!pts[0]) continue;
          fronts++;
          assert.equal(new Set(pts.map((p) => p.join())).size, 3, 'three rotated points');
          const toHome = Math.atan2(home.z - front.z, home.x - front.x);
          for (const p of pts) {
            const node = W.nav.nodeAt(p[0], p[1], p[2], 0);
            assert.ok(node && Math.abs(node.h - p[1]) < 0.5, `walkable ${p}`);
            for (const e of enemies) assert.ok(!los(p, e) && Math.hypot(p[0] - e.x, p[2] - e.z) >= TEAM.forwardEnemy, `seen or close ${p}`);
            assert.ok(angDiff(Math.atan2(p[2] - front.z, p[0] - front.x), toHome) <= TEAM.forwardSide + 1e-9, 'own side');
          }
        }
      }
      assert.ok(fronts >= 2, `forward points on ${fronts} of 6 team fronts`);
    });
  }
}
