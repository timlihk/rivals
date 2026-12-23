// GEO-port: container variety, dents and reefer faces stay inside each box's collider; the variety is
// deterministic and modest; the dented panel stays a closed strip.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { varietyOf, tintColour, rustShare, dentAt, seeded } from '../src/port_containers.js';
import { dentPanel } from '../src/port_dent.js';
import { reeferParts } from '../src/port_reefer.js';
import { corrPanel, CONT } from '../src/props_container.js';
import { BOX_VARIETY } from '../src/config_port_geo.js';

test('seeded values are deterministic and in 0..1', () => {
  const a = seeded(42), b = seeded(42), xs = Array.from({ length: 50 }, () => a());
  assert.deepEqual(xs, Array.from({ length: 50 }, () => b()));
  assert.ok(xs.every((x) => x >= 0 && x < 1));
});

test('variety: modest colour drift, rust inside its range, dents only where allowed', () => {
  let dents = 0;
  for (let s = 1; s <= 400; s++) {
    const v = varietyOf(s, true), w = varietyOf(s, false);
    assert.equal(w.dent, null);
    for (const g of v.gains) assert.ok(Math.abs(g - 1) <= BOX_VARIETY.tint + 0.03);
    assert.ok(v.fade >= 0 && v.fade <= BOX_VARIETY.fade);
    assert.ok(v.rust >= BOX_VARIETY.rust[0] && v.rust <= BOX_VARIETY.rust[1]);
    if (v.dent) { dents++; assert.ok(v.dent.depth <= BOX_VARIETY.dentDepth[1]); }
  }
  assert.ok(dents > 400 * BOX_VARIETY.dentShare * 0.6 && dents < 400 * BOX_VARIETY.dentShare * 1.4);
});

test('tint keeps colours in 0..1 and leaves them alone without a variety', () => {
  const red = [0.56, 0.17, 0.11];
  assert.deepEqual(tintColour(red, null), red);
  for (let s = 1; s < 100; s++) for (const c of tintColour(red, varietyOf(s))) assert.ok(c >= 0 && c <= 1);
  assert.equal(rustShare(0.8, null), 0.8);
  assert.ok(rustShare(0.9, { rust: 2 }) <= 1);
});

test('dent profile: deepest at the centre, zero at the rim', () => {
  const d = { depth: 0.06, radius: 0.5 };
  assert.equal(dentAt(0, 0, d), 0.06);
  assert.equal(dentAt(0.5, 0, d), 0);
  assert.ok(dentAt(0.2, 0.1, d) > 0 && dentAt(0.2, 0.1, d) < 0.06);
});

function placedSide(len) {
  const g = corrPanel(len - 0.22, 0.15, CONT.H - 0.1);
  g.translate(0, 0, CONT.W / 2 - 0.06);
  return g;
}

test('dented side: only pushed inward, never past the outer face, and closed', () => {
  const len = CONT.L40, plain = placedSide(len), outer = CONT.W / 2;
  const g = dentPanel(placedSide(len), { u: 0.4, y: 1.2, depth: 0.08, radius: 0.7 });
  const p = g.attributes.position.array;
  let minZ = Infinity, maxZ = -Infinity;
  for (let i = 2; i < p.length; i += 3) { minZ = Math.min(minZ, p[i]); maxZ = Math.max(maxZ, p[i]); }
  plain.computeBoundingBox();
  assert.ok(maxZ <= plain.boundingBox.max.z + 1e-6 && maxZ < outer);
  assert.ok(minZ < plain.boundingBox.min.z - 0.05, 'the dent goes in');
  // every edge used by exactly one or two triangles: a strip with no holes inside it
  const edges = new Map(), idx = g.index.array;
  for (let t = 0; t < idx.length; t += 3) for (let k = 0; k < 3; k++) {
    const a = idx[t + k], b = idx[t + (k + 1) % 3], key = a < b ? a + ',' + b : b + ',' + a;
    edges.set(key, (edges.get(key) || 0) + 1);
  }
  assert.ok([...edges.values()].every((n) => n <= 2));
  const area = (geo) => {
    const q = geo.attributes.position, ix = geo.index.array, A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3();
    let s = 0;
    for (let t = 0; t < ix.length; t += 3) {
      A.fromBufferAttribute(q, ix[t]); B.fromBufferAttribute(q, ix[t + 1]); C.fromBufferAttribute(q, ix[t + 2]);
      s += B.sub(A).cross(C.sub(A)).length() / 2;
    }
    return s;
  };
  const a0 = area(plain), a1 = area(g);
  assert.ok(a1 >= a0 - 1e-3 && a1 < a0 * 1.02, `area ${a0} -> ${a1}`);
  for (let i = 0; i < g.attributes.normal.count; i++) assert.ok(g.attributes.normal.getZ(i) > 0.5, 'normals still face out');
});

test('reefer face stays inside the box', () => {
  for (const len of [CONT.L20, CONT.L40]) {
    for (const [g] of reeferParts(len)) {
      g.computeBoundingBox();
      const { min, max } = g.boundingBox;
      assert.ok(min.x >= -len / 2 && max.x <= -len / 2 + 0.036, `x ${min.x} ${max.x}`);
      assert.ok(min.y >= 0 && max.y <= CONT.H && Math.abs(min.z) <= CONT.W / 2 && Math.abs(max.z) <= CONT.W / 2);
    }
  }
});
