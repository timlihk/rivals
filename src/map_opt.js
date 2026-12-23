// Draw-call reduction helpers for the three largest maps (Headland Park, The Peak, Container Port).
// Everything here works on the map's own WorldBuilder: tinted pieces of one procedural family are
// recoloured through a vertex attribute so they merge into one batch, and plain opaque shadow
// casters are combined into spatial cell proxies (shown only around the sun's shadow pass through
// world.userData.passProxies, the hook src/post.js already toggles).
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const identity = new THREE.Matrix4();
const isIdentity = (o) => !o.matrixAutoUpdate && o.matrix.equals(identity);

// Wrap b.build once so a map can finish its world group after the builder merged the batches.
// buildAsync ends by calling this.build(), so both load paths run it exactly once.
export function wrapBuild(b, finish) {
  if (b.userData_slicedBuild) return;
  b.userData_slicedBuild = true;
  const orig = b.build.bind(b);
  b.build = () => {
    const group = orig();
    finish(group, b);
    return group;
  };
}

const TINT_ATTRS = ['position', 'normal', 'uv'];
export function tintable(geo) {
  if (!geo || !geo.attributes || !geo.attributes.position || !geo.attributes.normal || !geo.attributes.uv) return false;
  for (const k in geo.attributes) if (!TINT_ATTRS.includes(k)) return false;
  return true;
}

function fillAttr(geo, name, size, value) {
  const n = geo.attributes.position.count, arr = new Float32Array(n * size);
  if (size === 3) for (let i = 0; i < n; i++) { arr[3 * i] = value[0]; arr[3 * i + 1] = value[1]; arr[3 * i + 2] = value[2]; }
  else arr.fill(value);
  geo.setAttribute(name, new THREE.BufferAttribute(arr, size));
}

// Redirect pieces of one or more materials to a shared vertex-tinted material before WorldBuilder
// merges them. resolve(mat, geo) returns { mat, color:[r,g,b], rust?: number } or null.
export function installTintRedirect(b, resolve) {
  const add = b.add.bind(b);
  b.add = (mat, geo) => {
    const r = resolve(mat, geo);
    if (!r) return add(mat, geo);
    if (!tintable(geo)) return add(mat, geo);
    fillAttr(geo, 'color', 3, r.color);
    if (r.rust !== undefined) fillAttr(geo, 'aRust', 1, r.rust);
    return add(r.mat, geo);
  };
}

function tintClone(template, patch) {
  const m = template.clone();
  m.onBeforeCompile = template.onBeforeCompile;
  m.customProgramCacheKey = template.customProgramCacheKey;
  m.userData = { ...template.userData };
  m.color.setRGB(1, 1, 1);
  m.vertexColors = true;
  const base = template.onBeforeCompile;
  m.onBeforeCompile = (shader, renderer) => {
    base(shader, renderer);
    patch(shader);
  };
  return m;
}

// Headland Park's op-paint body (src/oceanpark_surface2.js): the colour is read from diffuseColor
// before the body, so vertex colours feed the same expression and color_fragment is dropped.
export function opPaintTint(template) {
  return tintClone(template, (shader) => {
    shader.fragmentShader = shader.fragmentShader
      .replace('vec3 col=diffuseColor.rgb;', 'vec3 col=vColor.rgb;')
      .replace('#include <color_fragment>', '');
  });
}

// Base library M.paint / M.corr (src/materials.js): colour is material.color and the rust mask is
// mix()ed over the tinted map. Tint from vColor before the rust code, rust amount from aRust.
export function rustTint(template) {
  return tintClone(template, (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aRust;\nvarying float vRust;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRust=aRust;');
    shader.fragmentShader = shader.fragmentShader
      .replace('uniform float rustAmt;', 'varying float vRust;')
      .replace('sampledDiffuseColor.a * rustAmt', 'sampledDiffuseColor.a * vRust')
      .replace('diffuseColor *= sampledDiffuseColor;', 'diffuseColor.rgb *= vColor.rgb;\n\tdiffuseColor *= sampledDiffuseColor;')
      .replace('#include <color_fragment>', '');
  });
}

// Plain MeshStandardMaterial tinted only by material.color (no map or a neutral map): vertex colours
// multiply in the stock color_fragment step; material colour becomes white.
export function plainTint(template) {
  const m = template.clone();
  m.onBeforeCompile = template.onBeforeCompile;
  m.customProgramCacheKey = template.customProgramCacheKey;
  m.userData = { ...template.userData };
  m.color.setRGB(1, 1, 1);
  m.vertexColors = true;
  return m;
}

// Add a mesh that is visible only around the sun shadow pass (src/post.js toggles passProxies).
function shadowOnly(group, mesh) {
  mesh.visible = false;
  mesh.castShadow = true;
  mesh.receiveShadow = false;
  mesh.matrixAutoUpdate = false;
  mesh.userData = { ...mesh.userData, passProxy: true, noPropCull: true, noMirror: true, noAO: true };
  (group.userData.passProxies ||= []).push(mesh);
  group.add(mesh);
  return mesh;
}

const plainCaster = (o) => {
  if (!o.isMesh || o.isInstancedMesh || o.isSkinnedMesh || o.isBatchedMesh) return false;
  if (!o.castShadow || o.visible === false || o.matrixAutoUpdate || !o.matrix.equals(identity)) return false;
  const m = o.material;
  if (!m || Array.isArray(m) || m.transparent || m.alphaTest > 0 || m.displacementMap || m.wireframe) return false;
  const u = m.userData || {}, ou = o.userData || {};
  if (u.dxTwin || u.windDepth || u.seeThroughPane || u.dxPanes || u.noSunCast || u.beforeDraw) return false;
  if (ou.passProxy || ou.shadowChunk || ou._sliced || o.customDepthMaterial) return false;
  const g = o.geometry;
  if (!g || !g.attributes || !g.attributes.position) return false;
  if (g.drawRange.start !== 0 || g.drawRange.count !== Infinity) return false;
  return true;
};

// Merge every plain opaque sun caster of the map into 32 m cell proxies that share one material per
// shadow side. The originals stop casting; the depth map receives the same triangles (same shadow
// image), while the shadow pass submits one draw per cell instead of one per material cell.
export function batchShadowCasters(group, { cell = 32, root } = {}) {
  const targets = [];
  const scan = (o) => { if (plainCaster(o)) targets.push(o); };
  (root || group).traverse(scan);
  if (!targets.length) return 0;
  const buckets = new Map();
  const keyOf = (o, cx, cz) => `${o.material.side}:${o.material.shadowSide}|${Math.floor(cx / cell)}|${Math.floor(cz / cell)}`;
  for (const o of targets) {
    const g = o.geometry, pos = g.attributes.position.array, idx = g.index ? g.index.array : null;
    const tri = idx ? idx.length / 3 : pos.length / 9;
    for (let t = 0; t < tri; t++) {
      const a = (idx ? idx[3 * t] : 3 * t) * 3, b = (idx ? idx[3 * t + 1] : 3 * t + 1) * 3, c = (idx ? idx[3 * t + 2] : 3 * t + 2) * 3;
      const cx = (pos[a] + pos[b] + pos[c]) / 3, cz = (pos[a + 2] + pos[b + 2] + pos[c + 2]) / 3;
      const key = keyOf(o, cx, cz);
      let bk = buckets.get(key);
      if (!bk) buckets.set(key, bk = { tris: 0, side: o.material.side, shadowSide: o.material.shadowSide });
      bk.tris++;
    }
  }
  const cells = new Map();
  for (const [key, bk] of buckets) cells.set(key, { bk, at: 0, buf: new Float32Array(bk.tris * 9),
    minX: Infinity, minY: Infinity, minZ: Infinity, maxX: -Infinity, maxY: -Infinity, maxZ: -Infinity });
  for (const o of targets) {
    const g = o.geometry, pos = g.attributes.position.array, idx = g.index ? g.index.array : null;
    const tri = idx ? idx.length / 3 : pos.length / 9;
    for (let t = 0; t < tri; t++) {
      const ia = (idx ? idx[3 * t] : 3 * t), ib = (idx ? idx[3 * t + 1] : 3 * t + 1), ic = (idx ? idx[3 * t + 2] : 3 * t + 2);
      const a = ia * 3, b = ib * 3, c = ic * 3;
      const cx = (pos[a] + pos[b] + pos[c]) / 3, cz = (pos[a + 2] + pos[b + 2] + pos[c + 2]) / 3;
      const ce = cells.get(keyOf(o, cx, cz)), out = ce.buf;
      let at = ce.at;
      for (const i of [a, b, c]) {
        const x = pos[i], y = pos[i + 1], z = pos[i + 2];
        out[at++] = x; out[at++] = y; out[at++] = z;
        if (x < ce.minX) ce.minX = x; if (x > ce.maxX) ce.maxX = x;
        if (y < ce.minY) ce.minY = y; if (y > ce.maxY) ce.maxY = y;
        if (z < ce.minZ) ce.minZ = z; if (z > ce.maxZ) ce.maxZ = z;
      }
      ce.at = at;
    }
    o.castShadow = false;
  }
  const mats = new Map();
  let made = 0;
  for (const ce of cells.values()) {
    if (!ce.at) continue;
    const key = `${ce.bk.side}:${ce.bk.shadowSide}`;
    if (!mats.has(key)) {
      const pm = new THREE.MeshBasicMaterial({ side: ce.bk.side });
      if (ce.bk.shadowSide != null) pm.shadowSide = ce.bk.shadowSide;
      pm.name = 'Shadow cell';
      mats.set(key, pm);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(ce.buf.subarray(0, ce.at), 3));
    const cx = (ce.minX + ce.maxX) / 2, cy = (ce.minY + ce.maxY) / 2, cz = (ce.minZ + ce.maxZ) / 2;
    const r = Math.hypot(ce.maxX - ce.minX, ce.maxY - ce.minY, ce.maxZ - ce.minZ) / 2;
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(cx, cy, cz), r);
    geo.boundingBox = new THREE.Box3(new THREE.Vector3(ce.minX, ce.minY, ce.minZ), new THREE.Vector3(ce.maxX, ce.maxY, ce.maxZ));
    const mesh = new THREE.Mesh(geo, mats.get(key));
    shadowOnly(group, mesh);
    made++;
  }
  return made;
}

// Collect marked shadow-only meshes (e.g. the instanced foliage shadow chunks) into passProxies.
export function registerShadowOnly(group, test) {
  const list = [];
  for (const o of group.children) {
    if (!test(o)) continue;
    o.visible = false;
    o.userData = { ...o.userData, passProxy: true, noPropCull: true, noMirror: true, noAO: true };
    list.push(o);
  }
  if (list.length) group.userData.passProxies = [...(group.userData.passProxies || []), ...list];
  return list.length;
}

// Merge direct-child meshes that share a shading-equivalent material (e.g. a noCast clone and its
// source, or near/far batches of one material in the same group) into one mesh per material.
export function mergeSameMaterial(group, canonicalOf) {
  const bins = new Map();
  for (const o of [...group.children]) {
    if (!o.isMesh || o.isInstancedMesh || o.isSkinnedMesh || !isIdentity(o)) continue;
    const m = o.material;
    if (!m || Array.isArray(m) || m.transparent || m.alphaTest > 0 || m.userData?.dxTwin || m.userData?.dxPanes || m.userData?.windDepth || m.userData?.beforeDraw ||
        o.userData.passProxy || o.userData.shadowChunk || o.customDepthMaterial) continue;
    const canon = canonicalOf(o) || m;
    const key = canon.id;
    let bin = bins.get(key);
    if (!bin) bins.set(key, bin = { mat: canon, meshes: [], cast: false });
    bin.meshes.push(o);
    bin.cast ||= !!o.castShadow;
  }
  let merged = 0;
  for (const bin of bins.values()) {
    if (bin.meshes.length < 2) continue;
    const geos = bin.meshes.map((o) => o.geometry);
    const keys = (g) => Object.keys(g.attributes).sort().join('/') + (g.index ? '/i' : '');
    if (new Set(geos.map(keys)).size !== 1) continue;
    const geo = mergeGeometries(geos, false);
    if (!geo) continue;
    const first = bin.meshes[0];
    for (const o of bin.meshes) group.remove(o);
    for (const g of geos) g.dispose();
    const mesh = new THREE.Mesh(geo, bin.mat);
    mesh.castShadow = bin.cast;
    mesh.receiveShadow = first.receiveShadow;
    mesh.matrixAutoUpdate = false;
    mesh.frustumCulled = true;
    mesh.userData = { ...first.userData };
    group.add(mesh);
    merged += bin.meshes.length - 1;
  }
  return merged;
}
