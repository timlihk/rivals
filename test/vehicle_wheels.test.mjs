// Road wheels (src/props_wheels.js, src/vehicle_wheel_geo.js, src/vehicle_wheel_styles.js): every style
// keeps its triangle budget per lod (flat and missing included), uses the vehicle vertex layout, faces
// outward, has a rim of the right size, holes you can see through, and flat / missing variants that
// sit where they should.
import './helpers/map_harness.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
// loaded after the harness so the embedded models resolve to stubs
const { wheelParts, BUDGET, rimRadius } = await import('../src/props_wheels.js');
const { STYLES, faceSpec, alloyDish, knots } = await import('../src/vehicle_wheel_styles.js');
const { revolve, holedFace, windToNormals } = await import('../src/vehicle_wheel_geo.js');

const SIZE = { car: { r: 0.32, w: 0.205 }, small: { r: 0.31, w: 0.195 }, big: { r: 0.34, w: 0.225 }, truck: { r: 0.46, w: 0.3 } };
const sizeFor = (style) => (style === 'truck' ? [SIZE.truck] : [SIZE.small, SIZE.car, SIZE.big, SIZE.truck]);
function build(o, at = [0, o.r, 0]) {
  const P = { paint: [], trim: [], glass: [], plate: [], tyre: [] };
  wheelParts(P, at[0], at[1], at[2], { side: 1, lod: 'near', ...o });
  return P;
}
const tris = (P) => P.trim.reduce((s, g) => s + g.index.count / 3, 0);
const box = (P) => { const b = new THREE.Box3(); for (const g of P.trim) { g.computeBoundingBox(); b.union(g.boundingBox); } return b; };

test('triangle budgets per style, lod and variant (near 960, mid 200, far 64)', () => {
  for (const style of [...STYLES, undefined, 'bogus']) for (const s of sizeFor(style)) for (const lod of ['near', 'mid', 'far'])
    for (const v of [{}, { flat: true }, { missing: true }]) for (const side of [1, -1]) {
      const n = tris(build({ ...s, style, lod, side, ...v }));
      assert.ok(n > 0 && n <= BUDGET[lod], `${style} ${lod} ${JSON.stringify(v)}: ${n} > ${BUDGET[lod]}`);
    }
});

test('unknown or absent style falls back to alloy5', () => {
  const ref = tris(build({ ...SIZE.car, style: 'alloy5' }));
  assert.equal(tris(build({ ...SIZE.car })), ref);
  assert.equal(tris(build({ ...SIZE.car, style: 'wire' })), ref);
});

test('every part is indexed and in the vehicle layout (position, normal, color, aux)', () => {
  for (const style of STYLES) for (const lod of ['near', 'mid', 'far']) {
    const P = build({ ...SIZE.car, style, lod });
    assert.equal(P.tyre.length, 0); assert.equal(P.tyreSrc, undefined);
    for (const g of P.trim) {
      assert.ok(g.index, 'indexed');
      assert.deepEqual(Object.keys(g.attributes).sort(), ['aux', 'color', 'normal', 'position']);
      for (const v of g.attributes.position.array) assert.ok(Number.isFinite(v));
    }
  }
});

test('triangles are wound to agree with their normals', () => {
  for (const style of STYLES) for (const v of [{}, { flat: true }, { missing: true }]) for (const side of [1, -1]) {
    for (const g of build({ ...SIZE.car, style, side, ...v }).trim) {
      const p = g.attributes.position, n = g.attributes.normal, ix = g.index.array;
      const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), m = new THREE.Vector3(), t = new THREE.Vector3();
      let bad = 0;
      for (let k = 0; k < ix.length; k += 3) {
        a.fromBufferAttribute(p, ix[k]); b.fromBufferAttribute(p, ix[k + 1]); c.fromBufferAttribute(p, ix[k + 2]);
        const f = b.sub(a).cross(c.sub(a));
        m.set(0, 0, 0); for (let j = 0; j < 3; j++) m.add(t.fromBufferAttribute(n, ix[k + j]));
        if (f.dot(m) < 0) bad++;
      }
      assert.equal(bad, 0, `${style} side ${side}: ${bad} triangles against their normals`);
    }
  }
});

test('the tyre faces out of its own tube and the outer face points to the outer side', () => {
  for (const style of STYLES) for (const side of [1, -1]) {
    const s = style === 'truck' ? SIZE.truck : SIZE.car, P = build({ ...s, style, side }, [0, 0, 0]), tyre = P.trim[0];
    const R = rimRadius(s.r, style), mid = (R + s.r) / 2, p = tyre.attributes.position, n = tyre.attributes.normal;
    let out = 0;
    for (let i = 0; i < p.count; i++) {
      const rho = Math.hypot(p.getX(i), p.getY(i)), ux = p.getX(i) / rho, uy = p.getY(i) / rho;
      const d = [(rho - mid) * ux, (rho - mid) * uy, p.getZ(i)];
      out += Math.sign(d[0] * n.getX(i) + d[1] * n.getY(i) + d[2] * n.getZ(i));
    }
    assert.ok(out > p.count * 0.9, `${style}: tyre normals point into the tube`);
    const face = P.trim[2], fn = face.attributes.normal; // tyre, rim, face
    let zs = 0; for (let i = 0; i < fn.count; i++) zs += fn.getZ(i);
    assert.ok(zs * side > 0, `${style}: wheel face must point to side ${side}`);
  }
});

test('rim diameter suits a modern tyre and the wheel fits its tyre size', () => {
  for (const s of [SIZE.small, SIZE.car, SIZE.big]) for (const style of ['alloy5', 'alloy10', 'steel', 'cap']) {
    const k = rimRadius(s.r, style) / s.r;
    assert.ok(k >= 0.62 && k <= 0.68, `${style} rim ratio ${k}`);
  }
  assert.ok(Math.abs(rimRadius(0.46, 'truck') / 0.46 - 0.6) < 0.01);
  for (const style of STYLES) {
    const s = style === 'truck' ? SIZE.truck : SIZE.car, b = box(build({ ...s, style }, [0, 0, 0]));
    assert.ok(Math.abs(b.max.y - s.r) < 0.004 && Math.abs(b.min.y + s.r) < 0.004, `${style}: height ${b.min.y}..${b.max.y}`);
    assert.ok(b.max.z <= s.w * 0.52 && b.min.z >= -s.w * 0.52, `${style}: width ${b.min.z}..${b.max.z}`);
  }
});

test('side -1 mirrors the wheel across the axle mid-plane', () => {
  for (const style of STYLES) {
    const a = box(build({ ...SIZE.car, style, side: 1 }, [0, 0, 0])), b = box(build({ ...SIZE.car, style, side: -1 }, [0, 0, 0]));
    assert.ok(Math.abs(a.max.z + b.min.z) < 1e-6 && Math.abs(a.min.z + b.max.z) < 1e-6);
  }
});

test('face holes are open: no face triangle covers a hole centre', () => {
  for (const style of STYLES) {
    const R = 0.21, f = faceSpec(style, R, 0.2), { face } = holedFace(f.outer, f.holes, f.zf, f.depth);
    const p = face.attributes.position, ix = face.index.array;
    const inside = (q, a, b, c) => {
      const s = (u, v, w) => (v[0] - u[0]) * (w[1] - u[1]) - (v[1] - u[1]) * (w[0] - u[0]);
      const d1 = s(q, a, b), d2 = s(q, b, c), d3 = s(q, c, a);
      return (d1 > 0 && d2 > 0 && d3 > 0) || (d1 < 0 && d2 < 0 && d3 < 0);
    };
    const xy = (i) => [p.getX(i), p.getY(i)];
    for (const h of f.holes) {
      const c = [h.reduce((s, q) => s + q[0], 0) / h.length, h.reduce((s, q) => s + q[1], 0) / h.length];
      for (let k = 0; k < ix.length; k += 3) assert.ok(!inside(c, xy(ix[k]), xy(ix[k + 1]), xy(ix[k + 2])), `${style}: hole covered`);
    }
    assert.ok(f.holes.length >= 4);
  }
});

test('alloy spoke dish is concave: flat hub, rising to the lip', () => {
  const zf = alloyDish(0.2, 0.08, 0.026, 0.42);
  assert.equal(zf(0, 0), zf(0.08, 0)); // hub flat out to u = 0.42
  assert.ok(Math.abs(zf(0.2, 0) - 0.08) < 1e-12 && Math.abs(zf(0, 0) - (0.08 - 0.026)) < 1e-12);
  let prev = -Infinity, slope = 0;
  for (let u = 0.42; u <= 1.0001; u += 0.05) {
    const z = zf(u * 0.2, 0), s = z - prev;
    assert.ok(z > prev); if (u > 0.5) assert.ok(s >= slope - 1e-12, 'slope grows towards the lip'); slope = s; prev = z;
  }
  const k = knots([[0, 1], [0.5, 3], [1, 2]]);
  assert.equal(k(-1), 1); assert.equal(k(0.5), 3); assert.equal(k(2), 2); assert.ok(k(0.25) > 1 && k(0.25) < 3);
});

test('revolve: a closed crease profile keeps flat faces facing out', () => {
  const g = revolve([[0.1, 0], [0.1, 0.05, true], [0.2, 0.05, true], [0.2, 0]], 12, 1);
  const p = g.attributes.position, n = g.attributes.normal;
  for (let i = 0; i < p.count; i++) {
    const rho = Math.hypot(p.getX(i), p.getY(i)), nr = (n.getX(i) * p.getX(i) + n.getY(i) * p.getY(i)) / rho;
    if (Math.abs(n.getZ(i)) > 0.9) assert.ok(n.getZ(i) > 0 && Math.abs(p.getZ(i) - 0.05) < 1e-6, 'front faces +z');
    else assert.ok(rho < 0.15 ? nr < 0 : nr > 0, 'inner wall faces the axle, outer wall faces away');
  }
  assert.deepEqual(windToNormals([0, 0, 0, 1, 0, 0, 0, 1, 0], [0, 0, -1, 0, 0, -1, 0, 0, -1], [0, 1, 2]), [0, 2, 1]);
});

test('flat tyre: rests on the ground, bulges, rim rides lower; missing wheel keeps hub and brakes', () => {
  for (const style of STYLES) {
    const s = style === 'truck' ? SIZE.truck : SIZE.car, ok = build({ ...s, style }), flat = build({ ...s, style, flat: true });
    const bo = box(ok), bf = box(flat);
    assert.ok(Math.abs(bf.min.y) < 0.003, `${style}: flat tyre must stay on the ground (${bf.min.y})`);
    assert.ok(bf.max.y < bo.max.y - s.r * 0.12, `${style}: flat tyre sags`);
    assert.ok(bf.max.z > bo.max.z, `${style}: flat tyre bulges`);
    const rimTop = (P) => { P.trim[1].computeBoundingBox(); return P.trim[1].boundingBox.max.y; };
    assert.ok(rimTop(flat) < rimTop(ok) - s.r * 0.15, `${style}: rim lower on a flat`);
    const miss = build({ ...s, style, missing: true }), bm = box(miss);
    assert.ok(bm.max.y - s.r < rimRadius(s.r, style) * 0.95, `${style}: missing wheel leaves only the hub and brakes`);
    assert.ok(miss.trim.length >= 6, `${style}: hub, studs and brakes`);
    const hub = miss.trim[0].attributes.normal; let hz = 0; for (let i = 0; i < hub.count; i++) hz += hub.getZ(i);
    assert.ok(hz > 0, `${style}: the bare hub face points out`);
    for (const lod of ['mid', 'far']) assert.ok(tris(build({ ...s, style, lod, flat: true })) === tris(build({ ...s, style, lod })));
  }
});

test('the tyre touches the ground at every lod (lowest vertex within 5 mm of y = 0)', () => {
  for (const style of [...STYLES, undefined]) for (const s of sizeFor(style)) for (const lod of ['near', 'mid', 'far']) for (const side of [1, -1]) {
    const b = box(build({ ...s, style, lod, side }));
    assert.ok(Math.abs(b.min.y) < 0.005, `${style} ${lod} r ${s.r}: lowest point ${b.min.y}`);
  }
});

test('near tyre is a smooth round section with crown shading only', () => {
  const s = SIZE.car, tyre = build({ ...s, style: 'alloy5' }, [0, 0, 0]).trim[0];
  const p = tyre.attributes.position, c = tyre.attributes.color;
  const shades = new Set(), radii = new Set();
  for (let i = 0; i < p.count; i++) {
    shades.add(c.getX(i).toFixed(4));
    if (Math.abs(p.getZ(i)) <= s.w * 0.28) radii.add(Math.hypot(p.getX(i), p.getY(i)).toFixed(4));
  }
  assert.ok(shades.size >= 2, 'groove colour differs from the crown rubber');
  assert.deepEqual([...radii], [s.r.toFixed(4)], 'the crown lies at exactly radius r, with no recessed tread');
});

test('the outermost point of every wheel (centre cap, hub nose) faces out', () => {
  for (const style of STYLES) for (const v of [{}, { missing: true }]) {
    let best = -Infinity, nz = 0;
    for (const g of build({ ...SIZE.car, style, ...v }, [0, 0, 0]).trim) {
      const p = g.attributes.position, n = g.attributes.normal;
      for (let i = 0; i < p.count; i++) if (p.getZ(i) > best + 1e-9 && Math.hypot(p.getX(i), p.getY(i)) < 0.025) { best = p.getZ(i); nz = n.getZ(i); }
    }
    assert.ok(nz > 0.5, `${style} ${JSON.stringify(v)}: outermost centre normal z ${nz}`);
  }
});
