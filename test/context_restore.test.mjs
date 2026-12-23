import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import { WeaponThumbs } from '../src/weapon_thumbs.js';
import { t } from '../src/menu_text.js';
import { createMeter } from '../src/exposure_meter.js';
import { worldMirrors } from '../src/pier_mirrors.js';
import { mirrorUniforms } from '../src/surface_reflection.js';

function extractMethod(src, name) {
  const m = src.match(new RegExp(`^  ${name}\\([^)]*\\)\\s*\\{`, 'm'));
  assert.ok(m, `found ${name} definition in src/main.js`);
  const braceStart = src.indexOf('{', m.index);
  let depth = 0;
  for (let i = braceStart; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}' && --depth === 0) {
      return src.slice(braceStart, i + 1);
    }
  }
  throw new Error(`unclosed ${name}`);
}

const mainSrc = fs.readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
const restoreBody = extractMethod(mainSrc, '_onContextRestored');

function makeContextRestoreHarness({ failAt = null, state = 'live' } = {}) {
  const events = [];
  const sent = [];
  const toasts = [];
  const texEnv = { id: 'env-tex' };
  const giTex = { needsUpdate: false };
  const digitsTex = { needsUpdate: false };
  const game = {
    state,
    score: [2, 1],
    round: 3,
    contextLost: true,
    qualityLevel: 'tablet',
    mapKey: 'pier',
    map: { env: 'pier', bounds: { minX: -30, maxX: 30, minZ: -30, maxZ: 30 } },
    mp: { role: 'host' },
    net: { send: (msg) => sent.push(msg) },
    assetJob: { map: 'pier' },
    menuScene: null,
    scene: { environment: texEnv },
    vmScene: { environment: null },
    renderer: { shadowMap: { needsUpdate: false }, getContext: () => ({}) },
    envAssets: { reset: () => events.push('envAssets.reset') },
    lighting: {
      apply: (env, bounds, key) => {
        events.push(`lighting.apply(${key})`);
        if (failAt === 'lighting') throw new Error('lighting failed');
      },
    },
    weather: {
      onMap: () => {
        events.push('weather.onMap');
        if (failAt === 'weather') throw new Error('weather failed');
      },
    },
    gi: { tex: giTex, bake: () => events.push('gi.bake') },
    pierMirrors: { restore: () => events.push('pierMirrors.restore') },
    centralStage: { restore: () => events.push('centralStage.restore') },
    post: {
      setQuality: (q) => {
        events.push(`post.setQuality(${q})`);
        if (failAt === 'post') throw new Error('post failed');
      },
      meter: { reset: () => events.push('post.meter.reset') },
    },
    arsenal: { picture: { scope: { reticle: { u: { uDigits: { value: digitsTex } } } } } },
    weaponThumbs: { restore: () => events.push('weaponThumbs.restore') },
    hud: {
      loadingDone: () => events.push('hud.loadingDone'),
      toast: (msg) => toasts.push(msg),
    },
    _inMatch() { return this.state === 'countdown' || this.state === 'live' || this.state === 'roundEnd'; },
    toMenu() {
      events.push('toMenu');
      if (this.mp && this._inMatch()) this.net.send({ t: 'quit' });
      this.state = 'menu';
    },
  };
  const prepareMapAssets = (_g, map) => { events.push(`prepareMapAssets(${map})`); };
  const makeGpuProbe = () => ({ dispose() {} });
  const fn = new Function('prepareMapAssets', 'makeGpuProbe', 't', `return function _onContextRestored() ${restoreBody}`)(prepareMapAssets, makeGpuProbe, t);
  return { game, events, sent, toasts, giTex, digitsTex, run: () => fn.call(game) };
}

test('successful WebGL context restore keeps live match, score, and peers and rebuilds GPU state in order', () => {
  const h = makeContextRestoreHarness({ state: 'live' });
  h.run();

  assert.equal(h.game.contextLost, false);
  assert.equal(h.game.state, 'live', 'match remains live after successful restore');
  assert.deepEqual(h.game.score, [2, 1], 'score is preserved');
  assert.equal(h.sent.length, 0, 'no quit message sent to peers');
  assert.ok(!h.events.includes('toMenu'), 'toMenu must not be called on successful restore');

  assert.ok(h.events.includes('lighting.apply(pier)'));
  assert.ok(h.events.includes('weather.onMap'));
  assert.ok(h.events.includes('pierMirrors.restore'));
  assert.ok(h.events.includes('centralStage.restore'));
  assert.ok(h.events.includes('post.setQuality(tablet)'));
  assert.ok(h.events.includes('post.meter.reset'));
  assert.ok(h.events.includes('weaponThumbs.restore'));
  assert.ok(h.events.includes('hud.loadingDone'));

  assert.ok(
    h.events.indexOf('lighting.apply(pier)') < h.events.indexOf('post.setQuality(tablet)'),
    'lighting rebuilds before post.setQuality/prewarm',
  );
  assert.ok(
    h.events.indexOf('weather.onMap') < h.events.indexOf('post.setQuality(tablet)'),
    'weather cover/IBL rebuilds before post.setQuality/prewarm',
  );
  assert.ok(
    h.events.indexOf('weaponThumbs.restore') < h.events.indexOf('hud.loadingDone'),
    'weaponThumbs resets before hud.loadingDone calls startThumbs',
  );

  assert.equal(h.game.vmScene.environment, h.game.scene.environment, 'viewmodel environment re-synced');
  assert.equal(h.giTex.needsUpdate, true, 'baked GI 3D texture marked for re-upload');
  assert.equal(h.digitsTex.needsUpdate, true, 'scope digit atlas marked for re-upload');
  assert.equal(h.game.renderer.shadowMap.needsUpdate, true, 'shadow map marked dirty');
  assert.equal(h.toasts.at(-1), 'Graphics restored');
});

test('failed WebGL context restore leaves match and returns to menu when in a match', () => {
  const h = makeContextRestoreHarness({ failAt: 'post', state: 'live' });
  h.run();

  assert.equal(h.game.state, 'menu', 'failed restore leaves match');
  assert.ok(h.events.includes('toMenu'));
  assert.deepEqual(h.sent, [{ t: 'quit' }]);
  assert.equal(h.toasts.at(-1), 'Graphics could not be restored - reload the page');

  const menuH = makeContextRestoreHarness({ failAt: 'post', state: 'menu' });
  menuH.run();
  assert.ok(!menuH.events.includes('toMenu'), 'failed restore while already in menu does not call toMenu');
});

test('WeaponThumbs.restore resets failed or interrupted runs while keeping completed thumbnails', () => {
  const t = new WeaponThumbs({ renderer: null });
  t.urls.set('ar', 'blob:ok');
  t.urls.set('sniper', null);
  t.state = 'failed';
  t.restore();
  assert.equal(t.state, 'idle');
  assert.equal(t.get('ar'), 'blob:ok');
  assert.equal(t.urls.has('sniper'), false, 'failed null entry cleared for retry');

  let disposed = 0;
  t.state = 'running';
  t.hdr = { dispose: () => disposed++ };
  t.out = { dispose: () => disposed++ };
  t.mat = { dispose: () => disposed++ };
  t.quad = { geometry: { dispose: () => disposed++ } };
  t.restore();
  assert.equal(t.state, 'idle');
  assert.equal(disposed, 4, 'in-flight GPU resources disposed on restore');
  assert.equal(t.hdr, null);

  t.state = 'done';
  t.urls.set('smg', 'blob:smg');
  t.restore();
  assert.equal(t.state, 'done', 'completed thumbnails stay done');
  assert.equal(t.get('smg'), 'blob:smg');
});

test('createMeter.reset clears failed state after a context-loss readback failure', async () => {
  const gl = { PIXEL_PACK_BUFFER: 0x88eb, isContextLost: () => false, bindBuffer() {} };
  let failRead = true;
  const renderer = {
    getContext: () => gl,
    readRenderTargetPixelsAsync: () => (failRead ? Promise.reject(new Error('context lost')) : Promise.resolve()),
  };
  const bloom = {
    enabled: true,
    renderTargetBright: {},
    materialHighPassFilter: { uniforms: {}, fragmentShader: 'uniform float smoothWidth; void main(){}' },
  };
  const meter = createMeter(renderer, bloom);
  const lighting = { daylight: { meter: { ref: 0.09 } }, sunDir: new THREE.Vector3(0, 1, 0) };
  const cam = new THREE.PerspectiveCamera(60, 1, 0.1, 100);
  cam.updateMatrixWorld();

  meter.frame(cam, lighting, 0.016);
  meter.sample(lighting);
  await Promise.resolve();
  await Promise.resolve();

  meter.frame(cam, lighting, 0.016);
  assert.equal(meter.state.on, false, 'read failure disables metering');

  failRead = false;
  meter.reset();
  meter.frame(cam, lighting, 0.016);
  assert.equal(meter.state.on, true, 'meter.reset re-enables metering after context restore');
});

test('worldMirrors.restore releases GPU mirror targets so stale handles are not kept', () => {
  const renderer = {
    domElement: { width: 800 },
    getRenderTarget: () => null,
    setRenderTarget() {},
    getClearAlpha: () => 1,
    getClearColor: (c) => c,
    setClearColor() {},
    clear() {},
    render() {},
    shadowMap: { enabled: true },
    capabilities: { getMaxAnisotropy: () => 4 },
  };
  const cam = new THREE.PerspectiveCamera(60, 1.5, 0.1, 100);
  cam.position.set(0, 2, 5);
  cam.updateMatrixWorld();
  const game = {
    mapKey: 'namwai',
    qualityLevel: 'tablet',
    renderer,
    camera: cam,
    scene: { fog: { color: new THREE.Color(0.5, 0.6, 0.7), density: 0.002 } },
    lighting: { sunDir: new THREE.Vector3(0, 1, 0), sun: { color: new THREE.Color(1, 1, 1), intensity: 2 } },
    weather: { p: { wet: 0 } },
    world: { children: [] },
  };
  const mirrors = worldMirrors(game, () => 0);
  mirrors.update([]);
  assert.ok(mirrorUniforms.seaReflection.value !== null, 'mirror target bound after update');
  assert.equal(mirrorUniforms.pierMirrors.value, 1);

  mirrors.restore();
  assert.equal(mirrorUniforms.seaReflection.value, null, 'restore releases stale GPU mirror target');
  assert.equal(mirrorUniforms.pierMirrors.value, 0);
});
