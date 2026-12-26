// Pinned gameplay geometry checks (shared map builds via test/maps.test.mjs).
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';

const PINS = {
  pier: [140, '803edff531b2ecbd'],
  bridge: [80, '92e64ec1786e24da'],
  port: [538, '1cd33acdfb8b564c'], // REALGEO: lane barrier shifted x=-50 -> -50.7 clear of container stair
  town: [905, '6c1ab35bbd591512'],
  hkcentral: [413, '3e07dc81f8fd2388'], // REALGEO: removed bus shelter clipping footbridge stair (-5 colliders)
  namwai: [1203, 'd9fde13c58c5ca6c'], // BUGHUNT3: parapet boxes cut out of the roof stairs' way onto the roof (+3)
  oceanpark: [1759, '14af5b8914b67b32'], // station hall lane dividers behind the gates (+4) and two parked cabins (+2); mapped roof footprints are open shelters (posts and a thin deck, not a solid block: -2 net); Blue pavilion roof in five strips round two rooflights (+4), Red shelter piers between the spawn rows (+2); trimmed cliff-overhanging cover pier z 12.0 -> 10.6; planter fills the slot beside the level-5 stair (+1)
  school: [815, '8c962e01ba13bd9c'], // a planter and a bench in front of each court-terrace store (+4)
  peak: [1014, 'c0b8eeb77ba62a93'], // BUGHUNT2: hairpin retaining slab runs to the terrace face (z 36.8 -> 36); gorge strip blocker (+1)
};
const NAV_NODES = { pier: 10176, bridge: 6626, port: 47249, town: 45194, hkcentral: 55051, namwai: 61100, oceanpark: 96351, school: 46590, peak: 112297 };

const digest = (solids) => {
  const h = createHash('sha256');
  for (const c of solids) h.update([c.minX, c.minY, c.minZ, c.maxX, c.maxY, c.maxZ].map((v) => v.toFixed(4)).join(',') + (c.surface || '') + (c.bulletPass ? 'p' : '') + ';');
  return h.digest('hex').slice(0, 16);
};

export function registerCollidersPinned(test, { MAP_ORDER, get }) {
  for (const key of MAP_ORDER) {
    test(`${key}: colliders and nav grid match the pinned gameplay geometry`, () => {
      const { physics, nav, colliders } = get(key);
      assert.ok(PINS[key], `no pin for ${key}`);
      assert.equal(colliders, PINS[key][0], 'collider count');
      assert.equal(digest(physics.solids), PINS[key][1], 'collider boxes hash');
      assert.equal(nav.count, NAV_NODES[key], 'nav node count');
    });
  }
}
