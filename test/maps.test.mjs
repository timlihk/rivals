// Every map: spawns stand on walkable ground inside the bounds, every A spawn can reach every B spawn,
// and on the large maps no spawn can see a spawn at the other end when the round starts.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadMaps } from './helpers/map_harness.mjs';
import { NW_SITE, NW_FIELD } from '../src/namwai_site.js';

const { MAPS, MAP_ORDER, build } = await loadMaps();
const EYE = 1.64, CHEST = 1.2;
const built = new Map();
const siteSnap = new Map();
// Large maps whose play area follows real terrain instead of the yard template: largest allowed area (m2).
const AREA_MAX = { oceanpark: 300 * 120, peak: 230 * 170 };
const get = (key) => {
  if (!built.has(key)) {
    built.set(key, build(key));
    siteSnap.set(key, {
      site: NW_SITE.nwSite.value,
      siteXf: NW_SITE.nwSiteXf.value.clone(),
      field: NW_FIELD.nwField.value,
    });
  }
  return built.get(key);
};
const activateSite = (key) => {
  get(key);
  const s = siteSnap.get(key);
  NW_SITE.nwSite.value = s.site;
  NW_SITE.nwSiteXf.value.copy(s.siteXf);
  NW_FIELD.nwField.value = s.field;
};

for (const key of MAP_ORDER) {
  test(`${key}: spawns are inside the bounds, on walkable ground of the main area`, () => {
    const { map: m, nav } = get(key);
    assert.equal(m.spawnsA.length, m.spawnsB.length, 'LAN mirroring needs as many B spawns as A spawns');
    assert.ok(m.spawnsA.length >= (m.large ? 4 : 3));
    for (const s of [...m.spawnsA, ...m.spawnsB]) {
      const b = m.bounds;
      assert.ok(s[0] > b.minX + 0.5 && s[0] < b.maxX - 0.5 && s[2] > b.minZ + 0.5 && s[2] < b.maxZ - 0.5, `spawn ${s} inside bounds`);
      const n = nav.nodeAt(s[0], s[1], s[2], 2);
      assert.ok(n, `node near spawn ${s}`);
      assert.ok(Math.hypot(n.x - s[0], n.z - s[2]) < 0.75 && Math.abs(n.h - s[1]) < 0.15, `spawn ${s} stands on ground (node ${n.x},${n.h},${n.z})`);
      assert.equal(nav.main[n.id], 1, `spawn ${s} is in the main walkable area`);
    }
  });

  test(`${key}: a path joins every A spawn to every B spawn`, () => {
    const { map: m, nav } = get(key);
    for (const a of m.spawnsA) for (const b of m.spawnsB) {
      assert.ok(nav.findPath(a[0], a[1], a[2], b[0], b[1], b[2], 1e6), `path ${a} -> ${b}`);
    }
  });
}

for (const key of MAP_ORDER.filter((k) => MAPS[k].large)) {
  test(`${key}: large map is 4-5x a duel map, spawns far apart and hidden from each other`, () => {
    const { map: m, physics, navMs } = get(key);
    const b = m.bounds, area = (b.maxX - b.minX) * (b.maxZ - b.minZ);
    assert.ok(area >= 4 * 64 * 40 && area <= (AREA_MAX[key] || 5.5 * 64 * 44), `area ${area}`);
    for (const a of m.spawnsA) for (const s of m.spawnsB) {
      assert.ok(Math.hypot(a[0] - s[0], a[2] - s[2]) >= 90, `spawns ${a} / ${s} at least 90 m apart`);
      for (const [ya, yb] of [[EYE, EYE], [EYE, CHEST], [CHEST, EYE]]) {
        assert.equal(physics.los(a[0], a[1] + ya, a[2], s[0], s[1] + yb, s[2]), false, `no sight line ${a} -> ${s}`);
      }
    }
    assert.ok(navMs < 1500, `nav grid built in ${navMs.toFixed(0)} ms`);
  });
}

for (const key of MAP_ORDER.filter((k) => MAPS[k].large)) {
  test(`${key}: walled in on every edge, solid ground everywhere, no walkable spot outside or above the walls`, () => {
    const { map: m, physics, nav } = get(key), b = m.bounds, out = 0.2;
    const top = nav.nodeH.subarray(0, nav.count).reduce((h, q) => Math.max(h, q), 0);
    for (const y of [0.5, top + 1.5, top + 3]) {
      for (let x = b.minX + 1; x < b.maxX; x += 2) {
        assert.equal(physics.boxFree(x, y, b.minZ - out, 0.05, 0.1), false, `wall at (${x}, ${y}) on the min-z edge`);
        assert.equal(physics.boxFree(x, y, b.maxZ + out, 0.05, 0.1), false, `wall at (${x}, ${y}) on the max-z edge`);
      }
      for (let z = b.minZ + 1; z < b.maxZ; z += 2) {
        assert.equal(physics.boxFree(b.minX - out, y, z, 0.05, 0.1), false, `wall at (${z}, ${y}) on the min-x edge`);
        assert.equal(physics.boxFree(b.maxX + out, y, z, 0.05, 0.1), false, `wall at (${z}, ${y}) on the max-x edge`);
      }
    }
    for (let x = b.minX + 0.25; x < b.maxX; x += 1.5) for (let z = b.minZ + 0.25; z < b.maxZ; z += 1.5) {
      assert.equal(physics.boxFree(x, -0.3, z, 0.05, 0.2), false, `ground under (${x}, ${z})`);
    }
    for (let i = 0; i < nav.count; i++) { const q = { x: nav.x(i), z: nav.z(i) }; assert.ok(q.x > b.minX && q.x < b.maxX && q.z > b.minZ && q.z < b.maxZ, `node ${q.x},${q.z} inside bounds`); }
  });
}

// Team mode spawns (MAPS[key].teamSpawns): walkable, reachable, spread out, hidden on the large maps, and
// pickSpawn on the real map keeps a respawn away from enemies camping the other end.
const { TEAM } = await import('../src/config_team.js');
const { PLAYER } = await import('../src/config.js');
const { pickSpawn } = await import('../src/spawn_pick.js');
const { teamSpawnSet } = await import('../src/maps.js');
const { makeRng } = await import('../src/textures.js');
const ends = (m) => [[...m.teamSpawns.A, ...m.teamSpawns.flexA], [...m.teamSpawns.B, ...m.teamSpawns.flexB]];

for (const key of MAP_ORDER) {
  test(`${key}: team spawns are many, spread out, walkable and in the main area`, () => {
    const { map: m, nav, physics } = get(key), b = m.bounds, t = m.teamSpawns;
    const need = TEAM.maxTeam + 2;
    assert.ok(t.A.length >= need && t.B.length >= need, `${t.A.length} / ${t.B.length} team spawns per end`);
    for (const end of ends(m)) {
      end.forEach((s, i) => {
        assert.ok(s[0] > b.minX + 0.5 && s[0] < b.maxX - 0.5 && s[2] > b.minZ + 0.5 && s[2] < b.maxZ - 0.5, `team spawn ${s} inside bounds`);
        const n = nav.nodeAt(s[0], s[1], s[2], 2);
        assert.ok(n && Math.hypot(n.x - s[0], n.z - s[2]) < 0.6 && Math.abs(n.h - s[1]) < 0.15, `team spawn ${s} stands on a nav node`);
        assert.equal(nav.main[n.id], 1, `team spawn ${s} is in the main area`);
        assert.ok(physics.boxFree(s[0], s[1] + 0.05, s[2], PLAYER.radius, PLAYER.height), `team spawn ${s}: room for a body`);
        for (const q of end.slice(i + 1)) assert.ok(Math.hypot(q[0] - s[0], q[2] - s[2]) >= 1.5, `team spawns ${s} / ${q} 1.5 m apart`);
      });
    }
    assert.ok(t.A.every((s) => s[0] < 0) && t.B.every((s) => s[0] > 0), 'blue at -x, red at +x');
  });

  test(`${key}: a path joins every team spawn to every enemy-end team spawn`, () => {
    const { map: m, nav } = get(key), [A, B] = ends(m);
    for (const a of A) for (const s of B) assert.ok(nav.findPath(a[0], a[1], a[2], s[0], s[1], s[2], 1e6), `path ${a} -> ${s}`);
  });

  test(`${key}: pickSpawn with enemies on every spawn of the other end keeps 10 m away`, () => {
    const { map: m, physics } = get(key), rnd = makeRng(5);
    const los = (p, e) => physics.los(p[0], p[1] + EYE, p[2], e.x, e.y + EYE, e.z);
    for (const team of [0, 1]) {
      const { points, flex } = teamSpawnSet(m, team), foes = teamSpawnSet(m, 1 - team).points.map(([x, y, z]) => ({ x, y, z }));
      for (let i = 0; i < 5; i++) {
        const k = pickSpawn(points, foes, [], los, rnd, { flex });
        assert.ok(k >= 0);
        for (const e of foes) assert.ok(Math.hypot(points[k][0] - e.x, points[k][2] - e.z) >= TEAM.spawnMinEnemy, `${points[k]} vs ${e.x},${e.z}`);
      }
    }
  });
}

for (const key of MAP_ORDER.filter((k) => MAPS[k].large)) {
  test(`${key}: no team spawn can see a team spawn at the other end`, () => {
    const { map: m, physics } = get(key), [A, B] = ends(m);
    for (const a of A) for (const s of B) for (const [ya, yb] of [[EYE, EYE], [EYE, CHEST], [CHEST, EYE]]) {
      assert.equal(physics.los(a[0], a[1] + ya, a[2], s[0], s[1] + yb, s[2]), false, `no sight line ${a} -> ${s}`);
    }
  });
}

test('teamSpawnSet: blue gets end A, red end B, flex points flagged by index', () => {
  const m = MAPS.pier, blue = teamSpawnSet(m, 0), red = teamSpawnSet(m, 1);
  assert.equal(blue.points.length, m.teamSpawns.A.length + m.teamSpawns.flexA.length);
  assert.deepEqual(blue.flex, [6, 7]);
  assert.deepEqual(red.points[0], m.teamSpawns.B[0]);
  assert.deepEqual(teamSpawnSet(MAPS.town, 0).flex, []);
  assert.deepEqual(MAPS.town.teamSpawns.A.slice(0, 4), MAPS.town.spawnsA, 'large maps keep the duel spawns first');
});

// Read-only real-map suites sharing the 9 cached map builds above (no duplicate map builds per file).
import { Water } from '../src/water.js';
import { registerCollidersPinned } from './helpers/map_suites/colliders_pinned.mjs';
import { registerCovMaps } from './helpers/map_suites/cov_maps.mjs';
import { registerMapGuidance } from './helpers/map_suites/map_guidance.mjs';
import { registerDomPointsMaps } from './helpers/map_suites/dom_points_maps.mjs';
import { registerCtfBasesMaps } from './helpers/map_suites/ctf_bases_maps.mjs';
import { registerImpactMaterialMaps } from './helpers/map_suites/impact_material_maps.mjs';
import { registerWeatherMaps } from './helpers/map_suites/weather_maps.mjs';
import { registerCombatRulesMaps } from './helpers/map_suites/combat_rules_maps.mjs';
import { registerSpawnFacingMaps } from './helpers/map_suites/spawn_facing_maps.mjs';
import { registerSpawnForwardMaps } from './helpers/map_suites/spawn_forward_maps.mjs';
import { registerRayGridMaps } from './helpers/map_suites/ray_grid_maps.mjs';
import { registerWaterMaps } from './helpers/map_suites/water_maps.mjs';
import { registerWaterStepsMaps } from './helpers/map_suites/water_steps_maps.mjs';

const waterCache = new Map();
const waterOf = (key) => { if (!waterCache.has(key)) waterCache.set(key, new Water(get(key).wb.build())); return waterCache.get(key); };
const shared = { MAPS, MAP_ORDER, get, waterOf, activateSite };
registerCollidersPinned(test, shared);
registerCovMaps(test, shared);
registerMapGuidance(test, shared);
registerDomPointsMaps(test, shared);
registerCtfBasesMaps(test, shared);
registerImpactMaterialMaps(test, shared);
registerWeatherMaps(test, shared);
registerCombatRulesMaps(test, shared);
registerSpawnFacingMaps(test, shared);
registerSpawnForwardMaps(test, shared);
registerRayGridMaps(test, shared);
registerWaterMaps(test, shared);
registerWaterStepsMaps(test, shared);
