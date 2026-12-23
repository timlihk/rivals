// Every distinct world material the running game has made: the shared library (game.M), the meshes of the map
// world that is about to be replaced, the ground decals and the loaded prop models. Deduplicated by identity.
// Each entry: { mat, name, source, cls, attrs: [[name, itemSize]] (extra geometry attributes it was drawn with) }.
import { decalMaterials } from './props_decals.js';
import { propMaterials } from './assets_props.js';
import { classifyMaterial, sortByClass, hexOf } from './lookdev_classify.js';

// keys of game.M set in src/materials_world.js (the rest are in src/materials.js)
const WORLD_KEYS = new Set(['gravel', 'plaster', 'roof', 'brick', 'cobble', 'windowGlass']);
// src/assets_props.js FILES keys (not exported there)
export const PROP_KEYS = Object.freeze(['barrel_blue', 'barrel_red', 'barrier', 'tyre', 'car_covered', 'wine_barrel', 'shutter', 'shutter_graffiti',
  'lifebuoy', 'buoy', 'jerrycan', 'cement_bag', 'weed_a', 'weed_b', 'weed_c', 'weed_d', 'weed_e', 'shrub', 'trashbag', 'rock']);
const BASE_ATTRS = new Set(['position', 'normal', 'uv']);
const SURFACE_TYPES = new Set(['MeshStandardMaterial', 'MeshPhysicalMaterial', 'MeshLambertMaterial', 'MeshPhongMaterial', 'MeshBasicMaterial']);

const facts = (m, name) => ({
  name, tag: m.userData && (m.userData.aoKey || m.userData.lookClass || ''), metalness: m.metalness ?? 0, roughness: m.roughness ?? 1,
  transparent: !!m.transparent, opacity: m.opacity ?? 1, alphaTest: m.alphaTest || 0,
});

// A photo texture slot that this map did not load still holds the 2 x 2 colour chip of src/assets_env.js: the
// material then shows as one flat colour on this map (not a defect of the material; run the stage on its map).
export function isPlaceholder(m) {
  const t = m && m.map, img = t && t.image;
  return !!(img && img.width <= 2 && img.height <= 2 && !(t.userData && t.userData.uploadedSize));
}

export function harvestMaterials(game, mapKey) {
  const found = new Map(), skipped = [];
  const add = (m, name, source, geo) => {
    if (!m || !m.isMaterial) return;
    if (!SURFACE_TYPES.has(m.type)) { if (!skipped.includes(m.type)) skipped.push(m.type); return; }
    let e = found.get(m);
    if (!e) {
      const nm = name || m.name || (mapKey + ':' + ((m.userData && m.userData.aoKey) || m.type) + ' ' + (m.color ? hexOf(m.color.toArray()) : ''));
      e = { mat: m, name: nm, source, attrs: [] };
      found.set(m, e);
    }
    if (geo) {
      for (const [k, a] of Object.entries(geo.attributes)) {
        if (!BASE_ATTRS.has(k) && !e.attrs.some(([n]) => n === k)) e.attrs.push([k, a.itemSize]);
      }
    }
  };
  for (const [k, v] of Object.entries(game.M)) add(v, 'M.' + k, WORLD_KEYS.has(k) ? 'materials_world.js' : 'materials.js');
  game.world?.traverse((o) => {
    if (!o.isMesh || o.isSkinnedMesh) return;
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) add(m, null, 'map_' + mapKey + ' build', o.geometry);
  });
  for (const [k, m] of Object.entries(decalMaterials())) add(m, 'decal.' + k, 'props_decals.js');
  for (const key of PROP_KEYS) for (const m of propMaterials(key)) add(m, 'prop.' + key, 'assets_props.js (' + key + '.glb)');
  const list = [...found.values()].map((e) => ({ ...e, cls: classifyMaterial(facts(e.mat, e.name)), placeholder: isPlaceholder(e.mat) }));
  return { list: sortByClass(list), skipped };
}
