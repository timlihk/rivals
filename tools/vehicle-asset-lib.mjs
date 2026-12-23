// Shared helpers for the real-vehicle pipeline. glTF-Transform,
// meshoptimizer and sharp are not project dependencies: install them once into a tool dir and point
// RIVALS_VEHICLE_TK at it:  npm i --prefix <dir> @gltf-transform/core@4.5.1 @gltf-transform/extensions@4.5.1
//   @gltf-transform/functions@4.5.1 meshoptimizer sharp
import path from 'node:path';
import { createRequire } from 'node:module';

const TK = process.env.RIVALS_VEHICLE_TK;
if (!TK) throw new Error('set RIVALS_VEHICLE_TK to the dir holding node_modules/@gltf-transform');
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
// Triangle count of a document (or of one mesh).
export function tris(docOrMesh) {
  const meshes = docOrMesh.getRoot ? docOrMesh.getRoot().listMeshes() : [docOrMesh];
  let n = 0;
  for (const m of meshes) for (const p of m.listPrimitives()) {
    const c = p.getIndices()?.getCount() ?? p.getAttribute('POSITION').getCount();
    if (p.getMode() === 4) n += c / 3;
  }
  return n;
}
