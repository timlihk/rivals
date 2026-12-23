// Texture atlas for the real-weapon pipeline: packs every opaque material's base colour, normal and
// occlusion/roughness/metal maps into ONE material with three atlas textures (base, normal, ORM = R occlusion,
// G roughness, B metalness, the glTF layout), remapping TEXCOORD_0 into each material's cell. Material
// factors are baked into the pixels. Blended materials (lenses) and materials whose UVs leave [0, 1] (tiling)
// are left as they are.
import { sharp, fn } from './weapon-asset-lib.mjs';

const PAD = 4; // texels of edge padding around each cell (copied edge pixels), against mip bleeding

// Surface area of the primitives using each material (world units), the weight of its atlas cell.
function areas(doc) {
  const out = new Map(), a = [0, 0, 0], b = [0, 0, 0], c = [0, 0, 0];
  for (const mesh of doc.getRoot().listMeshes()) for (const p of mesh.listPrimitives()) {
    const pos = p.getAttribute('POSITION'), idx = p.getIndices(), n = idx ? idx.getCount() : pos.getCount();
    let s = 0;
    for (let i = 0; i < n; i += 3) {
      pos.getElement(idx ? idx.getScalar(i) : i, a); pos.getElement(idx ? idx.getScalar(i + 1) : i + 1, b); pos.getElement(idx ? idx.getScalar(i + 2) : i + 2, c);
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
      s += Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2;
    }
    const m = p.getMaterial();
    out.set(m, (out.get(m) || 0) + s);
  }
  return out;
}

// True when every TEXCOORD_0 of the material lies in [0, 1], after folding islands that were placed in
// other whole UV tiles (u in 1..2 etc., reusing the same texture under repeat wrapping) back into the unit
// square triangle by triangle. False when a triangle really spans a tile border (tiling texture).
function uvInUnit(doc, mat) {
  const v = [0, 0], prims = [];
  for (const mesh of doc.getRoot().listMeshes()) for (const p of mesh.listPrimitives()) if (p.getMaterial() === mat) prims.push(p);
  let fold = false;
  for (const p of prims) {
    const uv = p.getAttribute('TEXCOORD_0');
    if (!uv) return false;
    for (let i = 0; i < uv.getCount(); i++) { uv.getElement(i, v); if (v[0] < -0.01 || v[0] > 1.01 || v[1] < -0.01 || v[1] > 1.01) fold = true; }
  }
  if (!fold) return true;
  const T = [[0, 0], [0, 0], [0, 0]];
  for (const p of prims) { // check first, edit only if every triangle fits one tile
    const uv = p.getAttribute('TEXCOORD_0'), idx = p.getIndices(), n = idx ? idx.getCount() : uv.getCount();
    for (let t = 0; t < n; t += 3) {
      for (let k = 0; k < 3; k++) uv.getElement(idx ? idx.getScalar(t + k) : t + k, T[k]);
      for (let c = 0; c < 2; c++) { const lo = Math.min(T[0][c], T[1][c], T[2][c]), hi = Math.max(T[0][c], T[1][c], T[2][c]); if (hi - Math.floor(lo + 1e-4) > 1.002) return false; }
    }
  }
  for (const p of prims) {
    fn.unweldPrimitive(p);
    const uv = p.getAttribute('TEXCOORD_0').clone(); p.setAttribute('TEXCOORD_0', uv);
    for (let t = 0; t < uv.getCount(); t += 3) {
      for (let k = 0; k < 3; k++) uv.getElement(t + k, T[k]);
      const fu = Math.floor(Math.min(T[0][0], T[1][0], T[2][0]) + 1e-4), fv = Math.floor(Math.min(T[0][1], T[1][1], T[2][1]) + 1e-4);
      for (let k = 0; k < 3; k++) uv.setElement(t + k, [Math.min(1, Math.max(0, T[k][0] - fu)), Math.min(1, Math.max(0, T[k][1] - fv))]);
    }
  }
  return true;
}

// Slice-and-dice treemap of weights into the unit square, alternating the split direction.
function treemap(items, x, y, w, h, out) {
  if (items.length === 1) { out.push({ ...items[0], x, y, w, h }); return out; }
  const total = items.reduce((s, it) => s + it.weight, 0);
  let acc = 0, k = 0;
  while (k < items.length - 1 && acc + items[k].weight <= total / 2) acc += items[k++].weight;
  if (k === 0) { acc = items[0].weight; k = 1; }
  const f = acc / total;
  if (w >= h) { treemap(items.slice(0, k), x, y, w * f, h, out); treemap(items.slice(k), x + w * f, y, w * (1 - f), h, out); }
  else { treemap(items.slice(0, k), x, y, w, h * f, out); treemap(items.slice(k), x, y + h * f, w, h * (1 - f), out); }
  return out;
}

async function rawOf(tex, w, h, fill) {
  if (!tex) return { data: Buffer.alloc(w * h * 4).fill(Buffer.from(fill)), w, h };
  const data = await sharp(Buffer.from(tex.getImage())).resize(w, h, { fit: 'fill' }).ensureAlpha().raw().toBuffer();
  return { data, w, h };
}

// One cell's three layers (raw RGBA, w x h): factors baked in.
async function cellLayers(m, w, h) {
  const bf = m.getBaseColorFactor().map((v) => v), rf = m.getRoughnessFactor(), mf = m.getMetallicFactor();
  const lin2srgb = (x) => (x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055);
  const base = await rawOf(m.getBaseColorTexture(), w, h, [255, 255, 255, 255]);
  // the base colour factor is linear, the texture sRGB: scale in linear space
  const toLin = (s) => (s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4);
  for (let i = 0; i < base.data.length; i += 4) for (let k = 0; k < 3; k++) base.data[i + k] = Math.round(255 * lin2srgb(toLin(base.data[i + k] / 255) * bf[k]));
  const nor = await rawOf(m.getNormalTexture(), w, h, [128, 128, 255, 255]);
  const mr = await rawOf(m.getMetallicRoughnessTexture(), w, h, [255, 255, 255, 255]);
  const ao = m.getOcclusionTexture() && m.getOcclusionTexture() !== m.getMetallicRoughnessTexture() ? await rawOf(m.getOcclusionTexture(), w, h, [255, 255, 255, 255]) : null;
  const orm = Buffer.alloc(w * h * 4);
  for (let i = 0; i < orm.length; i += 4) {
    orm[i] = ao ? ao.data[i] : (m.getOcclusionTexture() ? mr.data[i] : 255);
    orm[i + 1] = Math.round(mr.data[i + 1] * rf); orm[i + 2] = Math.round(mr.data[i + 2] * mf); orm[i + 3] = 255;
  }
  return [base, nor, { data: orm, w, h }];
}

// Builds the atlas at size S (px). Returns the new material.
export async function atlas(doc, S) {
  const root = doc.getRoot(), A = areas(doc);
  const mats = root.listMaterials().filter((m) => A.get(m) && m.getAlphaMode() !== 'BLEND' && uvInUnit(doc, m));
  if (!mats.length) return null;
  const items = mats.map((m) => ({ m, weight: A.get(m) })).sort((a, b) => b.weight - a.weight);
  const cells = treemap(items, 0, 0, 1, 1, []);
  const layers = [[], [], []];
  for (const c of cells) {
    const x0 = Math.round(c.x * S), y0 = Math.round(c.y * S), x1 = Math.round((c.x + c.w) * S), y1 = Math.round((c.y + c.h) * S);
    const w = Math.max(1, x1 - x0 - 2 * PAD), h = Math.max(1, y1 - y0 - 2 * PAD);
    const ls = await cellLayers(c.m, w, h);
    for (let k = 0; k < 3; k++) {
      const padded = await sharp(ls[k].data, { raw: { width: w, height: h, channels: 4 } })
        .extend({ top: PAD, bottom: PAD, left: PAD, right: PAD, extendWith: 'copy' }).raw().toBuffer();
      layers[k].push({ input: padded, raw: { width: w + 2 * PAD, height: h + 2 * PAD, channels: 4 }, left: x0, top: y0 });
    }
    c.uv = [(x0 + PAD) / S, (y0 + PAD) / S, w / S, h / S];
  }
  const canvas = (bg) => sharp({ create: { width: S, height: S, channels: 4, background: bg } });
  const png = async (k, bg) => canvas(bg).composite(layers[k]).png().toBuffer();
  const out = doc.createMaterial('atlas').setMetallicFactor(1).setRoughnessFactor(1);
  out.setBaseColorTexture(doc.createTexture('base').setImage(await png(0, '#808080')).setMimeType('image/png'));
  out.setNormalTexture(doc.createTexture('normal').setImage(await png(1, { r: 128, g: 128, b: 255, alpha: 1 })).setMimeType('image/png'));
  const orm = doc.createTexture('orm').setImage(await png(2, { r: 255, g: 200, b: 0, alpha: 1 })).setMimeType('image/png');
  out.setMetallicRoughnessTexture(orm).setOcclusionTexture(orm);
  // remap UVs (clone shared accessors first so each material's cell applies once)
  const cellOf = new Map(cells.map((c) => [c.m, c.uv]));
  const done = new Set(), v = [0, 0];
  for (const mesh of root.listMeshes()) for (const p of mesh.listPrimitives()) {
    const uvc = cellOf.get(p.getMaterial());
    if (!uvc) continue;
    let uv = p.getAttribute('TEXCOORD_0');
    if (done.has(uv) || uv.listParents().filter((x) => x !== root).length > 1) { uv = uv.clone(); p.setAttribute('TEXCOORD_0', uv); }
    for (let i = 0; i < uv.getCount(); i++) { uv.getElement(i, v); uv.setElement(i, [uvc[0] + v[0] * uvc[2], uvc[1] + v[1] * uvc[3]]); }
    done.add(uv);
    p.setMaterial(out);
  }
  return out;
}
