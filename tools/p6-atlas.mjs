// One material for a whole model (round 6): every material's textures laid as tiles of one atlas (base colour,
// normal, metal-roughness) and every uv moved into its tile, so a model costs one draw call however many
// materials its maker used. A material may fill several tiles of the top row with different paints of the same
// texture (`paints`): the geometry points at the first, and the game picks another by shifting u
// (placeProp's o.uvRow, src/assets_props.js).
//   atlasModel(doc, sharp, { tile, cols, rows, pad, tiles: [{ mat, col, row, paints: [fn | null ...], normal: fn, finish: [rough, metal] }] })
// glTF uv is the image's own (v down), so a tile at (col, row) covers u in col/cols .. (col+1)/cols.
const FLAT_N = { r: 128, g: 128, b: 255 };

async function tileOf(sharp, image, T, pad, fill) {
  const inner = Math.round(T * (1 - 2 * pad)), off = Math.round(T * pad);
  if (!image) return sharp({ create: { width: T, height: T, channels: 3, background: fill } }).png().toBuffer();
  const flat = sharp(Buffer.from(image)).flatten({ background: { r: 90, g: 90, b: 90 } }).removeAlpha();
  // the padding is the same picture a little larger: a mip level never reads a neighbouring tile
  const under = await flat.clone().resize(T, T, { fit: 'fill' }).png().toBuffer();
  const over = await flat.clone().resize(inner, inner, { fit: 'fill' }).png().toBuffer();
  return sharp(under).composite([{ input: over, left: off, top: off }]).png().toBuffer();
}

export async function atlasModel(doc, sharp, { tile = 768, small = 384, cols, rows, pad = 0.012, tiles }) {
  const root = doc.getRoot(), buffer = root.listBuffers()[0];
  const sheets = { base: [], normal: [], mr: [] };
  const where = new Map();
  for (const t of tiles) {
    const m = root.listMaterials().find((q) => q.getName() === t.mat);
    if (!m) throw new Error('atlas: no material ' + t.mat);
    where.set(m, t);
    const base = m.getBaseColorTexture()?.getImage(), paints = t.paints || [null];
    for (let k = 0; k < paints.length; k++) {
      const img = base && paints[k] ? await paints[k](base) : base;
      const c = m.getBaseColorFactor().slice(0, 3).map((v) => Math.round(255 * Math.pow(v, 1 / 2.2)));
      sheets.base.push({ input: await tileOf(sharp, img, tile, pad, { r: c[0], g: c[1], b: c[2] }), left: (t.col + k) * tile, top: t.row * tile });
      const nrm = m.getNormalTexture()?.getImage();
      sheets.normal.push({ input: await tileOf(sharp, nrm && t.normal ? await t.normal(nrm) : nrm, small, pad, FLAT_N), left: (t.col + k) * small, top: t.row * small });
      const fin = t.finish, mr = fin ? null : m.getMetallicRoughnessTexture()?.getImage();
      const fill = fin ? { r: 255, g: Math.round(fin[0] * 255), b: Math.round(fin[1] * 255) } : { r: 255, g: Math.round(m.getRoughnessFactor() * 255), b: Math.round(m.getMetallicFactor() * 255) };
      sheets.mr.push({ input: await tileOf(sharp, mr, small, pad, fill), left: (t.col + k) * small, top: t.row * small });
    }
  }
  const sheet = (list, T, bg) => sharp({ create: { width: cols * T, height: rows * T, channels: 3, background: bg } }).composite(list).png().toBuffer();
  const tex = async (name, list, T, bg) => doc.createTexture(name).setMimeType('image/png').setImage(new Uint8Array(await sheet(list, T, bg)));
  const mat = doc.createMaterial('atlas').setRoughnessFactor(1).setMetallicFactor(1)
    .setBaseColorTexture(await tex('livery_atlas', sheets.base, tile, { r: 90, g: 90, b: 90 }))
    .setNormalTexture(await tex('atlas_n', sheets.normal, small, FLAT_N))
    .setMetallicRoughnessTexture(await tex('atlas_mr', sheets.mr, small, { r: 255, g: 200, b: 0 }));
  let moved = 0;
  for (const mesh of root.listMeshes()) for (const prim of mesh.listPrimitives()) {
    const t = where.get(prim.getMaterial());
    if (!t) continue;
    const n = prim.getAttribute('POSITION').getCount(), from = prim.getAttribute('TEXCOORD_0')?.getArray(), to = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) {
      const u = from ? from[i * 2] - Math.floor(from[i * 2]) : 0.5, v = from ? from[i * 2 + 1] - Math.floor(from[i * 2 + 1]) : 0.5;
      to[i * 2] = (t.col + pad + (1 - 2 * pad) * u) / cols; to[i * 2 + 1] = (t.row + pad + (1 - 2 * pad) * v) / rows;
    }
    prim.setAttribute('TEXCOORD_0', doc.createAccessor().setType('VEC2').setArray(to).setBuffer(buffer)).setMaterial(mat);
    moved += prim.getIndices().getCount() / 3;
  }
  return moved;
}

// A car drawn longer without oval wheels: x is stretched by `by` everywhere except inside `keep` ([x0, x1] spans,
// the wheels and their arches), which only move. points: arrays of [x, y, z] changed in place.
export function stretchX(x, keep, by) {
  const spans = keep.slice().sort((a, b) => a[0] - b[0]);
  const len = (a, b) => { let l = (b - a) * by; for (const [k0, k1] of spans) { const o = Math.max(0, Math.min(b, k1) - Math.max(a, k0)); l -= o * (by - 1); } return l; };
  return x >= 0 ? len(0, x) : -len(x, 0);
}
