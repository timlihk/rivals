// Settled rubble: a blast on masonry throws pieces of the wall's own stuff (the rubble pools), never plain boxes in
// the colour of its paint, capped per graphics tier; nothing broken is white.
import test from 'node:test';
import assert from 'node:assert/strict';
import { DAMAGE, MARK_KIND } from '../src/config_damage.js';
import { STRUCT } from '../src/config_struct.js';
import { DamageDebris } from '../src/damage_debris.js';
import { StructView } from '../src/struct_view.js';

function rig(q) {
  const thrown = [], boxes = [];
  const view = { chunks: { tier(of) { this.cap = of(STRUCT.chunkPool); }, throw: (kind, p, v, half, col) => thrown.push({ kind, half: [...half], col: [...col] }) },
    _colour: StructView.prototype._colour, tints: null };
  const game = { qualityLevel: q, fx: { addDebris: (p, v, size, col) => boxes.push(col) }, destruct: { struct: { view } } };
  return { d: new DamageDebris(game), thrown, boxes, view };
}
const mark = (cls) => ({ x: 0, y: 1, z: 0, f: 0, r: DAMAGE.blast.radius, c: DAMAGE.classes[cls], k: MARK_KIND.blast, seed: 77 });

test('a blast on masonry throws wall pieces into the rubble pools, per tier', () => {
  for (const cls of ['render', 'brick', 'concrete', 'tile', 'paving', 'wood']) {
    const hi = rig('high'), tab = rig('tablet');
    hi.d.fromMark(mark(cls)); tab.d.fromMark(mark(cls));
    assert.equal(hi.boxes.length, 0, `${cls}: no plain boxes`);
    assert.equal(hi.thrown.length, DAMAGE.debris.perBlast.high);
    assert.equal(tab.thrown.length, DAMAGE.debris.perBlast.tablet);
    assert.equal(tab.view.chunks.cap, STRUCT.chunkPool.tablet);
    for (const c of hi.thrown) assert.ok(Math.max(...c.col) <= STRUCT.look.brightest + 1e-9, `${cls}: no white piece (${c.col})`);
  }
});

test('sheet metal keeps its plain bits; the same mark throws the same pieces', () => {
  const m = rig('high'); m.d.fromMark(mark('metal'));
  assert.equal(m.thrown.length, 0); assert.ok(m.boxes.length > 0);
  const a = rig('high'), b = rig('high'); a.d.fromMark(mark('concrete')); b.d.fromMark(mark('concrete'));
  assert.deepEqual(a.thrown, b.thrown);
});

test('no broken piece is lighter than the cap, whatever the wall was painted', () => {
  const v = { tints: null, _colour: StructView.prototype._colour };
  let s = 1; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 200; i++) {
    const c = v._colour('render', rnd, 1.15, 'coat', [0.95, 0.95, 0.93]);
    assert.ok(Math.max(...c) <= STRUCT.look.brightest + 1e-9);
  }
});
