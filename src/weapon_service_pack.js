import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { bindRealWeaponReader, getRealWeaponAsset } from './weapon_real_asset.js';
import { setServiceSource } from './weapon_service_source.js';

// Flatten the authored LOD and its quantization transforms once. Every soldier reuses this one draw.
// A model with several surface materials (assets/weapons_real/prep.json "surfaces") keeps one group per material.
function worldPrototype(scene) {
  const byMaterial = new Map();
  scene.updateMatrixWorld(true);
  scene.traverse(o => {
    if (!o.isMesh) return;
    const src = o.geometry, geo = new THREE.BufferGeometry();
    for (const key of ['position', 'normal', 'uv']) {
      const a = src.getAttribute(key);
      if (!a) continue;
      const dst = new THREE.Float32BufferAttribute(new Float32Array(a.count * a.itemSize), a.itemSize);
      for (let i = 0; i < a.count; i++) {
        if (a.itemSize === 2) dst.setXY(i, a.getX(i), a.getY(i));
        else dst.setXYZ(i, a.getX(i), a.getY(i), a.getZ(i));
      }
      geo.setAttribute(key, dst);
    }
    geo.setIndex(src.index);
    if (!byMaterial.has(o.material)) byMaterial.set(o.material, []);
    byMaterial.get(o.material).push(geo.applyMatrix4(o.matrixWorld));
  });
  const materials = [...byMaterial.keys()], lists = [...byMaterial.values()];
  const mesh = materials.length === 1
    ? new THREE.Mesh(mergeGeometries(lists[0]), materials[0])
    : new THREE.Mesh(mergeGeometries(lists.map(geos => mergeGeometries(geos)), true), materials);
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

async function decode(id, lod) {
  const [asset, meta] = await Promise.all([getRealWeaponAsset(id, lod), getRealWeaponAsset(id, 'manifest')]);
  if (!asset || !meta?.json) return null;
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const { scene } = await loader.parseAsync(asset.bytes.buffer, '');
  return { scene, manifest: meta.json, world: lod === 'lod' ? worldPrototype(scene) : null };
}

export function bindServicePack(reader) {
  bindRealWeaponReader(reader);
  const cache = new Map();
  setServiceSource(reader ? (id, lod) => {
    const key = id + '/' + lod;
    if (!cache.has(key)) cache.set(key, decode(id, lod).catch(() => null));
    return cache.get(key);
  } : null);
}
