// GEO-oceanpark: the desktop-only geometric detail of Headland Park. Pure geometry checks, no WebGL.
import test from 'node:test';
import './helpers/map_harness.mjs';
import assert from 'node:assert/strict';
import * as THREE from 'three';
const { WorldBuilder } = await import('../src/geo.js');
const { parkDetail, flushDetail, FACE } = await import('../src/oceanpark_detail.js');
const { insidePoly, edgeDistance, roofSpots } = await import('../src/oceanpark_roof_detail.js');
const { cabinDetailGeo } = await import('../src/oceanpark_cable_detail.js');
const { stairEdges } = await import('../src/oceanpark_ground_detail.js');
const { oceanparkGround, stairBoxes } = await import('../src/oceanpark_ground.js');
const { OP_RIDES } = await import('../src/oceanpark_config.js');
const { OP_ROOF_DETAIL, OP_GROUND_DETAIL } = await import('../src/oceanpark_geo_config.js');

const square = [[0, 0], [10, 0], [10, 8], [0, 8]];

const mat = (aoKey, color = 0x336699) => { const m = new THREE.MeshStandardMaterial({ color }); m.userData = { aoKey }; return m; };
const paintMat = mat('op-paint', 0xcc2222);

test('detail: all of it goes to one tinted desktop trim mesh, carrying each material colour, with no collider', () => {
  const b = new WorldBuilder(), D = parkDetail(b), galv = mat('galv', 0xa8adb0);
  D.box(galv, 1, 2, 3, 0.5, 0.5, 0.5, 0.3);
  D.box(paintMat, 0, 0, 0, 1, 1, 1);
  D.box(mat('op-paint', 0x22cc22), 4, 0, 0, 1, 1, 1);
  assert.equal(b.batches.size, 0, 'nothing reaches the builder before the flush');
  flushDetail(b);
  assert.equal(b.colliders.length, 0);
  const [[trim, [g]], ...rest] = [...b.batches];
  assert.equal(rest.length, 0, 'one trim material');
  assert.equal(trim.userData.parkTier, 'full');
  assert.equal(trim.userData.noShadow, true);
  assert.ok(trim.vertexColors, 'the trim is vertex-tinted');
  assert.equal(g.attributes.position.count, 72, 'all three boxes in one geometry');
  const col = g.attributes.color, p = g.attributes.position, n = g.attributes.normal;
  assert.ok(Math.abs(col.getX(0) - galv.color.r) < 1e-6 && Math.abs(col.getX(24) - paintMat.color.r) < 1e-6, 'each piece keeps its colour');
  const ext = 0.25 * (Math.abs(Math.cos(0.3)) + Math.abs(Math.sin(0.3)));
  let maxX = -Infinity;
  for (let i = 0; i < 24; i++) {
    maxX = Math.max(maxX, p.getX(i));
    const out = (p.getX(i) - 1) * n.getX(i) + (p.getY(i) - 2) * n.getY(i) + (p.getZ(i) - 3) * n.getZ(i);
    assert.ok(out > 0.2, 'normals face outward');
  }
  assert.ok(Math.abs(maxX - 1 - ext) < 1e-6, 'the box is turned about y, not scaled');
  assert.equal(parkDetail(b) !== D, true, 'a flushed writer is not reused');
  assert.equal(trim.userData.noMirror, true, 'the lagoon reflection skips the detail');
  assert.equal(trim.userData.noAOMesh, true, 'the AO normal pass skips the detail');
});

test('detail: a box writes only the faces asked for', () => {
  const b = new WorldBuilder(), D = parkDetail(b);
  D.box(paintMat, 0, 0, 0, 1, 1, 1, 0, FACE.py);
  D.box(paintMat, 0, 0, 0, 1, 1, 1, 0, FACE.nx | FACE.pz);
  flushDetail(b);
  const [[, [g]]] = [...b.batches], n = g.attributes.normal;
  assert.equal(g.index.count / 3, 6, 'one face of the first box, two of the second');
  assert.deepEqual([n.getX(0), n.getY(0), n.getZ(0)].map(Math.round), [0, 1, 0]);
  assert.deepEqual([n.getX(4), n.getY(4), n.getZ(4)].map(Math.round), [-1, 0, 0]);
  assert.deepEqual([n.getX(8), n.getY(8), n.getZ(8)].map(Math.round), [0, 0, 1]);
});

test('roof plant: spots stay inside the footprint, clear of the parapet and of each other', () => {
  assert.equal(insidePoly(square, 5, 4), true);
  assert.equal(insidePoly(square, 11, 4), false);
  assert.ok(Math.abs(edgeDistance(square, 5, 1) - 1) < 1e-9);
  for (const seed of [1, 7, 42, 311]) {
    const s = roofSpots(square, seed, OP_ROOF_DETAIL.keep, OP_ROOF_DETAIL.items);
    assert.ok(s.length <= OP_ROOF_DETAIL.items);
    for (const [x, z] of s) assert.ok(insidePoly(square, x, z) && edgeDistance(square, x, z) >= OP_ROOF_DETAIL.keep);
    for (let i = 0; i < s.length; i++) for (let j = i + 1; j < s.length; j++) {
      assert.ok(Math.hypot(s[i][0] - s[j][0], s[i][1] - s[j][1]) >= OP_ROOF_DETAIL.apart);
    }
  }
  assert.notDeepEqual(roofSpots(square, 1, 1.4, 4), roofSpots(square, 2, 1.4, 4), 'neighbours differ');
});

test('cabin detail: vertex-coloured, within a hand of the cabin body', () => {
  const g = cabinDetailGeo(), [w, h, d] = OP_RIDES.gondola.cabin, drop = OP_RIDES.gondola.drop;
  assert.ok(g.attributes.color && !g.attributes.uv);
  g.computeBoundingBox();
  const bb = g.boundingBox;
  assert.ok(bb.max.x <= w / 2 + 0.1 && bb.min.x >= -w / 2 - 0.1);
  assert.ok(bb.max.z <= d / 2 + 0.4 && bb.min.z >= -d / 2 - 0.4);
  assert.ok(bb.min.y >= -drop - h - 0.05 && bb.max.y <= 0.3);
});

test('stair nosings lie on the treads and the strips on the landings', () => {
  const g = oceanparkGround(), P = { dark: mat('dark', 0x111111), yellow: mat('yellow', 0xffcc00) };
  for (const s of g.stairs.slice(0, 6)) {
    const b = new WorldBuilder(), D = parkDetail(b);
    D.box(paintMat, 0, -50, 0, 0.1, 0.1, 0.1); // the op-paint template the trim is tinted from
    stairEdges(D, P, s);
    flushDetail(b);
    const tops = stairBoxes(s).map((r) => r.y1);
    const [[, [geo]]] = [...b.batches], ys = geo.attributes.position, col = geo.attributes.color;
    let nosing = 0;
    for (let i = 24; i < ys.count; i++) {
      const y = ys.getY(i);
      if (col.getX(i) < 0.5) {
        nosing++;
        assert.ok(tops.some((t) => y <= t + 0.0071 && y >= t - OP_GROUND_DETAIL.lip - 1e-6), 'nosing on a tread edge');
      } else assert.ok([s.yLo, s.yLo + 3.5].some((t) => Math.abs(y - t - 0.004) <= 0.0041), 'strip on a landing');
    }
    assert.equal(nosing, 8 * s.n, 'one L-section nosing per tread: the top of the strip and the front of the lip');
    assert.equal(b.colliders.length, 0);
  }
});
