// REALFX Item 6: depth-softened particles + heavier frag/rocket blast (rising dust column, clearer smoke, more debris scatter).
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
const { bigExplosion } = await import('../src/fx_heavy.js');
const { PARTICLES } = await import('../src/config_gunfeel.js');
const { TILE } = await import('../src/fx_atlas.js');
const { UX_UNIFORMS } = await import('../src/gi_ultra.js');
const fxLook = await import('../src/fx_look.js');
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

function mkEnv(q = 'high', extra = {}) {
  const scene = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera(75, 16 / 9, 0.1, 200);
  cam.position.set(0, 2, 8);
  cam.lookAt(0, 1, 0);
  cam.updateMatrixWorld();
  const game = {
    scene,
    camera: cam,
    mapKey: 'pier',
    qualityLevel: q,
    physics: PHYS,
    lighting: { sunDir: V(0.5, 0.7, -0.5).normalize(), sun: { intensity: 4 } },
    weather: { base: { sunI: 4 } },
    destruct: { marks: {} },
    ...extra,
  };
  const S = { puff: {}, smoke: {}, glow: {}, flash: {} };
  const D = { scorch: {}, hole: {} };
  const fx = new FX(scene, S, D, PHYS, game);
  return { fx, game, cam, scene };
}

test('PARTICLES.soft config and depth-softened particle shader uniforms/GLSL exist', () => {
  assert.ok(PARTICLES.soft && typeof PARTICLES.soft === 'object', 'PARTICLES.soft config exists');
  assert.equal(PARTICLES.soft.tiers.high, true);
  assert.equal(PARTICLES.soft.tiers.tablet, true);
  assert.equal(PARTICLES.soft.tiers.low, false);

  const { fx } = mkEnv('high');
  for (const batch of [fx.particles.normal, fx.particles.add]) {
    const mat = batch.mesh.material;
    assert.ok('uDepthTex' in mat.uniforms, 'uDepthTex uniform exists');
    assert.ok('uDepthMode' in mat.uniforms, 'uDepthMode uniform exists');
    assert.ok('uToPrevClip' in mat.uniforms, 'uToPrevClip uniform exists');
    assert.ok('uSoft' in mat.uniforms, 'uSoft uniform exists');
    assert.match(mat.vertexShader, /vPrevClip/, 'vertex shader projects fragment into previous depth clip space');
    assert.match(mat.vertexShader, /vSoftInv/, 'vertex shader computes inverse depth fade range');
    assert.match(mat.fragmentShader, /uDepthTex/, 'fragment shader samples scene depth texture');
    assert.match(mat.fragmentShader, /uDepthMode/, 'fragment shader checks depth availability mode');
  }
});

test('particles bind existing AirVolumePass depth on high/medium/tablet, uxSS on ultra, and fall back to hard edge on low or mirror cameras', () => {
  const airTex = new THREE.DataTexture(new Uint8Array(4), 1, 1);
  const uxTex = new THREE.DataTexture(new Uint8Array(4), 1, 1);
  const post = {
    air: { active: true, z: { texture: airTex, width: 1280, height: 720 } },
    ultra: { on: false },
  };
  const { fx, game, cam, scene } = mkEnv('high', { post });
  const fakeRenderer = { info: { render: { frame: 1 } } };
  const norm = fx.particles.normal.mesh;
  const add = fx.particles.add.mesh;

  // Frame 1: initializes prevVP, keeps hard edge until air.z has been populated once
  norm.onBeforeRender(fakeRenderer, scene, cam);
  assert.equal(norm.material.uniforms.uDepthMode.value, 0, 'frame 1 waits for first depth populate');

  // Frame 2: high tier binds air.z depth texture (mode 1) for both normal and add batches
  fakeRenderer.info.render.frame = 2;
  norm.onBeforeRender(fakeRenderer, scene, cam);
  add.onBeforeRender(fakeRenderer, scene, cam);
  assert.equal(norm.material.uniforms.uDepthMode.value, 1, 'high uses air.z depth (mode 1)');
  assert.equal(norm.material.uniforms.uDepthTex.value, airTex);
  assert.equal(add.material.uniforms.uDepthMode.value, 1, 'add batch shares mode 1 on same frame');

  // Mirror camera (not game.camera): forced to hard edge (mode 0)
  const mirrorCam = new THREE.PerspectiveCamera();
  norm.onBeforeRender(fakeRenderer, scene, mirrorCam);
  assert.equal(norm.material.uniforms.uDepthMode.value, 0, 'non-main camera disables depth sampling');

  // Low tier: no depth texture available -> hard edge (mode 0)
  game.qualityLevel = 'low';
  fx.setQuality('low');
  post.air.active = false;
  fakeRenderer.info.render.frame = 3;
  norm.onBeforeRender(fakeRenderer, scene, cam);
  assert.equal(norm.material.uniforms.uDepthMode.value, 0, 'low tier keeps hard edge');

  // Ultra tier: uses existing UX_UNIFORMS.uxSS (mode 2)
  game.qualityLevel = 'ultra';
  fx.setQuality('ultra');
  post.ultra.on = true;
  const prevUxOn = UX_UNIFORMS.uxOn.value, prevUxSS = UX_UNIFORMS.uxSS.value;
  UX_UNIFORMS.uxOn.value = 1;
  UX_UNIFORMS.uxSS.value = uxTex;
  try {
    fakeRenderer.info.render.frame = 4;
    norm.onBeforeRender(fakeRenderer, scene, cam);
    assert.equal(norm.material.uniforms.uDepthMode.value, 2, 'ultra uses uxSS depth (mode 2)');
    assert.equal(norm.material.uniforms.uDepthTex.value, uxTex);
  } finally {
    UX_UNIFORMS.uxOn.value = prevUxOn;
    UX_UNIFORMS.uxSS.value = prevUxSS;
  }
});

test('heavier fragBurst uses FRAG_BLAST config, spawns rising dust column, clearer smoke, more debris scatter, zero Math.random, and soot under the marks', () => {
  assert.ok(fxLook.FRAG_BLAST, 'FRAG_BLAST config exported from fx_look.js');
  assert.ok(fxLook.FRAG_BLAST.tiers.tablet.smoke <= fxLook.FRAG_BLAST.tiers.medium.smoke, 'tablet <= medium');

  const { fx } = mkEnv('high');
  const rnd = Math.random;
  Math.random = () => { throw new Error('Math.random in fragBurst'); };
  try {
    fragBurst(fx, V(0, 0.15, 0));
  } finally { Math.random = rnd; }

  const normParts = fx.particles.normal.parts.slice(0, fx.particles.normal.n);
  const risingDust = normParts.filter((p) => p.vy >= 2.2 && Math.hypot(p.vx, p.vz) <= 2.4);
  const denseSmoke = normParts.filter((p) => p.alpha >= 0.78 && (p.tile === TILE.billow || p.tile === TILE.vapour));
  assert.ok(risingDust.length >= 6, `frag rising dust column has ${risingDust.length} puffs (>= 6)`);
  assert.ok(denseSmoke.length >= 10, `frag clearer smoke has ${denseSmoke.length} billows (>= 10)`);
  assert.ok(fx.debris.length >= 30, `frag debris scatter has ${fx.debris.length} pieces (>= 30 on high)`);
  assert.ok(fx.debris.every((d) => d.material === 'concrete'), 'frag debris inherits concrete floor material');
  assert.equal(fx.decals.filter((d) => d.visible).length, 1, 'one soot decal lies under the crater of destruct.marks');

  // Tablet tier uses smaller counts than high
  const tab = mkEnv('tablet');
  fragBurst(tab.fx, V(0, 0.15, 0));
  assert.ok(tab.fx.particles.normal.n < fx.particles.normal.n, 'tablet frag has fewer normal particles than high');
  assert.ok(tab.fx.debris.length < fx.debris.length, 'tablet frag has fewer debris pieces than high');
});

test('heavier bigExplosion uses ROCKET_BLAST config, sun-shaded billowing smoke, rising dust column, more debris scatter, zero Math.random, and soot under the marks', () => {
  assert.ok(fxLook.ROCKET_BLAST, 'ROCKET_BLAST config exported from fx_look.js');
  assert.ok(fxLook.ROCKET_BLAST.tiers.tablet.smoke <= fxLook.ROCKET_BLAST.tiers.medium.smoke, 'tablet <= medium');

  const { fx } = mkEnv('high');
  const rnd = Math.random;
  Math.random = () => { throw new Error('Math.random in bigExplosion'); };
  try {
    bigExplosion(fx, V(0, 0.15, 0), { x: 0, y: 1, z: 0 });
  } finally { Math.random = rnd; }

  const normParts = fx.particles.normal.parts.slice(0, fx.particles.normal.n);
  const billowSmoke = normParts.filter((p) => p.tile === TILE.billow || p.tile === TILE.vapour);
  const risingColumn = normParts.filter((p) => p.vy >= 3.5);
  assert.ok(billowSmoke.length >= 20, `rocket blast uses sun-shaded billow/vapour tiles (${billowSmoke.length} >= 20)`);
  assert.ok(risingColumn.length >= 8, `rocket blast spawns rising column (${risingColumn.length} >= 8)`);
  assert.ok(fx.debris.length >= 42, `rocket debris scatter has ${fx.debris.length} pieces (>= 42 on high)`);
  assert.ok(fx.debris.every((d) => d.material === 'concrete'), 'rocket debris inherits concrete floor material');
  assert.equal(fx.decals.filter((d) => d.visible).length, 1, 'one soot decal lies under the crater of destruct.marks');

  // Tablet tier uses smaller counts than high
  const tab = mkEnv('tablet');
  bigExplosion(tab.fx, V(0, 0.15, 0), { x: 0, y: 1, z: 0 });
  assert.ok(tab.fx.particles.normal.n < fx.particles.normal.n, 'tablet rocket has fewer normal particles than high');
  assert.ok(tab.fx.debris.length < fx.debris.length, 'tablet rocket has fewer debris pieces than high');
});
