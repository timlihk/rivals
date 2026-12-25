// Prepares one downloaded weapon model for the game:
//   drop unwanted nodes -> bake transforms into game gun space (metres, muzzle -Z, +Y up, bore axis y = 0,
//   trigger at z = TRIGGER_Z like the KR-7) -> one atlas material -> join static meshes, keep moving parts
//   as named nodes -> simplify -> WebP textures -> KHR_mesh_quantization. Writes <id>.glb (first person),
//   <id>_lod.glb (third person / world) and <id>.json (anchors, parts, sizes).
//   RIVALS_WEAPON_TK=<tk> RIVALS_WEAPON_DL=<downloads> node tools/weapon-asset-prep.mjs --config=assets/weapons_real/prep.json --id=m4a1 [--out=assets/weapons_real] [--measure]
// --measure writes only the transformed, unsimplified model (<id>_measure.glb) and prints muzzle / bore data.
import fs from 'node:fs';
import path from 'node:path';
import { io, fn, ext, meshopt, sharp, tris, meshBox } from './weapon-asset-lib.mjs';
import { atlas } from './weapon-asset-atlas.mjs';
import { assignSurfaces, bakeAO } from './weapon-asset-surface.mjs';

const TRIGGER_Z = 0.003; // KR-7 trigger blade z (src/weapon_models_ar.js triggerGroup zt): keeps the shared hip pose and hand rig valid
const args = process.argv.slice(2);
const opt = (k, d) => { const a = args.find((x) => x.startsWith(`--${k}=`)); return a ? a.slice(k.length + 3) : d; };
const cfgAll = JSON.parse(fs.readFileSync(opt('config'), 'utf8'));
const id = opt('id'), cfg = cfgAll[id];
if (!cfg) throw new Error(`no config for ${id}`);
const outDir = opt('out', 'assets/weapons_real');
const DL = process.env.RIVALS_WEAPON_DL;
if (!DL) throw new Error('set RIVALS_WEAPON_DL to the downloads dir');
const IO = await io();
const doc = await IO.read(path.join(DL, cfg.src));
const root = doc.getRoot(), scene = root.getDefaultScene() || root.listScenes()[0];

// 0. nameByMesh: name each mesh node m<mesh index> (sources whose node names are unreadable or repeated)
if (cfg.nameByMesh) { const meshes = root.listMeshes(); for (const n of root.listNodes()) if (n.getMesh()) n.setName(`m${meshes.indexOf(n.getMesh())}`); }
// 1. drop nodes (by name, the mesh node or any ancestor)
const dropRe = cfg.drop ? new RegExp(cfg.drop) : null, keepRe = cfg.keep ? new RegExp(cfg.keep) : null;
for (const n of root.listNodes()) {
  if (!n.getMesh()) continue;
  const name = n.getName();
  if ((dropRe && dropRe.test(name)) || (keepRe && !keepRe.test(name))) { n.setMesh(null); }
}

// 2. bake world transforms (plus the config rotation / scale) into the vertices; flat node list
const deg = Math.PI / 180, r = (cfg.rot || [0, 0, 0]).map((v) => v * deg), s = cfg.scale || 1;
const q = eulerQuat(r);
const pre = compose([0, 0, 0], q, [s, s, s]);
const meshNodes = root.listNodes().filter((n) => n.getMesh());
const flat = [];
for (const n of meshNodes) {
  if (n.getSkin()) { for (const nn of bakeSkin(n, pre)) flat.push(nn); continue; }
  const m = mul(pre, n.getWorldMatrix());
  const mesh = n.getMesh().clone();
  fn.transformMesh(mesh, m);
  const nn = doc.createNode(n.getName()).setMesh(mesh);
  flat.push(nn);
}
for (const c of scene.listChildren()) scene.removeChild(c);
for (const n of flat) scene.addChild(n);
await doc.transform(fn.prune());

// 2b. level: turn the model so the bore (muzzle tip centre -> barrel slice centre levelDepth behind it) runs along -Z
if (cfg.level) for (let it = 0; it < 4; it++) {
  const m = boreFromMuzzle(flat, cfg.muzzleDepth || 0.012), c = sliceCentre(flat, m.z + cfg.level, 0.006, m, it === 0 ? 0.25 : (cfg.levelRadius || 0.03));
  const d = [m.x - c.x, m.y - c.y, m.z - c.z];
  const a = Math.atan(d[1] / d[2]), b = Math.atan(-d[0] / d[2]);
  const rot = mul(compose([0, 0, 0], eulerQuat([0, b, 0]), [1, 1, 1]), compose([0, 0, 0], eulerQuat([a, 0, 0]), [1, 1, 1]));
  for (const n of flat) fn.transformMesh(n.getMesh(), rot);
  if (it === 3) console.log(`level: residual pitch ${(a / deg).toFixed(3)} deg, yaw ${(b / deg).toFixed(3)} deg`);
}

// 3. origin: bore axis from the muzzle tip, trigger at TRIGGER_Z
// cfg.bore = [x, y]: the bore axis given outright (source frame after the config rotation), for a gun whose
// magazine tube ends beside the barrel so that the muzzle end has two centres
const bore = { ...boreFromMuzzle(flat, cfg.muzzleDepth || 0.012), ...(cfg.bore ? { x: cfg.bore[0], y: cfg.bore[1] } : {}) };
let trigZ = cfg.triggerZ;
if (cfg.triggerFrom) { const re = new RegExp(cfg.triggerFrom), b = sceneBox(flat.filter((n) => re.test(n.getName()))); trigZ = (b.mn[2] + b.mx[2]) / 2; }
const shift = [-bore.x, -bore.y, trigZ !== undefined ? TRIGGER_Z - trigZ : 0];
for (const n of flat) fn.transformMesh(n.getMesh(), compose(shift, [0, 0, 0, 1], [1, 1, 1]));
// 3b. fixes in gun space: fix = { nodeRegex: { pivot: [x,y,z], rot: [deg x,y,z], t: [x,y,z] } } (e.g. a magazine
// the artist left beside the gun); split = { part: [x0,y0,z0, x1,y1,z1] }: connected pieces lying wholly inside the
// box become their own node (a moving part modelled into one mesh).
for (const [re, f] of Object.entries(cfg.fix || {})) {
  const R = new RegExp(re), pv = f.pivot || [0, 0, 0], t = f.t || [0, 0, 0];
  const rq = f.align ? alignQuat(f.align[0], f.align[1]) : eulerQuat((f.rot || [0, 0, 0]).map((v) => v * deg));
  const m = mul(compose([pv[0] + t[0], pv[1] + t[1], pv[2] + t[2]], rq, [1, 1, 1]), compose([-pv[0], -pv[1], -pv[2]], [0, 0, 0, 1], [1, 1, 1]));
  for (const n of flat) if (R.test(n.getName())) fn.transformMesh(n.getMesh(), m);
}
// splitDrop = [part, ...]: pieces split out only to be deleted (stray geometry the artist left in the scene).
for (const [part, b] of Object.entries(cfg.split || {})) {
  const n = splitInside(flat, b, part);
  if (n && (cfg.splitDrop || []).includes(part)) n.dispose();
  else if (n) { flat.push(n); scene.addChild(n); }
}
const box = sceneBox(flat);
console.log(`${id}: bore (src) x ${bore.x.toFixed(4)} y ${bore.y.toFixed(4)}, muzzle z ${(bore.z + shift[2]).toFixed(4)}; box [${box.mn.map((v) => v.toFixed(3))}]..[${box.mx.map((v) => v.toFixed(3))}] length ${(box.mx[2] - box.mn[2]).toFixed(3)} m; tris ${tris(doc)}`);
if (args.includes('--measure')) { await IO.write(path.join(outDir, `${id}_measure.glb`), doc); process.exit(0); }

// 3c. surfaces: named per-part surface classes instead of a colour atlas (tools/weapon-asset-surface.mjs)
if (cfg.surfaces) assignSurfaces(doc, flat, cfg.surfaces);
// 4. parts: rename by regex; everything else becomes the static body
const partRes = Object.entries(cfg.parts || {}).map(([k, v]) => [k, new RegExp(v)]);
for (const n of flat) { const hit = partRes.find(([, re]) => re.test(n.getName())); n.setName(hit ? hit[0] : ''); }
// 4b. flatUv: untextured (factor-only) materials get one constant UV so the atlas can bake each into a flat
// cell (here, after the prunes, which drop UVs that no texture reads)
if (cfg.flatUv && !cfg.surfaces) for (const mesh of root.listMeshes()) for (const p of mesh.listPrimitives()) {
  if (p.getMaterial()?.getBaseColorTexture()) continue;
  const n = p.getAttribute('POSITION').getCount();
  p.setAttribute('TEXCOORD_0', doc.createAccessor().setType('VEC2').setArray(new Float32Array(n * 2).fill(0.5)));
}
const atlasMat = cfg.surfaces ? null : await atlas(doc, cfg.atlasWork || 2048);
if (cfg.darkenMetal && atlasMat) await darkenMetal(atlasMat, cfg.darkenMetal);
if (cfg.walnut && atlasMat) await walnut(atlasMat, cfg.walnut);
await doc.transform(fn.prune(), fn.dedup());
// merge nodes of the same part into one node per part, the body into 'body'
const groups = new Map();
for (const n of scene.listChildren()) { const k = n.getName() || 'body'; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(n); }
for (const [k, ns] of groups) {
  const keep = ns[0]; keep.setName(k);
  for (const o of ns.slice(1)) { for (const p of o.getMesh().listPrimitives()) keep.getMesh().addPrimitive(p); o.dispose(); }
}
await doc.transform(fn.prune(), fn.weld({}), fn.join({ keepNamed: true }));
if (cfg.surfaces) bakeAO(doc);
const lod = fn.cloneDocument(doc);
const fullTris = await finish(doc, cfg.tris || 30000, cfg.tex || 1024, cfg.normalTex || cfg.tex || 1024, cfg.err || 0.0015, false);
const lodTris = await finish(lod, cfg.lodTris || 2000, cfg.lodTex || 128, 0, cfg.lodErr || 1, true);
fs.mkdirSync(outDir, { recursive: true });
// two encodings: KHR_mesh_quantization only (three.js decodes it natively) and meshopt-compressed (needs
// three/examples/jsm/libs/meshopt_decoder.module.js, ~25 KB once): sizes of both go into the manifest
const QOPT = { quantizePosition: 14, quantizeNormal: 10, quantizeTexcoord: 12, quantizationVolume: 'scene' };
const sizeQ = async (d) => { const c = fn.cloneDocument(d); await c.transform(fn.quantize(QOPT)); const b = await IO.writeBinary(c); return b; };
const fullQB = await sizeQ(doc), lodQB = await sizeQ(lod), fullQ = fullQB.byteLength, lodQ = lodQB.byteLength;
for (const d of [doc, lod]) await d.transform(fn.meshopt({ encoder: meshopt.MeshoptEncoder, level: 'high', quantizePosition: 14, quantizeNormal: 10, quantizeTexcoord: 12, quantizationVolume: 'scene' }));
const fullBin = await IO.writeBinary(doc), lodBin = await IO.writeBinary(lod);
// Retain the glove solver's baked poses only for unchanged geometry and anchors.
const manifestPath = path.join(outDir, `${id}.json`);
const prior = fs.existsSync(manifestPath) ? JSON.parse(fs.readFileSync(manifestPath, 'utf8')) : null;
const handFits = {};
for (const [level, name, data] of [['full', `${id}.glb`, fullBin], ['lod', `${id}_lod.glb`, lodBin]]) {
  const previous = path.join(outDir, name);
  if (prior?.handFits?.[level] && fs.existsSync(previous) && fs.readFileSync(previous).equals(data)) {
    handFits[level] = prior.handFits[level];
  }
}
fs.writeFileSync(path.join(outDir, `${id}.glb`), fullBin);
fs.writeFileSync(path.join(outDir, `${id}_lod.glb`), lodBin);
fs.mkdirSync(path.join(outDir, 'quantized'), { recursive: true });
fs.writeFileSync(path.join(outDir, 'quantized', `${id}.glb`), fullQB);
fs.writeFileSync(path.join(outDir, 'quantized', `${id}_lod.glb`), lodQB);
const fbox = sceneBoxDoc(doc);
const manifest = {
  id, source: cfg.source, frame: 'metres; muzzle toward -Z, +Y up, +X right; bore axis on y = 0, x = 0; trigger blade at z = ' + TRIGGER_Z,
  box: { min: fbox.mn.map(r4), max: fbox.mx.map(r4) }, length: r4(fbox.mx[2] - fbox.mn[2]),
  parts: Object.fromEntries(scene.listChildren().map((n) => { const b = meshBox(n); return [n.getName(), { min: b.mn.map(r4), max: b.mx.map(r4) }]; })),
  anchors: { muzzle: [0, 0, r4(fbox.mn[2])], ...(cfg.anchors || {}) },
  suggest: suggestHold(cfg.anchors || {}),
  full: { tris: fullTris, bytes: fullBin.byteLength, bytesNoMeshopt: fullQ, textures: texInfo(doc) },
  lod: { tris: lodTris, bytes: lodBin.byteLength, bytesNoMeshopt: lodQ, textures: texInfo(lod) },
};
if (Object.keys(handFits).length && JSON.stringify(manifest.anchors) === JSON.stringify(prior.anchors)) manifest.handFits = handFits;
fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 1) + '\n');
console.log(`${id}: full ${fullTris} tris ${(fullBin.byteLength / 1024).toFixed(0)} KB (no meshopt ${(fullQ / 1024).toFixed(0)}) | lod ${lodTris} tris ${(lodBin.byteLength / 1024).toFixed(0)} KB (no meshopt ${(lodQ / 1024).toFixed(0)}) | parts ${Object.keys(manifest.parts).join(',')}`);

async function finish(d, target, tex, ntex, err, isLod) {
  const r0 = d.getRoot();
  // LOD: base colour only (no normal / ORM maps at third-person distances); factors stand in for the ORM map
  if (isLod) for (const m of r0.listMaterials()) { m.setNormalTexture(null); if (m.getName() === 'atlas') m.setMetallicRoughnessTexture(null).setOcclusionTexture(null).setMetallicFactor(cfg.lodMetal ?? 0.35).setRoughnessFactor(cfg.lodRough ?? 0.6); }
  for (const mesh of r0.listMeshes()) for (const p of mesh.listPrimitives()) { p.setAttribute('TANGENT', null); for (const k of p.listSemantics()) if (/^(COLOR|TEXCOORD_[1-9])/.test(k)) p.setAttribute(k, null); }
  await d.transform(fn.prune());
  const ratio = Math.min(1, target / tris(d));
  if (ratio < 1 && isLod) await permissiveSimplify(d, ratio);
  else if (ratio < 1) await d.transform(fn.weld({}), fn.simplify({ simplifier: meshopt.MeshoptSimplifier, ratio, error: err, lockBorder: false }));
  for (const t of r0.listTextures()) {
    const isN = t.getName() === 'normal', size = isN ? ntex : t.getName() === 'orm' ? (isLod ? (cfg.lodOrmTex || 128) : (cfg.ormTex || 512)) : tex;
    t.setImage(await sharp(Buffer.from(t.getImage())).resize(size, size).webp({ quality: isN ? (cfg.normalQ || 84) : isLod ? (cfg.lodTexQ || 70) : (cfg.texQ || 80), effort: 6 }).toBuffer()).setMimeType('image/webp');
  }
  d.createExtension(ext.EXTTextureWebP).setRequired(true);
  await d.transform(fn.prune());
  return tris(d);
}
// LOD simplification that may collapse across UV / normal seams (meshopt 'Permissive'), which the attribute-
// preserving pass refuses to do. A selectable subset keeps thin tablet-view silhouettes intact.
async function permissiveSimplify(d, ratio) {
  await d.transform(fn.weld({}));
  const S = meshopt.MeshoptSimplifier; await S.ready;
  for (const mesh of d.getRoot().listMeshes()) for (const p of mesh.listPrimitives()) {
    const pa = p.getAttribute('POSITION'), ia = p.getIndices();
    if (!ia) continue;
    const pos = new Float32Array(pa.getCount() * 3), v = [0, 0, 0];
    for (let i = 0; i < pa.getCount(); i++) { pa.getElement(i, v); pos.set(v, i * 3); }
    const idx = new Uint32Array(ia.getArray());
    const target = Math.max(12, Math.floor((idx.length * ratio) / 3) * 3);
    // Tiny openings in authored sights must survive even on the tablet mesh.
    const keep = [], body = [];
    if (cfg.lodKeep) {
      const tagged = new Uint8Array(pa.getCount());
      for (let i = 0; i < tagged.length; i++) {
        const [x, y, z] = pa.getElement(i, v);
        tagged[i] = +cfg.lodKeep.some(([x0,y0,z0,x1,y1,z1]) =>
          x >= x0 && x <= x1 && y >= y0 && y <= y1 && z >= z0 && z <= z1);
      }
      for (let i = 0; i < idx.length; i += 3) {
        const a = idx[i], b = idx[i + 1], c = idx[i + 2];
        (tagged[a] || tagged[b] || tagged[c] ? keep : body).push(a, b, c);
      }
    }
    const input = cfg.lodKeep ? new Uint32Array(body) : idx;
    // Allocate a quarter of the LOD to these small silhouettes. Pruning them with the receiver closes the aperture.
    const detail = keep.length ? S.simplify(new Uint32Array(keep), pos, 3, Math.max(12, Math.floor(target / 12) * 3), 1, ['Permissive'])[0] : keep;
    const [simple] = S.simplify(input, pos, 3, Math.max(12, target - detail.length), 1, ['Permissive', 'Prune']);
    const out = new Uint32Array(simple.length + detail.length);
    out.set(simple);
    out.set(detail, simple.length);
    ia.setArray(pa.getCount() > 65535 ? out : new Uint16Array(out));
    fn.compactPrimitive(p);
  }
}
// Re-finish bare metal (e.g. a polished-silver receiver on a gun issued black): base colour of texels whose
// metalness exceeds 0.5 is multiplied by k = [r, g, b] (blended by metalness).
async function darkenMetal(mat, k) {
  const bt = mat.getBaseColorTexture(), ot = mat.getMetallicRoughnessTexture();
  const b = await sharp(Buffer.from(bt.getImage())).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const o = await sharp(Buffer.from(ot.getImage())).resize(b.info.width, b.info.height).ensureAlpha().raw().toBuffer();
  for (let i = 0; i < b.data.length; i += 4) {
    const m = Math.min(1, Math.max(0, (o[i + 2] / 255 - 0.3) / 0.4));
    for (let c = 0; c < 3; c++) b.data[i + c] = Math.round(b.data[i + c] * (1 - m + m * k[c]));
  }
  bt.setImage(await sharp(b.data, { raw: b.info }).png().toBuffer());
}
// walnut = { tone: [r, g, b] (sRGB 0-255, the wood's mean colour), grain: contrast of the source's own figure }:
// repaints strongly orange wood as oiled walnut. Wood is found by colour (warm, saturated, not metal); each wood
// texel keeps its own lightness relative to the wood's mean, so the grain of the source stays.
async function walnut(mat, k) {
  const bt = mat.getBaseColorTexture(), ot = mat.getMetallicRoughnessTexture();
  const b = await sharp(Buffer.from(bt.getImage())).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const o = ot ? await sharp(Buffer.from(ot.getImage())).resize(b.info.width, b.info.height).ensureAlpha().raw().toBuffer() : null;
  const n = b.data.length / 4, wgt = new Float32Array(n), lum = new Float32Array(n);
  let sum = 0, tot = 0;
  for (let i = 0, p = 0; i < b.data.length; i += 4, p++) {
    const r = b.data[i] / 255, g = b.data[i + 1] / 255, bl = b.data[i + 2] / 255, mx = Math.max(r, g, bl), mn = Math.min(r, g, bl);
    const sat = mx > 0 ? (mx - mn) / mx : 0, warm = r >= g && g >= bl ? 1 : 0, metal = o ? o[i + 2] / 255 : 0;
    const w = warm * Math.min(1, Math.max(0, (sat - (k.sat ?? 0.25)) / 0.15)) * Math.min(1, Math.max(0, (0.5 - metal) / 0.2)) * Math.min(1, mx / 0.08);
    wgt[p] = w; lum[p] = 0.2126 * r + 0.7152 * g + 0.0722 * bl; sum += w * lum[p]; tot += w;
  }
  const mean = tot ? sum / tot : 1, grain = k.grain ?? 1.2;
  for (let i = 0, p = 0; i < b.data.length; i += 4, p++) {
    if (!wgt[p]) continue;
    const f = Math.pow(lum[p] / mean, grain);
    for (let c = 0; c < 3; c++) b.data[i + c] = Math.round(Math.min(255, b.data[i + c] * (1 - wgt[p]) + k.tone[c] * f * wgt[p]));
  }
  console.log(`walnut: ${(100 * tot / n).toFixed(1)} % of the atlas is wood, mean lightness ${mean.toFixed(3)}`);
  bt.setImage(await sharp(b.data, { raw: b.info }).png().toBuffer());
}
// Starting values for the view-model hold (src/viewmodel_grips.js FP_GRIPS fields), derived from the anchors:
// hip puts the firing-hand grip where the KR-7's sits in camera space (so the arm rig needs no retune), and
// adsZ puts the rear sight EYE_IRON (iron sights) or the ocular EYE_SCOPE (optics) in front of the eye.
function suggestHold(a) {
  const KR7_GRIP_CAM = [0.11, -0.168, -0.172], EYE_IRON = 0.07, EYE_SCOPE = 0.09;
  if (!a.grip) return null;
  const hip = KR7_GRIP_CAM.map((v, i) => r4(v - a.grip[i]));
  const sightY = a.sightRear ? a.sightRear[1] : a.ocular ? a.ocular[1] : null;
  const adsZ = a.ocular ? r4(-EYE_SCOPE - a.ocular[2]) : a.sightRear ? r4(-EYE_IRON - a.sightRear[2]) : null;
  return { hip, sightY, adsZ, note: 'starting values for FP_GRIPS; tune by eye with the arms' };
}
function texInfo(d) { return d.getRoot().listTextures().map((t) => `${t.getName()} ${t.getSize()?.join('x')} ${(t.getImage().byteLength / 1024).toFixed(0)}KB`); }
function sceneBoxDoc(d) { return sceneBox(d.getRoot().listNodes().filter((n) => n.getMesh())); }
function r4(v) { return Math.round(v * 10000) / 10000; }

function boreFromMuzzle(nodes, depth) {
  let zmin = Infinity; const v = [0, 0, 0];
  for (const n of nodes) zmin = Math.min(zmin, meshBox(n).mn[2]);
  let xmn = Infinity, xmx = -Infinity, ymn = Infinity, ymx = -Infinity;
  for (const n of nodes) for (const p of n.getMesh().listPrimitives()) {
    const a = p.getAttribute('POSITION');
    for (let i = 0; i < a.getCount(); i++) { a.getElement(i, v); if (v[2] < zmin + depth) { xmn = Math.min(xmn, v[0]); xmx = Math.max(xmx, v[0]); ymn = Math.min(ymn, v[1]); ymx = Math.max(ymx, v[1]); } }
  }
  return { x: (xmn + xmx) / 2, y: (ymn + ymx) / 2, z: zmin };
}
// Centre (bbox) of the cross-section of the model by the plane z, near the point m (radius rad): edges of
// triangles that cross the plane are intersected with it (long cylinders have no vertices mid-length).
// Skinned mesh (glTF ignores its node transform): pose each vertex by its joints' world * inverse-bind
// matrices, weighted, then drop the skin. cfg.jointParts = { part: jointNameRegex } splits the vertices whose
// strongest joint matches into that part's node (rigid gun rigs: bolt, magazine, trigger bones).
function bakeSkin(node, preM) {
  const skin = node.getSkin(), joints = skin.listJoints(), ibm = skin.getInverseBindMatrices();
  const M = joints.map((j, i) => { const b = new Array(16); ibm.getElement(i, b); return mul(preM, mul(j.getWorldMatrix(), b)); });
  const jp = Object.entries(cfg.jointParts || {}).map(([k, v]) => [k, new RegExp(v)]);
  const jointPart = joints.map((j) => { const h = jp.find(([, re]) => re.test(j.getName())); return h ? h[0] : null; });
  const out = new Map(); // part name ('' = body) -> mesh
  const tx = (m, v, w) => [m[0] * v[0] + m[4] * v[1] + m[8] * v[2] + m[12] * w, m[1] * v[0] + m[5] * v[1] + m[9] * v[2] + m[13] * w, m[2] * v[0] + m[6] * v[1] + m[10] * v[2] + m[14] * w];
  for (const p0 of node.getMesh().listPrimitives()) {
    const p = p0.clone(), J = p.getAttribute('JOINTS_0'), W = p.getAttribute('WEIGHTS_0'), P = p.getAttribute('POSITION'), N = p.getAttribute('NORMAL');
    const nv = P.getCount(), pos = new Float32Array(nv * 3), nor = N ? new Float32Array(nv * 3) : null, dom = new Int32Array(nv);
    const j = [0, 0, 0, 0], w = [0, 0, 0, 0], v = [0, 0, 0], nn = [0, 0, 0];
    for (let i = 0; i < nv; i++) {
      J.getElement(i, j); W.getElement(i, w); P.getElement(i, v); if (N) N.getElement(i, nn);
      let best = 0; const a = [0, 0, 0], b = [0, 0, 0];
      for (let k = 0; k < 4; k++) { if (!w[k]) continue; if (w[k] > w[best]) best = k; const pv = tx(M[j[k]], v, 1), pn = tx(M[j[k]], nn, 0); for (let c = 0; c < 3; c++) { a[c] += w[k] * pv[c]; b[c] += w[k] * pn[c]; } }
      pos.set(a, i * 3); if (nor) { const l = Math.hypot(...b) || 1; nor.set([b[0] / l, b[1] / l, b[2] / l], i * 3); }
      dom[i] = j[best];
    }
    p.setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(pos));
    if (nor) p.setAttribute('NORMAL', doc.createAccessor().setType('VEC3').setArray(nor));
    p.setAttribute('JOINTS_0', null); p.setAttribute('WEIGHTS_0', null);
    // split triangles by the part of their first vertex's strongest joint
    const idx = p.getIndices() ? Array.from(p.getIndices().getArray()) : [...Array(nv).keys()];
    const by = new Map();
    for (let t = 0; t < idx.length; t += 3) { const k = jointPart[dom[idx[t]]] || ''; if (!by.has(k)) by.set(k, []); by.get(k).push(idx[t], idx[t + 1], idx[t + 2]); }
    for (const [k, list] of by) {
      const q = by.size === 1 ? p : p.clone();
      q.setIndices(doc.createAccessor().setType('SCALAR').setArray(new Uint32Array(list)));
      if (by.size > 1) fn.compactPrimitive(q);
      if (!out.has(k)) out.set(k, doc.createMesh(k || node.getName()));
      out.get(k).addPrimitive(q);
    }
  }
  node.setSkin(null);
  return [...out].map(([k, m]) => doc.createNode(k ? `joint:${k}` : node.getName()).setMesh(m));
}
function sliceCentre(nodes, z, half, m, rad) {
  void half;
  const P = [[0, 0, 0], [0, 0, 0], [0, 0, 0]]; let xmn = Infinity, xmx = -Infinity, ymn = Infinity, ymx = -Infinity;
  for (const n of nodes) for (const p of n.getMesh().listPrimitives()) {
    const a = p.getAttribute('POSITION'), idx = p.getIndices(), cnt = idx ? idx.getCount() : a.getCount();
    for (let t = 0; t < cnt; t += 3) {
      for (let k = 0; k < 3; k++) a.getElement(idx ? idx.getScalar(t + k) : t + k, P[k]);
      for (let k = 0; k < 3; k++) {
        const u = P[k], w = P[(k + 1) % 3];
        if ((u[2] - z) * (w[2] - z) > 0 || u[2] === w[2]) continue;
        const f = (z - u[2]) / (w[2] - u[2]), x = u[0] + f * (w[0] - u[0]), y = u[1] + f * (w[1] - u[1]);
        if (Math.hypot(x - m.x, y - m.y) > rad) continue;
        xmn = Math.min(xmn, x); xmx = Math.max(xmx, x); ymn = Math.min(ymn, y); ymx = Math.max(ymx, y);
      }
    }
  }
  if (xmn === Infinity) throw new Error(`level: nothing in the slice at z ${z.toFixed(3)}`);
  return { x: (xmn + xmx) / 2, y: (ymn + ymx) / 2, z };
}
function splitInside(nodes, b, name) {
  const inside = (v) => v[0] >= b[0] && v[1] >= b[1] && v[2] >= b[2] && v[0] <= b[3] && v[1] <= b[4] && v[2] <= b[5];
  const outMesh = doc.createMesh(name); let moved = 0;
  for (const n of nodes) for (const p of n.getMesh().listPrimitives()) {
    const pos = p.getAttribute('POSITION'), ia = p.getIndices(); if (!ia) continue;
    const idx = Array.from(ia.getArray()), nv = pos.getCount(), v = [0, 0, 0];
    // union-find over vertices sharing a position (so UV seams do not cut a piece)
    const key = new Map(), par = new Int32Array(nv).map((_, i) => i);
    const find = (i) => { while (par[i] !== i) { par[i] = par[par[i]]; i = par[i]; } return i; };
    const uni = (a, c) => { a = find(a); c = find(c); if (a !== c) par[a] = c; };
    for (let i = 0; i < nv; i++) { pos.getElement(i, v); const k = v.map((x) => Math.round(x * 1e5)).join(','); if (key.has(k)) uni(i, key.get(k)); else key.set(k, i); }
    for (let t = 0; t < idx.length; t += 3) { uni(idx[t], idx[t + 1]); uni(idx[t], idx[t + 2]); }
    const ok = new Map();
    for (let i = 0; i < nv; i++) { const r = find(i); pos.getElement(i, v); ok.set(r, (ok.get(r) ?? true) && inside(v)); }
    const keepIdx = [], partIdx = [];
    for (let t = 0; t < idx.length; t += 3) (ok.get(find(idx[t])) ? partIdx : keepIdx).push(idx[t], idx[t + 1], idx[t + 2]);
    if (!partIdx.length) continue;
    moved += partIdx.length / 3;
    const q = p.clone(); q.setIndices(doc.createAccessor().setType('SCALAR').setArray(new Uint32Array(partIdx)));
    p.setIndices(doc.createAccessor().setType('SCALAR').setArray(new Uint32Array(keepIdx)));
    fn.compactPrimitive(q); fn.compactPrimitive(p); outMesh.addPrimitive(q);
  }
  console.log(`split ${name}: ${moved} triangles`);
  return moved ? doc.createNode(name).setMesh(outMesh) : null;
}
function sceneBox(nodes) {
  const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
  for (const n of nodes) { const b = meshBox(n); for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k], b.mn[k]); mx[k] = Math.max(mx[k], b.mx[k]); } }
  return { mn, mx };
}
// Shortest rotation taking direction a onto direction b (quaternion xyzw).
function alignQuat(a, b) {
  const n = (v) => { const l = Math.hypot(...v); return v.map((x) => x / l); };
  const u = n(a), w = n(b), c = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
  const q = [c[0], c[1], c[2], 1 + u[0] * w[0] + u[1] * w[1] + u[2] * w[2]], l = Math.hypot(...q);
  return q.map((x) => x / l);
}
function eulerQuat([x, y, z]) { // XYZ order
  const c1 = Math.cos(x / 2), c2 = Math.cos(y / 2), c3 = Math.cos(z / 2), s1 = Math.sin(x / 2), s2 = Math.sin(y / 2), s3 = Math.sin(z / 2);
  return [s1 * c2 * c3 + c1 * s2 * s3, c1 * s2 * c3 - s1 * c2 * s3, c1 * c2 * s3 + s1 * s2 * c3, c1 * c2 * c3 - s1 * s2 * s3];
}
function compose(t, [x, y, z, w], [sx, sy, sz]) {
  const x2 = x + x, y2 = y + y, z2 = z + z, xx = x * x2, xy = x * y2, xz = x * z2, yy = y * y2, yz = y * z2, zz = z * z2, wx = w * x2, wy = w * y2, wz = w * z2;
  return [(1 - (yy + zz)) * sx, (xy + wz) * sx, (xz - wy) * sx, 0, (xy - wz) * sy, (1 - (xx + zz)) * sy, (yz + wx) * sy, 0, (xz + wy) * sz, (yz - wx) * sz, (1 - (xx + yy)) * sz, 0, t[0], t[1], t[2], 1];
}
function mul(a, b) {
  const o = new Array(16);
  for (let c = 0; c < 4; c++) for (let rr = 0; rr < 4; rr++) { let v = 0; for (let k = 0; k < 4; k++) v += a[k * 4 + rr] * b[c * 4 + k]; o[c * 4 + rr] = v; }
  return o;
}
