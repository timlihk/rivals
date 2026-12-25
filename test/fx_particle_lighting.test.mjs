import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import * as THREE from 'three';

const ASSET = /\.(glb|hdr|bin|jpe?g|png|webp)$/, BINARY = /\.(glb|hdr|bin)$/;
registerHooks({
  resolve: (spec, ctx, next) => (ASSET.test(spec) ? { url: 'stub:' + spec, shortCircuit: true } : next(spec, ctx)),
  load: (url, ctx, next) => (url.startsWith('stub:')
    ? { format: 'module', source: BINARY.test(url) ? 'export default new Uint8Array(0);' : 'export default ' + JSON.stringify(''), shortCircuit: true }
    : next(url, ctx)),
});
const noop = () => {};
const ctx2d = new Proxy({}, { get: (t, k) => (k in t ? t[k] : (typeof k === 'string' && k.startsWith('create') ? () => ({ addColorStop: noop }) : noop)), set: () => true });
globalThis.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => ctx2d }) };

const warn = console.warn;
console.warn = () => {};
const { FX } = await import('../src/fx.js');
const { fragBurst } = await import('../src/fx_blast.js');
console.warn = warn;

const floor = { minX: -20, minY: -2, minZ: -20, maxX: 20, maxY: 0, maxZ: 20, surface: 'concrete' };
const PHYS = {
  solids: [floor],
  groundY: () => 0,
  boxFree: () => true,
  los: () => true,
  raycast: (ox, oy, oz, dx, dy, dz, maxT, hit) => {
    if (dy < 0 && oy >= 0 && oy + dy * maxT <= 0) { hit.solid = floor; return true; }
    return false;
  },
};
const V = (x, y, z) => new THREE.Vector3(x, y, z);

function mkEnvGame(visFn = () => 1) {
  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(new THREE.Color(0.85, 0.5, 0.35), 0.004);
  const visCalls = [];
  const game = {
    qualityLevel: 'high',
    scene,
    physics: PHYS,
    lighting: { sunDir: V(0.5, 0.7, -0.5).normalize(), sun: { intensity: 4.2 } },
    weather: { base: { sunI: 4.2 } },
    gi: {
      dataA: new Uint8Array(1),
      visAt: (x, y, z) => { visCalls.push([x, y, z]); return visFn(x, y, z); },
    },
  };
  const fx = new FX(scene, {}, {}, PHYS, game);
  return { fx, game, scene, visCalls };
}

test('FX._env drives uSunPower and restrained RGB ambient tint from weather lighting', () => {
  const { fx, game, scene } = mkEnvGame();

  // Clear warm dusk
  fx.update(1 / 60);
  const uNorm = fx.particles.normal.mesh.material.uniforms;
  const uAdd = fx.particles.add.mesh.material.uniforms;
  assert.ok('uSunPower' in uNorm && 'uSunPower' in uAdd, 'shared uSunPower uniform exists on both batches');
  assert.equal(uNorm.uSunPower.value, 1);
  assert.ok(fx.particles.ambient.r > fx.particles.ambient.g && fx.particles.ambient.g > fx.particles.ambient.b,
    `warm dusk fog tints ambient RGB instead of collapsing to grey (${fx.particles.ambient.toArray().join(',')})`);

  // Storm drops sunPower sharply
  game.lighting.sun.intensity = 4.2 * 0.08;
  fx.update(1 / 60);
  assert.ok(Math.abs(uNorm.uSunPower.value - 0.08) < 1e-6);

  // Night cool fog tints ambient slightly blue
  game.lighting.sun.intensity = 4.2 * 0.2;
  scene.fog.color.setRGB(0.2, 0.3, 0.6);
  fx.update(1 / 60);
  assert.ok(Math.abs(uNorm.uSunPower.value - 0.2) < 1e-6);
  assert.ok(fx.particles.ambient.b > fx.particles.ambient.r, 'night fog gives cool ambient RGB tint');
});

test('particles store local openness in Uint8 iLight sampled once at +0.4 m per burst or impact', () => {
  let currentVis = 0.1;
  const { fx, visCalls } = mkEnvGame(() => currentVis);

  const aLight = fx.particles.normal.aLight;
  assert.ok(aLight && aLight.array instanceof Uint8Array && aLight.normalized === true, 'normalized Uint8 iLight attribute exists');
  const bufBefore = aLight.array;

  // Sheltered fragBurst samples GI once at y + 0.4 m
  fragBurst(fx, V(4, 1, 6));
  assert.equal(visCalls.length, 1, 'fragBurst samples visAt once');
  assert.ok(Math.abs(visCalls[0][0] - 4) < 1e-5 && Math.abs(visCalls[0][1] - 1.4) < 1e-5 && Math.abs(visCalls[0][2] - 6) < 1e-5,
    'samples at elevated +0.4 m point');

  fx.particles.update(1 / 60);
  assert.ok(fx.particles.normal.n > 0);
  // the byte carries the sky openness in its high four bits and the direct sun in the low four (src/fx_particles.js)
  assert.ok((aLight.array[0] >> 4) <= 2, `sheltered particle openness nibble=${aLight.array[0] >> 4} <= 2`);
  assert.equal(aLight.array[0] & 15, 15, 'no shadow world in this test: counted as sunlit');

  // Outdoor impact samples GI once at y + 0.4 m
  fx.particles.clear();
  visCalls.length = 0;
  currentVis = 1.0;
  fx.impact(V(2, 1, 3), 0, 1, 0, 'concrete', false);
  assert.equal(visCalls.length, 1, 'impact samples visAt once');
  assert.ok(Math.abs(visCalls[0][1] - 1.4) < 1e-5);
  fx.particles.update(1 / 60);
  assert.equal(aLight.array[0], 255, 'outdoor particle gets full openness byte 255');
  assert.equal(aLight.array, bufBefore, 'no buffer reallocation');
});

test('fragBurst illuminates non-additive ash/dust with fading warmth while keeping additive flames ambient-independent', () => {
  const { fx } = mkEnvGame(() => 0.12);
  const normMat = fx.particles.normal.mesh.material;
  const addMat = fx.particles.add.mesh.material;

  // Shader preserves additive flame independence and scales non-additive lighting by openness & sunPower
  assert.match(normMat.vertexShader, /uSunPower/);
  assert.match(normMat.vertexShader, /iLight/);
  assert.match(normMat.fragmentShader, /uAdd\s*<\s*0\.5/);
  assert.match(addMat.fragmentShader, /vLight/);

  fragBurst(fx, V(0, 0.1, 0));
  const addLive = fx.particles.add.parts.slice(0, fx.particles.add.n);
  const normLive = fx.particles.normal.parts.slice(0, fx.particles.normal.n);
  assert.ok(addLive.length > 0 && normLive.length > 0);
  assert.ok(addLive.every((p) => p.warm === 0), 'additive flames carry no extra warmth attribute');
  assert.ok(normLive.some((p) => p.warm > 0 && p.warmDur >= 0.1 && p.warmDur <= 0.18),
    'non-additive ash/dust receive 100-180 ms fire warmth');

  // Frame 1: warmth byte > 0
  fx.particles.update(1 / 60);
  const arr = fx.particles.normal.aLight.array;
  let warmSum = 0;
  for (let i = 0; i < fx.particles.normal.n; i++) warmSum += arr[i * 2 + 1];
  assert.ok(warmSum > 0, 'initial blast frames carry non-zero warmth');

  // After 200 ms: warmth has faded to 0 while smoke/dust remain alive
  for (let i = 0; i < 4; i++) fx.particles.update(0.05);
  assert.ok(fx.particles.normal.n > 0, 'smoke and dust outlive the flash warmth');
  let warmAfter = 0;
  for (let i = 0; i < fx.particles.normal.n; i++) warmAfter += arr[i * 2 + 1];
  assert.equal(warmAfter, 0, 'fire warmth fades out by 180 ms');
});
