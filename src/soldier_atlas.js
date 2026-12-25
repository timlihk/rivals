// One draw call per soldier: the five materials of the Rocketbox avatar (uniform, head, helmet, pouches,
// knife) are packed at load time into one colour atlas, one normal atlas and a roughness atlas (cloth is matt;
// the dark hard gear - straps, buckles, rubber, the goggle lens - is read from the colour and made smoother), and
// the five skinned primitives are merged into a single skinned mesh with remapped UVs. A white patch in the
// atlas carries vertex-coloured extras (team bands). Material identity and bind height travel with the vertices through skinning. Runs once per page on the shared asset.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { bakeFace } from './soldier_face.js';
import { EYE, HEADS } from './soldier_look_config.js';
import { lookAttribute } from './soldier_look.js';
import { kitGeometry, paintKitPatch } from './soldier_kit.js';

export const ATLAS_W = 2048, ATLAS_H = 2048;
// material name -> [x, y, w, h] in atlas pixels, roughness, colour multiplier (sRGB)
// hard: roughness of that material's dark parts (below GEAR_DARK luminance: webbing buckles, rubber, lens)
export const ATLAS = {
  sm002_body: { rect: [0, 0, 1024, 1024], rough: 0.94, hard: 0.5, col: 0.80 },
  sm002_equipment: { rect: [1024, 0, 1024, 1024], rough: 0.88, hard: 0.42, col: 0.82 },
  sm002_head: { rect: [0, 1024, 512, 512], rough: 0.62, col: 1.0 },
  sm002_helmet: { rect: [512, 1024, 512, 512], rough: 0.86, hard: 0.16, col: 0.80 },
  sm002_combat_knife: { rect: [1024, 1024, 128, 128], rough: 0.45, col: 1.0 },
  white: { rect: [1280, 1024, 64, 64], rough: 0.9, col: 1.0 },
  // the eyeballs' own patch, painted by soldier_face.js (their island of the head sheet, EYE.zoom times larger)
  eye: { rect: [1344, 1024, 2 * EYE.radius * EYE.zoom, 2 * EYE.radius * EYE.zoom], rough: EYE.rough, col: 1.0 },
  // carried kit (pack, pouches, scarf, knee pads), painted by soldier_kit.js
  kit: { rect: [1024, 1216, 512, 320], rough: 0.92, col: 1.0 },
};
const ROUGH_DIV = 4; // roughness atlas is ATLAS / 4
const GEAR_DARK = [0.07, 0.17]; // luminance (0..1): fully hard gear below the first, cloth above the second

// Atlas UV of a material-local UV (u, v in 0..1).
export function atlasUV(name, u, v, out) {
  const r = ATLAS[name].rect;
  out.x = (r[0] + u * r[2]) / ATLAS_W;
  out.y = (r[1] + v * r[3]) / ATLAS_H;
  return out;
}

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
}

function tex(c, srgb) {
  const t = new THREE.CanvasTexture(c);
  t.flipY = false; // glTF UV convention
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  t.anisotropy = 8;
  return t;
}

// Roughness of the dark hard gear, read from the colour atlas at the roughness atlas's resolution.
// k: atlas scale (texture_tier.js); rectangles are in full-size atlas pixels.
function hardGear(cc, rc, rough, k) {
  const W = rough.width, H = rough.height, small = canvas(W, H), sc = small.getContext('2d', { willReadFrequently: true });
  sc.drawImage(cc.canvas, 0, 0, W, H);
  const d = k / ROUGH_DIV;
  for (const name of Object.keys(ATLAS)) {
    const a = ATLAS[name];
    if (a.hard === undefined) continue;
    const x = Math.round(a.rect[0] * d), y = Math.round(a.rect[1] * d), w = Math.max(1, Math.round(a.rect[2] * d)), h = Math.max(1, Math.round(a.rect[3] * d));
    const col = sc.getImageData(x, y, w, h).data, out = rc.getImageData(x, y, w, h), o = out.data;
    for (let i = 0; i < col.length; i += 4) {
      const lum = (col[i] * 0.299 + col[i + 1] * 0.587 + col[i + 2] * 0.114) / 255;
      const t = Math.min(1, Math.max(0, (lum - GEAR_DARK[0]) / (GEAR_DARK[1] - GEAR_DARK[0])));
      const g = Math.round((a.hard + (a.rough - a.hard) * t * t * (3 - 2 * t)) * 255);
      o[i] = o[i + 1] = o[i + 2] = g;
    }
    rc.putImageData(out, x, y);
  }
}

// Smooth deterministic 2D value noise for the baked material break-up (no room random).
function lattice(ix, iy) {
  let h = Math.imul(ix, 374761393) + Math.imul(iy, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}
function vnoise(x, y) {
  const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
  const a = lattice(ix, iy), b = lattice(ix + 1, iy), c = lattice(ix, iy + 1), d = lattice(ix + 1, iy + 1);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

// Bakes mid-scale roughness break-up into the cloth and helmet cover pixels of the roughness atlas
// (hard gear below 0.55 stays as authored): worn glossy patches and matte dust pockets at 5-15 cm
// scale survive mip filtering, and cost no fragment work on any tier.
function bakeClothRoughness(rc, k) {
  const d = k / ROUGH_DIV;
  for (const name of ['sm002_body', 'sm002_equipment', 'sm002_helmet']) {
    const a = ATLAS[name];
    const x = Math.round(a.rect[0] * d), y = Math.round(a.rect[1] * d);
    const w = Math.max(1, Math.round(a.rect[2] * d)), h = Math.max(1, Math.round(a.rect[3] * d));
    const img = rc.getImageData(x, y, w, h), o = img.data;
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const p = (j * w + i) * 4, g = o[p] / 255;
      if (g < 0.55) continue;
      const u = i / w, v = j / h;
      const n = vnoise(u * 13 + 1.7, v * 13 + 3.1) * 0.6 + vnoise(u * 31 + 0.4, v * 31 + 5.2) * 0.4;
      o[p] = o[p + 1] = o[p + 2] = Math.max(0, Math.min(255, Math.round(g * (1 + (n - 0.5) * 0.26) * 255)));
    }
    rc.putImageData(img, x, y);
  }
}


// Head sheet: skin, hair, lips and eyes want different roughnesses. The source sheet has only one
// (0.62); a per-pixel pass on the roughness atlas restores the oil sheen of skin and the wet
// highlight of eyes and goggle lenses, using the colour sheet to tell them apart.
function bakeHeadMaterial(cc, rc, k, rect = ATLAS.sm002_head.rect) {
  const W = rc.canvas.width, H = rc.canvas.height, d = k / ROUGH_DIV;
  const a = { rect, rough: ATLAS.sm002_head.rough };
  const x = Math.round(a.rect[0] * d), y = Math.round(a.rect[1] * d);
  const w = Math.max(1, Math.round(a.rect[2] * d)), h = Math.max(1, Math.round(a.rect[3] * d));
  const sc = document.createElement('canvas'); sc.width = W; sc.height = H;
  const sg = sc.getContext('2d', { willReadFrequently: true }); sg.drawImage(cc.canvas, 0, 0, W, H);
  const col = sg.getImageData(x, y, w, h).data, out = rc.getImageData(x, y, w, h), o = out.data;
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const p = (j * w + i) * 4;
    const r = col[p] / 255, g = col[p + 1] / 255, b = col[p + 2] / 255;
    const lum = r * .299 + g * .587 + b * .114;
    const u = i / w, v = j / h, n = vnoise(u * 9 + 2.3, v * 9 + 4.1);
    const face = u > 0.18 && u < 0.66 && v > 0.06 && v < 0.46;
    const skin = r > g * 1.06 && g >= b * 0.9 && lum > 0.04 && lum < 0.85;
    const sat = Math.max(r, g, b) - Math.min(r, g, b);
    let rough = a.rough;
    if (v < 0.22 && lum < 0.36) rough = 0.80 + (n - 0.5) * 0.08;          // hair
    else if (face && lum < 0.05) rough = 0.31;                            // brows, lashes, pupils
    else if (skin) {
      // Skin keeps a satin broad highlight; the brighter high points (nose, cheek, forehead) read a
      // touch oilier than the jaw and neck.
      rough = 0.60 + (n - 0.5) * 0.14 - 0.05 * Math.min(1, Math.max(0, (lum - 0.2) / 0.11));
    } else if (v > 0.45) rough = lum < 0.30 ? 0.20 : 0.78;                // goggle lens / headset / strap
    else if (face && sat < 0.05 && lum > 0.2) rough = 0.34;               // eye whites
    else rough = a.rough + (n - 0.5) * 0.10;
    const g8 = Math.max(0, Math.min(255, Math.round(rough * 255)));
    o[p] = o[p + 1] = o[p + 2] = g8;
  }
  rc.putImageData(out, x, y);
}

// Atlas canvas sizes at scale k: [colour/normal w, h, roughness w, h].
export function atlasSize(k = 1) {
  const W = Math.max(1, Math.round(ATLAS_W * k)), H = Math.max(1, Math.round(ATLAS_H * k));
  return [W, H, Math.max(1, Math.round(W / ROUGH_DIV)), Math.max(1, Math.round(H / ROUGH_DIV))];
}

// The other men's head islands (HEADS): colour from the faces sheet (the soldier's own face again where there is
// none), relief from the soldier's own head sheet, which has the same layout.
export const headSlotRect = (i) => [HEADS.slots[i][0], HEADS.slots[i][1], HEADS.tile[0], HEADS.tile[0]];
function drawHeadSlots(cc, nc, rc, k, faces) {
  const [tw, th] = HEADS.tile, h = ATLAS.sm002_head.rect, d = k / ROUGH_DIV, px = Math.round;
  const g = px(ATLAS.sm002_head.rough * 255);
  HEADS.slots.forEach(([sx, sy], i) => {
    cc.fillStyle = '#000'; cc.fillRect(px(sx * k), px(sy * k), px(tw * k), px(tw * k));
    if (faces) cc.drawImage(faces, (i % HEADS.cols) * tw, Math.floor(i / HEADS.cols) * th, tw, th, px(sx * k), px(sy * k), px(tw * k), px(th * k));
    else cc.drawImage(cc.canvas, px(h[0] * k), px(h[1] * k), px(tw * k), px(th * k), px(sx * k), px(sy * k), px(tw * k), px(th * k));
    nc.drawImage(nc.canvas, px(h[0] * k), px(h[1] * k), px(tw * k), px(th * k), px(sx * k), px(sy * k), px(tw * k), px(th * k));
    rc.fillStyle = `rgb(${g},${g},${g})`;
    rc.fillRect(px(sx * d), px(sy * d), Math.max(1, px(tw * d)), Math.max(1, px(tw * d)));
  });
}

// colour / normal / roughness atlas canvases from the source materials, at scale k (1 = 2048x2048).
// faces: the decoded faces sheet (HEADS.file) or null.
export function buildAtlasCanvases(mats, k = 1, faces = null) {
  const [W, H, RW, RH] = atlasSize(k);
  const col = canvas(W, H), nor = canvas(W, H), rough = canvas(RW, RH);
  const R = { willReadFrequently: true };
  const cc = col.getContext('2d', R), nc = nor.getContext('2d', R), rc = rough.getContext('2d', R);
  cc.imageSmoothingQuality = nc.imageSmoothingQuality = 'high';
  nc.fillStyle = 'rgb(128,128,255)'; nc.fillRect(0, 0, W, H);
  const d = k / ROUGH_DIV;
  for (const name of Object.keys(ATLAS)) {
    const a = ATLAS[name], m = mats[name];
    const [x, y, w, h] = a.rect.map((v) => Math.round(v * k));
    if (m && m.map) cc.drawImage(m.map.image, x, y, w, h);
    else { cc.fillStyle = '#fff'; cc.fillRect(x, y, w, h); }
    if (a.col < 1) { cc.fillStyle = `rgba(0,0,0,${1 - a.col})`; cc.fillRect(x, y, w, h); }
    if (m && m.normalMap) nc.drawImage(m.normalMap.image, x, y, w, h);
    const g = Math.round(a.rough * 255);
    rc.fillStyle = `rgb(${g},${g},${g})`;
    rc.fillRect(Math.round(a.rect[0] * d), Math.round(a.rect[1] * d), Math.max(1, Math.round(a.rect[2] * d)), Math.max(1, Math.round(a.rect[3] * d)));
  }
  paintKitPatch(cc, rc, ATLAS.kit.rect, k, ROUGH_DIV);
  drawHeadSlots(cc, nc, rc, k, faces);
  hardGear(cc, rc, rough, k);
  bakeClothRoughness(rc, k);
  bakeHeadMaterial(cc, rc, k);
  bakeFace(cc, nc, rc, ATLAS.sm002_head.rect, ATLAS.eye.rect, k, ROUGH_DIV);
  HEADS.slots.forEach((_, i) => { bakeHeadMaterial(cc, rc, k, headSlotRect(i)); bakeFace(cc, nc, rc, headSlotRect(i), null, k, ROUGH_DIV); });
  return { map: col, normalMap: nor, roughnessMap: rough };
}

function buildAtlases(mats, k, faces) {
  const c = buildAtlasCanvases(mats, k, faces);
  return { map: tex(c.map, true), normalMap: tex(c.normalMap, false), roughnessMap: tex(c.roughnessMap, false) };
}

// Source materials of the avatar's skinned primitives, by name.
export function soldierSourceMaterials(scene) {
  const mats = {};
  scene.traverse((o) => { if (o.isSkinnedMesh && ATLAS[o.material.name]) mats[o.material.name] = o.material; });
  return mats;
}

// Closes the decoder bitmaps of the source materials once the atlas holds their pixels.
export function closeSourceImages(mats) {
  const originals = new Set(Object.values(mats).flatMap(m => Object.values(m).filter(t => t?.isTexture).map(t => t.image)));
  for (const image of originals) image?.close?.();
}

// Puts new atlas canvases into the merged material's textures (WebGL2 storage is immutable, so a size
// change frees the old GPU copy first; three uploads the new canvas on the next draw).
export function swapAtlasCanvases(material, canvases) {
  for (const slot of ['map', 'normalMap', 'roughnessMap']) {
    const t = material[slot];
    if (!t || !canvases[slot]) continue;
    t.dispose();
    t.image = canvases[slot];
    t.needsUpdate = true;
  }
}

// Downscaled copies of the material's current atlas canvases (no source images needed).
export function shrinkAtlasCanvases(material, k) {
  const [W, H, RW, RH] = atlasSize(k), out = {};
  for (const [slot, w, h] of [['map', W, H], ['normalMap', W, H], ['roughnessMap', RW, RH]]) {
    const src = material[slot]?.image;
    if (!src) continue;
    const c = canvas(w, h), g = c.getContext('2d');
    g.imageSmoothingQuality = 'high';
    g.drawImage(src, 0, 0, w, h);
    out[slot] = c;
  }
  return out;
}

// Three flags and bind height, packed into the space previously used by white vertex colours.
// Model space in this GLB is Z up. The band vertices have already been returned to that same space.
export function kitAttribute(name, pos) {
  const attr = new THREE.Uint8BufferAttribute(new Uint8Array(pos.count * 4), 4, true);
  for (let i = 0; i < pos.count; i++) {
    attr.setXYZW(i, Number(name === 'sm002_equipment'), Number(name === 'sm002_helmet'),
      Number(name === 'sm002_head'), THREE.MathUtils.clamp(pos.getZ(i) / 2, 0, 1));
  }
  return attr;
}

// Limb-region weights for the look shaders: x sleeve (upper arm / forearm), y glove (hand and fingers),
// z thigh, w shin. Summed from the bind skin weights so each cloth part can carry its own wear and fold detail.
const PART_BONES = [
  { flag: 0, test: (n) => /UpperArm$|Forearm$/.test(n) },
  { flag: 1, test: (n) => /_Hand$|Finger/.test(n) },
  { flag: 2, test: (n) => /_Thigh$/.test(n) },
  { flag: 3, test: (n) => /_Calf$/.test(n) },
];
export function partAttribute(g, bones) {
  const si = g.attributes.skinIndex, sw = g.attributes.skinWeight, out = new Uint8Array(sw.count * 4);
  const cls = bones.map((b) => PART_BONES.map((p) => p.test(b.name) ? 1 : 0));
  for (let i = 0; i < sw.count; i++) {
    const sum = [0, 0, 0, 0];
    for (let n = 0; n < 4; n++) {
      const w = sw.getComponent(i, n), c = cls[si.getComponent(i, n)];
      if (c && w > 0) for (let k = 0; k < 4; k++) sum[k] += c[k] * w;
    }
    out[i * 4] = Math.round(Math.min(1, sum[0]) * 255);
    out[i * 4 + 1] = Math.round(Math.min(1, sum[1]) * 255);
    out[i * 4 + 2] = Math.round(Math.min(1, sum[2]) * 255);
    out[i * 4 + 3] = Math.round(Math.min(1, sum[3]) * 255);
  }
  return new THREE.Uint8BufferAttribute(out, 4, true);
}

// The eyeballs: vertices carried by an eye bone. Their island of the head sheet maps onto the eye patch.
export function eyeVertices(g, bones) {
  const si = g.attributes.skinIndex, sw = g.attributes.skinWeight, out = new Uint8Array(sw.count);
  const eye = bones.map((b) => EYE.bones.test(b.name));
  for (let i = 0; i < sw.count; i++) {
    let w = 0;
    for (let n = 0; n < 4; n++) if (eye[si.getComponent(i, n)]) w += sw.getComponent(i, n);
    out[i] = w > EYE.weight ? 1 : 0;
  }
  return out;
}
// head-sheet UV of an eye vertex -> UV inside the eye patch (0..1)
export function eyeUV(u, v) {
  const d = 2 * EYE.radius, c = (x) => Math.min(1, Math.max(0, x));
  return [c(0.5 + (u * 512 - EYE.centre[0]) / d), c(0.5 + (v * 512 - EYE.centre[1]) / d)];
}

// Merges the avatar's skinned primitives in place. Returns the merged SkinnedMesh; its geometry's
// userData.ranges maps material name -> [first index, index count].
export function mergeSoldier(scene, k = 1, faces = null) {
  const meshes = [], mats = {};
  scene.traverse((o) => { if (o.isSkinnedMesh && ATLAS[o.material.name]) meshes.push(o); });
  if (!meshes.length) throw new Error('Soldier model: no skinned meshes to merge');
  const bones = meshes[0].skeleton.bones;
  const geos = [], ranges = {}, uv = new THREE.Vector2();
  let first = 0;
  for (const m of meshes) {
    mats[m.material.name] = m.material;
    const g = m.geometry.clone();
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'skinIndex', 'skinWeight'].includes(k)) g.deleteAttribute(k);
    const t = g.attributes.uv;
    const sheetUV = t.clone(); // the sheet's own UVs, before the atlas remap (islands are told apart in them)
    const eyes = m.material.name === 'sm002_head' ? eyeVertices(g, m.skeleton.bones) : null;
    for (let i = 0; i < t.count; i++) {
      if (eyes && eyes[i]) atlasUV('eye', ...eyeUV(t.getX(i), t.getY(i)), uv);
      else atlasUV(m.material.name, t.getX(i), t.getY(i), uv);
      t.setXY(i, uv.x, uv.y);
    }
    g.setAttribute('look', lookAttribute(g, m.material.name, sheetUV));
    // The atlas alone cannot distinguish a dark patch of cloth from a boot or a buckle.
    g.setAttribute('kit', kitAttribute(m.material.name, g.attributes.position));
    // team paint (soldier_team.js / soldier_team_shader.js): rgb team colour, a paint weight; zero = none
    g.setAttribute('team', new THREE.Float32BufferAttribute(new Float32Array(t.count * 4), 4));
    g.setAttribute('part', partAttribute(g, bones));
    ranges[m.material.name] = [first, g.index.count];
    first += g.index.count;
    geos.push(g);
  }
  // carried kit: placed on the body's own surface in the bind pose, then returned to the mesh's space
  {
    const src = meshes[0], n = geos.reduce((s, g) => s + g.attributes.position.count, 0), P = new Float32Array(n * 3), v = new THREE.Vector3();
    let at = 0;
    for (const g of geos) for (let i = 0; i < g.attributes.position.count; i++) { v.fromBufferAttribute(g.attributes.position, i).applyMatrix4(src.bindMatrix).toArray(P, at); at += 3; }
    const kit = kitGeometry(geos[0], P, src.skeleton, (u, w, out) => atlasUV('kit', u, w, out));
    const inv = new THREE.Matrix4().copy(src.bindMatrix).invert();
    kit.attributes.position.applyMatrix4(inv); kit.attributes.normal.applyNormalMatrix(new THREE.Matrix3().getNormalMatrix(inv));
    ranges.kit = [first, kit.index.count];
    geos.push(kit);
  }
  const merged = mergeGeometries(geos, false);
  if (!merged) throw new Error('Soldier model: could not merge the avatar meshes');
  merged.userData.ranges = ranges;
  const A = buildAtlases(mats, k, faces);
  closeSourceImages(mats);
  const mat = new THREE.MeshStandardMaterial({
    name: 'soldier_atlas', roughness: 1, metalness: 0, envMapIntensity: 0.85, ...A,
  });
  const src = meshes[0];
  const mesh = new THREE.SkinnedMesh(merged, mat);
  mesh.name = 'soldier-body';
  mat.userData.atlasScale = k;
  mesh.bind(src.skeleton, src.bindMatrix);
  src.parent.add(mesh);
  for (const m of meshes) m.parent.remove(m);
  return mesh;
}
