// Ultra tier: TAA jitter, the frame-time governor, the boot benchmark decision, the near cascade's texel
// snapping and penumbra scale, and the material hook (compiled in only on ultra, light loop patched).
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { halton, jitterProjection, createGovernor, benchPick } from '../src/render_math.js';
import { snapToTexels, penumbraK } from '../src/render_csm.js';
import { patchLightLoop } from '../src/gi_ultra.js';
import { GI_FLAGS, hookMaterial } from '../src/gi_shader.js';
import { RENDER, QUALITY } from '../src/config_render.js';
import { pixelRatioForBudget } from '../src/render_scale.js';

test('halton jitter stays within half a pixel and covers all four quadrants', () => {
  const q = new Set();
  for (let i = 0; i < 8; i++) {
    const [x, y] = halton(i);
    assert.ok(Math.abs(x) <= 0.5 && Math.abs(y) <= 0.5);
    q.add((x > 0 ? 1 : 0) + (y > 0 ? 2 : 0));
  }
  assert.equal(q.size, 4);
  const m = [0, 0];
  for (let i = 0; i < 8; i++) { const h = halton(i); m[0] += h[0] / 8; m[1] += h[1] / 8; }
  assert.ok(Math.abs(m[0]) < 0.1 && Math.abs(m[1]) < 0.1, 'jitter is centred');
});

test('projection jitter moves a projected point by the requested pixels', () => {
  const cam = new THREE.PerspectiveCamera(70, 16 / 9, 0.1, 100);
  cam.updateMatrixWorld();
  const p = new THREE.Vector3(1, 0.5, -10);
  const a = p.clone().project(cam);
  jitterProjection(cam, 0.5, -0.25, 1600, 900);
  const b = p.clone().project(cam);
  assert.ok(Math.abs((b.x - a.x) * 800 - 0.5) < 1e-6);
  assert.ok(Math.abs((b.y - a.y) * 450 + 0.25) < 1e-6);
  const back = b.clone().unproject(cam);
  assert.ok(back.distanceTo(p) < 1e-4, 'inverse updated');
});

test('governor steps features off in order only after a sustained overrun, then reports the tier', () => {
  const g = createGovernor({ budgetMs: 17.5, window: 1, order: ['a', 'b'] });
  const run = (ms, secs) => { const out = []; for (let t = 0; t < secs * 1000; t += ms) { const k = g.feed(ms); if (k) out.push(k); } return out; };
  assert.deepEqual(run(16.7, 3), [], 'on budget');
  assert.deepEqual(run(400, 3), [], 'pauses ignored');
  assert.deepEqual(run(25, 1.01), ['a']);
  assert.deepEqual(run(25, 1.01), ['b']);
  assert.deepEqual(run(25, 1.01), ['tier']);
  g.restore();
  assert.equal(g.stepsTaken, 0);
});

test('benchmark picks ultra only with headroom, scaled by pixel count', () => {
  const B = { highMs: 45 };
  assert.equal(benchPick([30, 31, 29, 33], 1600 * 900, B), 'ultra');
  assert.equal(benchPick([60, 61, 59], 1600 * 900, B), 'high');
  assert.equal(benchPick([60, 61, 59], 1600 * 900 * 2, B), 'ultra', 'a larger screen is not penalised as a slower GPU');
  assert.equal(benchPick([], 100, B), 'high');
});

test('near cascade snaps to whole texels and the penumbra grows with depth range', () => {
  const s = snapToTexels({ x: 1.234, y: -0.051, z: 5 }, 0.1);
  assert.ok(Math.abs(s.x - 1.2) < 1e-9 && Math.abs(s.y + 0.1) < 1e-9 && s.z === 5);
  assert.ok(penumbraK(100, 0.01) > penumbraK(50, 0.01));
  assert.ok(penumbraK(100, 0.01) > penumbraK(100, 0.02));
});

test('light loop patch gives the sun the cascaded shadow and silences the carrier light', () => {
  const out = patchLightLoop(THREE.ShaderChunk.lights_fragment_begin);
  assert.ok(out, 'directional shadow line found in this three version');
  assert.ok(out.includes('uxSunShadow') && out.includes('UNROLLED_LOOP_INDEX == 1') && out.includes('vec2 uxAoc'));
  assert.ok(out.includes('getShadow( directionalShadowMap[ i ]'), 'original kept for other lights / tiers');
});

test('the GI hook compiles the ultra code only while the tier is on and keys programs by it', () => {
  const mat = new THREE.MeshStandardMaterial();
  mat.onBeforeCompile = () => {};
  mat.customProgramCacheKey = () => 'k';
  assert.ok(hookMaterial(mat));
  const shader = () => ({
    uniforms: {},
    vertexShader: '',
    fragmentShader: 'varying vec3 vWPosAO;\n#include <common>\n#include <shadowmap_pars_fragment>\n#include <lights_fragment_begin>\n#include <lights_fragment_end>\n#include <fog_fragment>',
  });
  GI_FLAGS.ultra = false;
  const a = shader(); mat.onBeforeCompile(a);
  const keyOff = mat.customProgramCacheKey();
  assert.ok(!a.fragmentShader.includes('#define UX') && !('uxSS' in a.uniforms));
  GI_FLAGS.ultra = true;
  const b = shader(); mat.onBeforeCompile(b);
  assert.ok(b.fragmentShader.startsWith('#define UX') && 'uxSS' in b.uniforms && b.fragmentShader.includes('uxSunShadow'));
  assert.notEqual(mat.customProgramCacheKey(), keyOff);
  GI_FLAGS.ultra = false;
});

test('ultra preset uses TAA instead of MSAA and keeps low / medium untouched', () => {
  assert.ok(QUALITY.ultra.ultra && QUALITY.ultra.samples === 0 && !QUALITY.ultra.ao);
  for (const k of ['low', 'medium', 'high']) assert.ok(!QUALITY[k].ultra, k);
  assert.ok(RENDER.ultra.vmDepth > 0 && RENDER.ultra.vmDepth < 0.01);
  assert.deepEqual(RENDER.ultra.govern.order.slice().sort(), ['ao', 'contact', 'pcss', 'shafts', 'ssr']);
});

test('desktop chainPx caps 4K fullscreen to <= 3.75 MP while keeping 1600x900@dpr2 at pr 1.5', () => {
  assert.ok(QUALITY.medium.chainPx > 0 && QUALITY.high.chainPx > 0 && QUALITY.ultra.chainPx > 0);
  for (const name of ['medium', 'high', 'ultra']) {
    const q = QUALITY[name];
    const pr4k2 = pixelRatioForBudget(2560, 1440, 2, q.chainPx, q.pr);
    const px4k2 = Math.round(2560 * pr4k2) * Math.round(1440 * pr4k2);
    assert.ok(px4k2 <= 3.75e6, `${name} 2560x1440@2 shaded px ${px4k2} <= 3.75e6`);

    const pr4k1 = pixelRatioForBudget(3840, 2160, 1, q.chainPx, q.pr);
    const px4k1 = Math.round(3840 * pr4k1) * Math.round(2160 * pr4k1);
    assert.ok(px4k1 <= 3.75e6, `${name} 3840x2160@1 shaded px ${px4k1} <= 3.75e6`);
  }
  const refHigh = pixelRatioForBudget(1600, 900, 2, QUALITY.high.chainPx, QUALITY.high.pr);
  const refUltra = pixelRatioForBudget(1600, 900, 2, QUALITY.ultra.chainPx, QUALITY.ultra.pr);
  assert.equal(refHigh, 1.5);
  assert.equal(refUltra, 1.5);
});
