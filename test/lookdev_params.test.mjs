import test from 'node:test';
import assert from 'node:assert/strict';
import { parseLookdevParams, mergeLookdev, parseCam, resolveTier, wantsLookdev, LOOKDEV_DEFAULTS } from '../src/lookdev_params.js';

test('defaults when only show is given', () => {
  const p = parseLookdevParams('?show=mats');
  assert.equal(p.show, 'mats');
  assert.equal(p.map, 'pier');
  assert.equal(p.exposure, 1);
  assert.equal(p.seed, 1);
  assert.equal(p.nohud, true);
  assert.equal(p.step, null);
  assert.equal(p.dt, null);
  assert.deepEqual(p.rejected, []);
});

test('every documented key parses', () => {
  const p = parseLookdevParams('?show=fx&map=town&cam=1,2,3,4,5,6&fov=50&exposure=1.5&q=full&step=3&dt=0.02&seed=7&nohud=0&noweapon&bench=1&w=sniper&fxage=0.05&weather=storm&warm=10&ads=1');
  assert.deepEqual(p.cam, { pos: [1, 2, 3], look: [4, 5, 6] });
  assert.equal(p.fov, 50); assert.equal(p.exposure, 1.5); assert.equal(p.q, 'high');
  assert.equal(p.step, 3); assert.equal(p.dt, 0.02); assert.equal(p.seed, 7);
  assert.equal(p.nohud, false); assert.equal(p.noweapon, true); assert.equal(p.bench, true);
  assert.equal(p.w, 'sniper'); assert.equal(p.fxage, 0.05); assert.equal(p.weather, 'storm'); assert.equal(p.warm, 10); assert.equal(p.ads, 1);
});

test('step without dt fixes the time step', () => {
  const p = parseLookdevParams('?show=mats&step');
  assert.equal(p.step, 0);
  assert.equal(p.dt, 1 / 60);
});

test('bad values keep the default and are reported', () => {
  const p = parseLookdevParams('?show=mats&fov=999&exposure=-1&q=epic&dt=5&cam=1,2,x,4,5,6&map=../../etc&seed=abc');
  assert.equal(p.fov, null); assert.equal(p.exposure, 1); assert.equal(p.q, null); assert.equal(p.dt, null);
  assert.equal(p.cam, null); assert.equal(p.map, 'pier'); assert.equal(p.seed, 1);
  assert.deepEqual([...p.rejected].sort(), ['cam', 'dt', 'exposure', 'fov', 'map', 'q', 'seed']);
});

test('seed=off disables seeding', () => assert.equal(parseLookdevParams('?show=mats&seed=off').seed, null));

test('cam ids and tiers', () => {
  assert.deepEqual(parseCam('p2'), { id: 'p2' });
  assert.deepEqual(parseCam('strip:Pier deck'), { id: 'strip:Pier deck' });
  assert.deepEqual(parseCam('strip:town/setts'), { id: 'strip:town/setts' });
  assert.deepEqual(parseCam([0, 1, 2, 3, 4, 5]), { pos: [0, 1, 2], look: [3, 4, 5] });
  assert.equal(parseCam('1,2,3'), null);
  assert.deepEqual(parseCam('p,1,2,3,4,5,6'), { player: { pos: [1, 2, 3], look: [4, 5, 6] } });
  assert.equal(parseCam('p,1,2,3,4,5,x'), null);
  assert.equal(parseCam(''), null);
  assert.equal(resolveTier('FULL'), 'high');
  assert.equal(resolveTier('tablet'), 'tablet');
  assert.equal(resolveTier('nope'), null);
});

test('merge returns a new object and refuses unknown keys', () => {
  const a = parseLookdevParams('?show=mats');
  const { state, rejected } = mergeLookdev(a, { fov: 30, cam: 'p1', bogus: 1, exposure: 'x' });
  assert.equal(state.fov, 30); assert.deepEqual(state.cam, { id: 'p1' });
  assert.equal(a.fov, null, 'the old state is unchanged');
  assert.deepEqual(rejected.sort(), ['bogus', 'exposure']);
  assert.ok(Object.isFrozen(state));
});

test('wantsLookdev only with show', () => {
  assert.equal(wantsLookdev('?show=mats'), true);
  assert.equal(wantsLookdev('?q=low&nolock'), false);
  assert.equal(wantsLookdev(''), false);
  assert.ok(Object.isFrozen(LOOKDEV_DEFAULTS));
});
