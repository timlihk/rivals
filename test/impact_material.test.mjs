import test from 'node:test';
import assert from 'node:assert/strict';
import { materialOf, decalAllowed, solidUnder, clampToFace } from '../src/impact_material.js';
import { IMPACT } from '../src/config_gunfeel.js';

test('every collider surface tag in the maps maps to an impact recipe', () => {
  for (const tag of ['concrete', 'stone', 'metal', 'wood', 'sand', 'rubber', undefined, 'unknown']) assert.ok(IMPACT[materialOf(tag)], String(tag));
  assert.equal(materialOf('stone'), 'concrete');
  assert.equal(materialOf('sand'), 'dirt');
  assert.equal(materialOf('metal'), 'metal');
  assert.equal(materialOf('flesh'), 'flesh');
  assert.equal(materialOf('concrete', { material: 'glass' }), 'glass');
});

test('no bullet holes in water, flesh, or on moving / breakable things', () => {
  assert.equal(decalAllowed('water', null), false);
  assert.equal(decalAllowed('flesh', null), false);
  assert.equal(decalAllowed('concrete', null), true);
  assert.equal(decalAllowed('wood', { dynamic: true }), false);
  assert.equal(decalAllowed('glass', { breakable: true }), false);
  assert.equal(decalAllowed('metal', { noDecal: true }), false);
});

test('the solid under a surface point is found from the hit normal', () => {
  const a = { minX: 0, minY: 0, minZ: 0, maxX: 1, maxY: 1, maxZ: 1 }, b = { minX: 1, minY: 0, minZ: 0, maxX: 2, maxY: 1, maxZ: 1 };
  assert.equal(solidUnder([a, b], 1, 0.5, 0.5, 1, 0, 0), a);   // on a's +x face
  assert.equal(solidUnder([a, b], 1, 0.5, 0.5, -1, 0, 0), b);  // on b's -x face
  assert.equal(solidUnder([a, b], 5, 5, 5, 0, 1, 0), null);
});

test('decals are pulled in from face edges', () => {
  assert.equal(clampToFace(0.99, 0.05, 0, 1), 0.95);
  assert.equal(clampToFace(0.5, 0.05, 0, 1), 0.5);
  assert.equal(clampToFace(0.01, 0.3, 0, 0.4), 0.2);
});

// Real-map collider surface check runs in test/maps.test.mjs (via test/helpers/map_suites/impact_material_maps.mjs).

test('decorative finishes leave the structural cover budget intact', async () => {
  const {impactFinish}=await import('../src/impact_material.js');
  const {coverTag}=await import('../src/ballistics_cover.js');
  const c={surface:'concrete', wallFinish:'brick'};
  assert.equal(impactFinish(c.surface,c,0),'brick');
  assert.equal(impactFinish(c.surface,c,1),'concrete');
  assert.equal(coverTag(c),'concrete');
  assert.equal(impactFinish('concrete',{cover:'plasterboard'}),'plaster');
  assert.equal(impactFinish('glass',c,0),'glass');
});

test('a slope mark rests on the rendered triangle across a quantized ground step', async () => {
  const {fitContact}=await import('../src/fx_contact.js');
  const {Vector3}=await import('three');
  const solid={impactField:{nx:1,nz:1,cxn:2,cell:1,x0:0,z0:0,corners:[0,1,1,1]}};
  for(const [x,z,y] of [[.25,.75,.75],[.75,.25,.75]]) {
    const p=new Vector3(x,0,z), n=new Vector3(0,1,0);
    assert.equal(fitContact(solid,p,n),true);
    assert.equal(p.y,y);
    assert.ok(n.y>0 && Math.abs(n.length()-1)<1e-9);
  }
});

test('the visual contact follows recessed container flutes on both container orientations', async () => {
  const { fitContact } = await import('../src/fx_contact.js');
  const { container, CONT } = await import('../src/props_container.js');
  const { WorldBuilder } = await import('../src/geo.js');
  const { MeshStandardMaterial, Vector3 } = await import('three');
  const material = new MeshStandardMaterial();
  const materials = { corr: () => material, paint: () => material };
  for (const axis of ['x', 'z']) {
    const world = new WorldBuilder();
    container(world, materials, 4, 8, { axis });
    const normal = axis === 'x' ? new Vector3(0, 0, 1) : new Vector3(1, 0, 0);
    const start = new Vector3(4, 1, 8).addScaledVector(normal, CONT.W / 2);
    const point = start.clone(), face = normal.clone();
    assert.ok(fitContact(world.colliders[0], point, face));
    const recess = start.sub(point).dot(normal);
    assert.ok(recess >= 0.025 && recess <= 0.061, `${axis} recess ${recess}`);
    assert.ok(face.dot(normal) > 0.85);
  }
});

test('a car-box contact selects the nearest rendered pane or the panel behind broken glass', async () => {
  const { vehicleContact } = await import('../src/fx_contact.js');
  const { PlaneGeometry, Matrix4, Vector3 } = await import('three');
  const paint = new PlaneGeometry(1, 1), glass = paint.clone().translate(0, 0, .15);
  const car = { base: new Matrix4().makeTranslation(3, 1, 2), v: { ids: [], sets: { near: { paint, glass } } } };
  for (const [broken, material, depth] of [[false, 'glass', 2.15], [true, 'metal', 2]]) {
    const p = new Vector3(3, 1, 2.4), n = new Vector3(0, 0, 1);
    assert.equal(vehicleContact(car, p, n, 'glass', broken), material);
    assert.ok(Math.abs(p.z - depth) < 1e-6);
  }
});
