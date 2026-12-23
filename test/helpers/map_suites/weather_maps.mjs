// Real-map weather rain-cover grid checks (shared map builds via test/maps.test.mjs).
import assert from 'node:assert/strict';
import { WEATHER } from '../../../src/config.js';
import { NONE, buildCover, heightAt, isCovered, isBoundaryWall } from '../../../src/weather_cover.js';

export function registerWeatherMaps(test, { MAP_ORDER, get }) {
  for (const key of MAP_ORDER) {
    test(`${key}: cover map builds fast, has ground everywhere, and covers what is under each deck`, () => {
      const { map: m, physics } = get(key);
      const t0 = performance.now();
      const g = buildCover(m.bounds, physics.solids, WEATHER.coverCell, WEATHER.coverMargin);
      const ms = performance.now() - t0;
      assert.ok(ms < 150, `built in ${ms.toFixed(1)} ms`);
      const b = m.bounds;
      for (let x = b.minX + 0.5; x < b.maxX; x += 3) for (let z = b.minZ + 0.5; z < b.maxZ; z += 3) {
        assert.ok(heightAt(g, x, z) > NONE, `surface at ${x},${z}`);
      }
      let decks = 0;
      for (const c of physics.solids) {
        if (c.minY < 2 || isBoundaryWall(c) || c.maxX - c.minX < 1 || c.maxZ - c.minZ < 1) continue;
        const cx = (c.minX + c.maxX) / 2, cz = (c.minZ + c.maxZ) / 2;
        if (cx < g.x0 || cz < g.z0) continue;
        assert.ok(isCovered(g, cx, c.minY - 0.6, cz, 0.3), `under the deck at ${cx},${c.minY},${cz}`);
        decks++;
      }
      const sp = [...m.spawnsA, ...m.spawnsB].filter((s) => !isCovered(g, s[0], s[1] + 1.6, s[2])).length;
      assert.ok(sp > 0, 'some spawns are out in the weather');
      void decks;
    });
  }
}
