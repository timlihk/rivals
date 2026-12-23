// Real-map collider surface tag check (shared map builds via test/maps.test.mjs).
import assert from 'node:assert/strict';
import { IMPACT, SURFACE_MATERIAL } from '../../../src/config_gunfeel.js';

export function registerImpactMaterialMaps(test, { MAP_ORDER, get }) {
  test('every bullet-stopping collider on every map has a surface tag the impact table knows', () => {
    for (const key of MAP_ORDER) {
      const { physics } = get(key);
      for (const c of physics.solids) {
        if (c.bulletPass) continue;
        assert.ok(SURFACE_MATERIAL[c.surface] || IMPACT[c.surface], `${key}: surface ${c.surface}`);
      }
    }
  });
}
