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
  // Round 4 map pass: the scanned tree strip (src/tree_impostor.js) of the Peak's woodland and Headland Park's
  // broad trees. A pack only.
  f4trees: ['f4_canopy'],
  // the same strip at a third of the size: embedded in the single-file page only (SINGLE_ONLY_PROPS)
  f4lite: ['f4_canopy_lite'],
  // Round 4 props pass: model trees for the places a player stands next to at the School and in Headland Park
  // (src/tree_models.js). A pack only.
  f4near: ['f4_tree_a', 'f4_tree_b', 'f4_palm'],
  // Round 4 props pass: the things a player stands next to on the Peak and at the School (vehicles of
  // src/vehicle_models.js). Packs only: without them every placement keeps the version built in code.
  f4peak: ['f4_minibus'],
  // Round 7, The Peak: scanned granite boulders (src/peak_boulders.js). A pack only: without it the fallen
  // blocks at the rock toes stay the ones built in code.
  f7peak: ['f7_boulder_a', 'f7_boulder_b'],
  // the saloon taxi: the Peak's stand and Central's rank (round 6)
  f4taxi: ['f4_taxi'],
  // the double-deck bus: the Peak terminus and Chater Road in Central (round 6)
  f4bus: ['f4_bus'],
  f4school: ['f4_coach'],
  // Round 6: Old Town's parked hatchback in three paints (src/town_cars.js)
  f4town: ['f4_hatch'],
  // what a closed park leaves out by its kiosks (src/oceanpark_clutter.js): scanned chairs and crates
  f4park: ['f4_chair', 'sc_crate_b'],
  // Round 4, Nam Wai (src/namwai_village.js): the village's bicycle, condensers and car-port goods, one file with one
  // material (tools/city/village_pack.sh). Pack only.
  village: ['sc_village'],
});
// Prop groups that exist only as a pack: the single-file page does not embed them (it is near its size budget)
// and does not ask for them, so the maps that use them keep their built versions there.
export const PACK_ONLY_PROPS = Object.freeze(['town', 'scenekit', 'scenestreet', 'sceneworks', 'f4trees', 'f4near', 'f4peak', 'f4taxi', 'f4bus', 'f4school', 'f4town', 'f4park', 'village', 'f7peak']);
// Prop groups only the single-file page carries: the light stand-in for a pack-only group. A packs build leaves them out.
export const SINGLE_ONLY_PROPS = Object.freeze(['f4lite']);
export const MAP_PROPS = Object.freeze({
  port: 'yard supplies street scenekit sceneworks', bridge: 'yard street scenekit sceneworks',
  pier: '', town: 'town f4town',
  // No loaded prop model on 'oceanpark' and 'peak': they build their street furniture and planting procedurally,
  // so a packs build fetches nothing for them. 'hkcentral' and 'namwai' build theirs the same way (src/hk_props.js,
  // src/namwai_props.js) and add the scene pass's small things from two packs only (src/scene_props.js).
  // 'school' loads its classroom furniture and a few small props (src/school_models.js); every placement keeps
  // its box-built fallback. Each entry stays explicit so every map in MAP_ORDER is answered here and a later
  // map cannot lose its prop pack by omission (test/asset_pack_props.test.mjs).
  school: 'school f4school f4near', hkcentral: 'scenekit scenestreet f4taxi f4bus', namwai: 'scenekit scenestreet village', oceanpark: 'f4trees f4lite f4near f4park', peak: 'f4trees f4lite f4peak f4taxi f4bus f7peak f4near',
});
// packs false: the page has no pack files (the single-file build), so the pack-only groups are left out.
export function propGroups(map, packs = true) {
  return (MAP_PROPS[map] || '').split(' ').filter(key => key && !(packs ? SINGLE_ONLY_PROPS : PACK_ONLY_PROPS).includes(key)).map(key => ({
    name: 'props-' + key, paths: PROP_GROUPS[key].map(file => 'props/' + file + '.glb'),
  }));
}

// The groups a map names. single false: the ones that travel as packs; true: every group (the embedded page's view).
export function activePropGroups(single = false) {
  const seen = new Set();
  for (const list of Object.values(MAP_PROPS)) {
    for (const key of (list || '').split(' ').filter(Boolean)) if (single || !SINGLE_ONLY_PROPS.includes(key)) seen.add(key);
  }
  return [...seen];
}

export function activePropFiles() {
  const seen = new Set();
  for (const group of activePropGroups(true)) {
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
