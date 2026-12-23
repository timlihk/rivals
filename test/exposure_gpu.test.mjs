import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { FinalShader } from '../src/render_passes.js';
import { gpuExposure } from '../src/exposure_gpu.js';
import { createMeter } from '../src/exposure_meter.js';

test('composer meter alternates real targets and never reads back or samples its destination', () => {
  const output = new OutputPass(), final = new ShaderPass(FinalShader);
  const bloom = { enabled: true, renderTargetBright: new THREE.WebGLRenderTarget(16,16),
    materialHighPassFilter: { uniforms: {}, fragmentShader: 'uniform float smoothWidth; void main(){}' } };
  let current = null, reads = 0;
  const targets = [], cuts = [];
  const renderer = {
    getRenderTarget: () => current, setRenderTarget(t) { current = t; },
    readRenderTargetPixelsAsync() { reads++; }, initRenderTarget() {},
    render(mesh) {
      const u = mesh.material.uniforms;
      assert.notEqual(u.previous.value, current.texture);
      assert.equal(u.patchTex.value, bloom.renderTargetBright.texture);
      targets.push(current); cuts.push(u.cut.value);
    },
  };
  const meter = createMeter(renderer, bloom, gpuExposure(renderer, bloom, output, final));
  const light = { daylight: { meter: { ref: .09 } }, sunDir: new THREE.Vector3(0, 1, 0) };
  const cam = new THREE.PerspectiveCamera();
  for (let i = 0; i < 3; i++) {
    meter.frame(cam, light, .016);
    meter.sample(light, .016);
    assert.equal(current, null);
    assert.equal(final.uniforms.exposureTex.value, targets[i].texture);
    assert.equal(output.uniforms.exposureTex.value, targets[i].texture);
  }
  assert.equal(reads, 0);
  assert.deepEqual(cuts, [true, false, false]);
  assert.equal(targets[0], targets[2]);
  assert.match(final.material.fragmentShader, /seen\*sunGlare/);
  assert.match(output.material.fragmentShader, /exp2\(texture2D\(exposureTex/);
  meter.reset();
  assert.equal(output.uniforms.useExposure.value, false);
});
