// Central's trams and buses (src/hk_coach.js) and the hanging tent cloth (src/hk_square.js `sagging`): triangle
// budgets of both versions, the fit inside the collider boxes of src/hk_vehicles.js, and that no vertex is left
// without a normal (one zero normal in view turns the whole frame black in the post chain).
import test from 'node:test';
import assert from 'node:assert/strict';
import { coachTemplate, TRAM_BODY, BUS_BODY } from '../src/hk_coach.js';
import { TRAM, BUS } from '../src/hk_vehicles.js';
import { FacadeBatch } from '../src/hk_facade.js';
import { sagging } from '../src/hk_square.js';

const NEAR = 6500, FAR = 1500, MIRROR = 0.24; // the bus mirrors alone may stand proud of the box

for (const [kind, box, S] of [['tram', TRAM, TRAM_BODY], ['bus', BUS, BUS_BODY]]) {
  test(`${kind}: near and far versions keep their triangle budgets and every vertex has a normal`, () => {
    const near = coachTemplate(kind, false), far = coachTemplate(kind, true);
    assert.ok(near.tris > far.tris * 2 && near.tris <= NEAR, `near ${near.tris}`);
    assert.ok(far.tris <= FAR, `far ${far.tris}`);
    for (const t of [near, far]) for (const m of t.meshes) {
      assert.equal(m.i.length % 3, 0);
      assert.ok(m.p.every(Number.isFinite) && m.n.every(Number.isFinite));
      for (let i = 0; i < m.n.length; i += 3) assert.ok(Math.hypot(m.n[i], m.n[i + 1], m.n[i + 2]) > 0.5, 'a vertex without a normal');
      if (m.i.length) assert.ok(Math.max(...m.i) < m.z.length);
    }
  });
  test(`${kind}: the body stands inside its collider box`, () => {
    assert.ok(S.L <= box.L && S.hw * 2 <= box.W);
    for (const far of [false, true]) for (const m of coachTemplate(kind, far).meshes) for (let i = 0; i < m.p.length; i += 3) {
      assert.ok(Math.abs(m.p[i]) <= box.L / 2 + 1e-3 && Math.abs(m.p[i + 2]) <= box.W / 2 + (kind === 'bus' ? MIRROR : 0.005) && m.p[i + 1] >= -1e-4 && m.p[i + 1] <= box.H, `${kind} vertex ${[m.p[i], m.p[i + 1], m.p[i + 2]]}`);
    }
  });
  test(`${kind}: the far version keeps glazing, a roof and wheels`, () => {
    const [body, glass] = coachTemplate(kind, true).meshes;
    assert.ok(glass.i.length > 0, 'glazing');
    let roof = 0, low = 0;
    for (let i = 0; i < body.z.length; i++) { if (body.p[i * 3 + 1] > 4.2) roof++; if (body.p[i * 3 + 1] < 0.1) low++; }
    assert.ok(roof > 4 && low > 8, `roof ${roof}, wheels ${low}`);
  });
}

test('tent cloth: a slope hangs between its rafters with whole normals; gable ends and flats pass through', () => {
  const fb = new FacadeBatch(), s = sagging(fb), c = [1, 1, 1], hk = [4, 77, 3, 0];
  s.face([[0, 3, 0], [9, 3, 0], [9, 4.2, 2], [0, 4.2, 2]], c, hk, [0, 1, -1]);
  const n = fb.pos.length / 3;
  assert.ok(n > 20, 'the slope is cut into a grid');
  let lowest = 9;
  for (let i = 0; i < n; i++) {
    const L = Math.hypot(fb.nor[i * 3], fb.nor[i * 3 + 1], fb.nor[i * 3 + 2]);
    assert.ok(Math.abs(L - 1) < 1e-6 && fb.nor[i * 3 + 1] > 0, 'unit normal facing up');
    if (Math.abs(fb.pos[i * 3 + 2] - 1) < 0.4) lowest = Math.min(lowest, fb.pos[i * 3 + 1] - (3 + 0.6 * fb.pos[i * 3 + 2]));
  }
  assert.ok(lowest < -0.04 && lowest > -0.12, `sag ${lowest}`);
  assert.ok(Math.max(...fb.idx) < n && fb.idx.length % 3 === 0);
  const before = fb.pos.length;
  s.face([[0, 3, 0], [0, 3, 4], [0, 4.2, 2]], c, hk, [-1, 0.2, 0]);   // a gable end: three more vertices, no grid
  assert.equal(fb.pos.length - before, 9);
  for (let i = before / 3; i < fb.pos.length / 3; i++) assert.ok(Math.hypot(fb.nor[i * 3], fb.nor[i * 3 + 1], fb.nor[i * 3 + 2]) > 0.99);
});
