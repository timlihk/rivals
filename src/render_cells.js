// Draw disjoint cell index spans of opaque scenery together. Preserve three's
// depth-tie order and cull each original sphere against each pass's camera.
//
// The visible cells of a pass, in three's order, are drawn from the index as built: three draws the first
// run itself and onAfterRender sends the others in one WEBGL_multi_draw call, with the program, the
// uniforms and the vertex array three has just bound. Nothing is uploaded. Before, the visible cells were
// copied into the index in draw order and the copy uploaded whenever the set or its order differed from
// the last pass's, and the main view and the mirror take turns: Old Town re-sent 2.5 MB of indices a frame.
// Where the extension is missing (and with no renderer: tests) the copy is still made.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const drawOrder = (a, b) => a.materialId - b.materialId || a.z - b.z || a.id - b.id;
const TRIANGLES = 4, UNSIGNED_SHORT = 5123, UNSIGNED_INT = 5125; // WebGL constants

// the renderer's multi-draw extension, or null (looked up once per renderer)
const multiDraws = new WeakMap();
function multiDrawOf(renderer) {
  if (!renderer || !renderer.extensions || !renderer.getContext) return null;
  if (!multiDraws.has(renderer)) {
    const x = renderer.extensions;
    multiDraws.set(renderer, x.has && x.has('WEBGL_multi_draw') ? x.get('WEBGL_multi_draw') : null);
  }
  return multiDraws.get(renderer);
}

export function bindCells(mesh, objects, geometries, include) {
  const geo = mergeGeometries(geometries, true);
  if (!geo.index) geo.setIndex(Array.from({length: geo.attributes.position.count}, (_, i) => i));
  const source = geo.index.array;
  const cells = objects.map((object, i) => {
    const {start, count} = geo.groups[i];
    return {object:include ? object : null, sphere:object.geometry.boundingSphere, id:object.id, materialId:object.material.id,
      start, count, indices:source.subarray(start, start + count), z:0};
  });
  const index = new THREE.BufferAttribute(source.slice(), 1).setUsage(THREE.DynamicDrawUsage);
  geo.setIndex(index);
  geo.clearGroups();
  geo.userData.cellSource = source; // the whole index in build order: structural cuts read it (src/struct_cut.js)
  geo.setDrawRange(0, 0);
  const frustum = new THREE.Frustum(), vp = new THREE.Matrix4(), active = [], last = [];
  const bytes = source.BYTES_PER_ELEMENT, type = bytes === 2 ? UNSIGNED_SHORT : UNSIGNED_INT;
  // the runs after the first, for multi-draw: byte offsets into the index and index counts
  const offsets = new Int32Array(cells.length), counts = new Int32Array(cells.length);
  let runs = 0, runIndices = 0, packed = false;
  function visible(camera) {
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
  }
  // the index as built, the visible cells as runs of it (neighbours in the index that follow each other
  // in the draw order are one run)
  function selectRuns() {
    runs = 0; runIndices = 0;
    if (packed) { // the copying path ran on this index before: put the build order back, once
      index.array.set(source);
      index.clearUpdateRanges();
      index.needsUpdate = true;
      packed = false; last.length = 0;
    }
    if (!active.length) { geo.setDrawRange(0, 0); return; }
    let start = active[0].start, count = active[0].count, first = true;
    for (let k = 1; k < active.length; k++) {
      const cell = active[k];
      if (cell.start === start + count) { count += cell.count; continue; }
      if (first) { geo.setDrawRange(start, count); first = false; }
      else { offsets[runs] = start * bytes; counts[runs++] = count; runIndices += count; }
      start = cell.start; count = cell.count;
    }
    if (first) geo.setDrawRange(start, count);
    else { offsets[runs] = start * bytes; counts[runs++] = count; runIndices += count; }
  }
  function selectCopy() {
    runs = 0;
    if (packed && active.length === last.length && active.every((c, i) => c === last[i])) return;
    packed = true;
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
  mesh.onBeforeRender = (renderer, scene, cam) => {
    visible(cam);
    if (multiDrawOf(renderer)) selectRuns(); else selectCopy();
  };
  // three has just drawn the first run; the others follow with the same state
  mesh.onAfterRender = (renderer) => {
    if (!runs) return;
    const ext = multiDrawOf(renderer);
    if (!ext) return;
    ext.multiDrawElementsWEBGL(TRIANGLES, counts, 0, type, offsets, 0, runs);
    if (renderer.info && renderer.info.update) renderer.info.update(runIndices, TRIANGLES, 1);
    runs = 0; // (drawn: a draw that skips onBeforeRender must not send them again)
  };
  mesh.userData.cellRuns = () => ({ runs, offsets, counts, bytes }); // for tests and tools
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
