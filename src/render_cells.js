// Draw disjoint cell index spans of opaque scenery together. Preserve three's
// depth-tie order and cull each original sphere against each pass's camera.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const drawOrder = (a, b) => a.materialId - b.materialId || a.z - b.z || a.id - b.id;

export function bindCells(mesh, objects, geometries, include) {
  const geo = mergeGeometries(geometries, true);
  if (!geo.index) geo.setIndex(Array.from({length: geo.attributes.position.count}, (_, i) => i));
  const source = geo.index.array;
  const cells = objects.map((object, i) => {
    const {start, count} = geo.groups[i];
    return {object:include ? object : null, sphere:object.geometry.boundingSphere, id:object.id, materialId:object.material.id,
      indices:source.subarray(start, start + count), z:0};
  });
  const index = new THREE.BufferAttribute(source.slice(), 1).setUsage(THREE.DynamicDrawUsage);
  geo.setIndex(index);
  geo.clearGroups();
  geo.userData.cellSource = source; // the whole index in build order: structural cuts read it (src/struct_cut.js)
  geo.setDrawRange(0, 0);
  const frustum = new THREE.Frustum(), vp = new THREE.Matrix4(), active = [], last = [];
  function select(camera) {
    vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    frustum.setFromProjectionMatrix(vp);
    const e = vp.elements;
    active.length = 0;
    for (const cell of cells) {
      if (!frustum.intersectsSphere(cell.sphere) || (include && !include(cell.object, camera))) continue;
      const c = cell.sphere.center;
      // WebGLRenderer sorts by homogeneous z, before division by w.
      cell.z = e[2]*c.x + e[6]*c.y + e[10]*c.z + e[14];
      active.push(cell);
    }
    active.sort(drawOrder);
    if (active.length === last.length && active.every((c, i) => c === last[i])) return;
    let count = 0;
    last.length = 0;
    for (const cell of active) {
      index.array.set(cell.indices, count);
      count += cell.indices.length;
      last.push(cell);
    }
    geo.setDrawRange(0, count);
    if (count) {
      index.clearUpdateRanges();
      index.addUpdateRange(0, count);
      index.needsUpdate = true;
    }
  }
  mesh.geometry = geo;
  mesh.userData.cellBatch = true;
  mesh.onBeforeRender = (r, scene, cam) => select(cam);
}

// Replace compatible colour meshes. All geometry is already in world space.
export function combineCells(world, objects) {
  const formats = new Map();
  for (const o of objects) {
    const g = o.geometry;
    const key = Object.keys(g.attributes).sort().join('/') + !!g.index;
    if (!formats.has(key)) formats.set(key, []);
    formats.get(key).push(o);
  }
  for (const group of formats.values()) {
    if (group.length < 2) continue;
    const original = group.map(o => o.geometry);
    bindCells(group[0], group, original);
    for (const o of group.slice(1)) world.remove(o);
    for (const geo of original) geo.dispose();
  }
}
