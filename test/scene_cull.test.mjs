// The scene pass's clutter (src/scene_props.js) is merged by square of the map and culled by distance
// (src/geo.js WorldBuilder._groups, src/render_propcull.js): a pile out of reach costs no pass anything.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { WorldBuilder } from '../src/geo.js';
import { createPropCull } from '../src/render_propcull.js';
import { RENDER } from '../src/config_render.js';

const SC = RENDER.scene;
const piece = (x, z) => new THREE.BoxGeometry(0.5, 0.5, 0.5).translate(x, 0.25, z);
const sceneMat = (cell = SC.cell) => { const m = new THREE.MeshStandardMaterial(); m.userData.sceneProp = true; if (cell) m.userData.cell = cell; return m; };

test('a material that asks for cells becomes one mesh a square, however few triangles it has', () => {
  const b = new WorldBuilder(), m = sceneMat(), plain = new THREE.MeshStandardMaterial();
  for (const [x, z] of [[-60, -10], [-59, -11], [60, 10], [59.5, 9], [0, 40]]) { b.add(m, piece(x, z)); b.add(plain, piece(x, z)); }
  const group = b.build();
  const cells = group.children.filter((o) => o.material === m), whole = group.children.filter((o) => o.material === plain);
  assert.equal(whole.length, 1, 'an ordinary material still merges over the whole map');
  assert.equal(cells.length, 3, 'two piles at the ends and one in the middle');
  for (const o of cells) { o.geometry.computeBoundingSphere(); assert.ok(o.geometry.boundingSphere.radius < SC.cell, 'a square is small: ' + o.geometry.boundingSphere.radius.toFixed(1)); }
  const tris = (list) => list.reduce((n, o) => n + o.geometry.index.count / 3, 0);
  assert.equal(tris(cells), tris(whole), 'every triangle is still there');
});

function world() {
  const b = new WorldBuilder(), m = sceneMat(), wide = sceneMat(0);
  b.add(m, piece(-60, 0)); b.add(m, piece(60, 0));
  b.add(wide, piece(-60, 5)); b.add(wide, piece(60, 5)); // not in cells: one mesh over the whole map
  const root = b.build();
  root.updateMatrixWorld(true);
  const cam = new THREE.PerspectiveCamera();
  for (const o of root.children) o.geometry.computeBoundingSphere();
  const cells = root.children.filter((o) => o.material === m);
  const near = cells.find((o) => o.geometry.boundingSphere.center.x < 0), far = cells.find((o) => o !== near);
  const span = root.children.find((o) => o.material === wide);
  return { root, cam, near, far, span };
}
const shown = (o) => o.layers.mask === 1;

test('a square past the preset\'s distance is not drawn, comes back inside it, and never flickers at the line', () => {
  const { root, cam, near, far, span } = world(), cull = createPropCull(), D = 90;
  cam.position.set(-60, 1.6, 0);
  cull.update(cam, 0, root, D);
  assert.ok(shown(near) && !shown(far), 'the far pile (120 m) is off, the near one on');
  assert.ok(shown(span), 'a mesh that spans the map is never culled by one distance');
  cam.position.set(60 - D + 1, 1.6, 0);          // 89 m from the far pile: inside, but within the band
  cull.update(cam, 0, root, D);
  assert.ok(!shown(far), 'hidden stays hidden inside the band');
  cam.position.set(60 - D * SC.back + 1, 1.6, 0); // past the band
  cull.update(cam, 0, root, D);
  assert.ok(shown(far), 'shown again');
  cam.position.set(60 - D + 1, 1.6, 0);
  cull.update(cam, 0, root, D);
  assert.ok(shown(far), 'and it stays on back at 89 m');
  cull.update(cam, 0, root, 0);
  cam.position.set(-500, 0, 0);
  cull.update(cam, 0, root, 0);
  assert.ok(shown(near) && shown(far), 'distance 0 (Ultra): always drawn');
});

test('presets: the tablet culls nearer than High, Ultra does not cull, and the small-prop cull is untouched', () => {
  assert.ok(SC.cull.tablet > 20 && SC.cull.tablet < SC.cull.high);
  assert.equal(SC.cull.ultra || 0, 0);
  assert.equal(SC.cull.low, undefined); assert.equal(SC.cull.medium, undefined); // nothing is placed there
  assert.ok(SC.back > 0.8 && SC.back < 1 && SC.maxRadius > SC.cell);
  const { root, cam, near, far } = world(), cull = createPropCull();
  cam.position.set(-60, 1.6, 0);
  cull.update(cam, 42, root, 0); // the touch presets' small-prop distance alone: scene squares are not its business
  assert.ok(shown(near) && shown(far));
});

test('a prop\'s transmissive glass becomes a plain blended pane (no second draw of the whole scene for it)', async () => {
  await import('./helpers/map_harness.mjs');
  const { plainGlass, PROP_GLASS } = await import('../src/assets_props.js');
  const glass = new THREE.MeshPhysicalMaterial({ transmission: 1, thickness: 0.2 }), steel = new THREE.MeshPhysicalMaterial({ roughness: 0.4 });
  plainGlass(glass); plainGlass(steel);
  assert.equal(glass.transmission, 0);
  assert.ok(glass.transparent && glass.opacity === PROP_GLASS.opacity && !glass.depthWrite);
  assert.ok(!steel.transparent && steel.opacity === 1 && steel.depthWrite, 'other materials are left alone');
});
