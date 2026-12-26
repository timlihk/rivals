// The skin: marks lie on the surface that is drawn, not on the collider face (src/damage_skin.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { skinFrom, fitMark, maskFor, FINISH_CODE, GLASS, COAT } from '../src/damage_skin.js';
import { DAMAGE } from '../src/config_damage.js';

// a quad on the plane z = zc facing +z (face 4), from (x0, y0) to (x1, y1): two triangles
function quadZ(out, meta, x0, y0, x1, y1, zc, code) {
  out.push(x0, y0, zc, x1, y0, zc, x1, y1, zc, x0, y0, zc, x1, y1, zc, x0, y1, zc);
  meta.push(code, code);
}
function wall() {
  const p = [], m = [];
  // a render wall at z = 0.05 (5 cm proud of the collider face at z = 0) with a window opening from x 1 to 2,
  // glass recessed at z = -0.1, and a concrete panel 12 cm proud from x -2 to -1
  quadZ(p, m, -3, 0, 1, 3, 0.05, FINISH_CODE.plaster);
  quadZ(p, m, 2, 0, 5, 3, 0.05, FINISH_CODE.plaster);
  quadZ(p, m, 1, 0, 2, 0.9, 0.05, FINISH_CODE.plaster);
  quadZ(p, m, 1, 2.2, 2, 3, 0.05, FINISH_CODE.plaster);
  quadZ(p, m, 1, 0.9, 2, 2.2, -0.1, GLASS);
  quadZ(p, m, -2.4, 0.5, -0.6, 2.5, 0.17, FINISH_CODE.concrete);
  return skinFrom(new Float32Array(p), new Int16Array(m));
}
const rec = (x, y, r, o = {}) => ({ x, y, z: 0, f: 4, r, c: 2, k: 0, seed: 1, u0: -r * 2.6, u1: r * 2.6, v0: -r * 2.6, v1: r * 2.6, s: 1, ...o });

test('a mark moves onto the drawn face in front of the collider and takes its material', () => {
  const sk = wall();
  const a = fitMark(sk, rec(3.5, 1.5, 0.4));
  assert.equal(a.z, 0.05, 'onto the render, 5 cm proud');
  assert.equal(a.c, DAMAGE.classes.render, 'render, not the collider\'s concrete');
  const b = fitMark(sk, rec(-1.5, 1.5, 0.4));
  assert.equal(b.z, 0.17, 'onto the proud panel (it would hide a mark behind it)');
  assert.equal(b.c, DAMAGE.classes.concrete);
});

test('a mark centred on glass or an opening is not made', () => {
  const sk = wall();
  assert.equal(fitMark(sk, rec(1.5, 1.5, 0.3)), null, 'window: glass');
  assert.equal(fitMark(sk, rec(10, 1.5, 0.3)), null, 'nothing drawn there');
});

test('the mask covers the drawn wall and leaves the window and the proud panel out', () => {
  const sk = wall(), n = DAMAGE.skin.mask;
  const m = fitMark(sk, rec(0.3, 1.5, 0.5));
  const mask = maskFor(sk, m);
  assert.equal(mask.length, n * n);
  const at = (x, y) => mask[Math.floor((y - m.y - m.v0) / (m.v1 - m.v0) * n) * n + Math.floor((x - m.x - m.u0) / (m.u1 - m.u0) * n)];
  assert.equal(at(0.5, 1.5), 255, 'render under the mark');
  assert.equal(at(1.5, 1.5), 0, 'glass of the window');
  assert.equal(at(1.5, 0.5), 255, 'render below the sill');
  assert.equal(at(-0.8, 1.5), 0, 'the proud panel is another surface');
});

test('no skin: records pass through unchanged and the mask is full', () => {
  const r = rec(0, 1, 0.3);
  assert.equal(fitMark(null, r), r);
  assert.ok(maskFor(null, r).every((v) => v === 255));
});

test('a floor the skin does not hold keeps the collider surface', async () => {
  const { skinFrom, fitMark, maskFor, FINISH_CODE } = await import('../src/damage_skin.js');
  // one wall triangle only, far from the floor mark
  const sk = skinFrom(new Float32Array([0, 0, 5, 1, 0, 5, 0, 1, 5]), new Int16Array([FINISH_CODE.brick]));
  const rec = { x: 20, y: 0, z: 20, f: 2, r: 0.6, c: 0, k: 2, seed: 1, u0: -1, u1: 1, v0: -1, v1: 1 };
  assert.deepEqual(fitMark(sk, rec), rec);
  assert.ok(maskFor(sk, rec).every((x) => x === 255));
});

test('painted sheet (COAT) is metal on a wall and the collider class on a floor', () => {
  const p = [], m = [];
  quadZ(p, m, -3, 0, 3, 3, 0.02, COAT);
  const wallMark = fitMark(skinFrom(new Float32Array(p), new Int16Array(m)), rec(0, 1.5, 0.4));
  assert.equal(wallMark.c, DAMAGE.classes.metal);
  // a deck at y = 1 facing up (face 2: u = x, v = -z)
  const q = [-3, 1, 3, 3, 1, 3, 3, 1, -3, -3, 1, 3, 3, 1, -3, -3, 1, -3];
  const deck = fitMark(skinFrom(new Float32Array(q), new Int16Array([COAT, COAT])), { ...rec(0, 0, 0.4), y: 1, z: 0, f: 2, c: DAMAGE.classes.paving });
  assert.equal(deck.c, DAMAGE.classes.paving);
});

test('a wall mask keeps a band up to DAMAGE.skin.flatWall proud', () => {
  const p = [], m = [];
  quadZ(p, m, -3, 0, 3, 1.5, 0, FINISH_CODE.concrete);
  quadZ(p, m, -3, 1.5, 3, 3, DAMAGE.skin.flatWall * 0.8, FINISH_CODE.concrete);
  const mask = maskFor(skinFrom(new Float32Array(p), new Int16Array(m)), rec(0, 1.5, 0.4));
  assert.ok(mask.every((x) => x === 255), 'the proud band is part of the mark');
});

test('fitting a mark among many large triangles gives the same answer and walks only those that can hold it', () => {
  const p = [], m = [];
  quadZ(p, m, -3, 0, 5, 3, 0.05, FINISH_CODE.plaster);
  // terrain-like sheets far from the mark: each spans many cells (the skin's "big" list)
  for (let i = 0; i < 400; i++) quadZ(p, m, 100 + i * 300, -200, 380 + i * 300, 200, 0.05 + (i % 5) * 0.01, FINISH_CODE.concrete);
  const sk = skinFrom(new Float32Array(p), new Int16Array(m));
  assert.ok(sk.big[4].length >= 800, 'the sheets are in the big list');
  let walked = 0;
  const spy = { ...sk, big: sk.big.map((list) => new Proxy(list, { get(t, k) { if (k === Symbol.iterator) walked++; return Reflect.get(t, k); } })) };
  const a = fitMark(spy, rec(1, 1.5, 0.4));
  assert.equal(a.z, 0.05); assert.equal(a.c, DAMAGE.classes.render);
  assert.ok(walked <= 2, `the big list is walked once to narrow it, not once a sample (${walked})`);
});
