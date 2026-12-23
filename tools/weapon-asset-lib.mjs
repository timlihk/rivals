// Shared helpers for the real-weapon pipeline. glTF-Transform, meshoptimizer and
// sharp are not project dependencies: install them once into a tool dir and point RIVALS_WEAPON_TK at it:
//   npm i --prefix <dir> @gltf-transform/core@4.5.1 @gltf-transform/extensions@4.5.1 @gltf-transform/functions@4.5.1 meshoptimizer sharp
import path from 'node:path';
import { createRequire } from 'node:module';

const TK = process.env.RIVALS_WEAPON_TK;
if (!TK) throw new Error('set RIVALS_WEAPON_TK to the dir holding node_modules/@gltf-transform');
const req = createRequire(path.join(TK, 'package.json'));
const imp = (m) => import(req.resolve(m));
export const core = await imp('@gltf-transform/core');
export const ext = await imp('@gltf-transform/extensions');
export const fn = await imp('@gltf-transform/functions');
export const meshopt = await imp('meshoptimizer');
export const sharp = (await imp('sharp')).default;

export async function io() {
  await meshopt.MeshoptDecoder.ready; await meshopt.MeshoptEncoder.ready;
  return new core.NodeIO().registerExtensions(ext.ALL_EXTENSIONS)
    .registerDependencies({ 'meshopt.decoder': meshopt.MeshoptDecoder, 'meshopt.encoder': meshopt.MeshoptEncoder });
}

export function primTris(p) {
  const c = p.getIndices()?.getCount() ?? p.getAttribute('POSITION').getCount();
  return p.getMode() === 4 ? c / 3 : 0;
}
export function tris(docOrMesh) {
  const meshes = docOrMesh.getRoot ? docOrMesh.getRoot().listMeshes() : [docOrMesh];
  let n = 0;
  for (const m of meshes) for (const p of m.listPrimitives()) n += primTris(p);
  return n;
}

// World-space bounding box of a node's own mesh (not children).
export function meshBox(node) {
  const m = node.getWorldMatrix(), mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
  const v = [0, 0, 0];
  for (const p of node.getMesh()?.listPrimitives() || []) {
    const a = p.getAttribute('POSITION');
    for (let i = 0; i < a.getCount(); i++) {
      a.getElement(i, v);
      for (let k = 0; k < 3; k++) {
        const w = m[k] * v[0] + m[4 + k] * v[1] + m[8 + k] * v[2] + m[12 + k];
        if (w < mn[k]) mn[k] = w; if (w > mx[k]) mx[k] = w;
      }
    }
  }
  return { mn, mx };
}
