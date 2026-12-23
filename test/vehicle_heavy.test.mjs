// Heavy vehicles from the kit (src/vehicle_heavy*.js, src/vehicle_truck*.js):
// the sweeps, boxes, tubes and lofts are closed and face outward, mudguards have two skins,
// distance shells carry no chipped paint, and the box truck stays inside the collider it is drawn
// for (a 20 ft container) within budget. The haul truck left with Quarry Outpost.
import './helpers/map_harness.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
// loaded after the harness so the embedded models resolve to stubs
const { rbox, plateSweep, ringLoft, tube, bend, archGuard } = await import('../src/vehicle_heavy_geo.js');
const { painter } = await import('../src/vehicle_heavy_wear.js');
const { truckParts } = await import('../src/vehicle_truck.js');

const volume = (geos) => {
  let v = 0;
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (const g of geos) {
    const p = g.attributes.position, ix = g.index.array;
    for (let t = 0; t < ix.length; t += 3) {
      a.fromBufferAttribute(p, ix[t]); b.fromBufferAttribute(p, ix[t + 1]); c.fromBufferAttribute(p, ix[t + 2]);
      v += a.dot(b.clone().cross(c)) / 6;
    }
  }
  return v;
};
const stats = (P) => {
  const bb = new THREE.Box3();
  let tris = 0;
  for (const list of Object.values(P)) if (Array.isArray(list)) for (const g of list) {
    tris += g.index.count / 3; g.computeBoundingBox(); bb.union(g.boundingBox);
  }
  return { tris, bb };
};

test('box truck: inside the 20 ft container collider, on the ground, within budget', () => {
  for (const near of [true, false]) {
    const { tris, bb } = stats(truckParts(near, 3)), tol = 0.03;
    assert.ok(bb.min.x >= -3.03 - tol && bb.max.x <= 3.03 + tol, `x ${bb.min.x}..${bb.max.x}`);
    assert.ok(bb.max.y <= 2.59 + tol && Math.abs(bb.min.y) < 0.02, `y ${bb.min.y}..${bb.max.y}`);
    assert.ok(bb.min.z >= -1.22 - tol && bb.max.z <= 1.22 + tol, `z ${bb.min.z}..${bb.max.z}`);
    assert.ok(tris <= (near ? 20000 : 3000), `${near ? 'near' : 'far'} ${tris} triangles`);
  }
});

const near = (a, b, tol = 1e-4) => Math.abs(a - b) < tol * Math.max(1, Math.abs(b));

test('rbox: closed and outward, rounded or plain, with an edge attribute', () => {
  for (const [r, den] of [[0.05, 3], [0, 2], [0.02, 0], [0, 0]]) {
    const g = rbox(1, 2, 3, 0.5, 0, 0, r, den), v = volume([g]);
    assert.ok(v > 5.9 && v <= 6 + 1e-6, `r ${r} den ${den}: volume ${v}`);
    assert.equal(g.attributes.edge.count, g.attributes.position.count);
  }
});

test('plateSweep: concave section closed and outward whichever way it is wound', () => {
  const sec = [[1, 0], [1, 1], [0.8, 1], [0.8, 0.2], [-0.8, 0.2], [-0.8, 1], [-1, 1], [-1, 0]];
  for (const s of [sec, [...sec].reverse()]) for (const den of [2.5, 0.01]) assert.ok(near(volume(plateSweep([0, 1, 2], () => s, den)), 1.44));
});

test('ringLoft: outward walls, glass cells inset with seals, capped roof', () => {
  const rings = [0, 1, 2].map((y) => [[1, y, 1], [-1, y, 1], [-1, y, -1], [1, y, -1]]);
  for (const r of [rings, rings.map((q) => [...q].reverse())]) {
    const L = ringLoft(r, (i, j) => (i === 1 && j === 0 ? 'glass' : 'paint'), 0.02);
    assert.ok(L.glass && L.seal, 'glass and seal pieces');
    const n = L.paint.attributes.normal, p = L.paint.attributes.position;
    let out = 0;
    for (let i = 0; i < n.count; i++) out += n.getX(i) * p.getX(i) + n.getZ(i) * p.getZ(i) + (p.getY(i) > 1.99 ? n.getY(i) : 0);
    assert.ok(out > 0);
    const gp = L.glass.attributes.position; // inset towards the axis
    for (let i = 0; i < gp.count; i++) assert.ok(Math.max(Math.abs(gp.getX(i)), Math.abs(gp.getZ(i))) < 1 - 0.005);
  }
});

test('tube and archGuard: closed with outward winding (mudguards show from both sides)', () => {
  assert.ok(volume([tube(bend([[0, 0, 0], [1, 0, 0], [1, 1, 0]], 0.3), 0.1, 12)]) > 0.05);
  const g = archGuard(0.5, 0.3, 0.2, 2.9, 0.012, 10), want = 0.506 * 0.012 * 0.3 * 2.7;
  assert.ok(near(volume([g]), want, 0.02), `${volume([g])} vs ${want}`);
});

test('painter: the wear cap keeps chips off the distance shells', () => {
  const P = { paint: [] };
  painter(P, [0.8, 0.6, 0.1], () => [0.4, 0, 0.9], 0.26)(rbox(1, 1, 1, 0, 0, 0, 0, 0));
  const a = P.paint[0].attributes.aux;
  for (let i = 0; i < a.count; i++) assert.ok(a.getZ(i) <= 0.26 + 1e-6 && near(a.getX(i), 0.4));
});

test('box truck: far shells hold no wear above the chipping threshold', () => {
  const P = truckParts(false, 3);
  let hi = 0;
  for (const g of P.paint) { const a = g.attributes.aux; for (let i = 0; i < a.count; i++) hi = Math.max(hi, a.getZ(i)); }
  assert.ok(hi <= 0.48 + 1e-6, `max wear ${hi}`);
});

test('box truck: two-skinned rear mudguards over the duals on both sides', () => {
  const P = truckParts(true, 3);
  const guards = P.trim.filter((g) => { g.computeBoundingBox(); const b = g.boundingBox; return b.max.y > 0.95 && b.max.y < 1.05 && b.min.x < -1.7 && b.max.x > -1.1 && b.max.z - b.min.z > 0.6; });
  assert.equal(guards.length, 2);
  for (const g of guards) assert.ok(volume([g]) > 0, 'closed, outward');
});
