import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { wireRodGeo, wireMaterial, wirePxFor, orderWires, wireU } from '../src/thin_wire.js';
import { WIRE } from '../src/config_camera.js';

test('a wire rod carries its radius on every vertex, with normals pointing out from the axis', () => {
  const g = wireRodGeo(0, 5, 0, 10, 5, 0, 0.012, 5);
  const r = g.attributes.wireR, p = g.attributes.position, n = g.attributes.normal;
  assert.equal(r.count, p.count);
  for (let i = 0; i < r.count; i++) {
    assert.ok(Math.abs(r.getX(i) - 0.012) < 1e-6);
    // position - normal * r lies on the axis (y = 5, z = 0)
    assert.ok(Math.abs(p.getY(i) - n.getY(i) * 0.012 - 5) < 1e-5);
    assert.ok(Math.abs(p.getZ(i) - n.getZ(i) * 0.012) < 1e-5);
  }
});

test('the pixel factor is off without TAA and scales with the view height', () => {
  const cam = new THREE.PerspectiveCamera(80, 16 / 9, 0.1, 1000);
  assert.equal(wirePxFor(cam, 1080, false), 0);
  assert.equal(wirePxFor(cam, 0, true), 0);
  assert.equal(wirePxFor(new THREE.OrthographicCamera(), 1080, true), 0);
  const k = wirePxFor(cam, 1080, true);
  const expect = Math.tan(THREE.MathUtils.degToRad(40)) * 2 / 1080 * WIRE.minPx / 2;
  assert.ok(Math.abs(k - expect) < 1e-12);
  assert.ok(Math.abs(wirePxFor(cam, 2160, true) - k / 2) < 1e-12);
});

test('the wire material is one copy per base, blended in the opaque list without touching the scene alpha', () => {
  const base = new THREE.MeshStandardMaterial({ color: 0x202224 });
  const m = wireMaterial(base);
  assert.equal(wireMaterial(base), m);
  assert.notEqual(m, base);
  assert.equal(m.transparent, false);
  assert.equal(m.blending, THREE.CustomBlending);
  assert.equal(m.blendSrc, THREE.SrcAlphaFactor);
  assert.equal(m.blendDst, THREE.OneMinusSrcAlphaFactor);
  assert.equal(m.blendSrcAlpha, THREE.ZeroFactor);
  assert.equal(m.blendDstAlpha, THREE.OneFactor);
  assert.equal(m.userData.thinWire, true);
  assert.notEqual(m.customProgramCacheKey(), base.customProgramCacheKey());
});

test('the shader hook widens in the vertex stage and writes the coverage as the last alpha', () => {
  const base = new THREE.MeshStandardMaterial();
  let baseHook = 0;
  base.onBeforeCompile = () => { baseHook++; };
  const m = wireMaterial(base);
  const shader = { uniforms: {}, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
  m.onBeforeCompile(shader, null);
  assert.equal(baseHook, 1, 'the base material hook still runs');
  assert.equal(shader.uniforms.uWirePx, wireU.uWirePx);
  assert.match(shader.vertexShader, /attribute float wireR/);
  assert.match(shader.vertexShader, /transformed = wAxis \+ objectNormal \* wR/);
  assert.match(shader.fragmentShader, /gl_FragColor\.a = vWireA;\s*\}\s*$/);
});

test('wire meshes draw after the rest of the opaque world', () => {
  const world = new THREE.Group();
  const wire = new THREE.Mesh(wireRodGeo(0, 0, 0, 1, 0, 0, 0.01), wireMaterial(new THREE.MeshStandardMaterial()));
  const wall = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial());
  world.add(wire, wall);
  orderWires(world);
  assert.equal(wire.renderOrder, WIRE.order);
  assert.equal(wall.renderOrder, 0);
});

test('a stand-in that is not a three.js material passes through unchanged', () => {
  const fake = () => fake;
  assert.equal(wireMaterial(fake), fake);
  assert.equal(wireMaterial(null), null);
});
