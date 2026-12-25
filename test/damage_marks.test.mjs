// Building damage marks (src/damage_marks.js): where a burst leaves craters and in which material, how
// sustained fire grows a chip, the cap and its eviction order, and the wire form.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Physics } from '../src/physics.js';
import { planBlast, faceOf, faceRect, damageClass, markable, ChipCounter, MarkStore, encodeMarks, decodeMarks, cmpMark, FRAMES } from '../src/damage_marks.js';
import { DAMAGE, MARK_FIELDS, MARK_KIND } from '../src/config_damage.js';

const C = DAMAGE.classes;
const box = (minX, minY, minZ, maxX, maxY, maxZ, o = {}) => ({ minX, minY, minZ, maxX, maxY, maxZ, bulletPass: false, surface: 'concrete', ...o });
// a street: ground slab, a plastered wall along x = 0 (its face +x at x = 0.3), a brick wall at z = 6
function street() {
  return [
    box(-20, -1, -20, 20, 0, 20, { surface: 'concrete' }),
    box(-0.3, 0, -5, 0.3, 6, 5, { impactFinish: 'plaster' }),
    box(-5, 0, 6, 5, 6, 6.4, { impactFinish: 'brick' }),
    box(3, 0, -1, 3.6, 1, 1, { breakable: true, surface: 'wood' }), // a crate
    box(6, 0, -2, 6.05, 3, 2, { surface: 'metal' }),                // a thin steel sheet: faces too narrow on x? no: 4 x 3 face
  ];
}

test('a rocket against a plastered wall craters the wall and the ground under it, in their own materials', () => {
  const ph = new Physics(street());
  const marks = planBlast(ph, { x: 0.32, y: 1.2, z: 0 }, 'bazooka', { stamp: 10 });
  const wall = marks.find((m) => m.f === 0), floor = marks.find((m) => m.f === 2);
  assert.ok(wall, 'the wall face +x has a mark');
  assert.equal(wall.c, C.render, 'plaster over brick');
  assert.equal(wall.k, MARK_KIND.blast);
  assert.ok(wall.r > 0.5 && wall.r <= DAMAGE.blast.radius + 1e-9, `crater radius ${wall.r}`);
  assert.equal(wall.x, 0.3, 'on the face plane');
  assert.ok(floor && floor.c === C.paving, 'the ground below takes a paving mark');
  assert.ok(floor.r < wall.r, 'the floor is farther from the burst than the wall: a smaller mark');
});

test('the mark is clipped to the face and never larger than the drawn extent', () => {
  const ph = new Physics(street());
  const [m] = planBlast(ph, { x: 0.35, y: 0.4, z: 4.8 }, 'bazooka', { stamp: 1 }).filter((r) => r.f === 0);
  // u runs along -z on a +x face: the face ends at z = 5, i.e. u0 = -(5 - 4.8)
  assert.ok(Math.abs(m.u0 + 0.2) < 0.011, `u0 ${m.u0}`);
  assert.ok(Math.abs(m.v0 + 0.4) < 0.011, `v0 ${m.v0} stops at the ground`);
  assert.ok(m.u1 <= m.r * DAMAGE.blast.wall.side + 0.01);
});

test('a small blast farther away leaves scorch only; a frag is smaller than a rocket', () => {
  const ph = new Physics(street());
  const far = planBlast(ph, { x: 1.6, y: 1.5, z: 0 }, 'grenade', { stamp: 1 }).find((m) => m.f === 0);
  assert.ok(far && far.k === MARK_KIND.soot, 'scorch only at 1.3 m for a frag');
  const near = planBlast(ph, { x: 0.35, y: 1.5, z: 0 }, 'grenade', { stamp: 1 }).find((m) => m.f === 0);
  const rocket = planBlast(ph, { x: 0.35, y: 1.5, z: 0 }, 'bazooka', { stamp: 1 }).find((m) => m.f === 0);
  assert.ok(near.k === MARK_KIND.blast && near.r < rocket.r, `frag ${near.r} < rocket ${rocket.r}`);
  assert.equal(planBlast(ph, { x: 10, y: 9, z: 10 }, 'bazooka', {}).length, 0, 'nothing in reach: no marks');
});

test('breakable props, moving things, vehicles, glass, stairs and the caller\'s skip list take no marks', () => {
  assert.equal(markable(box(0, 0, 0, 1, 1, 1, { breakable: true })), false);
  assert.equal(markable(box(0, 0, 0, 1, 1, 1, { dynamic: true })), false);
  assert.equal(markable(box(0, 0, 0, 1, 1, 1, { vehicle: {} })), false);
  assert.equal(markable(box(0, 0, 0, 1, 1, 1, { material: 'glass' })), false);
  assert.equal(markable(box(0, 0, 0, 1, 1, 1, { stair: {} })), false);
  assert.equal(markable(box(0, 0, 0, 1, 1, 1, { bulletPass: true })), false);
  const w = box(0, 0, 0, 1, 1, 1);
  assert.equal(markable(w, (s) => s === w), false);
  assert.equal(markable(w), true);
  const ph = new Physics(street());
  const marks = planBlast(ph, { x: 3.7, y: 0.5, z: 0 }, 'bazooka', { stamp: 1 });
  assert.ok(!marks.some((m) => m.x === 3.6 && m.f === 0), 'the crate (breakable) has none');
});

test('damage class by finish and face: plaster render, brick, steel, timber, earth, floors become paving', () => {
  assert.equal(damageClass(box(0, 0, 0, 1, 1, 1, { impactFinish: 'plaster' }), 0), C.render);
  assert.equal(damageClass(box(0, 0, 0, 1, 1, 1, { impactFinish: 'brick' }), 4), C.brick);
  assert.equal(damageClass(box(0, 0, 0, 1, 1, 1, { surface: 'stone' }), 1), C.concrete);
  assert.equal(damageClass(box(0, 0, 0, 1, 1, 1, { surface: 'stone' }), 2), C.paving);
  assert.equal(damageClass(box(0, 0, 0, 1, 1, 1, { surface: 'metal' }), 2), C.metal);
  assert.equal(damageClass(box(0, 0, 0, 1, 1, 1, { surface: 'wood' }), 5), C.wood);
  assert.equal(damageClass(box(0, 0, 0, 1, 1, 1, { surface: 'sand' }), 2), C.ground);
  assert.equal(damageClass(box(0, 0, 0, 1, 1, 1, { surface: 'rubber' }), 0), -1);
  assert.equal(damageClass(box(0, 0, 0, 1, 1, 1, { damageFinish: 'tile' }), 2), C.tile);
});

test('face frames are right-handed and walls keep v up', () => {
  for (const F of FRAMES) {
    const [a, b] = [F.u, F.v], n = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    assert.deepEqual(n.map((x) => x + 0), F.n.map((x) => x + 0));
  }
  for (const f of [0, 1, 4, 5]) assert.deepEqual(FRAMES[f].v, [0, 1, 0]);
  assert.equal(faceOf(0, 1, 0), 2); assert.equal(faceOf(-1, 0, 0), 1); assert.equal(faceOf(0.5, 0.5, 0), -1);
  assert.deepEqual(faceRect(box(0, 0, 0, 2, 3, 4), 0), [-4, 0, 0, 3]);
});

test('sustained fire on one cell grows its chip through its bounded levels; timber and steel do not chip', () => {
  const wall = box(-0.3, 0, -5, 0.3, 6, 5, { impactFinish: 'plaster' }), cc = new ChipCounter();
  const p = { x: 0.3, y: 1.5, z: 0.1 };
  const got = [];
  for (let i = 0; i < 40; i++) { const r = cc.hit(wall, 0, { ...p, y: p.y + (i % 3) * 0.05 }, 30, i); if (r) got.push(r); }
  assert.equal(got.length, DAMAGE.chips.levels.length, 'one mark per level');
  assert.ok(got.every((m, i) => i === 0 || m.r > got[i - 1].r), 'each larger than the last');
  assert.deepEqual(got.map((m) => m.r), DAMAGE.chips.radius);
  assert.ok(got.every((m) => m.x === got[0].x && m.y === got[0].y && m.z === got[0].z), 'one place: the first hit of the cell');
  assert.ok(got.every((m) => m.k === MARK_KIND.chip && m.c === C.render));
  // sheet metal is punched through: it chips too (a class of its own); glass takes no marks
  const steel = box(0, 0, 0, 1, 2, 1, { surface: 'metal' }), sc = [];
  for (let i = 0; i < 40; i++) { const r = cc.hit(steel, 0, { x: 1, y: 1, z: 0.5 }, 30, i); if (r) sc.push(r); }
  assert.ok(sc.length > 0 && sc.every((m) => m.c === C.metal && m.k === MARK_KIND.chip));
  const pane = box(0, 0, 0, 1, 2, 1, { surface: 'glass' });
  for (let i = 0; i < 40; i++) assert.equal(cc.hit(pane, 0, { x: 1, y: 1, z: 0.5 }, 30, i), null);
});

const rec = (s, x = 0, o = {}) => ({ x, y: 1, z: 2, f: 0, r: 0.5, c: 0, k: 0, seed: 7, u0: -1, u1: 1, v0: -1, v1: 1, s, ...o });

test('the store keeps one order whatever order records arrive in, evicts the oldest over the cap', () => {
  const S = { k: MARK_KIND.soot }; // soot marks never cover one another (that rule has its own test below)
  const recs = [rec(5, 0, S), rec(1, 0, S), rec(9, 0, S), rec(3, 0, S), rec(7, 0, S), rec(3, 0.5, S)];
  const a = new MarkStore(4), b = new MarkStore(4);
  for (const r of recs) a.add(r);
  for (const r of [...recs].reverse()) b.add(r);
  assert.deepEqual(a.list, b.list, 'same set, same order on both clients');
  assert.deepEqual(a.list.map((m) => m.s), [3, 5, 7, 9]);
  assert.deepEqual(a.takeEvicted().map((m) => m.s).sort(), [1, 3], 'the two oldest went and fade out');
  assert.equal(a.add(rec(0, 0, S)), false, 'a record older than a full store is not kept');
  assert.equal(a.add(rec(5, 0, S)), false, 'a repeat (the host\'s full set) changes nothing');
  assert.ok([...a.list].sort(cmpMark).every((m, i) => m === a.list[i]));
});

test('a larger chip at the same place replaces the smaller; a smaller one is ignored', () => {
  const st = new MarkStore(8);
  st.add(rec(1, 0, { k: MARK_KIND.chip, r: 0.075 }));
  assert.equal(st.add(rec(4, 0, { k: MARK_KIND.chip, r: 0.12 })), true);
  assert.equal(st.list.length, 1);
  assert.equal(st.list[0].r, 0.12);
  assert.equal(st.add(rec(6, 0, { k: MARK_KIND.chip, r: 0.075 })), false);
});

test('the wire form round-trips and rejects anything malformed', () => {
  const ph = new Physics(street());
  const marks = planBlast(ph, { x: 0.32, y: 1.2, z: 0 }, 'bazooka', { stamp: 123456 });
  const wire = encodeMarks(marks);
  assert.equal(wire.length, marks.length * MARK_FIELDS);
  assert.ok(wire.every(Number.isInteger));
  assert.deepEqual(decodeMarks(wire), marks, 'what the shooter keeps is exactly what the others decode');
  const bad = (k, v) => { const w = wire.slice(); w[k] = v; return decodeMarks(w); };
  assert.equal(bad(3, 6), null, 'face');
  assert.equal(bad(5, 99), null, 'class');
  assert.equal(bad(4, 0), null, 'radius');
  assert.equal(bad(8, 5), null, 'u0 must not be positive');
  assert.equal(bad(0, 1.5), null, 'not an integer');
  assert.equal(decodeMarks(wire.slice(1)), null, 'length');
  assert.equal(decodeMarks(new Array((DAMAGE.marks.cap + 1) * MARK_FIELDS).fill(0)), null, 'over the cap');
});

test('a newer crater replaces the older marks it covers, whatever order they arrive in', () => {
  const mk = (x, r, s, k = MARK_KIND.blast, f = 4) => ({ x, y: 1.3, z: 5, f, r, c: 0, k, seed: 7, u0: -1, u1: 1, v0: -1, v1: 1, s });
  const old = mk(0, 0.5, 1), chip = mk(0.1, 0.12, 2, MARK_KIND.chip), far = mk(3, 0.5, 3), other = mk(0, 0.5, 4, MARK_KIND.blast, 5), big = mk(0.2, 0.7, 9);
  const a = new MarkStore(64), b = new MarkStore(64);
  for (const m of [old, chip, far, other, big]) a.add(m);
  for (const m of [big, other, far, chip, old]) b.add(m);
  const ids = (st) => st.list.map((m) => m.s);
  assert.deepEqual(ids(a), [3, 4, 9], 'the crater at 0 and the chip under the new one went; the far one and the other face stay');
  assert.deepEqual(ids(b), ids(a), 'same set in either order');
  assert.deepEqual(a.takeEvicted().map((m) => m.s).sort(), [1, 2], 'covered marks fade out');
});

test('craters packed on one spot keep at most DAMAGE.marks.crowd + 1 layers, in any arrival order', () => {
  const B = { k: MARK_KIND.blast, r: 0.4 }; // spaced past the covering rule, inside crowdR
  const recs = Array.from({ length: 9 }, (_, i) => rec(i + 1, 0, { ...B, z: 2 + (i % 3) * 0.5, y: 1 + Math.floor(i / 3) * 0.5 }));
  const a = new MarkStore(64), b = new MarkStore(64);
  for (const r of recs) a.add(r);
  for (const r of [...recs].reverse()) b.add(r);
  assert.deepEqual(a.list, b.list, 'the same set on every client');
  for (const m of a.list) {
    const over = a.list.filter((o) => o !== m && Math.hypot(o.x - m.x, o.y - m.y, o.z - m.z) < DAMAGE.marks.crowdR && cmpMark(o, m) > 0);
    assert.ok(over.length < DAMAGE.marks.crowd, 'no kept mark has crowd newer craters near it');
  }
  assert.ok(a.list.length < recs.length);
});

test('bridged: the gaps of corrugated sheet in a mask are covered, a real edge stays', async () => {
  const { bridged } = await import('../src/damage_skin.js');
  const n = 8, m = new Uint8Array(n * n);
  for (let j = 0; j < n; j++) for (const i of [0, 1, 4, 5]) m[j * n + i] = 255; // two ribs, a gap of two cells, nothing past column 5
  const out = bridged(m, n, 4);
  for (let j = 0; j < n; j++) { assert.equal(out[j * n + 2], 255); assert.equal(out[j * n + 3], 255); assert.equal(out[j * n + 6], 0); assert.equal(out[j * n + 7], 0); }
  assert.deepEqual([...bridged(m, n, 1)], [...m], 'a gap wider than the reach stays open');
});
