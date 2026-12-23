// Camera views per map for tools/real-shots.mjs: name -> standing player pose [x, y, z, yawDeg, pitchDeg].
// 'soldier15' (or any name starting with 'soldier') parks the opponent 15 m straight ahead.
import { PHOTO_VIEWS } from './photo_views.mjs';

// maps without their own list: the audit's views, poses with a floor height only where the map has several levels
const audit = (map) => Object.freeze(Object.fromEntries(Object.entries(PHOTO_VIEWS[map]).map(([k, v]) => [k, [v[0], v[1] ?? 0, v[2], v[3], v[4]]])));

export const REAL_VIEWS = Object.freeze({
  ...Object.fromEntries(['bridge', 'port', 'hkcentral', 'namwai', 'oceanpark'].map((map) => [map, audit(map)])),
  // Harbour Pier (+x east into the low sun, -z the freighter's side; deck 64 x 44 m at y 0): the two spawns, the
  // deck boxes close up and at their foot (light under them), the freighter, the barges, both quays' stacks,
  // the water over the rail, the apron under foot and a soldier.
  pier: Object.freeze({
    ...audit('pier'),
    box: [-14, 0, -10.6, 150, 2],
    boxFoot: [-13, 0, -9.6, 180, -28],
    boxEnd: [-18.2, 0, -7, -90, 0],
    ship: [8, 0, -19, 20, 10],
    shipHull: [-10, 0, -20.6, -30, -6],
    water: [-10, 0, 20.6, 170, -16],
    barge: [14, 0, 20.4, 200, 2],
    stacksE: [22, 0, 2, -90, 9],
    stacksW: [-22, 0, -2, 90, 9],
    hut: [-26, 0, 13, -20, 0],
    gantry: [0, 2.4, 6, 30, -4],
    soldier15: [-22, 0, -14, -90, -1],
  }),
  peak: Object.freeze({
    spawnA: [-64, 16, -58, 90, -2],
    spawnB: [64, 16, -58, -90, -2],
    lugard: [-30, 16, -58, 90, -4],
    rockcut: [-14, 16, -50, 160, 6],
    plaza: [-12, 16, -20, 100, -6],
    tram: [46, 16, -30, 90, 0],
    road: [-60, 4, 50, 60, -4],
    close: [-4, 16, -22, 30, -50],
    wall: [-20, 16, -48, 180, -12],
    soldier15: [0, 16, -60, 180, -1],
    weapon: [0, 16, -16, 45, -8],
    lookout: [0, 18, -64, 180, -6],
  }),
  // Old Town: the piazza, the main street into the low sun, a lane, the church, a house inside, a limewashed front
  // close up (its peeling), a soldier at 15 m, setts under foot, a back lane; 'roofs' is a free camera above the
  // houses.
  town: Object.freeze({
    piazza: [9, 0, 11, 40, -3],
    street: [52, 0, -2.5, 90, -2],
    alley: [25, 0, 40, 0, -1],
    church: [-6, 0, -13, 10, 8],
    interior: [-40, 0, 13, 90, -8],
    peel: [-43, 0, 6.6, 180, 2],
    soldier15: [40, 0, 2.5, 90, -1],
    setts: [14, 0, 1.5, 100, -35],
    lane: [-25, 0, -40, 180, -4],
    // photo pass 2026-12-23: a house door with its plants, the walled yard, the far row beyond the north edge,
    // the cars behind the depot fence, the plaza trees, an upstairs room
    door: [-40.5, 0, 5.5, 165, 2],
    yard: [-41, 0, 24.5, 100, -6],
    north: [-25, 0, 41.5, 150, 3],
    fence: [-60, 0, 10, 105, 0],
    trees: [-3, 0, 6, 140, 8],
    upstairs: [-41, 3.2, 12.5, 60, -6],
    window: [-34, 0, 7.5, 140, 12],
    blocks: [-13, 0, 25.5, 200, 10],
    cabinet: [-43, 0, 14.5, 0, -8],
    cabinet2: [-43, 0, 11.5, 180, -8],
    car: [-33.5, 0, 6.6, 20, -12],
    carside: [-35, 0, 0.9, 180, -14],
    carlit: [-18, 0, -6.4, 180, -14],
    bins: [-42.3, 0, 21, 74, -12],
    ladder: [-42.3, 0, 24.5, 130, -6],
    cypress: [-58, 0, 30, 80, 14],
  }),
  // Hillside School (+x east, +z south and downhill; levels y 0 / 4 / 8 / 12)
  school: Object.freeze({
    spawnA: [-57, 4, 10, -90, -3],
    corridor: [-45, 8, -18, -90, -3],
    classroom: [-31.2, 8, -21, 50, -10],
    lab: [31.2, 8, -21, -50, -10],
    canteen: [-11, 8, -10.5, -55, -6],
    stairs: [0, 4, 9.5, 0, 6],
    court: [-9, 4, 15.5, -60, -8],
    walkway: [-41, 8, -6, -90, -2],
    busloop: [-32, 12, -40, -90, -4],
    lowdeck: [-57, 0, 20, -90, -3],
    gym: [-44, 0, 30, -105, -5],
    pool: [44, 0, 31, 105, -8],
    library: [26.5, 4, -1.5, -150, -6],
    art: [-26.5, 4, -1.5, 150, -6],
    retain: [-30, 0, 21, 10, 6],
    floorclose: [-40, 8, -18, -90, -45],
    soldier15in: [-45, 8, -18, -90, -1],
    soldier15out: [-9, 4, 11, -90, -1],
  }),
  // Ocean Park / Headland Park (+x east, +z south; terraces 3.5 m apart, the promenade at y 15): the two spawns,
  // the lawn close up, the lagoon and its pebble bed, a retaining wall, a kiosk, the carousel, the wooded
  // headland over the rail and a soldier on the promenade (more, with free cameras: tools/oceanpark-photo-shots.mjs)
  oceanpark: Object.freeze({
    spawnA: [-83.75, 15, 6.25, -90, 0],
    spawnB: [57.25, 15, 6.25, 90, 0],
    lawn: [-1.75, 15, 19.25, -90, -35],
    lagoon: [20.25, 22, -2.75, 150, -14],
    lagoonLow: [44.25, 18.5, -29.75, 80, -8],
    wall: [-69.75, 15, 14.25, -60, -6],
    kiosk: [-19.75, 15, 24.25, 60, 0],
    carousel: [-32.75, 15, 20.25, 72, 6],
    seaView: [-59.75, 15, 20.25, 180, -4],
    soldier15: [-1.75, 15, 19.25, -90, -1],
  }),
});
