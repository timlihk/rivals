// A small copy of a tree strip (tools/f4-impostor-bake.mjs) for the single-file page, which cannot carry the
// full one: the same quad, its picture scaled to `--w` pixels wide and saved harder.
//   node tools/f4-impostor-lite.mjs assets/props/f4_canopy.glb assets/props/f4_canopy_lite.glb [--w=1152 --q=62]
// Needs RIVALS_GLTF_MODULES (see tools/f4-tree-reduce.mjs; sharp comes with it).
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';

const req = createRequire(path.join(path.resolve(process.env.RIVALS_GLTF_MODULES || ''), 'x.js'));
const { NodeIO } = req('@gltf-transform/core');
const { ALL_EXTENSIONS } = req('@gltf-transform/extensions');
const sharp = req('sharp');
const [src, dest] = process.argv.slice(2);
const opt = (k, d) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d;

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS), doc = await io.read(src), name = path.basename(dest, '.glb');
for (const tex of doc.getRoot().listTextures()) {
  const img = sharp(Buffer.from(tex.getImage())).resize(Number(opt('w', 1152)));
  tex.setImage(new Uint8Array(await img.webp({ quality: Number(opt('q', 62)), alphaQuality: 80 }).toBuffer())).setMimeType('image/webp').setName(name);
}
for (const list of [doc.getRoot().listMaterials(), doc.getRoot().listNodes(), doc.getRoot().listMeshes()]) for (const it of list) it.setName(name);
await io.write(dest, doc);
process.stdout.write(`${path.basename(dest)} ${fs.statSync(dest).size} B\n`);
