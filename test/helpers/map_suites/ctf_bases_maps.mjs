// Capture the Flag bases on every real map (shared map builds via test/maps.test.mjs): both flags on the nav
// grid and reachable from both spawns, the two attack routes (spawn to enemy base) within CTF.place.tol (15 %)
// of each other, the two home walks likewise, and a second route between the bases. A map with an override
// (CTF.overrides) is measured the same way, and its searched pair must pass too.
import assert from 'node:assert/strict';
import { placeBases, measure } from '../../../src/ctf_bases.js';
import { teamSpawnSet } from '../../../src/maps.js';
import { CTF } from '../../../src/config_ctf.js';

const share = (a, b) => Math.abs(a - b) / Math.max(a, b);

function check(t, key, label, r) {
  assert.equal(r.ok, true, `${key} ${label}: ${r.reason} ${JSON.stringify(r.fairness)}`);
  const f = r.fairness;
  assert.ok(f.attack.every(Number.isFinite), `${key} ${label}: both bases reachable from the enemy spawn ${f.attack}`);
  assert.ok(f.home.every(Number.isFinite), `${key} ${label}: both bases reachable from their own spawn ${f.home}`);
  assert.ok(share(f.attack[0], f.attack[1]) <= CTF.place.tol, `${key} ${label}: attack routes ${f.attack} within 15 %`);
  assert.ok(share(f.home[0], f.home[1]) <= CTF.place.tol, `${key} ${label}: home walks ${f.home} within 15 %`);
  assert.ok(f.alt !== null && f.alt <= f.route * CTF.place.altMax, `${key} ${label}: a second route ${f.alt} m (first ${f.route} m)`);
  t.diagnostic(`${key} ${label}: blue ${r.bases[0].map((v) => v.toFixed(1)).join(',')} red ${r.bases[1].map((v) => v.toFixed(1)).join(',')}`
    + ` attack ${f.attack.join('/')} m (${(share(f.attack[0], f.attack[1]) * 100).toFixed(1)} %) home ${f.home.join('/')} m`
    + ` exposure ${f.exposure.join('/')} route ${f.route} m second ${f.alt} m spawn-to-spawn ${f.spawns} m`);
}

export function registerCtfBasesMaps(test, { MAPS, MAP_ORDER, get }) {
  test('Capture the Flag: fair, reachable bases with two routes on every map', async (t) => {
    for (const key of MAP_ORDER) {
      const map = MAPS[key], { physics, nav } = get(key);
      const o = {
        spawns: { A: teamSpawnSet(map, 0).points, B: teamSpawnSet(map, 1).points }, nav,
        los: (ax, ay, az, bx, by, bz) => physics.los(ax, ay, az, bx, by, bz),
      };
      const searched = placeBases(o);
      check(t, key, 'searched', searched);
      assert.deepEqual(placeBases(o).bases, searched.bases, `${key}: the search is deterministic`);
      if (CTF.overrides[key]) check(t, key, 'override', placeBases({ ...o, override: CTF.overrides[key] }));
      const game = placeBases({ ...o, override: CTF.overrides[key], measure: false });
      const used = CTF.overrides[key] ? placeBases({ ...o, override: CTF.overrides[key] }) : searched;
      assert.deepEqual(game.bases, used.bases, `${key}: the game's call returns the pair this test measured`);
      assert.ok(measure(nav, o.los, o.spawns, game.bases[0], game.bases[1]), `${key}: the game's bases snap to the grid`);
    }
  });
}
