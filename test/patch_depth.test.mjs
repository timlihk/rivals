// A cut's patch meshes throw their sun shadow through one depth material of their own (src/struct_cut.js
// patchDepth), which the structure view draws once in the warm frame: no program is left to link at the first hole.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { CutWorld, patchDepth, ownShadow } from '../src/struct_cut.js';

const wall = (material, extra = {}) => {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(4, 3, 0.2, 4, 4, 1).translate(0, 1.5, 0), material);
  Object.assign(mesh, extra);
  mesh.updateMatrixWorld(true);
  return mesh;
};
const hole = { minX: -0.5, maxX: 0.5, minY: 1, maxY: 2, minZ: -1, maxZ: 1 };
const prism = { box: hole, fresh: true, planes: [[1, 0, 0, 0.5], [-1, 0, 0, 0.5], [0, 1, 0, 2], [0, -1, 0, -1], [0, 0, 1, 1], [0, 0, -1, 1]] };
const cutOf = (mesh) => {
  const world = new THREE.Group(); world.add(mesh); world.updateMatrixWorld(true);
  const cut = new CutWorld({ world });
  cut.cutNow('w1', { minX: -3, maxX: 3, minY: -1, maxY: 4, minZ: -1, maxZ: 1 }, [prism]);
  return world.children.filter((o) => o.name === 'struct patch');
};

test('patchDepth is one RGBA-packed depth material, the same every time', () => {
  const d = patchDepth();
  assert.ok(d.isMeshDepthMaterial && d.depthPacking === THREE.RGBADepthPacking);
  assert.equal(patchDepth(), d);
});

test('the patch of a plain wall casts through the patches\' own depth material', () => {
  const patches = cutOf(wall(new THREE.MeshStandardMaterial({ map: new THREE.Texture() })));
  assert.ok(patches.length >= 1, 'the cut left a patch');
  for (const p of patches) { assert.equal(p.castShadow, true); assert.equal(p.customDepthMaterial, patchDepth()); }
});

test('a wall with a depth material of its own keeps it; a cut-out surface and a shadowless one are left to three', () => {
  const own = new THREE.MeshDepthMaterial();
  for (const p of cutOf(wall(new THREE.MeshStandardMaterial(), { customDepthMaterial: own }))) assert.equal(p.customDepthMaterial, own);
  const leaf = new THREE.MeshStandardMaterial({ map: new THREE.Texture(), alphaTest: 0.5 });
  const cutout = cutOf(wall(leaf));
  assert.ok(cutout.length >= 1);
  for (const p of cutout) assert.equal(p.customDepthMaterial, undefined);
  const flat = new THREE.MeshStandardMaterial(); flat.userData.noShadow = true;
  for (const p of cutOf(wall(flat))) { assert.equal(p.castShadow, false); assert.equal(p.customDepthMaterial, undefined); }
});

test('ownShadow names the materials whose shadow depends on the material', () => {
  assert.equal(ownShadow(new THREE.MeshStandardMaterial({ map: new THREE.Texture() })), false);
  assert.equal(ownShadow(new THREE.MeshStandardMaterial({ alphaTest: 0.5 })), false, 'an alpha test with nothing to test');
  assert.equal(ownShadow(new THREE.MeshStandardMaterial({ alphaMap: new THREE.Texture(), alphaTest: 0.5 })), true);
  assert.equal(ownShadow(new THREE.MeshStandardMaterial({ displacementMap: new THREE.Texture() })), true);
  assert.equal(ownShadow(null), false);
});

test('broken faces and the chunk pools have depth materials of their own, drawn in the warm frame', async () => {
  const fs = await import('node:fs'), read = (f) => fs.readFileSync(new URL('../src/' + f, import.meta.url), 'utf8');
  assert.match(read('struct_view.js'), /mesh\.castShadow = true; mesh\.receiveShadow = true;\n  mesh\.customDepthMaterial = patchDepth\(\);/);
  assert.match(read('struct_view.js'), /this\.warm\.visible = !!on; this\.warm\.castShadow = !!on; this\.chunks\.setWarmVisible\(!!on\)/);
  assert.match(read('fx.js'), /dx\.setWarmVisible\(false\)/, 'the warm frame is ended, not only reset');
  const { chunkDepth, StructChunks } = await import('../src/struct_chunks.js');
  assert.ok(chunkDepth().isMeshDepthMaterial && chunkDepth() !== patchDepth(), 'instanced and plain casters do not share a material');
  const chunks = new StructChunks({}, new THREE.Group(), (table) => table.high ?? Object.values(table)[0]);
  assert.ok(chunks.pools.length >= 1);
  for (const p of chunks.pools) assert.equal(p.mesh.customDepthMaterial, chunkDepth());
  chunks.setWarmVisible(true);
  for (const p of chunks.pools) assert.equal(p.mesh.visible, true);
});
