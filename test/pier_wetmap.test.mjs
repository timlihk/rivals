import test from 'node:test';
import assert from 'node:assert/strict';
import { WETMAP, ph, pn, pf, wetField, wetMapData, wetMapUV } from '../src/pier_wetmap.js';
import { apron, APRON } from '../src/pier_apron.js';
import { pierMaterials } from '../src/pier_materials.js';
import * as THREE from 'three';

function sampleBilinear(data, x, z) {
  const [w, h] = WETMAP.size, [hx, hz] = WETMAP.half;
  const u = (x / (2 * hx) + .5) * w - .5, v = (z / (2 * hz) + .5) * h - .5;
  const i0 = Math.max(0, Math.min(w - 1, Math.floor(u))), j0 = Math.max(0, Math.min(h - 1, Math.floor(v)));
  const i1 = Math.min(w - 1, i0 + 1), j1 = Math.min(h - 1, j0 + 1);
  const tx = Math.max(0, Math.min(1, u - i0)), ty = Math.max(0, Math.min(1, v - j0));
  const at = (i, j, c) => THREE.DataUtils.fromHalfFloat(data[(j * w + i) * 2 + c]);
  return [0, 1].map((c) => {
    const a = at(i0, j0, c) * (1 - tx) + at(i1, j0, c) * tx;
    const b = at(i0, j1, c) * (1 - tx) + at(i1, j1, c) * tx;
    return a * (1 - ty) + b * ty;
  });
}

test('the baked noise is the shader noise: in range, continuous, equal to the hash on the lattice', () => {
  for (const [x, y] of [[0, 0], [3, 7], [-12, 40], [101, -55]]) {
    const h = ph(x, y);
    assert.ok(h >= 0 && h < 1);
    assert.ok(Math.abs(pn(x, y) - h) < 1e-6);
  }
  assert.ok(Math.abs(pn(2.5, 3.5) - (ph(2, 3) + ph(3, 3) + ph(2, 4) + ph(3, 4)) / 4) < 1e-6);
  assert.ok(Math.abs(pn(4.2, 1.7) - pn(4.2001, 1.7)) < 1e-3);
  const f = pf(1.3, -2.2);
  assert.ok(f >= 0 && f <= 1);
});

test('the wheel ruts lower the water field along the two traffic lanes', () => {
  let rut = 0, off = 0, n = 0;
  for (let x = -30; x <= 30; x += 1.5) {
    const lane = WETMAP.rutLane - .28 * Math.sin(x * .32);
    rut += wetField(x, lane + WETMAP.rutHalf)[0]; off += wetField(x, lane + WETMAP.rutHalf + 2.5 * WETMAP.rutWidth)[0]; n++;
  }
  assert.ok(rut / n < off / n - .03);
});

test('the map covers the apron at better than 10 cm and holds finite half floats accurate under bilinear read', () => {
  const [w, h] = WETMAP.size, [hx, hz] = WETMAP.half;
  assert.ok(2 * hx / w < .10 && 2 * hz / h < .10);
  const d = wetMapData();
  assert.equal(d.length, w * h * 2);
  for (const i of [0, 1, w * h, d.length - 2, d.length - 1]) assert.ok(Number.isFinite(THREE.DataUtils.fromHalfFloat(d[i])));
  const mid = ((h >> 1) * w + (w >> 1)) * 2, x = ((((w >> 1) + .5) / w) * 2 - 1) * hx, z = ((((h >> 1) + .5) / h) * 2 - 1) * hz;
  assert.ok(Math.abs(THREE.DataUtils.fromHalfFloat(d[mid]) - wetField(x, z)[0]) < 2e-3);

  let maxErrR = 0, maxErrG = 0;
  for (let gx = -31.5; gx <= 31.5; gx += 1.25) for (let gz = -21.5; gz <= 21.5; gz += 0.5) {
    const exact = wetField(gx, gz), tap = sampleBilinear(d, gx, gz);
    maxErrR = Math.max(maxErrR, Math.abs(exact[0] - tap[0]));
    maxErrG = Math.max(maxErrG, Math.abs(exact[1] - tap[1]));
  }
  assert.ok(maxErrR < 3e-3, `max bilinear field error ${maxErrR}`);
  assert.ok(maxErrG < 1.5e-3, `max bilinear cloud error ${maxErrG}`);
});

test('the apron reads the map once and keeps the fine terms that hide its texels', () => {
  assert.equal(apron.split('texture2D(pierWetMap').length - 1, 1);
  assert.ok(apron.includes(wetMapUV));
  assert.match(apron, /float field=wetMap\.r\+\.045\*pn\(w\*1\.9\+9\.\)/);
  assert.ok(APRON.level > 0);
});

test('pierMaterials binds pierWetMap only on the deck material shader', () => {
  const prevDoc = globalThis.document;
  const noop = () => {};
  globalThis.document = { createElement: () => ({ width: 0, height: 0, getContext: () => ({ fillStyle: '', font: '', fillRect: noop, fillText: noop, beginPath: noop, moveTo: noop, lineTo: noop, fill: noop }) }) };
  try {
    const m = () => new THREE.MeshStandardMaterial();
    const base = { wood: m(), rubber: m(), glass: m(), lampOff: m() };
    const lib = pierMaterials(base);
    const deckSh = { uniforms: {}, vertexShader: '#include <common>\n#include <uv_vertex>', fragmentShader: '#include <common>\n#include <map_fragment>\n#include <roughnessmap_fragment>\n#include <normal_fragment_maps>\n#include <opaque_fragment>' };
    lib.planks.onBeforeCompile(deckSh);
    assert.ok(deckSh.uniforms.pierWetMap?.value?.isDataTexture);
    assert.match(deckSh.fragmentShader, /uniform sampler2D pierWetMap;/);

    const wallSh = { uniforms: {}, vertexShader: '#include <common>\n#include <uv_vertex>', fragmentShader: '#include <common>\n#include <map_fragment>\n#include <roughnessmap_fragment>\n#include <normal_fragment_maps>\n#include <opaque_fragment>' };
    lib.wall.onBeforeCompile(wallSh);
    assert.equal(wallSh.uniforms.pierWetMap, undefined);
    assert.doesNotMatch(wallSh.fragmentShader, /pierWetMap/);
  } finally {
    if (prevDoc === undefined) delete globalThis.document; else globalThis.document = prevDoc;
  }
});
