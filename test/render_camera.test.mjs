import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { FXAAShader } from 'three/examples/jsm/shaders/FXAAShader.js';
import { CameraBloomPass, CameraShader, FinalShader, ScaledBloomPass, bloomTargets, setCamera } from '../src/render_passes.js';
import { createMeter } from '../src/exposure_meter.js';
import { gpuExposure } from '../src/exposure_gpu.js';
import { figurePost } from '../src/soldier_aa.js';
import { RENDER } from '../src/config_render.js';
import { LENS_LOOK, displayGain } from '../src/config_camera.js';
import { mapContrast } from '../src/tone_curve.js';
import { ULTRA_FINAL_FS } from '../src/render_ultra_shaders.js';

test('camera bloom keeps all six scales, the meter patch and separate reconstruction targets', () => {
  const b = new CameraBloomPass();
  const targets = bloomTargets(b);
  assert.equal(new Set(targets).size, 11);
  for (const rt of targets) {
    assert.equal(rt.depthBuffer, false);
    assert.equal(rt.texture.type, THREE.HalfFloatType);
  }
  b.setSize(2, 2);
  assert.ok(b.renderTargetBright.width >= RENDER.meter.grid);
  assert.ok(b.renderTargetBright.height > RENDER.meter.grid);
  b.setSize(1179, 819);
  assert.deepEqual(b.down.map(t => t.width), [590, 295, 148, 74, 37, 19]);
  assert.deepEqual(b.up.map(t => t.height), [410, 205, 103, 52, 26]);
  const scene = new THREE.WebGLRenderTarget(1179, 819), drawn = new Set();
  let out;
  b.render({
    setRenderTarget(rt) { out = rt; },
    render(mesh) {
      assert.ok(targets.includes(out) && !drawn.has(out));
      const u = mesh.material.uniforms;
      for (const input of [u.tDiffuse, u.fine]) {
        if (input) assert.ok(input.value === scene.texture || [...drawn].some(t => t.texture === input.value));
      }
      drawn.add(out);
    },
  }, null, scene);
  assert.equal(drawn.size, targets.length);
  assert.equal(out, b.up[0]);
});

test('the camera preserves exposure and signed coverage through the single display transfer', () => {
  const b = new CameraBloomPass(), output = new ShaderPass(CameraShader), finish = new ShaderPass(FinalShader);
  createMeter({}, b, gpuExposure({}, b, output, finish));
  const toggle = figurePost(output, new ShaderPass(FXAAShader));
  toggle(true);
  const fs = output.material.fragmentShader;
  assert.match(b.materialHighPassFilter.fragmentShader, /uniform float meterOn;[\s\S]*gl_FragColor.a = mv;/);
  assert.match(fs, /gl_FragColor.a=clamp[\s\S]*exp2\(texture2D\(exposureTex[\s\S]*response\(max[\s\S]*sRGBTransferOETF[\s\S]*c = printFilm\(c\)/);
  assert.equal((fs.match(/sRGBTransferOETF/g) || []).length, 1, 'one transfer');
  toggle(false);
});

test('tablet and high share the lens and per-map grade, with neutral defaults on a map change', () => {
  const b = new CameraBloomPass(), output = new ShaderPass(CameraShader), u = output.uniforms;
  const look = { film: { curve: .3, toneMapping: 'neutral' } };
  for (const tier of ['high', 'tablet']) {
    const finish = new ShaderPass(FinalShader).uniforms;
    setCamera(output, finish, b, look, tier);
    assert.equal(u.filmic.value, false);
    assert.equal(u.grade, finish.grade);
    assert.equal(u.desat, finish.desat);
    assert.ok(Math.abs(u.contrast.value - mapContrast(.3)) < 1e-9);
    assert.ok(finish.grain.value > 0 && u.bloomMix.value > 0);
    assert.equal(finish.ca.value, LENS_LOOK.ca, 'the camera layer has no chromatic aberration (src/config_camera.js LENS_LOOK)');
    setCamera(output, finish, b, {}, tier);
    assert.equal(u.filmic.value, true);
    assert.ok(Math.abs(u.contrast.value - mapContrast(RENDER.post.film.curve)) < 1e-9);
    setCamera(output, finish, b, look, 'low');
    assert.equal(u.bloomTex.value, null);
    assert.equal(u.lineTex.value, null);
    assert.equal(finish.graded.value, false);
  }
});

test('high, medium and the tablet show a scene as Ultra does: exposure, bloom share, no lift or tint after the curve', () => {
  const b = new CameraBloomPass(), output = new ShaderPass(CameraShader), u = output.uniforms;
  const look = { film: { shadows: [.7, 1, 1.2], highlights: [1.1, 1, .8], lift: [.02, .02, .02], gain: .6, saturation: .7, bloom: .2, curve: .28 } };
  for (const tier of ['high', 'medium', 'tablet']) for (const map of ['school', 'peak', 'pier', 'nowhere']) {
    setCamera(output, new ShaderPass(FinalShader).uniforms, b, look, tier, map);
    assert.equal(u.gain.value, displayGain(map), tier + ' ' + map);
    assert.equal(u.bloomMix.value, RENDER.ultra.bloom.mix);
  }
  for (const part of ['lift', 'shadows', 'highlights', 'saturation']) assert.ok(!(part in u), part);
  // both shaders weigh white balance and saturation on encoded values, in the same order
  assert.match(ULTRA_FINAL_FS, /linearToOutputTexel[\s\S]*col \*= grade\.rgb;[\s\S]*mix\(vec3\(l\), col, grade\.w \* \(1\.0 - desat\)\)/);
  assert.match(CameraShader.fragmentShader, /c \*= grade\.rgb;\s*c = mix\(vec3\(dot\(c, vec3\(\.2126, \.7152, \.0722\)\)\), c, grade\.a \* \(1\. - desat\)\)/);
});

test('r170 UUID draws consume the same random sequence for the original and camera chains', () => {
  const count = create => {
    const saved = Math.random;
    let n = 0;
    try {
      Math.random = () => { n++; return saved(); };
      create();
      return n;
    } finally { Math.random = saved; }
  };
  const before = count(() => { new ScaledBloomPass(new THREE.Vector2(2, 2)); new OutputPass(); });
  assert.equal(count(() => { new CameraBloomPass(); new ShaderPass(CameraShader); }), before);
});

test('setCamera preserves configured bloom.scale on high and tablet tiers', () => {
  const b = new CameraBloomPass(), output = new ShaderPass(CameraShader);
  const finish = new ShaderPass(FinalShader).uniforms;
  for (const [tier, scale, w, h, expW, expH] of [
    ['high', 0.55, 1280, 720, 352, 198],
    ['high', 0.70, 1280, 720, 448, 252],
    ['tablet', 0.35, 1696, 1179, 297, 206],
    ['tablet', 0.55, 1696, 1179, 466, 324],
  ]) {
    b.scale = scale;
    setCamera(output, finish, b, {}, tier);
    assert.equal(b.scale, scale, `${tier} bloom.scale ${scale} must survive setCamera`);
    b.setSize(w, h);
    assert.equal(b.down[0].width, expW, `${tier} down[0].width`);
    assert.equal(b.down[0].height, expH, `${tier} down[0].height`);
  }
});
