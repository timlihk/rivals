// Central's wall dressing (src/hk_dress.js): signs, service runs, air-conditioner ledges and grilles hang on the
// street walls it finds among the colliders, on all four sides of the two streets, and add no collider.
import test from 'node:test';
import assert from 'node:assert/strict';
import './helpers/map_harness.mjs';

test('hk dress: every street wall gets service runs, some with ledges; nothing collides', async () => {
  const { buildDressing, HK_DRESS } = await import('../src/hk_dress.js');
  const { HK_BOUNDS: B, HK_STREET: S } = await import('../src/hk_config.js');
  const wall = (minX, minZ, maxX, maxZ) => ({ minX, minY: 0, minZ, maxX, maxY: 40, maxZ });
  const cols = [
    wall(B.minX, S.dvrc.southKerb + 2, B.maxX, S.dvrc.southKerb + 20), wall(S.iceHouse.eastKerb + 3, B.minZ, B.maxX, S.dvrc.northKerb - 3),
    wall(B.minX - 20, B.minZ, S.iceHouse.westKerb - 2, S.dvrc.northKerb),
  ];
  const before = cols.length, byMat = new Map(), paints = new Map();
  const paint = (r, g, bl) => { const k = [r, g, bl].join(); if (!paints.has(k)) paints.set(k, { userData: {}, name: k }); return paints.get(k); };
  const b = { colliders: cols, add: (m, g) => { byMat.set(m, (byMat.get(m) || 0) + 1); return g; }, collider: () => { throw new Error('dressing must not collide'); } };
  const M = { paint, tick: () => {} };
  const signs = buildDressing(b, M);
  assert.equal(cols.length, before);
  assert.ok(signs > 10, 'signs ' + signs);
  const ledge = paints.get('0.431,0.426,0.411'), unit = paints.get('0.721,0.721,0.691');
  assert.ok(byMat.get(ledge) >= 10, 'ledges ' + byMat.get(ledge));
  assert.ok(byMat.get(unit) >= 60, 'condensers ' + byMat.get(unit));
  assert.ok(ledge.userData.hkExtra, 'a tier can hide the ledges with the rest of the dressing');
  assert.ok(HK_DRESS.first - 0.32 - HK_DRESS.ledge.t > 5.5, 'the lowest ledge clears the first-floor walkway');
});
