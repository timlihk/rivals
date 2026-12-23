// Route guidance pin reachability checks (shared map builds via test/maps.test.mjs).
import assert from 'node:assert/strict';
import { GUIDES, drawRoutes } from '../../../src/map_guidance.js';

export function registerMapGuidance(test, { MAP_ORDER, get }) {
  test('each live map, including Peak, has a route key', () => {
    assert.deepEqual(Object.keys(GUIDES).sort(), [...MAP_ORDER].sort());
  });
  for (const key of MAP_ORDER) {
    test(key + ' pins are within reach on the main navigation mesh', () => {
      const { nav } = get(key), guide = GUIDES[key];
      assert.ok(guide.tip && guide.pins.length);
      for (const [x, z] of guide.pins) {
        assert.ok(nav.mainList.some(i => Math.hypot(nav.x(i) - x, nav.z(i) - z) < 2), key + ' ' + x + ',' + z);
      }
    });
  }
  test('route painter leaves self clear and never clamps off-map pins onto the rim', () => {
    const marks = [];
    const ctx = new Proxy({ translate: (x, y) => marks.push([x, y]) }, { get: (o, k) => o[k] || (() => {}) });
    const guide = { kind: 'meet', pins: [[0, 0], [20, 0], [50, 0]] };
    drawRoutes(ctx, guide, { px: 0, pz: 0, yaw: Math.PI / 2 }, 50, 1);
    assert.equal(marks.length, 1);
    assert.ok(Math.abs(marks[0][0] - 50) < 0.01);
    assert.equal(marks[0][1], 70);
  });
}
