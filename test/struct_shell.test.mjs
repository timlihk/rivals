// Hollow structures and blocks on terrain (src/struct_plan.js findBlocks / findShells / blockLayout): a hut's
// tagged walls come down together, never add a collider where somebody inside could stand, keep the doorway
// open and open where they were hit; a block set into terrain built of columns is found; and the runtime
// (src/struct.js) swaps the hut's walls for its stubs, sends where it opened and restores it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Physics } from '../src/physics.js';
import { STRUCT as S } from '../src/config_struct.js';
import { findWalls, findBlocks, blockLayout, decodeRecs } from '../src/struct_plan.js';
import { Structures } from '../src/struct.js';

const box = (minX, minY, minZ, maxX, maxY, maxZ, o = {}) => ({ minX, minY, minZ, maxX, maxY, maxZ, bulletPass: false, surface: 'concrete', ...o });
const BOUNDS = { minX: -30, maxX: 30, minZ: -30, maxZ: 30 };
// a hut like src/prefabs.js hut: 3.4 x 2.8 m, walls 0.1 thick, a 0.95 m doorway in its +x wall under a lintel
function hut(x, z, tag, w = 3.4, d = 2.8, h = 2.4) {
  const t = 0.1, dw = 0.95, seg = (d - 2 * t - dw) / 2, W = (o) => ({ surface: 'wood', shell: tag, ...o });
  return [
    box(x - w / 2, 0, z - d / 2, x + w / 2, h, z - d / 2 + t, W()), box(x - w / 2, 0, z + d / 2 - t, x + w / 2, h, z + d / 2, W()),
    box(x - w / 2, 0, z - d / 2 + t, x - w / 2 + t, h, z + d / 2 - t, W()),
    box(x + w / 2 - t, 0, z - dw / 2 - seg, x + w / 2, h, z - dw / 2, W()), box(x + w / 2 - t, 0, z + dw / 2, x + w / 2, h, z + dw / 2 + seg, W()),
    box(x + w / 2 - t, h - 0.4, z - dw / 2, x + w / 2, h, z + dw / 2, W()),
  ];
}
const ground = () => box(-40, -1, -40, 40, 0, 40);
const inBox = (q, o) => q.minX >= o.minX - 1e-9 && q.maxX <= o.maxX + 1e-9 && q.minY >= o.minY - 1e-9 && q.maxY <= o.maxY + 1e-9 && q.minZ >= o.minZ - 1e-9 && q.maxZ <= o.maxZ + 1e-9;

test('a hut is one hollow block; its walls are not breached one by one; a crate inside or a mast against it spares it', () => {
  const s = [ground(), ...hut(0, 0, 'a'), ...hut(12, 0, 'b'), box(11.6, 0, -0.4, 12.4, 0.8, 0.4, { surface: 'wood' }), ...hut(-12, 0, 'c'), box(-10.35, 0, -0.2, -10.1, 6, 0.2, { surface: 'metal' })];
  const ph = new Physics(s), blocks = findBlocks(s, ph, null, BOUNDS);
  assert.deepEqual(blocks.map((b) => b.id), [1]);
  const b = blocks[0];
  assert.ok(b.hollow && b.members.length === 6 && b.cls === 'wood' && Math.abs(b.t - 0.1) < 1e-9);
  assert.ok(Math.abs(b.c.maxX - b.c.minX - 3.4) < 1e-9 && Math.abs(b.H - 2.4) < 1e-9);
  assert.equal(findWalls(s, ph, null, BOUNDS).filter((w) => w.c.shell !== undefined).length, 0);
});

test('a hut\'s ruin: only what stood, the doorway open, open where it was hit, the same every time', () => {
  const s = [ground(), ...hut(0, 0, 'a')], [b] = findBlocks(s, new Physics(s), null, BOUNDS);
  for (const stage of [1, 2]) for (const open of [undefined, 0, 7]) {
    const lay = blockLayout({ ...b, opens: { 1: open } }, stage);
    assert.equal(lay.fill, 0); assert.equal(lay.core, null);
    assert.ok(lay.boxes.length >= 2, `stage ${stage}: stubs stand`);
    for (const q of lay.boxes) assert.ok(b.members.some((m) => inBox(q, m)), `stage ${stage}: a stub is part of a wall that stood (nothing is added)`);
    // the doorway: nothing across z -0.47..0.47 at the +x wall
    assert.ok(!lay.boxes.some((q) => q.maxX > 1.55 && q.maxZ > -0.4 && q.minZ < 0.4), `stage ${stage}: the doorway stays open`);
    assert.deepEqual(blockLayout({ ...b, opens: { 1: open } }, stage).boxes, lay.boxes);
    if (stage === 2) assert.ok(lay.boxes.every((q) => q.maxY <= S.block.stubMax[1] + 1e-9));
  }
  const whole = blockLayout({ ...b, opens: {} }, 1), hit = blockLayout({ ...b, opens: { 1: 3 } }, 1);
  assert.ok(whole.cols[3].h > 0 && whole.cols[4].h > 0);
  assert.ok(hit.cols[3].h === 0 && hit.cols[4].h === 0 && hit.cols[2].h === 0, 'the stubs near where it was hit are gone');
  assert.ok(hit.cols.filter((q) => q.h > 0).length >= whole.cols.filter((q) => q.h > 0).length - 4, 'and only those');
  assert.ok(whole.cols.length >= 16, 'short stubs: a ragged line');
  assert.ok(whole.cols.some((q) => q.h === 0 && q.face.maxZ - q.face.minZ > 0.9), 'the lintel leaves nothing');
});

test('a rocket opens a hut on the side it strikes, a second flattens it; the records carry it; a reset restores it', () => {
  const s = [ground(), ...hut(0, 0, 'a')], ph = new Physics(s), sent = [];
  const game = { physics: ph, nav: null, map: { bounds: BOUNDS }, mp: true, net: { host: true, open: true, hostId: 1, send: (m) => sent.push(m) }, fx: null, roster: null };
  const dx = { solids: s.slice(), nav: null, epoch: 0, defs: null, state: null };
  const st = new Structures(game, dx, null);
  st.onMap();
  const [b] = st.blocks, built = ph.solids.slice();
  assert.ok(!ph.los(-3, 1, 0, 0, 1, 0), 'no sight into the hut through its back wall');
  st.burst({ x: -1.8, y: 1, z: 0 }, { weapon: 'bazooka' }); st.flush();
  assert.equal(b.stage, 1);
  assert.ok(ph.los(-3, 0.6, 0, 0, 0.6, 0), 'blown open where it was hit');
  assert.ok(ph.boxFree(0, 0.02, 0, 0.34, 1.8), 'room to stand inside');
  assert.ok(!b.members.some((m) => ph.solids.includes(m)), 'its walls left the colliders');
  const recs = decodeRecs(sent[0].b);
  assert.ok(recs && recs[0][1] === b.id && recs[0][2] === 1 && recs[0][6] > 0, 'the record says where');
  // a second page takes the record and ends with the same colliders
  const s2 = [ground(), ...hut(0, 0, 'a')], ph2 = new Physics(s2);
  const st2 = new Structures({ physics: ph2, nav: null, map: { bounds: BOUNDS }, mp: true, net: { host: false, open: true, hostId: 1, send() {} }, fx: null, roster: null }, { solids: s2.slice(), nav: null, epoch: 0, defs: null, state: null }, null);
  st2.onMap();
  st2.onNet(sent[0], 1); st2.flush();
  const key = (list) => list.map((q) => [q.minX, q.minY, q.minZ, q.maxX, q.maxY, q.maxZ].map((v) => v.toFixed(3)).join(',')).sort().join(';');
  assert.equal(key(ph2.solids), key(ph.solids));
  st.burst({ x: -1.8, y: 1, z: 0 }, { weapon: 'bazooka' }); st.flush();
  assert.equal(b.stage, 2);
  assert.ok(ph.solids.every((q) => q === s[0] || q.maxY <= S.block.stubMax[1] + 1e-9));
  // a late joiner is told the stage (a second stage needs no opening)
  const set = []; game.net.send = (m) => set.push(m); st.sendSet(7);
  assert.equal(decodeRecs(set[0].b)[0][2], 2);
  ph.solids.length = 0; ph.solids.push(...built); st.reset();
  assert.ok(b.stage === 0 && !ph.los(-3, 1, 0, 0, 1, 0));
});

test('terrain built of deep columns carries a block set into it; a crate on a small box is still left alone', () => {
  // four 4 x 4 m columns 9 m deep with uneven tops, a 2.4 x 1 x 1 m block across their corner, its base at 0
  const cols = [box(-4, -9, -4, 0, 0.1, 0, { surface: 'gravel', parts: [] }), box(0, -9, -4, 4, -0.05, 0, { surface: 'gravel', parts: [] }), box(-4, -9, 0, 0, 0, 4, { surface: 'gravel', parts: [] }), box(0, -9, 0, 4, -0.2, 4, { surface: 'gravel', parts: [] })];
  const far = [box(-20, -9, -20, 20, 0, -4, { surface: 'gravel', parts: [] }), box(-20, -9, 4, 20, 0, 20, { surface: 'gravel', parts: [] }), box(-20, -9, -4, -4, 0, 4, { surface: 'gravel', parts: [] }), box(4, -9, -4, 20, 0, 4, { surface: 'gravel', parts: [] })];
  const s = [...cols, ...far, box(-1.2, 0, -0.5, 1.2, 1, 0.5), box(10, 0, 10, 11, 0.6, 11), box(10.1, 0.6, 10.1, 10.9, 1.5, 10.9)];
  const blocks = findBlocks(s, new Physics(s), null, BOUNDS);
  assert.deepEqual(blocks.map((b) => b.id), [8], 'the block on the terrain, not the crate on the box');
});
