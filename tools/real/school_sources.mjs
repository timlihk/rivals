// Hillside School scanned surfaces (tools/real-assets.mjs --map=school): the Poly Haven scans the School's own
// material bodies sample (src/school_surface.js), and what each becomes. Pure data. Every entry is a Poly
// Haven asset; the tool re-reads the licence on each asset's own page (CC0 1.0) before it downloads anything.
// Same processing as The Peak (tools/peakreal/surfaces.mjs): albedo + normal + ORH as KTX2, full and tablet.
// key: the name the game uses (src/school_real_config.js); col / nor / orh: full-tier edge in pixels; sat:
// saturation scale applied to the albedo (the game keeps only part of a scan's hue anyway).
export { TIERS } from '../peakreal/sources.mjs';

export const SURFACES = Object.freeze([
  { key: 'scpaint', id: 'white_plaster_02', col: 2048, nor: 1024, orh: 512, sat: 0.6, use: 'painted plaster of every room, corridor and hall: its trowel marks, patches and grime' },
  { key: 'sclino', id: 'terrazzo_tiles', col: 2048, nor: 1024, orh: 512, sat: 0.6, use: 'terrazzo tiles (0.25 m, 8 x 8 to the scan) of the corridors, classrooms, labs and art rooms' },
  { key: 'sctile', id: 'granite_tile', col: 2048, nor: 1024, orh: 512, sat: 0.6, use: 'stone tiles of the atrium (canteen) floor and the pool surround' },
  { key: 'scoak', id: 'oak_veneer_01', col: 2048, nor: 1024, orh: 512, sat: 0.75, use: 'sprung boards of the sports hall and library, desks, doors and timber fittings' },
  { key: 'sccast', id: 'concrete_wall_006', col: 2048, nor: 1024, orh: 512, sat: 0.6, use: 'cast concrete walls, stairs, kerbs, copings and the painted render outdoors' },
  { key: 'scrub', id: 'rubberized_track', col: 1024, nor: 1024, orh: 512, sat: 0.5, use: 'acrylic surface of the terrace court and its run-off' },
  { key: 'scsoil', id: 'brown_mud_leaves_01', col: 2048, nor: 1024, orh: 512, sat: 0.8, use: 'planter beds: soil, bark and fallen leaves' },
  { key: 'scslab', id: 'concrete_floor_01', col: 2048, nor: 1024, orh: 512, sat: 0.6, use: 'terrace paving slabs, cast bays, clay pavers and the bus loop road' },
]);

export const SKY = null;
export const MODELS = Object.freeze([]);
export const ATLASES = Object.freeze([]);
export const ALL_IDS = Object.freeze(SURFACES.map((s) => s.id));
