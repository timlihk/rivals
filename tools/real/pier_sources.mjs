// Harbour Pier scanned surfaces (tools/real-assets.mjs --map=pier): the Poly Haven scans the pier's own material
// bodies sample (src/pier_real_glsl.js), and what each becomes. Pure data. Every entry is a Poly Haven asset; the
// tool re-reads the licence on each asset's own page (CC0 1.0) before it downloads anything. Same processing as
// The Peak (tools/peakreal/surfaces.mjs): albedo + normal + ORH as KTX2, full and tablet. key: the name the game
// uses (src/pier_real_config.js); col / nor / orh: full-tier edge in pixels; sat: saturation of the albedo.
// The pier's photographed sky is not built here (tools/real-skies.mjs).
export { TIERS } from '../peakreal/sources.mjs';

export const SURFACES = Object.freeze([
  { key: 'prbox', id: 'container_side', col: 2048, nor: 1024, orh: 512, sat: 0.0, use: 'side and end sheets of every cargo box: the pressed flutes, dents and paint wear of a real container' },
  { key: 'prrust', id: 'rusty_metal_04', col: 2048, nor: 1024, orh: 512, sat: 1.0, use: 'where paint has let go: rust blooms and scale on boxes, the freighter, barges, cranes and fittings' },
  { key: 'prhull', id: 'metal_plate_02', col: 2048, nor: 1024, orh: 512, sat: 0.6, use: 'welded plating of the freighter and the barges' },
  { key: 'prdeck', id: 'asphalt_02', col: 2048, nor: 1024, orh: 512, sat: 0.6, use: 'surfacing of the quay apron under its damp and its puddles' },
  { key: 'prwood', id: 'wood_planks_grey', col: 2048, nor: 1024, orh: 512, sat: 1.0, use: 'rails, piles, huts, crates and pallets: sea-greyed boards' },
  { key: 'prwall', id: 'dirty_concrete', col: 2048, nor: 1024, orh: 512, sat: 0.7, use: 'quay walls, barriers and the far breakwaters' },
]);

export const SKY = null;
export const MODELS = Object.freeze([]);
export const ATLASES = Object.freeze([]);
export const ALL_IDS = Object.freeze(SURFACES.map((s) => s.id));
