// Hold mode real-map point placement check (shared map builds via test/maps.test.mjs).
import assert from 'node:assert/strict';
import { placePoints, validatePoints, navPathLen, OFFER } from '../../../src/dom_points.js';
import { teamSpawnSet } from '../../../src/maps.js';
import { PLACE } from '../../../src/dom_config.js';
import { HOLD_CAPABLE_MAPS } from '../../../src/mode_hold.js';

const EXPECT = {
  pier: OFFER.tooSmall, bridge: OFFER.tooSmall,
  port: true, town: true, hkcentral: true, oceanpark: true, peak: true, namwai: OFFER.noSidePoint,
};

export function registerDomPointsMaps(test, { MAPS, MAP_ORDER, get }) {
  test('every map either gets three valid points or is listed as not offered with a reason', async (t) => {
    for (const key of MAP_ORDER) {
      const map = MAPS[key];
      const { physics, nav } = get(key);
      const spawns = { A: teamSpawnSet(map, 0).points, B: teamSpawnSet(map, 1).points };
      const o = {
        bounds: map.bounds,
        spawns,
        colliders: physics.solids,
        nodeAt: (x, y, z, c) => nav.nodeAt(x, y, z, c),
        pathLen: navPathLen(nav),
      };
      const cpu0 = process.cpuUsage();
      const r = placePoints(o);
      const cpu = process.cpuUsage(cpu0);
      const ms = (cpu.user + cpu.system) / 1e3;
      const want = EXPECT[key];
      assert.equal(r.ok, !!HOLD_CAPABLE_MAPS.has(key), `${key}: HOLD_CAPABLE_MAPS matches placePoints (${r.ok})`);
      if (want === undefined) {
        if (!r.ok) {
          assert.ok(Object.values(OFFER).includes(r.reason), `${key}: unknown reason ${r.reason}`);
          t.diagnostic(`${key}: not offered (${r.reason}) ${JSON.stringify(r.fairness)} ${ms.toFixed(0)} ms  [no pin]`);
          continue;
        }
        assert.deepEqual(validatePoints(o, r.points), [], `${key} points are invalid`);
        t.diagnostic(`${key}: ${r.points.map((p) => `${p.name}(${p.x.toFixed(1)}, ${p.y.toFixed(2)}, ${p.z.toFixed(1)})`).join(' ')}  [no pin]`);
        continue;
      }
      if (want !== true) {
        assert.equal(r.ok, false, `${key} should not offer Hold`);
        assert.equal(r.reason, want, `${key}: ${JSON.stringify(r.fairness)}`);
        t.diagnostic(`${key}: not offered (${r.reason}) ${JSON.stringify(r.fairness)} ${ms.toFixed(0)} ms`);
        continue;
      }
      assert.equal(r.ok, true, `${key} should offer Hold: ${JSON.stringify(r.fairness)}`);
      const problems = validatePoints(o, r.points);
      assert.deepEqual(problems, [], `${key} points are invalid`);
      const f = r.fairness;
      assert.ok(f.balanceB <= PLACE.fairTol, `${key} B travel balance ${f.balanceB}`);
      assert.ok(f.travel.A.blue < f.travel.A.red, `${key} A is on the blue side`);
      assert.ok(f.travel.C.red < f.travel.C.blue, `${key} C is on the red side`);
      assert.ok(f.sep.AB >= PLACE.minPointSep && f.sep.BC >= PLACE.minPointSep && f.sep.CA >= PLACE.minPointSep);
      assert.ok(ms < 250, `${key} placement took ${ms.toFixed(0)} ms`);
      t.diagnostic(`${key}: ${r.points.map((p) => `${p.name}(${p.x.toFixed(1)}, ${p.y.toFixed(2)}, ${p.z.toFixed(1)})`).join(' ')}`
        + `  B travel ${f.travel.B.blue}/${f.travel.B.red} m (${(f.balanceB * 100).toFixed(1)} %)`
        + `  separations ${f.sep.AB}/${f.sep.BC}/${f.sep.CA} m  mirrored=${f.mirrored}  ${ms.toFixed(0)} ms`);
      assert.deepEqual(placePoints(o).points, r.points, `${key} is deterministic`);
    }
  });
}
