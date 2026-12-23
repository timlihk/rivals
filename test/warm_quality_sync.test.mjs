import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';

const noop = () => {};
const ctx2d = new Proxy({}, { get: (t, k) => (k in t ? t[k] : (typeof k === 'string' && k.startsWith('create') ? () => ({ addColorStop: noop }) : noop)), set: () => true });
globalThis.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => ctx2d }) };

const { FX } = await import('../src/fx.js');
const { syncQualityPools } = await import('../src/match_draw.js');

function tex() { return new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); }
function makeFx(q) {
  const t = tex();
  const scene = new THREE.Scene();
  const game = { qualityLevel: q };
  const fx = new FX(scene, { puff: t, smoke: t, glow: t, flash: t }, { hole: t, scorch: t }, null, game);
  return { scene, game, fx };
}
const visiblePoints = (scene) => { let n = 0; scene.traverse((o) => { if (o.isPointLight && o.visible) n++; }); return n; };

test('the auto bench raising high to ultra changes the lit-program light count until FX is synced', () => {
  const { scene, game, fx } = makeFx('high');
  const before = visiblePoints(scene);
  game.qualityLevel = 'ultra'; // what runBench does at arena build
  assert.equal(fx.quality, 'high');
  assert.equal(visiblePoints(scene), before, 'FX does not follow on its own before update()');
});

test('syncQualityPools gives the warm-up the light count that play will use', () => {
  const { scene, game, fx } = makeFx('high');
  game.fx = fx;
  const high = visiblePoints(scene);
  game.qualityLevel = 'ultra';
  assert.equal(syncQualityPools(game), true);
  assert.equal(fx.quality, 'ultra');
  const ultra = visiblePoints(scene);
  assert.ok(ultra > high, `ultra ${ultra} lights vs high ${high}`);
  assert.equal(syncQualityPools(game), false, 'no change when already in step');
  assert.equal(visiblePoints(scene), ultra);
});

test('syncQualityPools tolerates a game without FX or quality', () => {
  assert.equal(syncQualityPools(null), false);
  assert.equal(syncQualityPools({}), false);
  assert.equal(syncQualityPools({ qualityLevel: 'ultra' }), false);
});
