// Central's cars (src/hk_car.js): the triangle budget of both versions, the fit inside the rank's collider
// box, and that the far version keeps what makes the silhouette (a roof, glazing, four wheels).
import test from 'node:test';
import assert from 'node:assert/strict';
import { carTemplate } from '../src/hk_car.js';
import { SALOON, TAXI, shape, curve } from '../src/hk_car_body.js';
import { FINISH } from '../src/hk_car_soup.js';

const BOX = { x: 2.2, z: 0.92, y: 1.46 }; // half length, half width, height of the collider in src/hk_vehicles.js taxi()
const NEAR = [8000, 12000], FAR = 1500, MIRROR = 0.08; // the door mirrors alone may stand proud of the box

for (const taxi of [false, true]) {
  const name = taxi ? 'taxi' : 'saloon';
  test(`${name}: near and far versions keep their triangle budgets`, () => {
    const near = carTemplate(taxi, false), far = carTemplate(taxi, true);
    assert.ok(near.tris >= NEAR[0] && near.tris <= NEAR[1], `near ${near.tris}`);
    assert.ok(far.tris < FAR, `far ${far.tris}`);
    for (const t of [near, far]) for (const m of t.meshes) {
      assert.equal(m.i.length % 3, 0);
      assert.ok(m.p.every(Number.isFinite) && m.n.every(Number.isFinite));
      for (let i = 0; i < m.n.length; i += 3) assert.ok(Math.hypot(m.n[i], m.n[i + 1], m.n[i + 2]) > 0.5, 'a vertex without a normal');
      assert.ok(Math.max(...m.i) < m.z.length);
    }
  });
  test(`${name}: the body stands inside the rank's collider box`, () => {
    const S = taxi ? TAXI : SALOON, sh = shape(S);
    for (let x = -sh.half; x <= sh.half; x += 0.01) for (const p of Object.values(sh.rows(x))) {
      assert.ok(Math.abs(p[0]) <= BOX.x && Math.abs(p[2]) <= BOX.z && p[1] <= BOX.y && p[1] > 0.1, `${name} at ${x.toFixed(2)}: ${p}`);
    }
    for (const far of [false, true]) for (const m of carTemplate(taxi, far).meshes) for (let i = 0; i < m.p.length; i += 3) {
      assert.ok(Math.abs(m.p[i]) <= BOX.x + 1e-3 && Math.abs(m.p[i + 2]) <= BOX.z + MIRROR && m.p[i + 1] >= 0, `${name} vertex ${[m.p[i], m.p[i + 1], m.p[i + 2]]}`);
    }
  });
  test(`${name}: the far version has a roof, glazing and four wheels`, () => {
    const [body, glass] = carTemplate(taxi, true).meshes, S = taxi ? TAXI : SALOON;
    let roof = 0, wheels = new Set();
    for (let i = 0; i < body.z.length; i++) {
      if (body.p[i * 3 + 1] > S.roofY - 0.06 && Math.abs(body.p[i * 3]) < 1) roof++;
      if (body.p[i * 3 + 1] < 0.02) wheels.add(Math.sign(body.p[i * 3]) + ',' + Math.sign(body.p[i * 3 + 2]));
    }
    assert.ok(roof > 6, 'roof'); assert.equal(wheels.size, 4); assert.ok(glass.i.length / 3 >= 40, 'glazing');
    let top = 0; for (let i = 1; i < glass.p.length; i += 3) top = Math.max(top, glass.p[i]);
    assert.ok(top > S.roofY - 0.25, 'the glass reaches the roof');
  });
}

test('the tyre sits flush in its arch', () => {
  for (const S of [SALOON, TAXI]) {
    assert.ok(S.archR - S.tyreR <= 0.05, 'gap over the tyre');
    const near = carTemplate(!!S.taxi, false).meshes[0], w = shape(S).rows(S.axF).l4[2];
    let out = 0; for (let i = 0; i < near.z.length; i++) if (Math.abs(near.p[i * 3] - S.axF) < 0.05 && near.p[i * 3 + 1] < 0.1) out = Math.max(out, near.p[i * 3 + 2]);
    assert.ok(w - out < 0.04 + 0.03 && w - out > 0, `tyre tread edge ${(w - out).toFixed(3)} m inside the arch`);
  }
});

test('curve passes through its points and every finish is well formed', () => {
  const f = curve([[0, 1], [1, 3], [2, 2]]);
  assert.equal(f(-1), 1); assert.equal(f(1), 3); assert.equal(f(5), 2); assert.ok(f(0.5) > 1 && f(0.5) < 3);
  for (const [k, v] of Object.entries(FINISH)) assert.ok((v.rgb || v.zone) && v.a > 0 && v.a <= 1, k);
});
