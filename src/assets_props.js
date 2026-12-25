// Poly Haven 3D prop models (CC0, see assets/CREDITS.md), embedded by the build as .glb bytes.
// loadPropAssets() parses the selected map's files into per-material geometries; placeProp() then
// drops scaled copies into the static WorldBuilder so props merge into the same few draw calls as
// the rest of the level. If a model is missing or fails to parse, hasProp() is false and the map
// builders fall back to their procedural versions. Regenerate the files with tools/fetch-props.mjs.
import { leafEdge } from './leaf_edge.js';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { withAO } from './materials.js';
import { gunzipSync } from 'three/addons/libs/fflate.module.js';
import { queueProp, previewMaterial } from './asset_prop_preview.js';
import { embeddedBlob } from './asset_embed.js';
import { photoAnisotropy, texScale } from './config_render.js';
import { scaledSize } from './texture_tier.js';

// key -> [glb bytes, optional node-name filter (a file can hold several variants)]
const FILES = {
  barrel_blue: ['props/barrel_blue.glb'], barrel_red: ['props/barrel_red.glb'], barrier: ['props/barrier.glb'], tyre: ['props/tyre.glb'],
  car_covered: ['props/car_covered.glb'], wine_barrel: ['props/wine_barrel.glb'],
  shutter: ['props/shutter.glb', 'rollershutter_door'], shutter_graffiti: ['props/shutter.glb', 'rollershutter_door_graffiti'],
  lifebuoy: ['props/lifebuoy.glb'], buoy: ['props/buoy.glb'], jerrycan: ['props/jerrycan.glb'], cement_bag: ['props/cement_bag.glb'],
  weed_a: ['props/weed.glb', 'weed_plant_02_a_LOD0'], weed_b: ['props/weed.glb', 'weed_plant_02_b_LOD0'], weed_c: ['props/weed.glb', 'weed_plant_02_c_LOD0'],
  weed_d: ['props/weed.glb', 'weed_plant_02_d_LOD0'], weed_e: ['props/weed.glb', 'weed_plant_02_e_LOD0'],
  shrub: ['props/shrub.glb'], trashbag: ['props/trashbag.glb'], rock: ['props/rock.glb'], // real-world scale: 7 cm weeds, 21 cm shrub, 3 cm stone
  // Hillside School (src/school_models.js)
  school_desk: ['props/school_desk.glb'], school_chair: ['props/school_chair.glb'], ceiling_fan: ['props/ceiling_fan.glb'],
  fire_ext: ['props/fire_ext.glb'], wet_sign: ['props/wet_sign.glb'], football: ['props/football.glb', 'football_inflated'],
  cardboard_box: ['props/cardboard_box.glb'], pot_plant: ['props/pot_plant.glb'],
  // Old Town (src/town_models.js; the 'props-town' pack)
  town_cafe: ['props/town_cafe.glb'],
  town_urn: ['props/town_plant_a.glb', 'potted_plant_01_pot'], town_urn_stem: ['props/town_plant_a.glb', 'potted_plant_01_stem'],
  town_urn_leaves: ['props/town_plant_a.glb', 'potted_plant_01_leaves'],
  town_bowl: ['props/town_plant_b.glb', 'potted_plant_02_pot'], town_bowl_leaves: ['props/town_plant_b.glb', 'potted_plant_02_leaves'],
  town_claypot: ['props/town_claypot.glb'],
  town_aircon: ['props/town_aircon.glb', 'exterior_aircon_unit'], town_aircon_old: ['props/town_aircon.glb', 'exterior_aircon_unit_rusted'],
  town_bins: ['props/town_bins.glb'], town_broom: ['props/town_broom.glb'], town_bucket: ['props/town_bucket.glb'],
  town_ladder: ['props/town_ladder.glb'], town_basket: ['props/town_basket.glb'], town_stool: ['props/town_stool.glb'],
  town_cabinet: ['props/town_cabinet.glb'], town_chair: ['props/town_chair.glb'], town_bench: ['props/town_bench.glb'],
  town_drawers: ['props/town_drawers.glb'],
  // Scene pass (src/scene_props.js; the pack-only 'scene_kit', 'scene_street' and 'scene_works' groups)
  
  sc_chalkboard: ['props/sc_chalkboard.glb'], sc_crate_b: ['props/sc_crate_b.glb'], 
  sc_generator: ['props/sc_generator.glb'], sc_handtruck: ['props/sc_handtruck.glb'], 
  sc_ibc: ['props/sc_ibc.glb'], sc_jerry: ['props/sc_jerry.glb'], sc_ladder: ['props/sc_ladder.glb'], sc_lpg: ['props/sc_lpg.glb'],
  sc_planter: ['props/sc_planter.glb'], sc_propane: ['props/sc_propane.glb'], sc_rim: ['props/sc_rim.glb'],
  sc_toolcart: ['props/sc_toolcart.glb'], sc_toolchest: ['props/sc_toolchest.glb'],
  sc_utilbox_a: ['props/sc_utilbox_a.glb'], sc_utilbox_b: ['props/sc_utilbox_b.glb'], sc_wateringcan: ['props/sc_wateringcan.glb'],
  sc_welder: ['props/sc_welder.glb'], sc_woodcrate: ['props/sc_woodcrate.glb'],
  // Round 4 map pass (the pack-only 'f4trees' group): the scanned tree strip of src/tree_impostor.js
  f4_canopy: ['props/f4_canopy.glb'], f4_canopy_lite: ['props/f4_canopy_lite.glb'],
  // Round 4 props pass (pack-only groups 'f4peak', 'f4school'): vehicles of src/vehicle_models.js
  f4_tree_a: ['props/f4_tree_a.glb'], f4_tree_b: ['props/f4_tree_b.glb'], f4_palm: ['props/f4_palm.glb'],
  f4_chair: ['props/f4_chair.glb'],
  // Round 7, The Peak (pack-only group 'f7peak'): granite boulders of src/peak_boulders.js
  f7_boulder_a: ['props/f7_boulder_a.glb'], f7_boulder_b: ['props/f7_boulder_b.glb'],
  f4_taxi: ['props/f4_taxi.glb'], f4_minibus: ['props/f4_minibus.glb'], f4_bus: ['props/f4_bus.glb'], f4_coach: ['props/f4_coach.glb'],
  // Round 6 (pack-only group 'f4town'): Old Town's hatchback (three paints in one atlas)
  f4_hatch: ['props/f4_hatch.glb'],
  // Nam Wai's village things (src/namwai_village.js; the pack-only 'village' group): one file with one material
  // (tools/city/village_pack.sh), a node a thing, so a square of the map draws all of them as one mesh
  sc_bike: ['props/sc_village.glb', 'bike'], sc_aircon: ['props/sc_village.glb', 'aircon'], sc_aircon_old: ['props/sc_village.glb', 'aircon_old'], sc_cement: ['props/sc_village.glb', 'cement'],
  sc_bucket: ['props/sc_village.glb', 'bucket'], sc_broom: ['props/sc_village.glb', 'broom'], sc_tyre: ['props/sc_village.glb', 'tyre'], sc_box: ['props/sc_village.glb', 'box'], sc_vcrate: ['props/sc_village.glb', 'vcrate'],
  sc_vpcrate: ['props/sc_village.glb', 'crate'], sc_vjerry: ['props/sc_village.glb', 'jerry'], sc_vlpg: ['props/sc_village.glb', 'lpg'], sc_vchest: ['props/sc_village.glb', 'toolchest'],
};

const PROPS = new Map(); // key -> { parts: [{ geo, mat }], box: THREE.Box3 }
const _m = new THREE.Matrix4(), _r = new THREE.Matrix4(), _t = new THREE.Matrix4(), _s = new THREE.Vector3();
const _e = new THREE.Euler(0, 0, 0, 'YXZ'), _box = new THREE.Box3(), _v = new THREE.Vector3();

function parseGlb(bytes) {
  const buf = bytes;
  return new Promise((resolve, reject) => new GLTFLoader().parse(buf, '', resolve, reject));
}

// Float position/normal/uv only, with the node transform baked in, so copies merge with each other.
function bakeGeometry(mesh) {
  const src = mesh.geometry, g = new THREE.BufferGeometry();
  for (const name of ['position', 'normal', 'uv']) {
    const a = src.getAttribute(name);
    if (!a) return null;
    const out = new Float32Array(a.count * a.itemSize);
    for (let i = 0; i < a.count; i++) for (let k = 0; k < a.itemSize; k++) out[i * a.itemSize + k] = a.getComponent(i, k);
    g.setAttribute(name, new THREE.BufferAttribute(out, a.itemSize));
  }
  const idx = src.index ? Array.from(src.index.array) : [...Array(src.getAttribute('position').count).keys()];
  g.setIndex(idx);
  g.applyMatrix4(mesh.matrixWorld);
  return g;
}

// A transmissive material (glTF KHR_materials_transmission: the generator's gauge glass) makes three.js draw the
// whole opaque scene a second time into its own target, every frame the part is in view: on the Port that one
// small pane was the 2 to 4 ms the scene pass's clutter cost on High. A prop's glass is an ordinary blended pane.
export const PROP_GLASS = Object.freeze({ opacity: 0.35 });
export function plainGlass(mat) {
  if (!(mat.transmission > 0)) return mat;
  mat.transmission = 0;
  mat.transmissionMap = null;
  mat.thickness = 0;
  mat.transparent = true;
  mat.opacity = PROP_GLASS.opacity;
  mat.depthWrite = false;
  return mat;
}

function prepareMaterial(mat, aniso) {
  plainGlass(mat);
  for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap']) if (mat[k]) mat[k].anisotropy = aniso;
  mat.side = mat.alphaTest > 0 ? THREE.DoubleSide : THREE.FrontSide; // alpha-cut leaves are single cards
  // leaf edges resolved per sample where the target is multisampled (the high preset); the plain cut elsewhere
  return mat.alphaTest > 0 ? withAO(mat, 'pbr-cutout', leafEdge(mat)) : withAO(mat, 'pbr');
}

function buildProp(gltf, nodeName, aniso) {
  gltf.scene.updateMatrixWorld(true);
  const byMat = new Map();
  gltf.scene.traverse((o) => {
    if (!o.isMesh) return;
    if (nodeName) { let p = o, ok = false; while (p) { if (p.name === nodeName) ok = true; p = p.parent; } if (!ok) return; }
    const g = bakeGeometry(o);
    if (!g) return;
    if (!byMat.has(o.material)) byMat.set(o.material, []);
    byMat.get(o.material).push(g);
  });
  const parts = [], box = new THREE.Box3();
  for (const [mat, geos] of byMat) {
    const geo = geos.length === 1 ? geos[0] : mergeGeometries(geos, false);
    if (!geo) continue;
    geo.computeBoundingBox();
    box.union(geo.boundingBox);
    parts.push({ geo, mat: prepareMaterial(mat, aniso) });
  }
  return parts.length ? { parts, box } : null;
}

// CPU copy of a decoded bitmap at scale k (whole texels, smoothed when shrinking).
function canvasCopy(bitmap, k) {
  const [w, h] = scaledSize(bitmap.width, bitmap.height, k);
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  g.imageSmoothingQuality = 'high';
  g.drawImage(bitmap, 0, 0, w, h);
  return c;
}

// Multiple node variants in a GLB share materials and are released together.
const pending = new Map();
let keep = new Set();
function releaseFile(file) {
  const materials = new Set(), textures = new Set(), images = new Set();
  for (const [key, [source]] of Object.entries(FILES)) {
    if (source !== file) continue;
    for (const { geo, mat } of PROPS.get(key)?.parts || []) { geo.dispose(); materials.add(mat); }
    PROPS.delete(key);
  }
  for (const mat of materials) {
    for (const val of Object.values(mat)) if (val?.isTexture) textures.add(val);
    mat.dispose();
  }
  for (const t of textures) { images.add(t.image); t.dispose(); }
  for (const img of images) img?.close?.();
}

export function selectPropFiles(paths) {
  keep = new Set(paths);
  for (const key of PROPS.keys()) {
    const file = FILES[key][0];
    if (!keep.has(file)) releaseFile(file);
  }
}

export async function loadPropAssets(renderer, reader, paths, onProgress, onFile, quality) {
  const missing = [];
  const aniso = photoAnisotropy(quality, renderer.capabilities.getMaxAnisotropy());
  for (const [i, file] of paths.entries()) {
    if (!keep.has(file)) return missing;
    const keys = Object.entries(FILES).filter(([, [source]]) => source === file);
    if (!keys.some(([key]) => PROPS.has(key))) {
      if (!pending.has(file)) {
        const parse = async () => {
          const bytes = reader ? reader.getArrayBuffer(file)
            : await embeddedBlob(file)?.arrayBuffer().then(buf => gunzipSync(new Uint8Array(buf)).buffer);
          if (!bytes) return;
          const gltf = await parseGlb(bytes);
          for (const [key, [, node]] of keys) {
            const prop = buildProp(gltf, node, aniso);
            if (prop) PROPS.set(key, prop);
          }
          // Different glTF material slots can share a Source. Keep a valid CPU
          // source for context restoration and close each decoder bitmap once.
          // The copy is made at the preset's size (config_render.js TEX_SCALE propCol / propAux).
          const bitmaps = new Set(), copies = new Map();
          for (const [key] of keys) for (const { mat } of PROPS.get(key)?.parts || []) {
            for (const [slot, t] of Object.entries(mat)) {
              if (!t?.isTexture || !t.image?.close) continue;
              const bitmap = t.image, k = texScale(slot === 'map' ? 'propCol' : 'propAux', quality);
              const id = bitmap.width + 'x' + bitmap.height + '@' + k;
              if (!copies.has(bitmap)) copies.set(bitmap, new Map());
              if (!copies.get(bitmap).has(id)) copies.get(bitmap).set(id, canvasCopy(bitmap, k));
              bitmaps.add(bitmap);
              t.image = copies.get(bitmap).get(id);
              if (keep.has(file)) renderer.initTexture(t);
            }
          }
          for (const img of bitmaps) img.close();
          if (!keep.has(file)) releaseFile(file);
        };
        pending.set(file, parse().catch(() => {}).finally(() => pending.delete(file)));
      }
      await pending.get(file);
    }
    if (keys.some(([key]) => PROPS.has(key))) await onFile?.(file);
    else missing.push(file);
    onProgress?.((i + 1) / paths.length);
  }
  return missing;
}

// Every texture of the loaded prop models (texture_release.js trims the ones a map does not place).
export function propTextures() {
  const out = new Set();
  for (const p of PROPS.values()) for (const { mat } of p.parts) for (const v of Object.values(mat)) if (v?.isTexture) out.add(v);
  return out;
}

export const hasProp = key => PROPS.has(key) || keep.has(FILES[key]?.[0]);
// Materials of a prop (for quality switches such as hiding clutter on low).
export const propMaterials = key => PROPS.get(key)?.parts.map(p => p.mat) || (hasProp(key) ? [previewMaterial(key)].filter(Boolean) : []);

// Places a copy of prop `key` into WorldBuilder b. The model is first turned by o.pre ([rx, ry, rz]),
// (o.uvRow: see below) then its bounding box is centred on (x, z) with its base at y, scaled to o.fit = [w, h, d] (or by o.s,
// uniform), and finally rotated by o.ry about the vertical axis. Returns false if the prop is missing.
export function placeProp(b, key, x, y, z, o = {}) {
  const p = PROPS.get(key);
  if (!p) return keep.has(FILES[key]?.[0]) && queueProp(b, FILES[key][0], key, x, y, z, o);
  const pre = o.pre || [0, 0, 0];
  _r.makeRotationFromEuler(_e.set(pre[0], pre[1], pre[2], 'YXZ'));
  _box.copy(p.box).applyMatrix4(_r);
  _box.getSize(_v);
  const f = o.fit;
  if (f) _s.set(f[0] / _v.x, f[1] / _v.y, f[2] / _v.z); else _s.setScalar(o.s || 1);
  const cx = (_box.min.x + _box.max.x) / 2, cz = (_box.min.z + _box.max.z) / 2, by = _box.min.y;
  // M = T(x,y,z) * Ry * S * T(-centre) * Rpre
  _m.makeTranslation(-cx, -by, -cz).multiply(_r);
  _m.premultiply(_t.makeScale(_s.x, _s.y, _s.z));
  _m.premultiply(_t.makeRotationY(o.ry || 0));
  _m.premultiply(_t.makeTranslation(x, y, z));
  for (const part of p.parts) {
    const geo = part.geo.clone().applyMatrix4(_m);
    // o.uvRow = [vMax, du]: every corner whose v is under vMax has its u moved by du (a model whose atlas holds
    // the same part in several paints side by side, tools/p6-atlas.mjs)
    if (o.uvRow && geo.attributes.uv) { const uv = geo.attributes.uv; for (let i = 0; i < uv.count; i++) if (uv.getY(i) < o.uvRow[0]) uv.setX(i, uv.getX(i) + o.uvRow[1]); }
    // o.uvMat = [material name, du, dv]: the part of that material has its uv moved (a livery picture that holds
    // several liveries one under another, tools/p6-vehicle-lib.mjs paintLivery)
    if (o.uvMat && part.mat.name === o.uvMat[0] && geo.attributes.uv) { const uv = geo.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) + o.uvMat[1], uv.getY(i) + o.uvMat[2]); }
    b.add(part.mat, geo);
  }
  return true;
}
