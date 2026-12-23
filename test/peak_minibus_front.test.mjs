// The Peak minibus: what its front carries. The builder is called on a bare WorldBuilder with stand-in
// materials, so the test reads the drawn geometry only.
import test from 'node:test';
import assert from 'node:assert/strict';
import './helpers/map_harness.mjs';
import { fakeMaterials, pieces, total, within } from './helpers/prop_pieces.mjs';

const { WorldBuilder } = await import('../src/geo.js');
const { minibus } = await import('../src/peak_road.js');

const BUS = { x: 42, y: 8, z: 37, L: 6.8, W: 2.1, H: 2.65 };
const bus = () => {
  const b = new WorldBuilder();
  minibus(b, fakeMaterials(), BUS.x, BUS.y, BUS.z);
  return { b, list: pieces(b), fx: BUS.x - BUS.L / 2, zc: BUS.z };
};

test('peak minibus: glazed windscreen between a centre post and corner pillars', () => {
  const { list, fx, zc } = bus();
  const screen = (p) => within(p.mid[1], BUS.y + 1.5, BUS.y + 2.25) && p.mid[0] < fx + 0.25;
  const panes = list.filter((p) => screen(p) && /glass/.test(p.mat));
  assert.ok(panes.some((p) => p.mid[2] < zc - 0.1) && panes.some((p) => p.mid[2] > zc + 0.1), 'windscreen needs a glass pane on each side of the centre');
  const post = list.filter((p) => screen(p) && Math.abs(p.mid[2] - zc) < 0.12 && p.min[0] < fx + 0.02);
  assert.ok(post.length >= 1, 'no centre post between the panes');
  for (const sz of [-1, 1]) {
    const pillar = list.filter((p) => screen(p) && sz * (p.mid[2] - zc) > 0.85 && /Cream/.test(p.mat) && p.size[1] >= 0.6);
    assert.ok(pillar.length >= 1, `no corner pillar on side ${sz}`);
  }
});

test('peak minibus: headlamps, indicators, grille slats and a full-width bumper on the front', () => {
  const { list, fx, zc } = bus();
  const lamps = list.filter((p) => /lamp/.test(p.mat) && p.max[0] < fx + 0.1 && within(p.mid[1], BUS.y + 0.6, BUS.y + 1.0));
  assert.ok(lamps.some((p) => p.mid[2] < zc - 0.5) && lamps.some((p) => p.mid[2] > zc + 0.5), 'a headlamp is missing');
  const ind = list.filter((p) => /roadYellow/.test(p.mat) && p.max[0] < fx + 0.25);
  assert.ok(ind.some((p) => p.mid[2] < zc - 0.5) && ind.some((p) => p.mid[2] > zc + 0.5), 'a front indicator is missing');
  const slats = list.filter((p) => !/dark|frame/.test(p.mat) && p.max[0] < fx + 0.02 && within(p.mid[1], BUS.y + 0.6, BUS.y + 1.0) && Math.abs(p.mid[2] - zc) < 0.6);
  assert.ok(slats.length >= 3, `grille has ${slats.length} slats`);
  const bumper = list.filter((p) => p.size[2] >= BUS.W - 0.15 && within(p.mid[1], BUS.y + 0.25, BUS.y + 0.6) && p.min[0] < fx - 0.02);
  assert.ok(bumper.length >= 1, 'no bumper proud of the nose');
});

test('peak minibus: door mirrors with a glass face, and a blank destination box that clears the roof cap', () => {
  const { b, list, fx, zc } = bus();
  for (const sz of [-1, 1]) {
    const out = (p) => sz * (p.mid[2] - zc) > BUS.W / 2 + 0.12 && within(p.mid[1], BUS.y + 1.6, BUS.y + 2.3) && p.mid[0] < fx + 0.6;
    const housing = list.filter((p) => out(p) && /dark|frame/.test(p.mat) && p.size[1] >= 0.25);
    const face = list.filter((p) => out(p) && /galv|steel|glass|trim/.test(p.mat));
    assert.ok(housing.length >= 1, `no mirror housing on side ${sz}`);
    assert.ok(face.length >= 1, `no mirror face on side ${sz}`);
  }
  const blind = list.filter((p) => within(p.mid[1], BUS.y + 2.24, BUS.y + 2.5) && Math.abs(p.mid[2] - zc) < 0.2 && p.min[0] < fx - 0.005);
  assert.ok(blind.length >= 1, 'the destination box does not stand in front of the roof cap');
  assert.ok([...b.batches.keys()].every((m) => !/sign/i.test(m.key)), 'the minibus must not carry a sign material');
});

test('peak minibus: one unchanged collider box and a triangle budget', () => {
  const { b, list } = bus();
  assert.equal(b.colliders.length, 1);
  const c = b.colliders[0];
  assert.deepEqual([c.minX, c.minY, c.minZ, c.maxX, c.maxY, c.maxZ], [BUS.x - BUS.L / 2, BUS.y, BUS.z - BUS.W / 2, BUS.x + BUS.L / 2, BUS.y + BUS.H, BUS.z + BUS.W / 2]);
  assert.equal(c.surface, 'metal');
  assert.ok(total(list) <= 1664 + 1400, `minibus grew to ${total(list)} triangles`);
});
