// PEAKREAL: every scanned source the Peak pilot uses, and what each becomes. Pure data.
// All entries are Poly Haven assets (CC0 1.0); tools/peakreal-assets.mjs re-checks the licence on each
// asset's own page before it downloads anything and refuses an asset whose page does not say CC0.
//   surface sets: albedo + normal + ORH (R occlusion, G roughness, B height) as KTX2, full and tablet sizes
//   sky: the HDRI, rolled to The Peak's sun azimuth, Reinhard-encoded 8-bit (src/sky.js convention) as KTX2
//   models: scanned meshes, simplified to two LODs, written as a small binary mesh (src/peak_real_mesh.js)
//   atlases: alpha-cut leaf textures for the tree crowns and the woodland cards

// Texel sizes: full / tablet edge in pixels per map. Tablet halves every map.
export const TIERS = Object.freeze({ full: 1, tablet: 0.5 });

// key: the name the game uses (src/peak_real_config.js); id: the Poly Haven asset id.
// col / nor / orh: full-tier edge in pixels. sat: saturation scale applied to the albedo.
export const SURFACES = Object.freeze([
  { key: 'rock', id: 'mossy_rock', col: 2048, nor: 1024, orh: 512, sat: 0.7, use: 'rock cuts, gorge walls, fallen blocks' },
  { key: 'granite', id: 'granite_tile_03', col: 2048, nor: 1024, orh: 512, sat: 0.55, use: 'plaza flags, granite bands, honed stone panels' },
  { key: 'masonry', id: 'rock_08', col: 2048, nor: 1024, orh: 512, sat: 0.65, use: 'coursed granite retaining walls' },
  { key: 'concrete', id: 'concrete_wall_006', col: 2048, nor: 1024, orh: 512, sat: 0.7, use: 'cast concrete retaining walls' },
  { key: 'asphalt', id: 'asphalt_02', col: 2048, nor: 1024, orh: 512, sat: 0.8, use: 'Peak Road' },
  { key: 'walk', id: 'brushed_concrete', col: 2048, nor: 1024, orh: 512, sat: 0.7, use: 'Lugard / Harlech walk and verges' },
  { key: 'litter', id: 'leaves_forest_ground', col: 2048, nor: 1024, orh: 512, sat: 0.85, use: 'woodland floor beside the walks' },
  { key: 'bark', id: 'bark_platanus', col: 1024, nor: 512, orh: 256, sat: 0.6, use: 'tree trunks and limbs (Peak-only bark material)' },
]);

// azimuth is derived from PEAK_SUN at build time (tools/peakreal-assets.mjs).
export const SKY = Object.freeze({ key: 'sky', id: 'kloofendal_38d_partly_cloudy_puresky', res: '8k', width: 4096 });

// lod: target triangle counts. role: what the game swaps it for.
// Candidate scanned models and leaf atlas for the next step of the pilot. NOT processed yet: their
// converters (models.mjs, atlas.mjs) are not written, so they stay out of ALL_IDS and the default run.
export const MODEL_CANDIDATES = Object.freeze([
  { key: 'boulder_a', id: 'rock_07', lod: [2600, 500], role: 'fallen blocks at the rock toes' },
  { key: 'boulder_b', id: 'rock_09', lod: [2600, 500], role: 'fallen blocks at the rock toes' },
  { key: 'fern', id: 'fern_02', lod: [1600, 420], role: 'ground cover tufts', alpha: true },
  { key: 'shrub', id: 'shrub_04', lod: [3600, 900], role: 'planter and edge shrubs', alpha: true },
]);

// Leaf atlases cut from a scanned tree's leaf texture (alpha from its own alpha map).
export const ATLAS_CANDIDATES = Object.freeze([
  { key: 'leaves', id: 'island_tree_02', map: 'leaves', size: 1024, role: 'tree crown cards, woodland cards' },
]);


export const MODELS = Object.freeze([]);
// The Peak's leaf textures, stamped from the scanned leaves of island_tree_02 (tools/peakreal/foliage.mjs).
export const ATLASES = Object.freeze([{ key: 'leaves', id: 'island_tree_02', role: 'woodland atlas, near tree and shrub leaf cards' }]);

export const ALL_IDS = Object.freeze([
  ...SURFACES.map((s) => s.id), SKY.id, ...ATLASES.map((a) => a.id),
]);
