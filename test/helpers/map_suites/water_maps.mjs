// Real-map water ballistics checks (formerly top section of test/water.test.mjs).
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { Ballistics } from '../../../src/ballistics.js';
import { WEAPONS } from '../../../src/config.js';

const air = { raycast: () => false };
const near = (actual, expected, tol = 1e-5) =>
  assert.ok(Math.abs(actual - expected) < tol, `expected ${expected}, received ${actual}`);

function shoot(water, physics, x, y, z, dx, dy, dz, dt = 0.012) {
  const impacts = [];
  const fx = { water, impact(p, nx, ny, nz, material, big, solid, flight) { impacts.push({ x: p.x, y: p.y, z: p.z, material, depth: flight?.waterDepth }); } };
  const ball = new Ballistics({ fx, physics, roster: { rayHit: () => null, isMine: () => true } });
  const b = ball.fire({ origin: { x, y, z }, dir: new Vector3(dx, dy, dz).normalize(), def: WEAPONS.ar, tracer: false });
  ball.update(dt);
  return { b, impacts, splashes: impacts.filter((h) => h.material === 'water') };
}

const MAPS = {
  hkcentral: { wet: [[35.9, 0.08, 2.1], [17.7, 1.33, -44.5], [12.7, 1.33, 8.6], [40, 0.08, -20.7], [48, 1.33, -42.75], [26.3, 0.08, -26.3]], dry: [0, 0] },
  namwai: {
    wet: [[-30, 0.08565, 46], [-30, 0.33273, 55], [-30, 0.52631, 63], [-39.5, 0.94689, 26.3], [-40, 0.859, 24],
      [-88.5, 0.18098, -14], [-37.5, 0.035, -14], [-60, -0.08, -130]],
    dry: [-32, 46],
  },
  town: { wet: [[1.4, 0.584, 0]], dry: [1.85, 1.85] },
  school: { wet: [[31, 0.3, 32], [0, -34, 250]], dry: [22, 32] },
  pier: { wet: [[35, -1.6, 17]], dry: [401, 17] },
};

export function registerWaterMaps(test, { get, waterOf, activateSite }) {
  for (const [id, { wet, dry }] of Object.entries(MAPS)) {
    test(`${id} rounds above, beside and into actual water geometry`, () => {
      activateSite(id);
      const { physics } = get(id);
      const water = waterOf(id);
      for (const [x, y, z] of wet) {
        const down = shoot(water, physics, x, y + 0.2, z, 0, -1, 0);
        assert.equal(down.splashes.length, 1, `${id} entry at ${x},${z}: ${JSON.stringify(down.impacts)}`);
        near(down.splashes[0].y, y, 0.001);
        assert.equal(down.splashes[0].depth, water.cast(x, y + 0.2, z, 0, -1, 0, 1).depth);
        if (y === -1.6 || y === -34 || y === -0.08) {
          assert.equal(down.b.on, false);
          near(y - down.b.y, 0.95, 0.01);
        } else {
          const bare = shoot(water, air, x, y + 0.2, z, 0, -1, 0, 0.001);
          assert.ok(bare.b.on && bare.b.y < y, 'shallow water allows travel beyond entry');
          if (id === 'namwai' && x !== -30) assert.equal(bare.b.frac, 1, 'puddle film adds negligible drag');
          else assert.ok(bare.b.frac < 1, 'round loses energy in the basin');
        }
        for (const height of [0.15, 0.7, 2.5]) {
          const over = shoot(water, air, x, y + height, z, 1, 0, 0, 0.0005);
          assert.ok(over.b.on);
          assert.equal(over.splashes.length, 0);
        }
      }
      for (const start of [0.15, 1, 3]) {
        const y = wet[0][1], result = shoot(water, air, dry[0], y + start, dry[1], 0, -1, 0, (start + 0.15) / 880);
        assert.ok(result.b.on && result.b.y < y);
        assert.equal(result.splashes.length, 0);
      }
      if (id === 'namwai' || id === 'town' || id === 'pier') {
        const [x, y, z] = id === 'namwai' ? [-30, 3, 49.5] : id === 'town' ? [0, 3, 0] : [0, 2, 0];
        const hit = shoot(water, physics, x, y, z, 0, -1, 0);
        assert.ok(hit.impacts.length && !hit.splashes.length, 'bridge, pedestal or deck shields water');
      }
      const land = id === 'school' ? [[0, -34, 0], [180, -34, 820]] : id === 'namwai' ? [[0, -0.08, 0]] : [];
      for (const [x, y, z] of land) {
        const inland = shoot(water, air, x, y + 0.1, z, 0, -1, 0, 0.001);
        assert.equal(inland.splashes.length, 0);
        assert.ok(inland.b.on && inland.b.frac === 1);
      }
      if (id === 'namwai') {
        const shallowBay = shoot(water, physics, -110, 0.12, -75, 0, -1, 0);
        assert.deepEqual(shallowBay.impacts.map((h) => h.material), ['water', 'dirt']);
        near(shallowBay.b.y, -0.73837, 0.001);
        const spill = water.cast(-30, 1, 51.95, 0, -1, 0, 1);
        near(spill.end - spill.start, 0.02);
      }
    });
  }
}
