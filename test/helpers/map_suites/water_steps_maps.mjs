// Real-map waterAt checks across six maps (formerly in test/water_steps.test.mjs).
import assert from 'node:assert/strict';
import { buildCover } from '../../../src/weather_cover.js';
import { WEATHER } from '../../../src/config.js';
import { waterAt } from '../../../src/step_water.js';

function settle(physics, x, y, z) {
  const b = { x, y, z, vx: 0, vy: -12, vz: 0, r: 0.35, h: 1.75, onGround: false };
  for (let i = 0; i < 40; i++) physics.move(b, 0.05, 0.42);
  const hit = {};
  const hasHit = physics.raycast(b.x, b.y + 0.1, b.z, 0, -1, 0, 0.7, hit) && hit.solid;
  return { y: b.y, bedY: hasHit ? (b.y + 0.1 - hit.t) : b.y };
}

export function registerWaterStepsMaps(test, { get, waterOf, activateSite }) {
  test('waterAt detects real water and dry controls across all six maps', () => {
    {
      activateSite('pier');
      const { map, physics } = get('pier');
      const water = waterOf('pier');
      const grid = buildCover(map.bounds, physics.solids, WEATHER.coverCell, WEATHER.coverMargin);
      const p1 = settle(physics, -14, 0.5, 4);
      assert.equal(waterAt({ water, mapKey: 'pier', x: -14, y: p1.y, z: 4, bedY: p1.bedY, wet: 0, rain: 0.22, snow: 0, shelter: 0, grid }).kind, 'film');
      assert.equal(waterAt({ water, mapKey: 'pier', x: -14, y: p1.y, z: 4, bedY: p1.bedY, wet: 0.85, rain: 0.65, snow: 0, shelter: 0, grid }).kind, 'film');
      const hut = settle(physics, -24.5, 0.5, -16.5);
      assert.equal(waterAt({ water, mapKey: 'pier', x: -24.5, y: hut.y, z: -16.5, bedY: hut.bedY, wet: 0.85, rain: 0.65, snow: 0, shelter: 1, grid }).kind, 'none');
      const cat = settle(physics, 0, 3.0, 0);
      assert.equal(waterAt({ water, mapKey: 'pier', x: 0, y: cat.y, z: 0, bedY: cat.bedY, wet: 0.85, rain: 0.65, snow: 0, shelter: 0, grid }).kind, 'none');
      const dry = settle(physics, 5, 0.5, 5);
      assert.equal(waterAt({ water, mapKey: 'pier', x: 5, y: dry.y, z: 5, bedY: dry.bedY, wet: 0, rain: 0.22, snow: 0, shelter: 0, grid }).kind, 'none');
    }
    {
      activateSite('town');
      const { map, physics } = get('town');
      const water = waterOf('town');
      const grid = buildCover(map.bounds, physics.solids, WEATHER.coverCell, WEATHER.coverMargin);
      const ftn = settle(physics, 1.2, 1.2, 0);
      const fw = waterAt({ water, mapKey: 'town', x: 1.2, y: ftn.y, z: 0, bedY: ftn.bedY, wet: 0, rain: 0, snow: 0, shelter: 0, grid });
      assert.equal(fw.kind, 'ankle');
      assert.ok(Math.abs(fw.depth - 0.184) < 0.02, `fountain depth ${fw.depth}`);
      const rim = settle(physics, 2.3, 0.5, 0);
      assert.equal(waterAt({ water, mapKey: 'town', x: 2.3, y: rim.y, z: 0, bedY: rim.bedY, wet: 0, rain: 0, snow: 0, shelter: 0, grid }).kind, 'none');
      const gut = settle(physics, 14, 0.5, 4.4);
      assert.equal(waterAt({ water, mapKey: 'town', x: 14, y: gut.y, z: 4.4, bedY: gut.bedY, wet: 0.85, rain: 0.65, snow: 0, shelter: 0, grid }).kind, 'film');
      assert.equal(waterAt({ water, mapKey: 'town', x: 14, y: gut.y, z: 4.4, bedY: gut.bedY, wet: 0, rain: 0, snow: 0, shelter: 0, grid }).kind, 'none');
      assert.equal(waterAt({ water, mapKey: 'town', x: 14, y: gut.y, z: 4.4, bedY: gut.bedY, wet: 0.85, rain: 0.65, snow: 0, shelter: 1, grid }).kind, 'none');
    }
    {
      activateSite('hkcentral');
      const { map, physics } = get('hkcentral');
      const water = waterOf('hkcentral');
      const grid = buildCover(map.bounds, physics.solids, WEATHER.coverCell, WEATHER.coverMargin);
      for (const [x, z] of [[35.9, 2.1], [40, -20.7], [26.3, -26.3]]) {
        const p = settle(physics, x, 0.5, z);
        const r = waterAt({ water, mapKey: 'hkcentral', x, y: p.y, z, bedY: p.bedY, wet: 0.92, rain: 0.06, snow: 0, shelter: 0, grid });
        assert.equal(r.kind, 'ankle', `flush pool ${x},${z}`);
      }
      for (const [x, z] of [[17.7, -44.5], [12.7, 8.6], [48, -42.75]]) {
        const p = settle(physics, x, 2.0, z);
        const r = waterAt({ water, mapKey: 'hkcentral', x, y: p.y, z, bedY: p.bedY, wet: 0.92, rain: 0.06, snow: 0, shelter: 0, grid });
        assert.equal(r.kind, 'film', `raised pool ${x},${z}`);
      }
      const street = settle(physics, -36, 0.5, 32);
      assert.equal(waterAt({ water, mapKey: 'hkcentral', x: -36, y: street.y, z: 32, bedY: street.bedY, wet: 0.92, rain: 0.06, snow: 0, shelter: 0, grid }).kind, 'film');
      const arc = settle(physics, -10, 0.5, 10);
      assert.equal(waterAt({ water, mapKey: 'hkcentral', x: -10, y: arc.y, z: 10, bedY: arc.bedY, wet: 0.85, rain: 0.65, snow: 0, shelter: 1, grid }).kind, 'none');
    }
    {
      activateSite('namwai');
      const { map, physics } = get('namwai');
      const water = waterOf('namwai');
      const grid = buildCover(map.bounds, physics.solids, WEATHER.coverCell, WEATHER.coverMargin);
      const dn = settle(physics, -30, 1.5, 46);
      assert.equal(waterAt({ water, mapKey: 'namwai', x: -30, y: dn.y, z: 46, bedY: dn.bedY, wet: 0, snow: 0, shelter: 0, grid, nwWet: 1 }).kind, 'ankle');
      const wr = settle(physics, -30, 1.5, 51.95);
      assert.equal(waterAt({ water, mapKey: 'namwai', x: -30, y: wr.y, z: 51.95, bedY: wr.bedY, wet: 0, snow: 0, shelter: 0, grid, nwWet: 1 }).kind, 'film');
      const up = settle(physics, -30, 1.5, 55);
      assert.equal(waterAt({ water, mapKey: 'namwai', x: -30, y: up.y, z: 55, bedY: up.bedY, wet: 0, snow: 0, shelter: 0, grid, nwWet: 1 }).kind, 'ankle');
      const br = settle(physics, -30, 2.5, 49.5);
      assert.equal(waterAt({ water, mapKey: 'namwai', x: -30, y: br.y, z: 49.5, bedY: br.bedY, wet: 0, snow: 0, shelter: 0, grid, nwWet: 1 }).kind, 'none');
      const ap = settle(physics, -31.3, 1.5, 55);
      assert.equal(waterAt({ water, mapKey: 'namwai', x: -31.3, y: ap.y, z: 55, bedY: ap.bedY, wet: 0, snow: 0, shelter: 0, grid, nwWet: 1 }).kind, 'none');
      const ln = settle(physics, -39.5, 2.0, 26.3);
      assert.equal(waterAt({ water, mapKey: 'namwai', x: -39.5, y: ln.y, z: 26.3, bedY: ln.bedY, wet: 0, snow: 0, shelter: 0, grid, nwWet: 1 }).kind, 'film');
      assert.equal(waterAt({ water, mapKey: 'namwai', x: -39.5, y: ln.y, z: 26.3, bedY: ln.bedY, wet: 0.15, snow: 0.85, shelter: 0, grid, nwWet: 0 }).kind, 'none');
    }
    {
      activateSite('school');
      const { map, physics } = get('school');
      const water = waterOf('school');
      const grid = buildCover(map.bounds, physics.solids, WEATHER.coverCell, WEATHER.coverMargin);
      const pool = settle(physics, 32, 1.5, 34);
      const pr = waterAt({ water, mapKey: 'school', x: 32, y: pool.y, z: 34, bedY: pool.bedY, wet: 0, snow: 0, shelter: 1, grid });
      assert.equal(pr.kind, 'knee');
      assert.ok(pr.depth >= 0.25, `school pool depth ${pr.depth}`);
      const deck = settle(physics, 22, 1.5, 34);
      assert.equal(waterAt({ water, mapKey: 'school', x: 22, y: deck.y, z: 34, bedY: deck.bedY, wet: 0, snow: 0, shelter: 1, grid }).kind, 'none');
      const pave = settle(physics, -57.8, 14.0, -42.8);
      assert.equal(waterAt({ water, mapKey: 'school', x: -57.8, y: pave.y, z: -42.8, bedY: pave.bedY, wet: 0.85, snow: 0, shelter: 0, grid, surf: 'concrete' }).kind, 'film');
      const paveDry = settle(physics, -20, 14.0, -40);
      assert.equal(waterAt({ water, mapKey: 'school', x: -20, y: paveDry.y, z: -40, bedY: paveDry.bedY, wet: 0.85, snow: 0, shelter: 0, grid, surf: 'concrete' }).kind, 'none');
    }
    {
      activateSite('oceanpark');
      const { map, physics } = get('oceanpark');
      const water = waterOf('oceanpark');
      const grid = buildCover(map.bounds, physics.solids, WEATHER.coverCell, WEATHER.coverMargin);
      const lag = settle(physics, 28, 19.0, -28);
      const lr = waterAt({ water, mapKey: 'oceanpark', x: 28, y: lag.y, z: -28, bedY: lag.bedY, wet: 0, snow: 0, shelter: 0, grid, surf: 'concrete' });
      assert.equal(lr.kind, 'ankle');
      assert.ok(Math.abs(lr.depth - 0.07) < 0.02, `lagoon depth ${lr.depth}`);
      const pud = settle(physics, -54, 19.0, 10);
      assert.equal(waterAt({ water, mapKey: 'oceanpark', x: -54, y: pud.y, z: 10, bedY: pud.bedY, wet: 0.85, rain: 0.65, snow: 0, shelter: 0, grid, surf: 'concrete' }).kind, 'film');
      assert.equal(waterAt({ water, mapKey: 'oceanpark', x: -54, y: pud.y, z: 10, bedY: pud.bedY, wet: 0.85, rain: 0.65, snow: 0, shelter: 1, grid, surf: 'concrete' }).kind, 'none');
      const dry = settle(physics, -60, 19.0, 2);
      assert.equal(waterAt({ water, mapKey: 'oceanpark', x: -60, y: dry.y, z: 2, bedY: dry.bedY, wet: 0.85, rain: 0.65, snow: 0, shelter: 0, grid, surf: 'concrete' }).kind, 'none');
    }
  });
}
