// Depth pre-pass for the few world meshes whose fragment shader is far dearer than the rest (Central's cladding:
// every wall of the city in one draw, with rooms, shop fronts and glass computed per pixel). One mesh is drawn in
// whatever order its triangles were merged, so walls behind walls ran the whole shader and were then painted over.
// A depth-only copy of the mesh is drawn first (renderOrder far below everything), pushed back a hair by a polygon
// offset; the real mesh then passes the depth test only where it is the nearest surface, and the GPU's early depth
// test drops the hidden fragments before they are shaded. The picture is the same: only hidden pixels are skipped.
// A material opts in with material.userData.depthPrepass = true.
//
// The pre-pass only pays fully when it ends in a render pass of its own. Measured on Central high (desktop, Chrome,
// ANGLE on Metal, tools/perf2-probe.mjs): twins in the same render pass as the colour draws, 95 -> 51 ms; the same
// twins with the render pass broken right after them, 95 -> 33 ms. WebGL has no call that ends a render pass, so
// two empty draws bracket the twins: both read one 1x1 texture, and the second re-uploads it first. Updating a
// texture the open render pass has already read makes ANGLE end that pass (a blit has to go in between), so the
// colour draws start a new pass with the pre-pass depth already in memory. The draws have no area and write
// nothing; a driver that uploads without breaking the pass simply keeps the single-pass behaviour.
import * as THREE from 'three';

export const PREPASS = { order: -1000, offsetFactor: 1, offsetUnits: 1 };

let depthOnly = null;
function prepassMaterial() {
  depthOnly ||= new THREE.MeshBasicMaterial({
    colorWrite: false, polygonOffset: true, polygonOffsetFactor: PREPASS.offsetFactor, polygonOffsetUnits: PREPASS.offsetUnits,
  });
  depthOnly.name = 'depth prepass';
  return depthOnly;
}

function wantsPrepass(o) {
  const m = o.material;
  return o.isMesh && !o.isInstancedMesh && !o.isSkinnedMesh && m && !Array.isArray(m) && m.userData.depthPrepass &&
    !m.transparent && m.side !== THREE.DoubleSide && !o.userData.passProxy && !o.userData.prepassOf;
}

// The two empty draws around the twins (see the top of the file). Not in the shadow pass, the AO bake or the prop cull.
function passBreak(world) {
  const tex = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  tex.name = 'prepass break';
  tex.needsUpdate = true;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(9), 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(6), 2));
  const mat = new THREE.MeshBasicMaterial({ map: tex, colorWrite: false, depthWrite: false });
  mat.name = 'prepass break';
  const make = (order) => {
    const m = new THREE.Mesh(geo, mat);
    m.name = 'prepass break';
    m.renderOrder = order;
    m.frustumCulled = false;
    m.castShadow = m.receiveShadow = false;
    Object.assign(m.userData, { prepassOf: 'break', noAOMesh: true, noPropCull: true, noShadow: true, noMirror: true });
    world.add(m);
    return m;
  };
  make(PREPASS.order - 1);
  make(PREPASS.order + 1).onBeforeRender = () => { tex.needsUpdate = true; };
}

// Adds the depth-only twins under the same parents; returns how many were added. Safe to call twice on a world.
export function installPrepasses(world) {
  if (!world || world.userData.prepassDone) return 0;
  const found = [];
  world.traverse((o) => { if (wantsPrepass(o)) found.push(o); });
  for (const o of found) {
    const twin = new THREE.Mesh(o.geometry, prepassMaterial());
    twin.name = 'prepass ' + (o.material.name || o.name || '');
    twin.matrixAutoUpdate = false;
    twin.matrix.copy(o.matrix);
    twin.renderOrder = PREPASS.order;
    twin.frustumCulled = o.frustumCulled;
    twin.layers.mask = o.layers.mask;
    twin.castShadow = false; twin.receiveShadow = false;
    // kept out of the GI albedo bake, the AO normal cells, the prop cull, the planar-mirror lists and destruction
    Object.assign(twin.userData, { prepassOf: o.uuid, noAOMesh: true, noPropCull: true, noShadow: true });
    o.parent.add(twin);
    if (!o.visible) twin.visible = false;
    o.userData.prepass = twin;
  }
  if (found.length) passBreak(world);
  world.userData.prepassDone = true;
  return found.length;
}
