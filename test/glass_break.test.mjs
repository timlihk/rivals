// How a breaking pane is laid out (src/destruct_glass_plan.js, src/config_glass.js): looks only, but the two
// players must see the same pieces and a tablet must never be handed a desktop's count.
import test from 'node:test';
import assert from 'node:assert/strict';
import { burstPlan, burstCount, isTempered, clipRect, fringeDepth, STRIDE } from '../src/destruct_glass_plan.js';
import { GLASS as G } from '../src/config_glass.js';

const TIERS = ['low', 'tablet', 'medium', 'high', 'ultra'];

test('piece counts rise with the tier, stay inside the pool, and a tablet sits between low and medium', () => {
  for (const t of [false, true]) {
    const n = TIERS.map((q) => burstCount(70, t, q));
    for (let i = 1; i < n.length; i++) assert.ok(n[i] >= n[i - 1], `${TIERS[i]} throws at least what ${TIERS[i - 1]} does`);
    TIERS.forEach((q, i) => { assert.equal(n[i], G.burst[q]); assert.ok(n[i] <= G.pool[q], `${q}: one burst fits the pool`); });
  }
  assert.ok(G.burst.tablet > G.burst.low && G.burst.tablet < G.burst.medium);
  assert.ok(burstCount(0.2, false, 'high') >= 6 && burstCount(0.2, false, 'high') < 20, 'a small pane throws a few pieces, not the cap');
  assert.equal(burstCount(4, false, 'nonsense'), burstCount(4, false, 'high'), 'an unknown tier never exceeds high');
});

test('no piece is longer than 0.4 m, every piece lies on the pane, and a 70 m2 pane is covered edge to edge', () => {
  for (const [w, h, tempered] of [[10, 7, false], [10, 7, true], [1.8, 2.5, false], [0.5, 0.35, true], [0.3, 3, false]]) {
    const count = burstCount(w * h, tempered, 'high'), p = burstPlan({ w, h, hu: 0.2, hv: -0.1, tempered, count, seed: 77 });
    assert.equal(p.n, count);
    let minU = 1e9, maxU = -1e9, minV = 1e9, maxV = -1e9;
    for (let i = 0; i < p.n; i++) {
      const o = i * STRIDE, u = p.data[o], v = p.data[o + 1];
      assert.ok(Math.abs(u) <= w / 2 + 1e-5 && Math.abs(v) <= h / 2 + 1e-5, 'on the pane');
      assert.ok(p.data[o + 2] <= G.shardMax + 1e-6 && p.data[o + 3] <= p.data[o + 2] + 1e-6, `piece ${p.data[o + 2]} m`);
      assert.ok(p.data[o + 5] >= 0 && p.data[o + 5] <= G.delay.max + G.delay.jitter + 1e-6);
      assert.equal(tempered, p.data[o + 7] > 0, 'tempered glass gives cubes and crazed sheets, plate gives blades');
      minU = Math.min(minU, u); maxU = Math.max(maxU, u); minV = Math.min(minV, v); maxV = Math.max(maxV, v);
    }
    assert.ok(maxU - minU > w * 0.8 && maxV - minV > h * 0.8, 'the pieces span the pane');
  }
});

test('the same seed gives the same pieces (host and guest), another seed gives others; a blast lets go at once', () => {
  const o = { w: 3, h: 2, hu: 1, hv: 0, count: 60, seed: 4242 };
  assert.deepEqual(burstPlan(o).data, burstPlan({ ...o }).data);
  assert.notDeepEqual(burstPlan(o).data, burstPlan({ ...o, seed: 4243 }).data);
  const b = burstPlan({ ...o, blast: true });
  for (let i = 0; i < b.n; i++) assert.ok(b.data[i * STRIDE + 5] <= 0.02);
  const far = burstPlan(o);
  let near = 0;
  for (let i = 0; i < far.n; i++) near += far.data[i * STRIDE + 6];
  assert.ok(near > 0 && near < far.n / 2, 'a few pieces by the hit, most not');
});

test('tempered: vehicle glass, glass that collides, a tall pane on the floor; a window above a sill is plate', () => {
  const pane = (o) => ({ w: 2, h: 2.4, c: [0, 1.2, 0], v: [0, 1, 0], ...o });
  assert.equal(isTempered(pane({ mat: { name: 'car glass' } }), 0), true);
  assert.equal(isTempered(pane({ glassCol: {} }), null), true);
  assert.equal(isTempered(pane({}), 0), true, 'a shopfront');
  assert.equal(isTempered(pane({ c: [0, 2.4, 0] }), 0), false, 'the same pane 1.2 m up');
  assert.equal(isTempered(pane({ w: 0.9, h: 1.2, c: [0, 0.6, 0] }), 0), false, 'a small pane');
  assert.equal(isTempered(pane({}), null), false, 'no ground known');
  assert.equal(isTempered({ tempered: true }), true);
});

test('a crack card is cut to its pane; what stays in the frame is in metres and a blast leaves less', () => {
  assert.deepEqual(clipRect(0, 0, 0.4, 2, 2), [-0.5, -0.5, 0.5, 0.5]);
  const c = clipRect(0.9, 0, 0.4, 2, 2);
  assert.ok(Math.abs(c[2] - 0.25) < 1e-9 && c[0] === -0.5, 'cut at the right edge');
  const off = clipRect(5, 0, 0.4, 2, 2);
  assert.ok(off[2] - off[0] === 0, 'a card off the pane has no area');
  assert.equal(fringeDepth(10, 7, false, false), G.fringe.depth);
  assert.equal(fringeDepth(10, 7, false, false), fringeDepth(3, 2, false, false), 'the same teeth on a large pane as on a small one');
  assert.ok(fringeDepth(0.4, 0.4, false, false) < 0.1, 'a small pane keeps a small fringe');
  assert.ok(fringeDepth(3, 2, false, true) < fringeDepth(3, 2, false, false) * 0.3);
  assert.ok(fringeDepth(3, 2, true, false) <= G.fringe.tempered);
});
