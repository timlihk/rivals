// Materials observed in the built levels. The viewmodel also uses paint on every map.
export const MAP_PHOTOS = Object.freeze({
  port: 'floor wall corr wood asphalt tread paint',
  bridge: 'wall wood sand asphalt tread paint',
  pier: 'wall corr wood planks tread paint',
  town: 'paint',
  hkcentral: 'floor wall wood stone asphalt paint plaster',
  namwai: 'floor wall corr wood sand stone asphalt paint gravel plaster roof brick',
  oceanpark: 'floor corr sand stone paint cobble wood',
  school: 'floor wall corr wood sand stone asphalt paint',
  peak: 'floor wall wood stone asphalt paint plaster',
});

export const PHOTO_GROUPS = Object.freeze({
  base: ['paint', 'wood', 'wall', 'floor'],
  metal: ['corr', 'asphalt', 'tread'],
  masonry: ['stone', 'sand', 'planks'],
  town: ['plaster', 'brick', 'roof', 'cobble'],
  gravel: ['gravel'],
});
export const PHOTO_CHANNELS = Object.freeze({ col: 'map', nor: 'normalMap', arm: 'orm' });
export const SKY_KEYS = Object.freeze(['freight', 'pier', 'bridge']);
export const skyOf = map => ({ port: 'pier', oceanpark: 'pier', school: 'pier', peak: 'pier', namwai: 'freight', hkcentral: 'freight' })[map] || map;
// Every map in MAP_ORDER paints its sky procedurally in src/sky.js (DAYLIGHT, PROC_SKY, or PLATE_LOOKS).
export const PROCEDURAL_SKY_MAPS = Object.freeze([
  'pier', 'bridge', 'port', 'town', 'hkcentral', 'namwai', 'oceanpark', 'school', 'peak',
]);
export const tierOf = ({ quality, touch }) => touch || quality === 'tablet' || quality === 'low' ? 'tablet' : 'full';

export function environmentGroups(map, tier) {
  const keys = (MAP_PHOTOS[map] || MAP_PHOTOS.pier).split(' ');
  return [
    // Old Town and Central paint their skies in code: no photo to fetch
    ...((map === 'town' || map === 'hkcentral') ? [] : [{ name: 'sky-' + tier + '-' + skyOf(map), paths: ['sky/' + skyOf(map) + '.webp'] }]),
    ...Object.entries(PHOTO_GROUPS).map(([group, photos]) => ({
      name: 'tex-' + tier + '-' + group,
      paths: photos.filter(k => keys.includes(k)).flatMap(k => Object.keys(PHOTO_CHANNELS).map(c => 'tex/' + k + '_' + c + '.webp')),
    })).filter(g => g.paths.length),
  ];
}

export const PROP_GROUPS = Object.freeze({
  yard: ['barrel_blue', 'barrel_red', 'barrier', 'tyre'],
  dock: ['lifebuoy', 'buoy'],
  supplies: ['jerrycan', 'cement_bag', 'shutter'],
  street: ['car_covered'], wine: ['wine_barrel'], weed: ['weed'],
  clutter: ['shrub', 'rock', 'trashbag'],
  school: ['school_desk', 'school_chair', 'ceiling_fan', 'fire_ext', 'wet_sign', 'football', 'cardboard_box', 'pot_plant'],
  // Old Town's scanned street and room dressing (src/town_models.js): a pack only, see PACK_ONLY_PROPS
  town: ['town_cafe', 'town_plant_a', 'town_plant_b', 'town_claypot', 'town_aircon', 'town_bins', 'town_broom', 'town_bucket',
    'town_ladder', 'town_basket', 'town_stool', 'town_cabinet', 'town_chair', 'town_bench', 'town_drawers'],
  // Scene pass 2026-12-24 (src/scene_props.js): things left about at human scale. Packs only. `scenekit` is shared
  // by the four maps, `scenestreet` is Central's and Nam Wai's street, `sceneworks` the Port's and the Bridge's yard.
  scenekit: ['sc_handtruck', 'sc_crate_b', 'sc_utilbox_a', 'sc_utilbox_b', 'sc_propane', 'sc_jerry', 'cardboard_box', 'trashbag'],
  scenestreet: ['sc_chalkboard', 'sc_planter', 'sc_lpg', 'sc_wateringcan', 'pot_plant'],
  sceneworks: ['sc_generator', 'sc_toolchest', 'sc_ibc', 'sc_woodcrate', 'sc_rim', 'sc_welder',
    'sc_ladder', 'sc_toolcart'],
});
// Prop groups that exist only as a pack: the single-file page does not embed them (it is near its size budget)
// and does not ask for them, so the maps that use them keep their built versions there.
export const PACK_ONLY_PROPS = Object.freeze(['town', 'scenekit', 'scenestreet', 'sceneworks']);
export const MAP_PROPS = Object.freeze({
  port: 'yard supplies street scenekit sceneworks', bridge: 'yard street scenekit sceneworks',
  pier: '', town: 'town',
  // No loaded prop model on 'oceanpark' and 'peak': they build their street furniture and planting procedurally,
  // so a packs build fetches nothing for them. 'hkcentral' and 'namwai' build theirs the same way (src/hk_props.js,
  // src/namwai_props.js) and add the scene pass's small things from two packs only (src/scene_props.js).
  // 'school' loads its classroom furniture and a few small props (src/school_models.js); every placement keeps
  // its box-built fallback. Each entry stays explicit so every map in MAP_ORDER is answered here and a later
  // map cannot lose its prop pack by omission (test/asset_pack_props.test.mjs).
  school: 'school', hkcentral: 'scenekit scenestreet', namwai: 'scenekit scenestreet', oceanpark: '', peak: '',
});
// packs false: the page has no pack files (the single-file build), so the pack-only groups are left out.
export function propGroups(map, packs = true) {
  return (MAP_PROPS[map] || '').split(' ').filter(key => key && (packs || !PACK_ONLY_PROPS.includes(key))).map(key => ({
    name: 'props-' + key, paths: PROP_GROUPS[key].map(file => 'props/' + file + '.glb'),
  }));
}

export function activePropGroups() {
  const seen = new Set();
  for (const list of Object.values(MAP_PROPS)) {
    for (const key of (list || '').split(' ').filter(Boolean)) seen.add(key);
  }
  return [...seen];
}

export function activePropFiles() {
  const seen = new Set();
  for (const group of activePropGroups()) {
    if (PACK_ONLY_PROPS.includes(group)) continue; // embedded files only: a pack-only group is never embedded
    for (const key of PROP_GROUPS[group] || []) seen.add('props/' + key + '.glb');
  }
  return [...seen].sort();
}

export function activeSkyKeys(maps = Object.keys(MAP_PHOTOS)) {
  const seen = new Set();
  for (const map of maps) {
    if (!PROCEDURAL_SKY_MAPS.includes(map)) seen.add(skyOf(map));
  }
  return [...seen].sort();
}
