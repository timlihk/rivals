// Tunables for the Hillside School map (src/map_school.js and the school_*.js builders): an empty hillside
// school campus on a steep hillside during the summer break. INSPIRED-BY only:
// the massing (linked teaching blocks stepping down a steep slope, a tall atrium block, link bridges,
// roof decks, a sports hall, a pool block, a bus drop-off loop) follows the public OpenStreetMap
// building footprints;
// every space, room, sign and colour here is invented and generic.
// Frame: metres, +x east, +z south (downhill, towards the sea), y up. Blue starts at -x, Red at +x.

export const SC_PLAY = { minX: -60, maxX: 60, minZ: -45, maxZ: 45 };

// The four ground levels used by play (y of each walking surface) and the z bands they cover.
// N: upper terrace with the bus loop; M: teaching-block level (corridors, atrium floor, covered
// walkway); S1: court terrace (terrace court, library, art rooms); S2: lower deck (sports hall, pool).
export const SC_Y = { low: 0, court: 4, mid: 8, top: 12 };
export const SC_BAND = { N: [-45, -27], M: [-27, -3], S1: [-3, 17], S2: [17, 45] };

// Massing from OpenStreetMap:
// a 2-storey podium under the whole site, a 5-storey 76 x 57 m block, two 10-11 storey teaching towers
// about 27 x 55 m, a 14-storey 47 x 25 m slab and an 8-storey 47 x 21 m slab. The map keeps that rhythm at
// a smaller, denser scale: two 5-storey teaching blocks either side of a tall atrium block, low
// one-storey pavilions on the terraces below, two halls at the foot of the slope.
export const SC_MASSING = { podiumLevels: 2, towerLevels: [10, 11, 14], storeyH: 3.6 };

// Two sunken light wells between the teaching blocks and the atrium block (x ranges; floor at SC_Y.court).
export const SC_WELLS = [[-22, -13], [13, 22]];
export const SC_WELL_Z = [-27, -9];

// Wall shell thickness of the blocks, and the storey height drawn by the window grid.
export const SC_SHELL = { wall: 0.4, inner: 0.3, storey: 3.6, doorH: 2.8 };

// Blocks. Each: rect [x0, x1, z0, z1], base y0, top y1, wall colour (sRGB), window style
// ('ribbon' | 'punched' | 'plain'), and its enterable voids [x0, x1, y0, y1, z0, z1, room] (anything not in
// a void is solid). Rooms name the finish set in src/school_look.js. Only the west half is listed for
// mirrored blocks; mirror() in src/school_blocks.js makes the east twin.
const T = SC_SHELL.wall, I = SC_SHELL.inner, DH = SC_SHELL.doorH;
const M8 = 8, R8 = 11.4; // teaching floor and its ceiling
export const SC_TEACH = {
  rect: [-46, -22, -27, -9], y0: M8, y1: 26, colour: [0.86, 0.84, 0.78], style: 'ribbon',
  corridor: [-46 + T, -22 - T, -20, -16],
  // classroom cells along the corridor: x splits, north row z, south row z
  splits: [-46 + T, -38.1, -30.3, -22 - T], north: [-27 + T, -20 - I], south: [-16 + I, -9 - T],
  open: [['n', 1], ['s', 0]],   // open rooms: [row, cell]; the others stay shut and solid
  roomDoor: 1.8,                // m, classroom door width (bots pass easily)
};
export const SC_ATRIUM = {
  rect: [-13, 13, -27, -9], y0: M8, y1: 21, colour: [0.90, 0.89, 0.85], style: 'ribbon',
  hall: [-13 + T, 13 - T, M8, 18.5, -27 + T, -9 - T],
  northDoor: [-3, 3, 12, 15], southDoor: [-3, 3], sideDoor: [-19.5, -16.5],
  gallery: { z1: -20.6, y: 12, t: 0.4 },
  stairX: 10.9, stairW: 3, stairZ: -14.2,
  core: [-2, 2, -19, -15],      // lift core in the middle of the hall: x0, x1, z0, z1 (full height)
};
export const SC_PAVILION = {        // one-storey pavilions on the court terrace, roof decks at SC_Y.mid
  rect: [-46, -24, -3, 13], y0: 4, y1: 8, colour: [0.78, 0.80, 0.80], style: 'ribbon',
  doors: { side: [0.2, 3.7], south: [-33, -29.5], outer: [8.4, 11.9] },
  partition: -35.2, partitionGap: [4, 9],   // the art room / music room wall and its opening (z)
  parapet: 1.05, screen: 1.9,          // deck parapets: 1.05 m on the outer sides, a 1.9 m screen wall facing the court
  plant: [-36, -31, -2.9, 0.6, 2.6],     // closed roof plant room on the deck [x0, x1, z0, z1, h]
  lantern: [-27.6, -24.3, 8.8, 12.7, 2.4], // closed rooflight housing at the deck's inner south corner
};
export const SC_HALL = {            // sports hall (west) and pool hall (east twin) on the lower deck
  rect: [-46, -18, 23, 45], y0: 0, y1: 9, colour: [0.74, 0.76, 0.74], style: 'plain',
  inner: 8.2, doors: { outer: [24.6, 28.6], inside: [37, 41], north: [-34, -30] }, doorH: 2.9,
  porch: { depth: 2.6, y: 2.95 },   // door canopies: a solid slab over each door, depth m out from the wall
  pool: { rect: [23, 41, 28.5, 40], deck: 0.4, water: 0.3, lanes: 5 },
};
// Trim of the halls' outside walls (drawn on the high and ultra tiers only): a plinth course broken at the
// doors, pilasters at the structural bays (a base and a capital block each), a string course under the
// clerestory band and one over it (src/school_windows.js bandOf), louvre vents high between the pilasters.
// cap: [height, projection] of the plinth's cap; pilaster: [width, projection]; block: [width, height,
// projection] of the base and capital blocks; course: [height, projection]; vent: [width, height, sill]. In walls, piers and vents
// are centres along the wall: z for the inner and outer walls (22 m, from the north corner), x of the west
// hall for the north wall (28 m, from its outer corner).
export const SC_HALL_TRIM = {
  plinth: 0.9, cap: [0.07, 0.07], pilaster: [0.5, 0.12], block: [0.7, 0.3, 0.16], course: [0.16, 0.1], vent: [1.4, 0.6, 4.4],
  walls: {
    inner: { piers: [23.25, 27.2, 31.5, 35.7, 42.3, 44.75], vents: [25.2, 29.35, 33.6, 43.5] },
    outer: { piers: [23.25, 30.2, 34.5, 38.8, 43.1, 44.75], vents: [32.35, 36.65, 40.95] },
    north: { piers: [-45.75, -41.1, -36.4, -27.6, -23, -18.25], vents: [-43.4, -38.75, -25.3, -20.6] },
  },
};

// Stairs: [x centre, bottom z, y0, y1, width, cheek?]; every run climbs towards -z (north, uphill). A cheek
// height makes solid side walls that rise that far above the treads (they stop bullets and sight lines).
export const SC_STAIR = { run: 6.4 / 24, rise: 4 / 24 };
export const SC_STAIRS = [
  [-54.5, 23.4, 0, 4, 5], [54.5, 23.4, 0, 4, 5],       // base stairs, lower deck -> court terrace
  [-49.6, 3.4, 4, 8, 5], [49.6, 3.4, 4, 8, 5],         // base stairs, court terrace -> teaching level
  [-54.5, -20.6, 8, 12, 5], [54.5, -20.6, 8, 12, 5],   // base stairs, teaching level -> top terrace
  [0, 23.4, 0, 4, 6, 2.0],                             // central stair from the pool deck to the court (solid cheeks)
  [0, 3.4, 4, 8, 6, 1.45],                             // central stair from the court to the atrium front (solid cheeks)
  [-16, 3.4, 4, 8, 4], [16, 3.4, 4, 8, 4],             // side stairs up to the walkway bridges
];
// Ramps (accessible route, lower deck -> court terrace): [low x, z centre, dir, length, width] and the top
// landing [x0, x1] that joins the court terrace.
export const SC_RAMPS = [
  { x: -40, z: 18.6, dir: '+x', len: 21, w: 3.2, land: [-19, -16] },
  { x: 40, z: 18.6, dir: '-x', len: 21, w: 3.2, land: [16, 19] },
];

// Covered walkway along the south front of the teaching level (z range) and its canopy.
export const SC_WALK = { z: [-9, -3], canopyY: 11.2, colStep: 6, x: [-46, 46] };
// Link bridges between the teaching blocks and the atrium (z range, deck top SC_Y.mid, roof).
export const SC_BRIDGE = { z: [-19.5, -16.5], t: 0.4, roofY: 11.3, rail: 1.1 };

// Bus loop on the top terrace: a U-shaped road round a planted island that meets the north boundary.
export const SC_LOOP = {
  island: [-14, 14, -45, -34], road: 5, canopy: [-12, 12, -34, -27.2], canopyY: 16,
  shelter: [-5, 5, -44.6, -37.5, 2.8],      // solid shelter block on the island [x0, x1, z0, z1, h]
  bus: [2.5, -32.55, 11.5, 2.55, 3.1],      // parked bus [x centre, z centre, length, width, height]
  bayIsland: [9, 10.9, -31.5, -27.3],       // kerbed drop-off bay islands (x mirrored)
};

// Covered terrace court on the court terrace: roof on the two solid end walls (each with a wide opening)
// and slim side columns. rect [x0, x1, z0, z1]; walls at x0 / x1, opening [z0, z1, h] in each.
export const SC_COURT = { rect: [-11, 11, 5.5, 16.5], wallX: 11.6, wallZ: [5, 17], roofY: 11.3, opening: [8, 14, 3.2] };
// Markings painted on the terrace court, in metres. ring: the hoop's ring centre, x from the court's middle
// (the post stands at 10.85, the arm reaches 1.38 m in, src/school_props.js scHoop); three / charge: the
// three-point and no-charge arcs round it; keyL / keyW: the key, from the end line in; free / centre: the
// free-throw and centre circles; line: the width of a line; ghost: the older badminton court, half length
// and half width (its short service line is 1.98 m from the back line, its long one 0.76 m inside the side).
// How far the notice board's hood stands proud of its two faces: the usual, and what is left of it when a
// face stands flush against a pavilion wall (test/prop_overlap_audit.test.mjs allows 5 cm into a neighbour).
export const SC_NOTICE_EAVE = { open: 0.14, walled: 0.03 };
export const SC_COURT_MARKS = { ring: 9.47, three: 5.6, charge: 1.25, keyL: 4.8, keyW: 1.9, free: 1.8, centre: 1.8, line: 0.06, ghost: [6.7, 3.05] };

// Railing and parapet heights.
export const SC_RAIL = { lowParapet: 1.3, h: 1.1, post: 1.6, t: 0.05 };

// Team spawns: [x, y, z] per end (Blue -x; Red is the mirror). Four on the court terrace, four on the
// teaching level at the west end, hidden from the far end by the blocks and the staggered cover.
export const SC_SPAWN_A = [
  [-58.5, 4, 7], [-55.5, 4, 8.5], [-58.5, 4, 12.5], [-55.5, 4, 14],
  [-58, 8, -13], [-55, 8, -10.5], [-52, 8, -13], [-49, 8, -10.5],
];
// Closed PE store on each base column of the court terrace [x0, x1, z0, z1, h] (west; mirrored east).
export const SC_BASE_STORE = [-52.4, -48, 6.5, 15.4, 3.0];
// Planting and a bench in front of that store's outer wall [planter width, planter z0, z1, bench z] (west; mirrored east).
export const SC_STORE_FRONT = [1.0, 11.7, 14.8, 7.6];
// Closed store on the walkway level of each base column [x0, x1, z0, z1, h] (west; mirrored east).
export const SC_BASE_SHED = [-59.4, -55, -7.6, -4.2, 2.6];
// Closed pump room on the lower deck of each base column [x0, x1, z0, z1, h] (west; mirrored east).
export const SC_BASE_PUMP = [-59.7, -46.3, 37.5, 44.7, 4.2];
// Solid lobby screen inside each hall's deck door [x from the hall's inner wall, z0, z1, h].
export const SC_HALL_SCREEN = [2.5, 35.5, 42.5, 2.8];
// Compact duel / 2v2 zone (read through map.duelZone): the two plazas either side of the bus loop.
export const SC_DUEL_A = [
  [-41, 12, -43], [-33, 12, -43.5], [-29.5, 12, -41], [-20.5, 12, -41.5],
  [-41, 12, -37.5], [-33, 12, -37.5], [-27, 12, -39], [-20.5, 12, -37.5],
];
// Team flex points. These are not the duel plazas. Aliasing flex to those plazas
// pulled the 4v4 centroid into the west teaching block, and Hold then found no
// side point within a walk of it. Flex stays in the same west bays as SC_SPAWN_A.
// The teaching marks sit beside those base marks. A mark by the top stair made
// the walk down to the lower deck 96 m.
export const SC_FLEX_A = [
  [-58.5, 4, 1.5], [-55.5, 4, 1.5], [-57, 4, 4.5], [-54, 4, 4.5],
  [-58.5, 8, -9.5], [-55.5, 8, -14], [-54, 8, -8], [-48, 8, -5],
];

// Bot navigation, round length and the baked light volume.
export const SC_NAV = { maxH: 14, weight: 2.2 };
export const SC_GI = { probeCell: 1.25, probeCellY: 1.5, maxLayers: 18, voxel: 0.75 };
export const SC_ROUND_TIME = 170;

// Backdrop: hillside to the north, the sea to the south, a few islands, neighbouring blocks.
export const SC_BACK = {
  seaY: -34, seaSize: 9000, hillTop: 150, hillR: 520, shoreRun: 120, slopeTreeStep: 13,
  grid: { x0: -476, z0: -477, step: 8, nx: 119, nz: 120 },   // terrain grid, aligned to the play rect edges
  bump: 9, bumpFar: 60,           // terrain noise amplitude near the play area / growth with distance
  islands: [[-900, 1500, 420, 210, 120, 0.3], [700, 1300, 300, 160, 90, -0.4], [1900, 2300, 700, 330, 170, 0.2], [-2100, 2600, 800, 360, 190, -0.2], [180, 820, 120, 70, 38, 0.8]],
  towers: [[-110, -30, 26, 20, 58], [-108, 25, 22, 22, 42], [112, -36, 24, 18, 64], [114, 20, 28, 22, 38], [-88, 85, 30, 18, 26], [92, 88, 26, 20, 30], [-40, 110, 34, 16, 18], [40, 112, 30, 18, 22]],
  // houses on the hill [x, z, w, d, storeys]; paths [x0, x1, z as a function of x, half width]
  houses: [[-70, -92, 16, 11, 3], [-34, -118, 14, 10, 2], [22, -104, 18, 11, 3], [64, -126, 15, 10, 2], [108, -98, 14, 12, 4], [-118, -128, 16, 10, 3], [0, -160, 20, 12, 3], [150, -150, 16, 11, 2]],
  paths: [[-300, 300, (x) => -78 - 22 * Math.sin(x * 0.011) - 0.00035 * x * x, 3.2], [-180, 240, (x) => -150 + 30 * Math.sin(x * 0.016 + 1), 1.6]],
  towerColours: [[0.86, 0.84, 0.78], [0.74, 0.78, 0.80], [0.88, 0.80, 0.70], [0.80, 0.82, 0.76]],
  colours: { grass: [0.25, 0.36, 0.17], scrub: [0.20, 0.29, 0.15], rock: [0.42, 0.40, 0.35], shore: [0.55, 0.50, 0.40] },
};
