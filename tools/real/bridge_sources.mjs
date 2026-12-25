// Iron Bridge scanned surfaces (tools/real-assets.mjs --map=bridge): the Poly Haven scans the bridge's own material
// layers sample (src/bridge_real.js), and what each becomes. Pure data. Every entry is a Poly Haven asset; the tool
// re-reads the licence on each asset's own page (CC0 1.0) before it downloads anything. Same processing as The Peak
// (tools/peakreal/surfaces.mjs): albedo + normal + ORH as KTX2, full and tablet. key: the name the game uses
// (src/bridge_real_config.js); col / nor / orh: full-tier edge in pixels; sat: saturation of the albedo.
// The bridge's photographed sky is not built here (tools/real-skies.mjs).
export { TIERS } from '../peakreal/sources.mjs';

export const SURFACES = Object.freeze([
  { key: 'bgroad', id: 'asphalt_02', col: 2048, nor: 1024, orh: 512, sat: 0.6, use: 'the carriageway and the approach roads' },
  { key: 'bgsteel', id: 'green_metal_rust', col: 2048, nor: 1024, orh: 512, sat: 0.0, use: 'paint of the trusses, bracing, pylons and rails: chips, scuffs and brush marks' },
  { key: 'bgrust', id: 'rusty_metal_04', col: 2048, nor: 1024, orh: 512, sat: 1.0, use: 'rust where the paint has failed on the steelwork' },
  { key: 'bgconc', id: 'dirty_concrete', col: 2048, nor: 1024, orh: 512, sat: 0.7, use: 'footways, kerbs, barriers, piers and abutments' },
  { key: 'bgbank', id: 'aerial_grass_rock', col: 2048, nor: 1024, orh: 512, sat: 0.8, use: 'the river banks and the ground to the horizon' },
]);

export const SKY = null;
export const MODELS = Object.freeze([]);
export const ATLASES = Object.freeze([]);
export const ALL_IDS = Object.freeze(SURFACES.map((s) => s.id));
