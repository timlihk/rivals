// The direct-sun probe behind smoke and dust lighting (src/fx_sun.js) and how a particle carries it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { SunProbe } from '../src/fx_sun.js';
import { PARTICLES } from '../src/config_gunfeel.js';

const L = PARTICLES.light;
// a roof over x < 0 at y = 5
const world = () => { const w = { n: 0, raycast(x, y, z, dx, dy, dz, max, out) { w.n++; if (x >= 0 || y >= 5 || !(dy > 0)) return false; out.t = (5 - y) / dy; return out.t <= max; } }; return w; };

test('sun probe: shadow under cover, sun in the open, one ray per cell until the answer is stale', () => {
  const w = world(), probe = new SunProbe();
  probe.set({ x: 0, y: 1, z: 0 }, w);
  assert.equal(probe.at({ x: -3, y: 0, z: 0 }), 0);
  assert.equal(probe.at({ x: 3, y: 0, z: 0 }), 1);
  assert.equal(w.n, 2);
  for (let i = 0; i < 50; i++) probe.at({ x: -3 + i * 0.001, y: 0.01, z: 0.01 });
  assert.equal(w.n, 2, 'the cell remembers');
  probe.tick(L.keep + 0.1);
  probe.at({ x: -3, y: 0, z: 0 });
  assert.equal(w.n, 3, 'asked again once stale');
});

test('sun probe: no sun, no world or bad input count as lit, and the cache is bounded', () => {
  const probe = new SunProbe();
  assert.equal(probe.at({ x: 0, y: 0, z: 0 }), 1);
  const w = world();
  probe.set({ x: 0, y: -0.5, z: 0.8 }, w); // sun below the horizon
  assert.equal(probe.at({ x: -3, y: 0, z: 0 }), 1);
  probe.set({ x: 0, y: 1, z: 0 }, w);
  assert.equal(probe.at({ x: NaN, y: 0, z: 0 }), 1);
  for (let i = 0; i < L.cap * 3; i++) probe.at({ x: i * L.cell * 2, y: 0, z: 0 });
  assert.ok(probe.cells.size <= L.cap);
  probe.clear();
  assert.equal(probe.cells.size, 0);
});
