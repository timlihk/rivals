// Container Port marks of use (src/port_wear.js): pure GLSL laid over the scan layers.
import test from 'node:test';
import assert from 'node:assert/strict';
import { YARD_WEAR, HULL_WEAR, yardWear, hullWear, withWear } from '../src/port_wear.js';
import { patchLayer } from '../src/scan_layer.js';
import { photoLayer, plateLayer } from '../src/port_real.js';

const balanced = (s) => { let d = 0; for (const c of s) { if (c === '(' || c === '{') d++; if (c === ')' || c === '}') d--; if (d < 0) return false; } return d === 0; };

test('the marks are well-formed GLSL with no texture read and no double sign', () => {
  for (const w of [yardWear(), hullWear()]) {
    for (const part of [w.decl, w.colour, w.rough]) {
      assert.ok(balanced(part), w.tag + ' brackets');
      assert.doesNotMatch(part, /texture|--|\+-|NaN|undefined/);
    }
  }
  assert.ok(balanced(hullWear({ ...HULL_WEAR, scuff: { y: -0.2, h: 0.9, k: 0.5 } }).colour));
  assert.match(hullWear().colour, /abs\(y-\(-0\.2\)\)/);
});

test('the yard follows the library floor joints and its constants reach the shader', () => {
  assert.equal(YARD_WEAR.bay, 4);
  const y = yardWear({ ...YARD_WEAR, traffic: 0.31 });
  assert.match(y.decl, /1\.-0\.31\*/);
  assert.match(y.colour, /slUp>\.5/);
  assert.match(hullWear().colour, /slUp<\.5/);
});

test('wear runs after the layer it is laid over, and the layer keeps its scans', () => {
  for (const [layer, wear] of [[photoLayer('ptyard', { hex: true }), yardWear()], [photoLayer('ptyard', { hex: true, lite: true }), yardWear()], [plateLayer({ lite: true }), hullWear()]]) {
    const w = withWear(layer, wear);
    assert.equal(w.tag, layer.tag + '+' + wear.tag);
    assert.deepEqual([w.keys, w.lite, w.tone], [layer.keys, layer.lite, layer.tone]);
    assert.ok(w.colour.indexOf(wear.colour) > w.colour.indexOf(layer.colour.slice(0, 40)));
    const s = { vertexShader: '#include <common>\n#include <uv_vertex>', fragmentShader: 'void main() {\ndiffuseColor.rgb = mix(diffuseColor.rgb, sampledDiffuseColor.rgb, rustK);\n#include <alphamap_fragment>\n#include <normal_fragment_begin>\n#include <clearcoat_normal_fragment_begin>\n}' };
    patchLayer(s, w);
    assert.ok(s.fragmentShader.includes(wear.decl));
  }
});
