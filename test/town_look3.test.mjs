// Old Town's third look pass: colour families, the stone-by-stone paving layout, the wall-run helper used to
// place furniture, the house table shared by the map and the indoor light, and the vehicle templates.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import './helpers/map_harness.mjs';
import { tintOf, tintBase, paintGeometry, tintFamilies } from '../src/town_tint.js';
import { PAVING, layout } from '../src/town_paving.js';
import { HOUSES, lampDecl, pavingHistory } from '../src/town_history.js';

test('a colour variant is drawn in its family base and carries its colour per vertex', () => {
  const base = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true });
  const red = tintOf(base, new THREE.MeshStandardMaterial({ color: new THREE.Color(0.5, 0.25, 0) }));
  const plain = new THREE.MeshStandardMaterial();
  assert.equal(tintBase(red), base);
  assert.equal(tintBase(plain), null);
  const added = [], b = tintFamilies({ add(mat, geo) { added.push([mat, geo]); } });
  b.add(red, new THREE.BoxGeometry(1, 1, 1));
  b.add(base, new THREE.BoxGeometry(1, 1, 1));
  b.add(plain, new THREE.BoxGeometry(1, 1, 1));
  assert.equal(added[0][0], base);
  const c = added[0][1].attributes.color;
  assert.equal(c.itemSize, 4); assert.ok(c.normalized);
  assert.deepEqual([c.array[0], c.array[1], c.array[2], c.array[3]], [32768, 16384, 0, 65535]);
  assert.equal(added[1][1].attributes.color.array[0], 65535, 'geometry added straight to a base is white');
  assert.equal(added[2][1].attributes.color, undefined, 'other materials are left alone');
  assert.equal(tintFamilies(b), b, 'wrapping twice is harmless');
});

test('painting multiplies colours a geometry already carries and clamps them', () => {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0], 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute([1, 0.5, 0, 2, 1, 1, 0, 0, 0], 3));
  const a = paintGeometry(g, [0.5, 1, 1]).attributes.color.array;
  assert.deepEqual([a[0], a[1], a[2]], [32768, 32768, 0]);
  assert.equal(a[4], 65535);
});

test('paving courses and stones tile the plate exactly, with uneven sizes', () => {
  for (const key of ['setts', 'flags']) {
    const L = layout(key), o = PAVING[key];
    assert.equal(L.rows.length, o.rows);
    assert.ok(Math.abs(L.rowE[L.rowE.length - 1] - L.rowE[0] - 1) < 1e-9, key + ': courses span one period');
    const heights = L.rows.map((r) => r.v1 - r.v0);
    assert.ok(Math.max(...heights) > Math.min(...heights) * 1.1, key + ': course heights vary');
    for (const r of L.rows) {
      assert.ok(r.cols.length - 1 >= 3);
      assert.ok(Math.abs(r.cols[r.cols.length - 1] - r.cols[0] - 1) < 1e-9, key + ': a course spans one period');
      for (let i = 1; i < r.cols.length; i++) assert.ok(r.cols[i] > r.cols[i - 1]);
    }
    assert.ok(new Set(L.rows.map((r) => r.cols.length)).size > 1, key + ': courses differ in stone count');
  }
});

test('the longest clear stretch of a wall run avoids every opening', async () => {
  const { clearSpan } = await import('../src/town_rooms.js');
  assert.deepEqual(clearSpan(0, 10, []), { span: 10, centre: 5 });
  const s = clearSpan(0, 10, [{ c: 8, w: 2 }, { c: 2, w: 1 }]);
  assert.ok(Math.abs(s.span - 4.5) < 1e-9 && Math.abs(s.centre - 4.75) < 1e-9);
  assert.equal(clearSpan(0, 2, [{ c: 1, w: 2 }]).span, 0);
});

test('the house table drives the indoor light and the lantern shadows are bound to the paving', () => {
  assert.equal(HOUSES.length, 4);
  for (const [x, z, w, d] of HOUSES) assert.ok(lampDecl.includes(`abs(q.x-(${x.toFixed(2)}))-${(w / 2).toFixed(2)}`) && lampDecl.includes(`abs(q.y-(${z.toFixed(2)}))-${(d / 2).toFixed(2)}`));
  assert.match(lampDecl, /townShade0/); assert.match(lampDecl, /townShade1/);
  assert.match(pavingHistory, /townLantern\(vWPosAO,tk\)/);
});

test('vehicle templates are finite, closed in their collider box and carry both meshes', async () => {
  const { townCarTemplate } = await import('../src/town_car_shapes.js');
  for (const kind of ['hatch', 'truck']) {
    const [body, glass] = townCarTemplate(kind);
    assert.ok(body.i.length / 3 > 3000 && body.i.length / 3 < 9000, `${kind}: ${body.i.length / 3} body triangles`);
    assert.ok(glass.i.length > 0);
    assert.equal(townCarTemplate(kind)[0], body, 'templates are built once');
    for (const m of [body, glass]) {
      assert.equal(m.p.length, m.z.length * 3); assert.equal(m.u.length, m.z.length * 2);
      let maxI = 0; for (const i of m.i) maxI = Math.max(maxI, i);
      assert.ok(maxI < m.z.length);
      for (let i = 0; i < m.p.length; i += 3) {
        assert.ok(Number.isFinite(m.p[i] + m.p[i + 1] + m.p[i + 2]) && Number.isFinite(m.n[i] + m.n[i + 1] + m.n[i + 2]));
        assert.ok(Math.abs(m.p[i]) <= 2.2 && m.p[i + 1] >= -0.001 && m.p[i + 1] <= 1.5 && Math.abs(m.p[i + 2]) <= 0.96, `${kind}: vertex ${i / 3} inside the collider box (door mirrors may overhang its 0.92 m half width by 4 cm) (${m.p[i]}, ${m.p[i + 1]}, ${m.p[i + 2]})`);
      }
    }
    assert.ok(body.z.some((z) => z > 0), 'paint zones to fill');
  }
});

test('a round striking Town brick, plaster or limewash gets that impact finish although the colours share a batch', async () => {
  const { townMaterials } = await import('../src/town_surface.js');
  const { WorldBuilder } = await import('../src/geo.js');
  const { impactFinish } = await import('../src/impact_material.js');
  const M = townMaterials({});
  const b = tintFamilies(new WorldBuilder());
  const cases = [
    [M.brick, 'stone', 'brick'], [M.surface('brick', 0xc98f70), 'stone', 'brick'],
    [M.wall, 'concrete', 'plaster'], [M.plaster, 'concrete', 'plaster'], [M.surface('limewash', 0xe1aa80), 'concrete', 'plaster'], [M.dressed, 'stone', 'plaster'],
  ];
  for (const [mat, surface, want] of cases) {
    const before = b.colliders.length;
    b.box(mat, 0, 1, before * 3, 1, 2, 1, { surface });
    const solid = b.colliders[before];
    assert.equal(solid.impactFinish, want, mat.name);
    assert.equal(impactFinish(surface, solid, 0), want === 'brick' ? impactFinish('stone', { impactFinish: 'brick' }, 0) : impactFinish('concrete', { impactFinish: 'plaster' }, 0));
  }
  // stone, timber and setts carry no tag: their finish follows the collider's surface, as in the release
  for (const [mat, surface] of [[M.stone, 'stone'], [M.wood, 'wood'], [M.darkWood, 'wood'], [M.cobble, 'stone'], [M.floor, 'stone']]) {
    const before = b.colliders.length;
    b.box(mat, 9, 1, before * 3, 1, 2, 1, { surface });
    assert.equal(b.colliders[before].impactFinish, undefined, mat.name);
    assert.equal(impactFinish(surface, b.colliders[before], 0), impactFinish(surface, { surface }, 0));
  }
});
