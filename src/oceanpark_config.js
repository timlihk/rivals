// Tunables for the Headland Park map (src/map_hk_oceanpark.js and the oceanpark_*.js builders). Positions are
// metres in the map frame of tools/oceanpark-map-osm.mjs (+x east, +z south); heights are metres in the map's
// own frame, whose floor (y = 0) is the lowest terrace of the play area (108.9 m above sea level).
// The play rectangle itself comes from the generated data (OP_PLAY): 220 x 120 m round the upper cable car
// station, the lagoon and the swing ride.

// Terraced ground: the 30 m elevation model quantised to flat cells (colliders are axis-aligned boxes).
export const OP_GROUND = {
  nx: 18, nz: 10,  // terrace cells over the play rectangle (12.2 x 12 m)
  step: 3.5,       // m, height of one terrace level
  baseY: 1,        // m, height of the lowest terrace (above y = 0, where the nav grid and the light volume start)
  riser: 0.25,     // m, stair riser: <= 0.25 m for smooth climbing (14 per 3.5 m level)
  tread: 0.45,     // m, stair tread: atan(0.25 / 0.45) = 29.05 deg (< 30 deg), run = 6.3 m
  stairW: 2.8,     // m, stair width
  maxPadCells: 4,  // building footprints of up to this many cells get a flat pad under them (station halls always do)
  maxStairs: 16,   // mapped steps and footpaths may place at most this many stairs; more follow from connectivity
  stairSpread: 26, // m, connector stairs keep this far from a stair already placed (they are spread along a wall)
  linkBias: 4,     // m of footpath distance per cell of the smaller piece: small pockets are joined first
  treadOverlap: 0.02, // m, neighbouring treads overlap: a nav cell centred on a tread edge must lie in one of them
  wallDrop: 0.5,   // m, a retaining wall continues this far below the terrace it stands on
  edgeDrop: 9,     // m, the outer wall of a boundary cell reaches this far down (hides the seam to the backdrop)
  yardH: 2.6,      // m, hoarding round a closed yard
  railH: 1.12,     // m, safety railing height along cliff edges and terrace drops
  kerbH: 0.26,     // m, stone kerb height beneath cliff railings
};

// Bot navigation and the baked light volume. The play area climbs to 39.5 m, far above the 18 m the light
// volume covers by default, so the map asks for a taller, coarser one: 24 layers of 2 m reach 48 m
// (src/render_gi.js reads map.gi). Probes 1.5 m apart keep the bake near the cost of a flat large map.
export const OP_NAV = { maxH: 74, weight: 2.2, capH: 2.4, expand: 160000 }; // A* cap: the terraced grid is too dense for the 12k default
export const OP_GI = { probeCell: 1.5, probeCellY: 2, maxLayers: 24, voxel: 0.75 };

// Round length for the map (s): the 220 m hillside takes longer to cross than a 130 m yard.
export const OP_ROUND_TIME = 180;

// Backdrop: the elevation model drawn out to +-backdropR, aligned with the play area (backdropInner) and
// blended from the terrace levels to the real ground over backdropBlend metres.
export const OP_BACKDROP = {
  R: 900, inner: 14, blend: 55, seaSize: 14000,
  seed: 11, patch: 55,
  // coastal granite cliff outcrops along mapped cliffs & headland drop-offs
  rockCount: 90,
  // distant southern Hong Kong island silhouettes [x, z, rx, rz, peakH, rot, seed]
  islands: [
    [-1950, 1250, 560, 280, 135, 0.35, 1],   // western ridge (Ap Lei Chau direction)
    [-2350, 2650, 820, 430, 195, -0.25, 2],  // south-west island (Lamma direction)
    [-260, 1850, 290, 175, 72, 0.55, 3],     // rocky islet south of the headland
    [1180, 2150, 390, 210, 96, -0.45, 4],    // south-east rocky island
    [2450, 2900, 700, 380, 168, 0.2, 5],     // distant south-east archipelago
    [2150, 1150, 480, 250, 120, -0.5, 6],    // eastern headland/island
    [-900, 1500, 160, 95, 46, 0.9, 7],       // low rocky islet (mid distance)
    [520, 1350, 210, 120, 58, -0.3, 8],      // twin-topped islet south-east (mid distance)
  ],
};

// Building appearance: walls lower than minWindowH get no windows, buildings up to kioskH take the park's
// painted kiosk colours and may have their fronts shuttered.
export const OP_APPEAR = {
  minWindowH: 4.6, kioskH: 7.5, backdropR: 90, colliderCell: 1.0,
  sink: 1.2, backdropSink: 5.0, plinthBand: 0.55, parapetH: 0.38,
  shutterH: 2.55, counterH: 1.0, canopyT: 0.32, postStep: 5.5, post: 0.28,
};

// Open shelters on the OSM building=roof footprints (src/oceanpark_shelter.js): portal frames every `bay` m,
// starting `end` m in from the footprint's ends; a span across the footprint shorter than `minSpan` gets no
// frame, one shorter than `twoPosts` a single post; posts stand `inset` m in from the roof edge. Sections:
// post side, rafter and purlin [width, depth], deck thickness, fascia [height, thickness], gutter, base plate
// [side, thickness], knee brace reach. `soffit`: sRGB of the deck's painted lining.
export const OP_SHELTER = {
  bay: 3.6, end: 0.5, minSpan: 0.9, twoPosts: 2.2, inset: 0.3,
  post: 0.14, rafter: [0.1, 0.2], purlin: [0.08, 0.14], deck: 0.07, fascia: [0.3, 0.05], gutter: 0.11, plate: [0.3, 0.02], brace: 0.55,
  soffit: [0.82, 0.81, 0.76],
};

// The lawns as turf (src/turf.js, bound by src/oceanpark_runtime.js). paths: trodden lines [x0, z0, x1, z1, width]
// (from the promenade hut's service door to the paving; a corner cut on the carousel lawn). tint: linear colour
// of the blade tufts (the lawn scan's mean, src/oceanpark_real_config.js). blades: quality tiers that draw them.
export const OP_TURF = {
  paths: [[6.6, 23.2, 0.2, 20.6, 0.8], [-25.0, 18.2, -30.4, 13.2, 0.9]],
  tint: [0.118, 0.182, 0.047],
  blades: ['high', 'ultra'],
};

// Inside the station hall (src/oceanpark_station_hall.js): purlins under the roof, cable tray height, length of
// the lane dividers behind the gates, x of the keep-clear lines beside the machinery pens, dado height, bench
// [length, seat height, depth] every `benchStep` m along the east wall, the hanging sign [w, h] at `signY`, and
// the two out-of-service cabins [x, z, turn] hanging `clear` m off the floor, and the notice boards' sign keys.
export const OP_HALL = {
  purlins: 5, trayY: 6.2, lane: 3.6, clearX: [81.7, 91.6], dado: 1.2, bench: [2.2, 0.45, 0.42], benchStep: 5,
  sign: [3.4, 1.05], signY: 4.6, parked: [[86.6, -29.6, 0], [86.6, -35.4, 0]], clear: 0.22, boards: ['cable', 'aquarium', 'toilets'],
};

// Where each team starts. Both rows stand on the level-4 promenade (y = 15), facing each other, still
// hidden by the terraces between them. The old Blue pavilion sat on the west boundary and the old Red
// rows stood inside the station hall, so the fight was a 200 m walk around the lagoon.
// Blue: open pavilion facing east. Red: shelterB on the east promenade, open to the west. The station
// bay OP_SPAWN.B is unchanged: the concourse, mezzanine and arch are built from that box, not from the rows.
export const OP_SPAWN = {
  A: { x0: -91.0, x1: -80.2, z0: 2.4, z1: 11.2 },
  B: { x0: 91, x1: 105.6, z0: -7.8, z1: 8, doorZ0: -7.8, doorZ1: -5.2, doorZ2: 5.2, doorZ3: 8 },
  shelterB: { x0: 55.6, x1: 60.0, z0: 1.2, z1: 12.4 },
  shelterPiersB: [3.7, 6.3, 8.9], // z of the Red shelter's front piers after the corner one: midway between the spawn rows
  rowsA: { x: [-89.5, -85.8], z: [3.8, 6.0, 8.2, 10.0] },
  rowsB: { x: [56.4, 58.0], z: [2.4, 5.0, 7.6, 10.2] },
  // one spawn per end stands outside the shelter, still on y = 15, with a clear look toward the enemy
  outA: [-82.6, 5.6], outB: [56.6, 0.2],
  wallH: 3.8,      // m, the pavilion's colonnade height (the pitched/overhanging roof sits on top)
  wallT: 0.28,     // m, rear wall thickness
  dress: { dado: 1.1, bench: [1.8, 0.45, 0.4], benchAt: [2.5, 6.5], sign: [1.8, 2.5] },
  post: 0.34,      // m, pavilion colonnade piers
};

// Rooflights of the Blue pavilion (src/oceanpark_areas.js). The pavilion stands in a sunk bay (retaining wall to
// the north, its own walls west and south, the stair court rising to the east), so under a closed slab the
// baked sky light inside was nil and the spawn opened on a black screen. Two louvred openings in the canopy let
// the sky and striped sun in: `x` insets of the openings from the west / east wall line, `z` their bands from
// the north wall line, the louvre fin [thickness, depth] at `step` m centres, and the upstand round each opening.
export const OP_ROOFLIGHT = { x: [1.4, 0.9], z: [[0.7, 3.7], [5.1, 8.1]], fin: [0.05, 0.2], step: 0.42, curb: [0.1, 0.14] };

// Galvanised steelwork of the shelters and the station (src/oceanpark_areas.js, src/oceanpark_station.js):
// chamfer of the square columns, their stone plinths and the turnstile tops (built on desktop-class devices
// only, parkLeanBuild() in src/oceanpark_tier.js), chamfer of the turnstile housings (every tier, as before),
// and the bearing plate and anchor bolts at each column foot (desktop tiers only).
export const OP_STEEL = { chamfer: 0.024, plinthChamfer: 0.03, plate: [0.12, 0.022], bolt: [0.021, 0.03], turnstileChamfer: 0.05, turnstileTop: 0.02 };

// Lawns (src/oceanpark_terrain.js): [width, height] of the stone edging strip that stands where a grass
// terrace meets a paved one on the same level (desktop tiers only, src/oceanpark_tier.js).
export const OP_LAWN = { edge: [0.15, 0.05] };

// Under-canopy lining of the two shelters (src/oceanpark_areas.js, desktop tiers only): sRGB colour of the
// painted steel deck, [width, depth] of its ribs at `step` m centres, the inset from the roof edge, and the
// surface-mounted lamp fittings [length, height, width] hung under the middle beam.
export const OP_SOFFIT = { paint: [0.80, 0.78, 0.72], rib: [0.06, 0.035], step: 0.3, inset: 0.05, lamp: [0.9, 0.05, 0.16] };

// The cable car station hall (the mapped station footprint): walls with a clerestory band, open north
// cableway portal, the concourse, the gondola bay with its two bull wheels, ticket booth, and Red spawn bay.
export const OP_STATION = {
  wallT: 0.42, glassY0: 9.2, glassY1: 11.8, paneW: 3.6, floorLift: 0.03,
  roof: [0.54, 0.58, 0.62],          // sRGB, corrugated steel roof and raised clerestory lantern
  westDoor: [-9.5, 3.5, 5.8],        // [from, to, height] along the west wall: wide main entrance
  southDoor: [72, 78.5, 4.6],        // along the south wall (to the alley beside the aquarium)
  northPortal: [73.5, 99.5, 4.6, 8.8], // [x0, x1, y0, y1] open portal on the north wall for the cable loops
  spineX: 89.2, coreZ0: -8, coreH: 3.6, // back room frame with wide central archway open to concourse
  columns: [[73.5, -33], [83.5, -33], [89.5, -33], [102.5, -33], [73.5, -21], [83.5, -21], [89.5, -21], [102.5, -21], [73.5, -2], [83.5, -2]],
  column: 0.62,
  cableY: 6.4, wheelR: 1.65,         // gondola cable and spoked bull wheels
  fence: 1.25, fenceH: 1.35,         // machinery fence round each bull wheel
  platformZ: -11.3,                  // platform edge safety line
  bayZ: [-25.5, -11.4],              // fenced machinery zone
  turnstiles: [77.5, [-6.5, -3.0, 0.5]], // x of ticket gates and their z
  roofOver: 1.6, roofT: 0.42, lantern: [0.52, 0.72, 1.5],
};

// The lagoon (the mapped water body in the middle of the terraces): a shallow sheet of water flush with the
// paving, a stone rim, and planted islands with palms.
export const OP_LAGOON = {
  depth: 0.07, rimW: 0.55, rimH: 0.16,
  island: [2.6, 0.6], islands: [[0.3, 0.55], [0.68, 0.35], [0.5, 0.8]],
};

// Colours (linear RGB) of the invented park finishes.
export const OP_PAINT = {
  // (reds and yellows held back: in the low sun the old ones clipped to pure plastic red and yellow)
  kiosk: [[0.64, 0.28, 0.22], [0.20, 0.38, 0.50], [0.76, 0.61, 0.30], [0.24, 0.42, 0.33], [0.80, 0.76, 0.68]],
  canopy: [[0.68, 0.25, 0.19], [0.17, 0.34, 0.47], [0.78, 0.65, 0.31], [0.20, 0.39, 0.31]],
  ride: [[0.82, 0.18, 0.14], [0.14, 0.38, 0.62], [0.88, 0.68, 0.16], [0.16, 0.50, 0.44], [0.86, 0.82, 0.72]],
  hoist: [0.82, 0.78, 0.70],
  roofMetal: [[0.18, 0.40, 0.34], [0.20, 0.34, 0.48], [0.52, 0.20, 0.16], [0.68, 0.58, 0.36], [0.48, 0.52, 0.55]],
  roofFlat: [[0.48, 0.48, 0.45], [0.56, 0.54, 0.50], [0.42, 0.44, 0.45], [0.60, 0.58, 0.53]],
  roofTile: [[0.50, 0.24, 0.16], [0.42, 0.20, 0.15], [0.30, 0.34, 0.30]],
  shutter: [0.56, 0.58, 0.60],
  hoarding: [0.18, 0.35, 0.33],
  brass: [0.78, 0.62, 0.24],
};

// Furniture for the play area (merged, with colliders).
export const OP_FURNITURE = {
  lampStep: 20,
  lampH: 5.8,
  benchStep: 28,
  binShare: 0.55,
  planterStep: 14,
  planterShare: 0.18,
  palmShare: 0.38,
  bench: [1.8, 0.52, 0.45],
  // queue corrals with shade canopies: before station entrance and beside rides
  queue: { x0: 61.5, x1: 67.2, z: [-7.2, -3.0, 1.2], post: 0.16, h: 3.4 },
  signs: [
    ['cable', 58, -11, 1.57], ['exit', -95, -5, -1.57], ['toilets', 12, -70, 0],
    ['aquarium', 76, 12, 0], ['toilets', -95, -62, 0], ['aquarium', 52, -8, 0],
    ['exit', 56, 10, 0], ['cable', -56, -58, 0],
  ],
  planter: [1.65, 0.72],
  treeMargin: 32,
  treeStep: 9.5,
  palmStep: 16,
  edgeInset: 1.45,
  clear: 1.2,
  // standalone shuttered promenade kiosk booths [x, z, ry, signKey, colorIdx] placed on open plazas
  kiosks: [
    [-76, 14, 0, 'drinks', 1],
    [-18, 16, 0, 'snacks', 0],
    [48, -42, Math.PI, 'gifts', 2],
    [16, -63, Math.PI, 'snacks', 3],
  ],
  // breakable supply crate clusters [x, z] (park maintenance / delivery areas, nothing resting on them)
  crates: [
    [66.2, 7.6], [67.6, 7.6], [66.2, 9.1],
    [-93.2, -6.2], [-91.9, -6.2],
    [-55.5, 16.5], [-54.2, 16.5],
    [44.5, 14.5], [45.8, 14.5],
    [-16.5, -52.5], [-15.2, -52.5],
    [35.5, -75.5],
  ],
};

// Rides and backdrop pieces (all generic, none a copy of a named ride, NO animals).
export const OP_RIDES = {
  // generic seaside carousel with canopy, poles, and stylized sailboats/carriages (NO animals)
  carousel: { x: -42, z: 16, r: 4.5, deckH: 0.42, h: 4.6, roofH: 2.3, poles: 10 },
  // mapped swing tower on the north-west terrace
  swing: { x: -68, z: -77.5, r: 5.2, h: 13.5, seats: 16, plinth: 7.4 },
  // roller coaster along the north ridge on real tubular steel A-frame supports (arches cleanly above summit roofs)
  coaster: {
    z: -88.5, step: 2.2, gauge: 1.15, supportStep: 15, minClear: 9,
    main: [[-148, 48], [-110, 50], [-68, 54], [-24, 55.5], [8, 52.5], [34, 37], [72, 22], [112, 16]],
    west: [[-158, -94, 15], [-166, -112, 10], [-168, -138, 6], [-162, -168, 4], [-150, -195, 3]],
    east: [[128, -94, 9], [138, -112, 7], [140, -140, 5], [134, -175, 4], [120, -205, 3]],
  },
  // landmark Ferris wheel in the south-east backdrop rising cleanly above the ridge
  wheel: { x: 102.5, z: 183.3, r: 23, hub: 34, cabins: 20 },
  // gondolas proportioned naturally against a 1.8 m soldier: 1.65 m W x 1.85 m H x 1.55 m D
  gondola: { speed: 3.4, spacing: 46, cabin: [1.65, 1.85, 1.55], drop: 1.15, cut: -440, pylon: 1.0, minClear: 8.5 },
};

// Direction signs (generic, bilingual): [key, Chinese, English].
export const OP_SIGNS = [
  ['cable', '纜車', 'CABLE CAR'],
  ['exit', '出口', 'EXIT'],
  ['toilets', '洗手間', 'TOILETS'],
  ['aquarium', '水族館', 'AQUARIUM'],
];

// Generic kiosk fascia / menu boards (bilingual, NO brands or park names): [key, title, subtitle, bgHex, accentHex].
export const OP_KIOSK_SIGNS = [
  ['snacks', '小食亭  SNACKS', '輕食 · 雪糕 · 熱飲   CLOSED', '#8b2b20', '#f4d37a'],
  ['drinks', '飲品站  DRINKS', '清水 · 茶飲 · 果汁   CLOSED', '#1b506e', '#9be2f5'],
  ['gifts', '紀念品  SOUVENIRS', '明信片 · 太陽帽 · 禮品   CLOSED', '#7a5216', '#f7df99'],
  ['tickets', '遊客服務  VISITOR INFO', '園區地圖 · 儲物櫃   CLOSED', '#1c5440', '#b7ebd4'],
];

// Shadow casting (src/oceanpark_far.js): geometry farther than `margin` metres outside the play rectangle
// never draws into the sun shadow map; neither do the moving gondolas (they cross the map 10-40 m up and
// were 12k triangles in every shadow pass).
export const OP_FAR = { margin: 10, gondolaShadow: false };

// Strings of pennants between lamp posts (src/oceanpark_festive.js): span [min, max] m between two posts on the
// same terrace (`level` m), `hang` m up the post, sag as a share of the span (at most sagMax m), a pennant
// [width, drop] every `step` m on a cord `cord` m thick, kept `clear` m from every collider. Colours: linear RGB.
export const OP_FESTIVE = {
  span: [9, 46], level: 0.4, hang: 4.9, sag: 0.045, sagMax: 1.3, step: 0.62, flag: [0.36, 0.46], cord: 0.012, clear: 0.25,
  colours: [[0.80, 0.10, 0.08], [0.92, 0.66, 0.08], [0.05, 0.36, 0.62], [0.86, 0.84, 0.78], [0.90, 0.34, 0.06], [0.07, 0.48, 0.36]],
};

// The closed wood on the headland round the park (src/oceanpark_areas.js buildHillWood): crowns on a jittered
// grid of `step` m (`leanStep` on phones and tablets) out to `reach` m from the play rectangle, growing from
// `size[0]` to `size[1]` instance scale with distance (so far crowns still close the canopy), none below
// `seaClear` m above the sea or on ground steeper than `slope`, none within `clear` m of the play rectangle.
// Within `near` m whole trees stand instead (`nearShare` of the grid points), where single leaves are seen.
export const OP_WOOD = { step: 7.0, leanStep: 12, reach: 640, size: [2.0, 4.6], seaClear: 7, slope: 0.85, clear: 3.5, thin: 0.12, near: 75, nearShare: 0.6, farThin: 0.62 };

// Compact duel / 2v2 zone (read by src/namwai_spawns.js through map.duelZone): Blue on the plaza terrace
// south of the summit hall (level 6), Red on the slate terrace south-east of the lagoon (level 5).
// The grids sit just west of where they used to, so a Hold point can stand on the central plaza more
// than 25 m from every flex anchor. Every cross pair stays inside 45-70 m with no eye-height sight line.
// 3 x 3 grids so the lists match the length of the wide spawn lists.
export const OP_DUEL = {
  A: { x: [-23.4, -20.6, -18.5], z: [-9.75, -6.25, -3.25] },
  B: { x: [38.75, 42.25, 44.2], z: [-3.25, 0.25, 3.75] },
};

// Plaza cover and height (src/oceanpark_cover.js). Cover: a grid of probe points `step` m apart over the play
// area; where no solid at least `minH` m tall stands within `near` m of a walkable probe, one closed-park
// object is placed (service cart, ticket booth, raised planter, stacked delivery boxes), never within
// `keep` m of a spawn. Bridge: a footbridge at terrace level 6 from the north rim of the lagoon out over
// the water, with a stair down to the lagoon floor at its south end. Overlook: a closed service kiosk on the
// level-5 plaza with a roof deck (solid parapet on the open sides) reached by a stair on its west flank.
export const OP_COVER = {
  step: 10, near: 5.5, minH: 1.0, r: 1.5, reach: 3.5, keep: 4, spawnKeep: 9,
  cart: [2.3, 1.25, 1.2], booth: [1.7, 2.45, 1.7], planter: [2.8, 1.05, 1.1], boxes: [1.2, 1.0, 1.2],
  slotPlanter: 0.9, // height of the planter that fills a stair-side slot (OP_BRIDGE.midStairs slotTo)
  slotShrubStep: 1.6, // shrubs along it
};
// Two stair mouths up the east retaining wall (column i = 12, lip at x = play minX + 13 * cell). The wall
// is one terrace (3.5 m): the y = 15 promenade on the east cannot step onto the y = 18.5 plaza, so every
// route from the east end used to loop north around the lagoon. South mouth is the fight lane, north mouth
// is the long side. Piers are solid cover on the plaza past each mouth (not rails: rails do not block eyes).
export const OP_TREE_PIT = { kerbW: 1.52, kerbH: 0.14, rimT: 0.14, soilW: 1.28, soilH: 0.05 };

export const OP_LIPS = {
  stairs: [{ z: 5.0, w: 3.6 }, { z: -5.5, w: 3.6 }, { z: -20.0, w: 3.6 }, { z: -40, w: 3.4 }],
  // Open pad on the east promenade, north of the spawn rings. Hold's side point has to sit about
  // 32 m of walking from the red team centroid, and every closer node is inside a 25 m spawn ring.
  // Planters and lamps must stay off this pad or the 4 m clearance test rejects it.
  holdPad: [51.5, -36.5, 61.5, -23.5],
  piers: [
    [40.2, 8.6, 1.6, 2.4],
    [10.0, 5.0, 1.6, 2.6],   // breaks the z = 5 plaza lane (was a 78 m eye line)
    [36.0, 16.2, 1.6, 2.4],  // breaks the south promenade eye line
    [2.0, 3.4, 1.5, 2.4],
    [32.0, -38.0, 1.6, 2.4], // cover beside the north stair mouth
    [18.0, -30.0, 1.5, 2.4],
    // These three posts stand on the plaza nodes placePoints would rather use for Hold B. The
    // southern one is the gunfight (captures there never finish). The next two are still inside the
    // same fight, so half the bots never reach their home point. Clearance then takes the fair node
    // at about z = -22, off that lane and still well short of the north rim.
    [8.3, -6.8, 1.6, 2.4],
    [7.0, -12.4, 1.6, 2.2],
    [5.8, -17.0, 1.4, 1.2],
    // Screen just east of Hold A. Blue's route onto that point is open ground, and one seed walks
    // past the circle and sees Red on the plaza before the 8 s capture finishes. The screen is on
    // the y = 22 terrace, clear of A's 4 m pad (the point is 10 m to the west) and clear of the z = 1 drop.
    [-38.0, -4.7, 1.2, 10.6],
    // Screen south of Hold C on the y = 15 east promenade: shields C (z = -29.3) from the z = -20 bridge & lip stair.
    [52.2, -23.0, 4.2, 1.2],
  ],
};
export const OP_BRIDGE = {
  x: 31, w: 2.8, z0: -47.4, z1: -18.4, deckT: 0.3, pier: 0.45, pierStep: 6.5, railH: 1.1,
  ewZ: -20.0, ewW: 3.2, ewX0: 12.2, ewX1: 41.2,
  midStairs: [
    { alongX: false, dir: -1, edge: 1.0, c: 34.2, w: 3.6 },
    { alongX: false, dir: -1, edge: 1.0, c: -29.0, w: 3.6 },
    // slotTo: a raised planter fills the 1 m slot from the stair's side to the retaining wall at z 1 (a dead end)
    { alongX: true, dir: 1, edge: -73.3333, c: 3.6, w: 3.2, slotTo: 1.0 },
  ],
};
export const OP_OVERLOOK = {
  x0: 24.2, x1: 32.2, z0: 8.2, z1: 12.4, parapetH: 1.05, parapetT: 0.3, stairW: 2.6,
};
// Two closed snack kiosks staggered across the south promenade (the y = 15 band between the z = 13 retaining wall and the z = 25 play edge), either side
// of the middle. Their z spans overlap, so no straight line runs the 120 m length of the promenade (it was the
// longest open sightline in bot matches, 132 m); a walker zig-zags between them. Each [x centre, z0, z1, side
// the shutter faces: -1 north / +1 south]. Measured 2026-12-07.
export const OP_KIOSKS = {
  y: 15, len: 4.6, h: 2.7,
  items: [[-9, 13, 19.4, 1], [9, 18.6, 25, -1]],
};

// Backdrop buildings outside the play area (src/oceanpark_backdrop.js). Only buildings whose height OSM does
// not give (flag `assumed`) and whose façade style is inferred get a role; tagged ones keep their tags and
// only gain a roof when OSM has no roof:shape. Roles (all marked "style inferred"): `hotel` for big
// footprints (storeys, balconies), `service` for small ones (one storey, hipped roof when rectangular).
// The pier pavilion is invented outright (OSM maps no pier there): a timber pier from the shore below the
// south-west slope with an open pavilion at its end. Floors sit low on the downhill side so the exposed
// plinth stays under `plinthMax` and at least `showUp` of the wall height clears the uphill ground.
export const OP_BACKDROP_BLD = {
  hotelArea: 450, hotelStoreys: 4, storeyH: 3.3, balconyD: 1.15, balconyT: 0.16, balconyRail: 0.95,
  serviceH: 4.2, serviceRoofK: 0.32, rectK: 0.82, plinthMax: 1.4, showUp: 0.55, sink: 3,
  hotelWalls: [[0.92, 0.90, 0.85], [0.86, 0.83, 0.76], [0.80, 0.86, 0.88]],
  serviceWalls: [[0.83, 0.74, 0.58], [0.66, 0.76, 0.70], [0.84, 0.80, 0.72], [0.72, 0.70, 0.78]],
  balconyFronts: [[0.20, 0.42, 0.56], [0.76, 0.32, 0.24], [0.88, 0.88, 0.84]],
  pier: { toward: [-70, 160], len: 46, w: 4.2, deckUp: 1.6, pileStep: 5, pav: 9, pavH: 3.4, roofH: 3.2 },
};

// Coast (src/oceanpark_coast.js): the SRTM model reads 3-25 m over the water round the headland (radar noise
// over the sea), which drew a flat green shelf where the sea should be. Seaward of the OSM coastline the
// backdrop ground is pushed below the sea surface: `drop` m at the line, sloping down `slope` m per metre
// out to sea; on land the ground rises from `lip` m above the sea at most `rise` m per metre. The signed distance is precomputed on a `cell` m raster over the backdrop.
export const OP_COAST = { cell: 20, drop: 2.5, slope: 0.12, maxDepth: 30, lip: 1.5, rise: 0.55 };

// Map-gated team patrol envelope & elevated crossing/overlook anchors (read by src/bot_roles.js).
export const OP_PATROL = {
  bounds: { minX: -74, maxX: 54, minZ: -38, maxZ: 20 },
  stepClimb: 4.2,
  highRange: 38,
  highBias: 0.65,
  openHighBias: 0,
  highSpots: [[31, 22, -20], [22, 22, -20], [31, 22, -34], [28, 22, 10], [28, 22, 10]],
  openSpots: [[-18.3, 15.0, 17.8], [-11.8, 15.0, 21.3], [-2.8, 15.0, 21.3], [0.3, 15.0, 17.3]],
};
