// Nam Wai scanned surfaces (tools/real-assets.mjs --map=namwai): the Poly Haven scans the village's own material
// bodies sample (src/namwai_real.js), and what each becomes. Pure data. Every entry is a Poly Haven asset; the tool
// re-reads the licence on each asset's own page (CC0 1.0) before it downloads anything. Same processing as The
// Peak (tools/peakreal/surfaces.mjs): albedo + normal + ORH as KTX2, full and tablet.
export { TIERS } from '../peakreal/sources.mjs';

export const SURFACES = Object.freeze([
  { key: 'nwrender', id: 'worn_mossy_plasterwall', col: 2048, nor: 1024, orh: 512, sat: 0.7, use: 'painted render of the house walls: grime, moss and trowel marks over each house\'s own paint' },
  { key: 'nwgrass', id: 'leafy_grass', col: 2048, nor: 1024, orh: 512, sat: 0.9, use: 'turf between the houses and along the shore: grass blades and fallen leaves' },
  { key: 'nwconc', id: 'dirty_concrete', col: 2048, nor: 1024, orh: 512, sat: 0.6, use: 'cast concrete of garden walls, kerbs, the stream channel and the footpaths' },
]);

export const SKY = null;
export const MODELS = Object.freeze([]);
export const ATLASES = Object.freeze([]);
export const ALL_IDS = Object.freeze(SURFACES.map((s) => s.id));
