// Shadow-caster culling for static meshes that were merged across a whole map.
// A single mesh whose bounding sphere covers the map is drawn in full whenever the sun's
// shadow box touches it, which is every redraw. A whole-map backdrop (about 100k triangles
// at radius 294 m) is why casters are chunked. This splits those casters into grid chunks that share the vertex
// buffer. Only chunks the shadow camera can see are submitted. The colour pass keeps
// the original mesh, with castShadow cleared, so the picture does not change.
import * as THREE from 'three';
import { RENDER } from './config_render.js';
import { createPropCull } from './render_propcull.js';

// Group triangles of the same caster by their world-space centroid. A triangle
// can straddle cell boundaries: its batch bounds include all three vertices.
export function bucketTriangles(position, index, cell = RENDER.shadow.batchCell) {
  const buckets = new Map();
  const count = index ? index.length : position.length / 3;
  for (let i = 0; i < count; i += 3) {
    const a = index ? index[i] : i, b = index ? index[i+1] : i+1, c = index ? index[i+2] : i+2;
    const x = Math.floor((position[3*a] + position[3*b] + position[3*c]) / (3*cell));
    const z = Math.floor((position[3*a+2] + position[3*b+2] + position[3*c+2]) / (3*cell));
    const key = x + ',' + z;
    let list = buckets.get(key);
    if (!list) buckets.set(key, list = []);
    list.push(a, b, c);
  }
  return buckets;
}

function worldPositions(mesh) {
  const attr = mesh.geometry.attributes.position;
  const src = attr.array;
  mesh.updateWorldMatrix(true, false);
  const e = mesh.matrixWorld.elements;
  const ident = e[0] === 1 && e[5] === 1 && e[10] === 1 && e[1] === 0 && e[2] === 0 && e[4] === 0 && e[6] === 0 && e[8] === 0 && e[9] === 0 && e[12] === 0 && e[13] === 0 && e[14] === 0;
  if (ident) return src;
  const out = new Float32Array(src.length);
  for (let i = 0; i < src.length; i += 3) {
    const x = src[i], y = src[i + 1], z = src[i + 2];
    out[i] = e[0] * x + e[4] * y + e[8] * z + e[12];
    out[i + 1] = e[1] * x + e[5] * y + e[9] * z + e[13];
    out[i + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
  }
  return out;
}

// BufferGeometry.computeBoundingSphere visits the entire shared attribute.
// Build the local bound from only the indices submitted by this shadow batch.
function makeChunk(mesh, indices) {
  const src = mesh.geometry;
  const geo = new THREE.BufferGeometry();
  for (const name in src.attributes) geo.setAttribute(name, src.attributes[name]);
  const arr = src.attributes.position.count > 65535 ? new Uint32Array(indices) : new Uint16Array(indices);
  geo.setIndex(new THREE.BufferAttribute(arr, 1));
  const box = new THREE.Box3(), v = new THREE.Vector3();
  for (const i of arr) box.expandByPoint(v.fromBufferAttribute(src.attributes.position, i));
  geo.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
  const chunk = new THREE.Mesh(geo, mesh.material);
  chunk.castShadow = true;
  chunk.receiveShadow = false;
  chunk.frustumCulled = true;
  chunk.matrixAutoUpdate = false;
  chunk.matrix.copy(mesh.matrixWorld);
  chunk.matrixWorld.copy(mesh.matrixWorld);
  chunk.visible = false;
  chunk.userData.shadowChunk = true;
  if (mesh.customDepthMaterial) chunk.customDepthMaterial = mesh.customDepthMaterial;
  return chunk;
}

function eligible(mesh) {
  if (!mesh.isMesh || mesh.userData.cellBatch || mesh.userData.passProxy || mesh.userData.shadowChunk || mesh.userData._sliced) return false;
  if (!mesh.castShadow || !mesh.geometry || Array.isArray(mesh.material)) return false;
  if (mesh.isSkinnedMesh || mesh.isInstancedMesh) return false;
  const g = mesh.geometry;
  const n = g.index ? g.index.count : (g.attributes.position ? g.attributes.position.count : 0);
  if (n / 3 < RENDER.shadow.batchMinTris) return false;
  if (!g.boundingSphere) g.computeBoundingSphere();
  return g.boundingSphere && g.boundingSphere.radius >= RENDER.shadow.batchMinRadius;
}

export function installShadowCull(scene) {
  const recs = [];
  let dirty = true;
  const lastRoots = [], lastLens = [];
  const slice = (mesh) => {
    const position = worldPositions(mesh);
    const index = mesh.geometry.index ? mesh.geometry.index.array : null;
    const buckets = bucketTriangles(position, index);
    const chunks = [];
    for (const indices of buckets.values()) {
      const chunk = makeChunk(mesh, indices);
      scene.add(chunk);
      chunks.push(chunk);
    }
    mesh.castShadow = false;
    mesh.userData._sliced = true;
    recs.push({ mesh, chunks });
  };
  // Detach shared vertex attributes before dispose so the colour mesh keeps its GPU buffer.
  const destroyChunks = (rec) => {
    for (const c of rec.chunks) {
      origRemove(c);
      for (const name in c.geometry.attributes) c.geometry.deleteAttribute(name);
      c.geometry.dispose();
    }
  };
  const origAdd = scene.add.bind(scene);
  scene.add = (...objs) => {
    for (const obj of objs) {
      if (obj && !obj.userData?.shadowChunk && !obj.userData?.dynamicActor) dirty = true;
    }
    return origAdd(...objs);
  };
  const origRemove = scene.remove.bind(scene);
  scene.remove = (...objs) => {
    for (const obj of objs) obj?.traverse?.((node) => {
      if (!node.userData?._sliced) return;
      for (let i = recs.length - 1; i >= 0; i--) if (recs[i].mesh === node) { destroyChunks(recs[i]); recs.splice(i, 1); }
    });
    return origRemove(...objs);
  };
  const propCull = createPropCull();
  const check = o => { if (eligible(o)) slice(o); };
  const rootsChanged = () => {
    const roots = scene.children;
    let idx = 0;
    for (let i = 0, n = roots.length; i < n; i++) {
      const r = roots[i];
      if (r.userData.dynamicActor || r.userData.shadowChunk) continue;
      if (idx >= lastRoots.length || lastRoots[idx] !== r || lastLens[idx] !== r.children.length) return true;
      idx++;
    }
    return idx !== lastRoots.length;
  };
  const snapshotRoots = () => {
    const roots = scene.children;
    lastRoots.length = 0;
    lastLens.length = 0;
    for (let i = 0, n = roots.length; i < n; i++) {
      const r = roots[i];
      if (r.userData.dynamicActor || r.userData.shadowChunk) continue;
      lastRoots.push(r);
      lastLens.push(r.children.length);
    }
  };
  return {
    prepare() {
      // Only rescan static roots when the scene changed or invalidate() was called.
      // The shadow renderer itself still visits dynamic actors every shadow pass.
      if (dirty || rootsChanged()) {
        dirty = false;
        const roots = scene.children;
        for (let i = 0, n = roots.length; i < n; i++) {
          const r = roots[i];
          if (!r.userData.dynamicActor && !r.userData.shadowChunk) r.traverse(check);
        }
        snapshotRoots();
      }
      for (const rec of recs) for (const c of rec.chunks) c.visible = true;
    },
    finish() {
      for (const rec of recs) for (const c of rec.chunks) c.visible = false;
    },
    invalidate() { dirty = true; propCull.invalidate(); },
    // small static world props past maxDist m are not drawn (0 shows them all); see render_propcull.js
    props(camera, maxDist, worldRoot, sceneDist = 0) { propCull.update(camera, maxDist, worldRoot, sceneDist); },
    get chunks() { return recs.reduce((n, r) => n + r.chunks.length, 0); },
  };
}
