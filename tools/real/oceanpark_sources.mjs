// Ocean Park (Headland Park) scanned surfaces (tools/real-assets.mjs --map=oceanpark): the Poly Haven scans the
// park's own material bodies sample (src/oceanpark_real_glsl.js), and what each becomes. Pure data. Every entry
// is a Poly Haven asset; the tool re-reads the licence on each asset's own page (CC0 1.0) before it downloads
// anything. Same processing as The Peak (tools/peakreal/surfaces.mjs): albedo + normal + ORH as KTX2, full and
// tablet. key: the name the game uses (src/oceanpark_real_config.js); col / nor / orh: full-tier edge in pixels;
// sat: saturation scale applied to the albedo.
export { TIERS } from '../peakreal/sources.mjs';

export const SURFACES = Object.freeze([
  { key: 'opgrass', id: 'leafy_grass', col: 2048, nor: 1024, orh: 512, sat: 1.0, use: 'park lawns and the grass slopes next to the terraces' },
  { key: 'opwall', id: 'large_sandstone_blocks_01', col: 2048, nor: 1024, orh: 512, sat: 0.55, use: 'coursed stone of the terrace retaining walls' },
  { key: 'oppebble', id: 'ganges_river_pebbles', col: 2048, nor: 1024, orh: 512, sat: 0.8, use: 'bed of the lagoon, seen through the water' },
  { key: 'oppaint', id: 'blue_metal_plate', col: 2048, nor: 1024, orh: 512, sat: 0.0, use: 'painted steel of kiosks, canopies, shelters and rides (wear detail over each paint colour)' },
]);

export const SKY = null;
export const MODELS = Object.freeze([]);
export const ATLASES = Object.freeze([]);
export const ALL_IDS = Object.freeze(SURFACES.map((s) => s.id));
