// The sliced world build used at match start must run every hook the plain build runs: the destructibles
// registry (before and after the merge) and the hooks other systems put on build() (vehicles).
import test from 'node:test';
import assert from 'node:assert/strict';
import { WorldBuilder } from '../src/geo.js';
import { beginWorld } from '../src/destruct_registry.js';

globalThis.requestAnimationFrame ??= (fn) => setTimeout(fn, 0);

function hooked() {
  const b = new WorldBuilder(), calls = [];
  const r = beginWorld(b, {});
  const before = r.beforeBuild.bind(r), after = r.afterBuild.bind(r);
  r.beforeBuild = () => { calls.push('destruct.before'); before(); };
  r.afterBuild = (g) => { calls.push('destruct.after'); after(g); };
  const build = b.build;
  b.build = function () { const g = build.call(this); calls.push('vehicles.finish'); g.userData.vehicles = []; return g; };
  return { b, r, calls };
}

test('plain build runs the destructibles registry and the vehicle hook', () => {
  const { b, r, calls } = hooked();
  const g = b.build();
  assert.deepEqual(calls, ['destruct.before', 'destruct.after', 'vehicles.finish']);
  assert.equal(g.userData.destruct, r);
});

test('sliced build runs the same hooks exactly once each', async () => {
  const { b, r, calls } = hooked();
  const g = await b.buildAsync();
  assert.deepEqual([...calls].sort(), ['destruct.after', 'destruct.before', 'vehicles.finish']);
  assert.equal(calls[0], 'destruct.before');
  assert.equal(g.userData.destruct, r);
  assert.deepEqual(g.userData.vehicles, []);
  assert.equal(r.sliced, false);
});
