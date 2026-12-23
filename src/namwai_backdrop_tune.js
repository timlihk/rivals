// Sizes, colours and counts of the Nam Wai backdrop (src/namwai_backdrop.js) and of the edges of its play
// area (src/namwai_edges.js). Metres in the map frame (+x east, +z south, y up); colours are sRGB triples.
export const BD = {
  // --- terrain mesh outside the ground raster
  reach: 600,        // the mesh reaches this far from the map centre (the elevation model is clamped beyond 330)
  fine: 2,           // cell of the fine band round the raster
  fineX: 6,          // the fine band is this wide beyond the raster in x
  fineN: 32,         // ... to the north (the shore)
  fineS: 24,         // ... to the south (the hillside behind the fence)
  coarse: 6,         // first cell beyond the fine band
  grow: 1.4,         // cells grow by this factor with distance
  tuck: 1,           // the ring tucked under the raster's edge
  tuckDrop: 0.4,     // how far below the ground the tucked ring sits
  blend: 12,         // the terrain leaves the raster's edge height over this distance
  bay: { x0: -400, x1: 110, z0: -340, z1: -42, cell: 4 },   // the finer mesh over the bay: its extent and cell
  // --- landuse and water grid
  grid: 344,         // half size of the grid
  cell: 4,           // cell of the grid
  yardPad: 5,        // packed earth round a backdrop house reaches this far
  // --- shore: d = metres from the water's edge, + on land, - in the water
  beach: 12,         // the sand strip in front of the land
  beachSlope: 0.06,  // the beach rises this much per metre
  landMin: 0.5,      // the land never sinks below this (the water plane is at y = 0)
  flat: 23,          // the mangrove flat in front of the beach
  flatY: 0.12,       // its height at the shore
  flatRise: 0.014,   // it rises this much per metre seaward
  seaDrop: 0.35,     // the bed drops this much per metre beyond the flat
  seabed: -2.5,      // deepest bed
  waterY: -0.08,     // below the menu verge (trimmed to y = 0); a coplanar sheet painted the bay over the figures' feet
  // Invented tower blocks on the far side of the bay (x, z, width, depth, height). Grounded into the far shore.
  // far ridges: [distance m, height m, haze 0..1, bearing from, to (rad; -x west is pi, -z north is -pi/2), nearRing]
  // Ring 0 wraps 360 deg: pulls close behind the village (+z) to stand steeply behind the houses, stays >= 615 m over the bay (-z).
  ridges: [[615, 105, 0.10, -Math.PI, Math.PI, true], [840, 155, 0.42, -3.7, 0.55, false], [1140, 230, 0.72, -3.4, 0.80, false]],
  // --- colours (vertex-colour multipliers on M.sand, matching namwai_ground.js play-area palette)
  earth: [0.24, 0.38, 0.14],
  yard: [0.66, 0.61, 0.50],
  wood: [0.16, 0.30, 0.10],      // dense dark subtropical wooded hillside
  wet: [0.22, 0.28, 0.16],       // mangrove flat and marsh
  sand: [0.82, 0.77, 0.61],      // coastal sand strip
  // --- the rest of the village
  seed: 7,
  foot: 0.6,         // backdrop houses reach this far below the lowest ground under them
  shade: { across: 3, along: 14, max: 70, lift: 0.14, dark: 0.42 },   // a far block's shadow laid on the terrain (cells, longest m, lift m, tone)
  steep: 0.6,        // a block is left out where the ground under it falls more than this share of its footprint's diagonal
  // Left out: the two blocks 9 m up the bare western hillside. From the menu's aerial camera they stood alone at the
  // frame's corner in front of a slope with no ground line (their bases were on the terrain, hidden by a nearer block).
  omit: [1487606781, 1487606782],
  plinth: 1.6,       // their floor is at most this far above that lowest ground (a house on a slope shows a plinth)
  tileBand: 1.1,     // height of the tiled dado
  dado: 0.03,        // how far the dado stands off the wall
  parapet: 0.18,     // thickness of the parapet
  shedStorey: 2.7,   // storey height of an outbuilding
  win: { w: 1.5, h: 1.25, sill: 0.95, out: 0.04, gap: 1.0 },
  village: { plaster: [0, 4], tile: [0], roof: [0] },   // consolidated backdrop finishes (white + soft pink + cream tile)
  // --- temple (real Nam Wai Tin Hau Temple: red-brick walls, emerald-green glazed roof)
  temple: { plinth: 0.5, wall: 3.9, inset: 1.2, eave: 0.85, lift: 0.22, ridgeLen: 2.5, ridgeH: 2.6, roof: [0.06, 0.34, 0.16], door: [2.2, 2.9], clear: 18 },
  // --- trees on the wood
  tree: { reach: 240, step: 6.5, clear: 3.5, near: 52, trunk: 34, mid: 145, r: 2.8, grow: 26, jitter: 1.5, trunkH: 2.8, conifer: 0.30 },
  // scrub on the open slopes behind the fences: reach from the ground's edge, grid step, share of cells planted,
  // nearest to the edge, clear of far roads, lowest ground (keeps it off the shore), start this far south of the north edge
  scrub: { reach: 64, step: 4.2, share: 0.85, clear: 2.8, road: 5, minY: 1.0, north: 12, bank: 0.40 },   // bank: a slope steeper than this is always planted
  roadTilt: 0.22,      // a far road segment is left out where the ground across it falls more than this share of its width
  villageReach: 140,   // m from the map's centre: farther mapped buildings are left out
  // --- boats: [x, z, heading, kind] — Hebe Haven moored sailing yachts, motor cruisers and inshore sampans
  boats: [
    [-108, -118, 0.3, 'motor'], [-64, -116, 1.9, 'sampan'], [-52, -124, -0.4, 'yacht'], [-118, -128, 2.6, 'sampan'],
    [-92, -134, 0.9, 'yacht'], [-68, -132, -1.2, 'motor'], [-50, -142, 0.2, 'yacht'], [-140, -146, 1.4, 'sampan'],
    [-112, -152, -0.7, 'yacht'], [-82, -154, 2.9, 'yacht'], [-56, -152, 0.5, 'motor'], [-165, -162, 1.1, 'yacht'],
    [-150, -172, -0.3, 'yacht'], [-120, -174, 2.2, 'motor'], [-76, -168, 1.4, 'yacht'],
    [-195, -178, 0.7, 'yacht'], [-172, -186, 2.1, 'yacht'], [-136, -188, -0.9, 'yacht'], [-98, -170, 0.1, 'motor'],
  ],
  boat: { motor: { len: 5.2, beam: 1.9, free: 0.75 }, sampan: { len: 6.4, beam: 1.5, free: 0.5 }, yacht: { len: 8.6, beam: 2.6, free: 1.05 } },
  // --- rocks along the shore nearest the village
  rock: { step: 4.5, r: [0.5, 1.1], jitter: 1.6, sink: 0.15, min: 0.05 },   // min: the lowest ground a rock may stand on
};

// The edges of the play area (src/namwai_edges.js): everything stands in the 2 m of ground the raster
// draws beyond the bounds, so the invisible boundary wall stops the player just short of it.
export const ED = {
  seed: 11,
  near: 0.45,        // the barrier line, m beyond the bounds
  wall: 0.95,        // the wall line
  far: 1.35,         // the hoarding line
  plant: 1.75,       // shrubs and trees behind it
  seg: 2,            // length of one wall segment
  foot: 1.2,         // how far the walls reach below the ground they stand on
  gap: 0.8,          // a wall stops this far short of the edge of a route
  hill: { wall: 1.1, fence: 1.4, t: 0.3 },    // retaining wall and the chain-link on top of it
  shore: { wall: 0.75, rail: 0.42, t: 0.25 }, // low wall and the railing on top of it
  chain: { cell: 1.0, wire: 0.022 },
  barrier: { h: 0.8, len: 1.02, d: 0.45 },
  hoard: { h: 2.6, t: 0.12, post: 2.4, lap: 0.3 },
  shrub: { step: 2.6, r: [0.7, 1.25] },
  bamboo: { step: 6, n: 4, h: [4.5, 6.5], r: 0.9 },
  tree: { step: 7, h: 3.4, r: 1.7 },
};
