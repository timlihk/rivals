// Central's road mirror and main camera keep the original materials and sort
// order. Only the GTAO geometry pass shares one normals shader across surfaces.
import * as THREE from 'three';
import { bindCells } from './render_cells.js';

const identity = new THREE.Matrix4();

function staticNormals(o, world) {
  const g = o.geometry, m = o.material;
  return o.parent === world && o.isMesh && !o.isInstancedMesh && !o.isBatchedMesh && !o.isSkinnedMesh &&
    !o.matrixAutoUpdate && o.matrix.equals(identity) && o.frustumCulled && !o.renderOrder &&
    !o.userData.noAO && !o.userData.passProxy && !o.userData.shadowChunk && !m.userData.beforeDraw &&
    !m.userData.dxTwin && m.visible && !m.transparent && !m.transmission &&
    g.attributes.position && g.attributes.normal && g.drawRange.start === 0 && g.drawRange.count === Infinity;
}

function normalsOnly(o) {
  const input = o.geometry, g = new THREE.BufferGeometry();
  if (!input.boundingSphere) input.computeBoundingSphere();
  g.setAttribute('position', input.attributes.position);
  g.setAttribute('normal', input.attributes.normal);
  g.setIndex(input.index || Array.from({length: input.attributes.position.count}, (_, i) => i));
  return g;
}

// Keep an unmerged actor or special mesh in its original position in the
// opaque draw list, even when two surfaces have exactly the same depth.
export function normalCells(world) {
  const bins = new Map(), barriers = new Set();
  world.parent.traverse(o => {
    if (!o.material || o.userData.passProxy) return;
    if (!Array.isArray(o.material) && staticNormals(o, world)) {
      const id = o.material.id;
      if (!bins.has(id)) bins.set(id, []);
      bins.get(id).push(o);
    } else for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
      if (m && !m.transparent) barriers.add(m.id);
    }
  });
  const groups = [], order = new Set([...bins.keys(), ...barriers]);
  let group = [];
  for (const id of [...order].sort((a, b) => a - b)) {
    if (barriers.has(id)) { if (group.length > 1) groups.push(group); group = []; }
    else group.push(...bins.get(id));
  }
  if (group.length > 1) groups.push(group);
  const batches = groups.map(objects => {
    const mesh = new THREE.Mesh(undefined, objects[0].material), visible = new Set();
    bindCells(mesh, objects, objects.map(normalsOnly), (o, camera) => visible.has(o) && o.layers.test(camera.layers));
    mesh.visible = false;
    mesh.matrixAutoUpdate = false;
    mesh.userData.noPropCull = true;
    mesh.userData.noMirror = true;
    world.add(mesh);
    return {mesh, objects, visible};
  });
  return (hide, show) => {
    for (const {mesh, objects, visible} of batches) {
      visible.clear();
      for (const o of objects) {
        if (o.visible && o.parent === world) visible.add(o);
        if (o.visible) hide?.push(o);
        o.visible = false;
      }
      if (mesh.visible !== (visible.size > 0)) {
        (mesh.visible ? hide : show)?.push(mesh);
        mesh.visible = !mesh.visible;
      }
    }
  };
}
