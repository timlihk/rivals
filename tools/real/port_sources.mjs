// Container Port scanned surfaces (tools/real-assets.mjs --map=port): the Poly Haven scans the port's own material
// layers sample (src/port_real.js), and what each becomes. Pure data. Every entry is a Poly Haven asset; the tool
// re-reads the licence on each asset's own page (CC0 1.0) before it downloads anything. Same processing as The Peak
// (tools/peakreal/surfaces.mjs): albedo + normal + ORH as KTX2, full and tablet. key: the name the game uses
// (src/port_real_config.js); col / nor / orh: full-tier edge in pixels; sat: saturation of the albedo.
// The port's photographed sky is not built here (tools/real-skies.mjs).
export { TIERS } from '../peakreal/sources.mjs';

export const SURFACES = Object.freeze([
  { key: 'ptbox', id: 'container_side', col: 2048, nor: 1024, orh: 512, sat: 0.0, use: 'sides and ends of every container and the shed cladding: pressed flutes, dents and paint wear' },
  { key: 'ptrust', id: 'rusty_metal_04', col: 2048, nor: 1024, orh: 512, sat: 1.0, use: 'where paint has let go on boxes, cranes, the ships and fittings' },
  { key: 'ptplate', id: 'metal_plate_02', col: 2048, nor: 1024, orh: 512, sat: 0.6, use: 'welded, scuffed plate of the cranes, the ship hulls, frames and rails' },
  { key: 'ptyard', id: 'concrete_floor_worn_001', col: 2048, nor: 1024, orh: 512, sat: 0.7, use: 'the concrete yard and the quay aprons' },
  { key: 'ptlane', id: 'asphalt_04', col: 2048, nor: 1024, orh: 512, sat: 0.6, use: 'the two asphalt quay lanes' },
  { key: 'ptwall', id: 'concrete_wall_006', col: 2048, nor: 1024, orh: 512, sat: 0.7, use: 'quay walls, capping beams, barriers and blocks' },
]);

export const SKY = null;
export const MODELS = Object.freeze([]);
export const ATLASES = Object.freeze([]);
export const ALL_IDS = Object.freeze(SURFACES.map((s) => s.id));
