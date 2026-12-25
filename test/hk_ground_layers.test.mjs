// Central's ground from the drone:
// no paving lies under a carriageway, the flat layers on the road keep their order by depth steps, and a
// fragment that is not a sane radiance is not written.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { pavingCells, CARRIAGEWAYS } from '../src/hk_street.js';
import { groundLayer } from '../src/hk_geo.js';
import { finiteGuard, FINITE_FS } from '../src/shader_finite.js';

const area = ([x0, z0, x1, z1]) => (x1 - x0) * (z1 - z0);
const overlap = (a, b) => Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]));

test('paving cells: the sheet minus the holes, nothing twice', () => {
  const far = 100, holes = [[-40, 10, 40, 30], [-20, -60, -10, 10]];
  const cells = pavingCells(far, holes, 0);
  const holeArea = holes.reduce((s, h) => s + area(h), 0); // these two only touch
  assert.ok(Math.abs(cells.reduce((s, c) => s + area(c), 0) - (4 * far * far - holeArea)) < 1e-6);
  for (const c of cells) for (const h of holes) assert.equal(overlap(c, h), 0);
  for (let i = 0; i < cells.length; i++) for (let j = i + 1; j < cells.length; j++) assert.equal(overlap(cells[i], cells[j]), 0);
});

test('paving cells: a hole is drawn in by the lap, so the asphalt covers the paving edge', () => {
  const cells = pavingCells(50, [[-10, -10, 10, 10]], 0.5);
  const inner = [-9.5, -9.5, 9.5, 9.5];
  for (const c of cells) assert.equal(overlap(c, inner), 0);
  assert.ok(Math.abs(cells.reduce((s, c) => s + area(c), 0) - (100 * 100 - 19 * 19)) < 1e-6);
  assert.ok(cells.some((c) => overlap(c, [-10, -10, -9.5, 10]) > 0), 'the lap strip is paved');
});

test('paving cells: holes that reach past the sheet are clipped to it, a hole thinner than the lap is ignored', () => {
  const far = 50;
  const cells = pavingCells(far, [[-80, -5, 80, 5], [0, 20, 0.03, 30]], 0.02);
  for (const c of cells) { assert.ok(c[0] >= -far && c[2] <= far && c[1] >= -far && c[3] <= far); assert.ok(area(c) > 0); }
  assert.ok(Math.abs(cells.reduce((s, c) => s + area(c), 0) - (100 * 100 - 100 * 9.96)) < 1e-6);
});

test('Central: no paving cell lies under a carriageway (beyond the lap)', () => {
  const lap = 0.02, cells = pavingCells(420, CARRIAGEWAYS, lap);
  assert.ok(cells.length > 4 && cells.length < 60, 'a handful of quads: ' + cells.length);
  for (const [x0, z0, x1, z1] of CARRIAGEWAYS) {
    const inner = [x0 + lap, z0 + lap, x1 - lap, z1 - lap];
    for (const c of cells) assert.ok(overlap(c, inner) < 1e-9, 'paving under a carriageway');
  }
});

test('ground layers: a higher rank is drawn nearer, by depth-buffer steps', () => {
  const mats = [1, 2, 3, 4].map((rank) => groundLayer(new THREE.MeshStandardMaterial(), rank));
  for (let i = 0; i < mats.length; i++) {
    assert.equal(mats[i].polygonOffset, true);
    assert.ok(mats[i].polygonOffsetFactor < 0 && mats[i].polygonOffsetUnits < 0);
    if (i) { assert.ok(mats[i].polygonOffsetFactor < mats[i - 1].polygonOffsetFactor); assert.ok(mats[i].polygonOffsetUnits < mats[i - 1].polygonOffsetUnits); }
  }
  assert.equal(groundLayer(null, 2), null);
});

test('finite guard: added once, as the last statement before dithering; left alone without the anchor', () => {
  const fs = 'void main() {\n  gl_FragColor = vec4(1.);\n  #include <fog_fragment>\n  #include <dithering_fragment>\n}';
  const out = finiteGuard(fs);
  assert.ok(out.includes(FINITE_FS));
  assert.ok(out.indexOf(FINITE_FS) > out.indexOf('#include <fog_fragment>') && out.indexOf(FINITE_FS) < out.indexOf('#include <dithering_fragment>'));
  assert.equal(finiteGuard(out), out);
  assert.equal(finiteGuard('void main() {}'), 'void main() {}');
  assert.equal(FINITE_FS, 'gl_FragColor.rgb=min(max(gl_FragColor.rgb,0.),60000.0);');
  assert.ok(!/isnan|isinf/.test(FINITE_FS), 'isnan() in every world material cost three quarters of a frame');
});

test('finite guard: every stock lit material has the anchor', () => {
  for (const id of ['meshphysical_frag', 'meshlambert_frag', 'meshbasic_frag']) assert.ok(THREE.ShaderChunk[id].includes('#include <dithering_fragment>'), id);
});
