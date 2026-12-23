// Map registry & spawn-clear-of-colliders checks (shared map builds via test/maps.test.mjs).
import assert from 'node:assert/strict';
import { TEAM } from '../../../src/config_team.js';
import { PLAYER } from '../../../src/config.js';
import { teamSpawnSet } from '../../../src/maps.js';

const inside = (s, b) => s[0] > b.minX + 0.5 && s[0] < b.maxX - 0.5 && s[2] > b.minZ + 0.5 && s[2] < b.maxZ - 0.5;

export function registerCovMaps(test, { MAPS, MAP_ORDER, get }) {
  test('the registry lists each map once, under the same keys as the order', () => {
    assert.deepEqual(new Set(Object.keys(MAPS)), new Set(MAP_ORDER));
    assert.equal(new Set(MAP_ORDER).size, MAP_ORDER.length);
    assert.ok(MAP_ORDER.length >= 1);
  });

  for (const key of MAP_ORDER) {
    test(`${key}: required fields, finite yaw, and bounds that have an interior`, () => {
      const m = MAPS[key];
      for (const f of ['name', 'desc', 'env']) assert.equal(typeof m[f], 'string', f);
      for (const f of ['name', 'desc', 'env']) assert.ok(m[f].length > 0, f);
      assert.equal(typeof m.build, 'function');
      const b = m.bounds;
      assert.ok(b && b.minX < b.maxX && b.minZ < b.maxZ);
      assert.ok(Number.isFinite(m.yawA) && Number.isFinite(m.yawB));
      assert.ok(Array.isArray(m.spawnsA) && Array.isArray(m.spawnsB));
      assert.equal(m.spawnsA.length, m.spawnsB.length);
      assert.ok(m.spawnsA.length >= (m.large ? 4 : 3));
      const t = m.teamSpawns;
      assert.ok(t && Array.isArray(t.A) && Array.isArray(t.B) && Array.isArray(t.flexA) && Array.isArray(t.flexB));
      const need = TEAM.narrowMaps.includes(key) ? 4 : TEAM.maxTeam;
      assert.ok(t.A.length >= need && t.B.length >= need, `${t.A.length} / ${t.B.length}`);
    });

    test(`${key}: every spawn is inside the bounds and clear of colliders`, () => {
      const { map: m, physics } = get(key);
      const points = [
        ...m.spawnsA, ...m.spawnsB,
        ...m.teamSpawns.A, ...m.teamSpawns.B,
        ...m.teamSpawns.flexA, ...m.teamSpawns.flexB,
      ];
      for (const s of points) {
        assert.equal(s.length, 3);
        assert.ok(s.every(Number.isFinite), `${s}`);
        assert.ok(inside(s, m.bounds), `${s} outside ${key}`);
        assert.equal(physics.boxFree(s[0], s[1] + 0.05, s[2], PLAYER.radius, PLAYER.height), true, `${key} spawn ${s} is inside a collider`);
      }
      assert.ok(m.teamSpawns.A.every((s) => s[0] < 0) && m.teamSpawns.flexA.every((s) => s[0] < 0));
      assert.ok(m.teamSpawns.B.every((s) => s[0] > 0) && m.teamSpawns.flexB.every((s) => s[0] > 0));
      for (const team of [0, 1]) {
        const set = teamSpawnSet(m, team);
        assert.ok(set.points.length >= (TEAM.narrowMaps.includes(key) ? 4 : TEAM.maxTeam));
        assert.ok(set.flex.every((i) => i >= set.points.length - set.flex.length && i < set.points.length));
        assert.ok(set.points.every((s) => (team === 0 ? s[0] < 0 : s[0] > 0)));
      }
    });
  }
}
