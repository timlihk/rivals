// Tunables for the Nam Wai village map (src/map_hk_namwai.js and the namwai_*.js builders). Positions
// are metres in the map frame of tools/namwai-map-osm.mjs (+x east along Nam Wai Road, +z south, uphill).
// The play area is the eastern part of Nam Wai: the stretch of Nam Wai Road by the public toilet, with the
// village's east houses, between the wooded hillside to the south and the bay to the north.
import { NW_META } from './namwai_geo.js';

export const NW_BOUNDS = NW_META.bounds;

export const KIND = { earth: 0, lane: 1, road: 2, yard: 3, water: 4 };

export const NW_GAME = {
  // --- ground (src/namwai_terrain.js, src/namwai_ground.js)
  raster: 2,          // m, heightfield sample (visual mesh and the ground boxes)
  margin: 2,          // m, ground drawn beyond the play area
  deep: -8,           // m, ground boxes reach this far down so nothing falls through
  maxStep: 0.20,      // m, largest orthogonal corner change; neighbouring box tops then differ by <= 0.22
  quant: 0.10,        // m, box tops floor to this so a contour becomes one slab (a foot is at most this far under the mesh)
  overlap: 0.02,      // m, neighbouring ground boxes overlap so a foot on the seam still finds ground
  floorMin: 0.0,      // m, lowest play-area corner (menu figures stand at y = 0 with 0 cm sink)
  menuPad: 0.14,      // m, datum trim so the flat north verge at show/park sits flush on y = 0
  reliefKnee: 4.0,    // m, SRTM rise below this keeps 42% grade (gives natural depth for the south nullah)
  reliefLow: 0.42,    // slope factor below the knee
  reliefHigh: 0.14,   // slope factor above the knee (keeps total play-area relief gentle ~3.8 m)
  relief: 3.8,        // m, approximate play-area rise kept from the elevation model
  roadLift: 0.03,     // m, carriageway above the heightfield
  kerbH: 0.12,         // m, kerb above the verge (visual only: a collider per kerb would not be walkable)
  kerbW: 0.16,         // m, kerb width
  drainW: 0.28,       // m, drain channel inside the kerb
  drainDrop: 0.04,    // m, drain below the carriageway
  roadWidth: 6.5,     // m, carriageway of the mapped roads (their OSM width)
  laneWidth: 2.4,     // m, mapped footpaths
  pathWidth: 2.0,     // m, the few connecting paths the data does not map
  pathGroup: 14,     // m, houses closer than this to each other share one connector
  pathMin: 12,       // m, a group this close to a mapped way needs no connector
  pathMax: 46,        // m, longest invented connector
  pathCost: 4,        // cost of crossing a terrace step in the connector search (it prefers the contour)
  yardPad: 3.5,       // m, bare packed earth around houses and along routes (grass beyond)
  // --- sunken concrete drainage channel (nullah) south of the central houses, aligned to the 2 m grid
  nullah: {
    x0: -34, x1: -26, z0: 44, z1: 66, depth: 0.95, bed: 3.2, stream: 1.9, coping: 0.35, rail: 1.15,
    bridges: [49.5, 59.5], bridgeW: 2.8, stairZ: [54.0, 55.6],
    trough: 0.18,     // m, the low-flow trough below the bed
    weir: 52, pool: 0.15, run: 0.06,   // the weir's z; water depth in the trough above and below it (the stream runs north)
  },
  // --- houses (src/namwai_houses.js)
  storey: 3.1,        // m, storey height of a village house
  stairHouses: [1487606765, 1487606753, 1487606762],             // OSM ids with an external stair to the roof (west, centre, east-centre)
  openHouses: [1487606764, 1487606750],                            // OSM ids with an open ground floor (garage)
  // --- navigation and edges
  navMaxH: 40,       // m, above the roof parapets so the external stairs stay on the nav grid
  wallH: 48,          // m, boundary wall above the highest nav node the edge test probes
};
