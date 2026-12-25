// Rebuilds a service weapon's small model (<id>_lod.glb: soldiers' hands and the loadout picture) from its full
// model, with the colours on the vertices instead of in a texture.
// Why: the small model was simplified across texture seams, so a triangle could span two unrelated parts of the
// atlas and drew whatever lay between them (streaks and chevrons on the M4A1 and the QBZ-191). Colours carried
// by the vertices survive any collapse, need no texture and no texture memory.
//   RIVALS_WEAPON_TK=<dir> node tools/weapon-asset-lod.mjs --id=m4a1 [--dir=assets/weapons_real] [--tris=2000]
// Reads <dir>/quantized/<id>.glb, writes <dir>/<id>_lod.glb, <dir>/quantized/<id>_lod.glb and the "lod" entry of
// <dir>/<id>.json. Models without an atlas (their materials are plain colours) are left alone.
import fs from 'node:fs';
import path from 'node:path';
import { io, fn, meshopt, sharp, tris } from './weapon-asset-lib.mjs';

const opt = (k, d) => { const a = process.argv.find((x) => x.startsWith(`--${k}=`)); return a ? a.slice(k.length + 3) : d; };
const id = opt('id'), dir = opt('dir', 'assets/weapons_real'), TARGET = Number(opt('tris', '2000'));
const IO = await io();
const doc = await IO.read(path.join(dir, 'quantized', `${id}.glb`));
const root = doc.getRoot();
const atlas = root.listMaterials().find((m) => m.getName() === 'atlas' && m.getBaseColorTexture());
if (!atlas) { console.log(`${id}: no atlas, nothing to do`); process.exit(0); }
await doc.transform(fn.dequantize());

const tex = atlas.getBaseColorTexture();
const { data: px, info } = await sharp(Buffer.from(tex.getImage())).removeAlpha().raw().toBuffer({ resolveWithObject: true });
// The full model's metal map darkens its metal parts (a metal has no diffuse colour); the small model has one
// metalness for the whole gun, so the same parts would come out pale. Their colour is scaled down instead.
const ormTex = atlas.getMetallicRoughnessTexture();
const orm = ormTex ? await sharp(Buffer.from(ormTex.getImage())).removeAlpha().raw().toBuffer({ resolveWithObject: true }) : null;
function metalAt(u, v) {
  if (!orm) return 0;
  const x = Math.round(Math.min(1, Math.max(0, u)) * (orm.info.width - 1)), y = Math.round(Math.min(1, Math.max(0, v)) * (orm.info.height - 1));
  return orm.data[(y * orm.info.width + x) * orm.info.channels + 2] / 255;
}
const METAL_DARKEN = 0.7;
// Near-black finishes get the lift the first-person atlas shader gives them (src/weapon_shader.js), so a soldier's
// gun and the loadout picture are a dark gun with form, not a silhouette.
const lift = (c) => { const m = Math.max(...c), k = 1 - Math.min(1, Math.max(0, m / 0.12)) ** 2; return c.map((x) => x + 0.02 * k); };
const toLinear = (c) => { const v = c / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
// mean colour of a 5 x 5 pixel patch round a texture coordinate, linear
function sample(u, v) {
  const x = Math.round(Math.min(1, Math.max(0, u)) * (info.width - 1)), y = Math.round(Math.min(1, Math.max(0, v)) * (info.height - 1));
  const sum = [0, 0, 0]; let n = 0;
  for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
    const sx = x + dx, sy = y + dy;
    if (sx < 0 || sy < 0 || sx >= info.width || sy >= info.height) continue;
    const o = (sy * info.width + sx) * info.channels;
    for (let k = 0; k < 3; k++) sum[k] += toLinear(px[o + k]);
    n++;
  }
  return sum.map((s) => s / n);
}

await meshopt.MeshoptSimplifier.ready;
const S = meshopt.MeshoptSimplifier;
const total = tris(doc);
const factor = atlas.getBaseColorFactor();
const lodMat = doc.createMaterial('atlas').setBaseColorFactor([1, 1, 1, 1])
  .setMetallicFactor(0.35).setRoughnessFactor(0.6);
let outTris = 0;

for (const node of root.listNodes()) {
  const mesh = node.getMesh();
  if (!mesh) continue;
  // 1. every triangle of the part, positions welded by place alone, a colour per corner taken inside its triangle
  const P = [], C = [], W = [], index = [], seen = new Map();
  const v = [0, 0, 0], t = [0, 0];
  for (const prim of mesh.listPrimitives()) {
    const pa = prim.getAttribute('POSITION'), ua = prim.getAttribute('TEXCOORD_0'), ia = prim.getIndices();
    const count = ia ? ia.getCount() : pa.getCount();
    for (let i = 0; i < count; i += 3) {
      const tri = [0, 1, 2].map((k) => (ia ? ia.getScalar(i + k) : i + k));
      const uv = tri.map((j) => ua.getElement(j, t).slice());
      const mid = [(uv[0][0] + uv[1][0] + uv[2][0]) / 3, (uv[0][1] + uv[1][1] + uv[2][1]) / 3];
      tri.forEach((j, k) => {
        pa.getElement(j, v);
        const key = v.map((x) => Math.round(x * 20000)).join(',');
        let at = seen.get(key);
        if (at === undefined) { at = P.length / 3; seen.set(key, at); P.push(...v); C.push(0, 0, 0); W.push(0); }
        // 70% of the way from the triangle's middle to the corner: inside the chart, away from its bleed
        const su = mid[0] + (uv[k][0] - mid[0]) * 0.7, sv = mid[1] + (uv[k][1] - mid[1]) * 0.7;
        const c = sample(su, sv), dark = 1 - METAL_DARKEN * metalAt(su, sv);
        for (let q = 0; q < 3; q++) C[at * 3 + q] += c[q] * factor[q] * dark;
        W[at]++;
        index.push(at);
      });
    }
  }
  for (let i = 0; i < W.length; i++) { const c = lift([0, 1, 2].map((q) => C[i * 3 + q] / W[i])); for (let q = 0; q < 3; q++) C[i * 3 + q] = c[q]; }
  // 2. simplify with the colours as an attribute, this part's share of the triangle budget
  const share = Math.max(12, Math.floor(TARGET * (index.length / 3) / total) * 3);
  const pos = new Float32Array(P), col = new Float32Array(C);
  let idx = new Uint32Array(index);
  if (idx.length > share) {
    [idx] = S.simplifyWithAttributes(idx, pos, 3, col, 3, [0.5, 0.5, 0.5], null, share, 1, ['Permissive', 'Prune']);
  }
  // 3. compact, normals per vertex weighted by face area and angle-split at 40 degrees so flats stay flat
  const built = splitNormals(pos, col, idx, Math.cos(40 * Math.PI / 180));
  const prim = doc.createPrimitive().setMaterial(lodMat)
    .setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(built.pos))
    .setAttribute('NORMAL', doc.createAccessor().setType('VEC3').setArray(built.nor))
    .setAttribute('COLOR_0', doc.createAccessor().setType('VEC3').setArray(built.col))
    .setIndices(doc.createAccessor().setType('SCALAR').setArray(built.idx));
  for (const p of mesh.listPrimitives()) { mesh.removePrimitive(p); p.dispose(); }
  mesh.addPrimitive(prim);
  outTris += built.idx.length / 3;
}
await doc.transform(fn.prune());

// A corner gets its own normal when its face turns more than the limit from the vertex's mean; otherwise it
// shares the smooth one.
function splitNormals(pos, col, idx, cosLimit) {
  const nTri = idx.length / 3, face = new Float32Array(nTri * 3), sum = new Float32Array(pos.length);
  for (let i = 0; i < nTri; i++) {
    const [a, b, c] = [idx[i * 3] * 3, idx[i * 3 + 1] * 3, idx[i * 3 + 2] * 3];
    const e1 = [pos[b] - pos[a], pos[b + 1] - pos[a + 1], pos[b + 2] - pos[a + 2]], e2 = [pos[c] - pos[a], pos[c + 1] - pos[a + 1], pos[c + 2] - pos[a + 2]];
    const n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    face.set(n, i * 3);
    for (const k of [a, b, c]) { sum[k] += n[0]; sum[k + 1] += n[1]; sum[k + 2] += n[2]; }
  }
  const norm = (x, y, z) => { const l = Math.hypot(x, y, z) || 1; return [x / l, y / l, z / l]; };
  const oPos = [], oNor = [], oCol = [], oIdx = [], made = new Map();
  for (let i = 0; i < nTri; i++) {
    const fnm = norm(face[i * 3], face[i * 3 + 1], face[i * 3 + 2]);
    for (let k = 0; k < 3; k++) {
      const vi = idx[i * 3 + k], sm = norm(sum[vi * 3], sum[vi * 3 + 1], sum[vi * 3 + 2]);
      const smooth = sm[0] * fnm[0] + sm[1] * fnm[1] + sm[2] * fnm[2] >= cosLimit;
      const n = smooth ? sm : fnm, key = smooth ? `s${vi}` : `${vi}/${fnm.map((x) => Math.round(x * 50)).join(',')}`;
      let at = made.get(key);
      if (at === undefined) {
        at = oPos.length / 3; made.set(key, at);
        oPos.push(pos[vi * 3], pos[vi * 3 + 1], pos[vi * 3 + 2]); oNor.push(...n); oCol.push(col[vi * 3], col[vi * 3 + 1], col[vi * 3 + 2]);
      }
      oIdx.push(at);
    }
  }
  return { pos: new Float32Array(oPos), nor: new Float32Array(oNor), col: new Float32Array(oCol), idx: oPos.length / 3 > 65535 ? new Uint32Array(oIdx) : new Uint16Array(oIdx) };
}

const QOPT = { quantizePosition: 14, quantizeNormal: 10, quantizeColor: 8, quantizationVolume: 'scene' };
const plain = fn.cloneDocument(doc);
await plain.transform(fn.quantize(QOPT));
const plainBin = await IO.writeBinary(plain);
await doc.transform(fn.meshopt({ encoder: meshopt.MeshoptEncoder, level: 'high', ...QOPT }));
const bin = await IO.writeBinary(doc);
fs.writeFileSync(path.join(dir, `${id}_lod.glb`), bin);
fs.writeFileSync(path.join(dir, 'quantized', `${id}_lod.glb`), plainBin);
const manifestPath = path.join(dir, `${id}.json`), manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
manifest.lod = { tris: outTris, bytes: bin.byteLength, bytesNoMeshopt: plainBin.byteLength, textures: [], colours: 'vertex' };
fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 1) + '\n');
console.log(`${id}: lod ${outTris} tris, ${bin.byteLength} bytes (no meshopt ${plainBin.byteLength}), colours on the vertices`);
