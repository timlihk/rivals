// Config and spatial constants for "The Peak" (Victoria Peak, Hong Kong) — Pass 2.
// Playable footprint: 224 m x 160 m (35,840 m2), vertical span 0..28 m across 8 elevations.
// Frame: +x east (Red / Tram Terminus / Bus Bay), -x west (Blue / Harlech / Peak Garden / Hairpin),
//        -z north (Lugard Walk, 40m Viaduct, Open Lookout -> Central towers 1.0-1.6km, Harbour, Kowloon),
//        +z south (Peak Road Hairpin, Bus Terminus, Taxi Rank -> Peak Summit Ridge & South China Sea).

export const PEAK_BOUNDS = Object.freeze({ minX: -112, maxX: 112, minZ: -80, maxZ: 80 });

export const PEAK_LEVELS = Object.freeze({
  subY: -2,
  lowRoadY: 0,
  hairpinY: 4,
  upperRoadY: 8,
  midTerraceY: 12,
  plazaY: 16,
  lookoutUpY: 18,
  upperY: 20,
  roofY: 24,
  topDeckY: 28,
  wallTop: 44,
});

export const PEAK_STAIR = Object.freeze({
  riser: 0.25,
  tread: 0.45,
  overlap: 0.02,
  stepsPerLevel: 16, // 16 * 0.25 = 4.0 m; run = 7.2 m, slope = 29.05 deg (< 30 deg)
});

export const PEAK_NAV = Object.freeze({ maxH: 36, weight: 2.2, capH: 2.4 });
export const PEAK_GI = Object.freeze({ probeCell: 1.5, probeCellY: 2, maxLayers: 20, voxel: 0.75 });
export const PEAK_ROUND_TIME = 180;

// Map-level patrol envelope & high-ground anchors (drives vertical engagement across all levels).
export const PEAK_PATROL = Object.freeze({
  bounds: { minX: -102, maxX: 100, minZ: -70, maxZ: 72 },
  stepClimb: 4.5,
  highRange: 95,
  highBias: 0.78,
  highSpots: [
    [-34, 28, -2],
    [36, 24, -14],
    [36, 24, -14],
    [36, 24, 5],
    [34, 20, -10],
    [-10, 20, 6.2],
    [10, 20, 6.2],
    [-6, 18, -64],
    [6, 18, -64],
    [-36, 16, -58],
    [36, 16, -58],
  ],
});

export const PEAK_ZONES = Object.freeze({
  // Roadway & Peak Garden (y = 0, 4, 8)
  lowRoad: { x0: -104, x1: 76, z0: 56, z1: 76 },
  hairpinDeck: { x0: -104, x1: -76, z0: 36, z1: 50 },
  upperRoad: { x0: -62, x1: 104, z0: 26, z1: 49 },
  garden: { x0: -104, x1: -56, z0: 18, z1: 35.5 },
  pavilion: { cx: -76, cz: 26, w: 8.4, d: 8.4, h: 3.6, roofH: 2.0 },
  busBay: { x0: 28, x1: 102, z0: 28, z1: 52 },

  // Findlay Mid Terrace (y = 12)
  findlayW: { x0: -104, x1: -56, z0: 8, z1: 18 },
  findlayMain: { x0: -56, x1: 104, z0: 12, z1: 26 },

  // North Rim Walk, 40m Viaduct & Open Lookout (y = 16, 18)
  lugardWalk: { x0: -104, x1: 100, z0: -60, z1: -56 },
  viaduct: { x0: -56, x1: -16, z0: -60, z1: -56 },
  lookoutBay: { x0: -16, x1: 16, z0: -72, z1: -56 },
  lookoutUpper: { x0: -10, x1: 10, z0: -68, z1: -60 },
  tramOverpass: { x0: 48, x1: 62, z0: -60, z1: -56 },

  // Four N-S contour trail links + Central Lookout Promenade from Summit Plateau to Lugard Walk (z = -56)
  lugardLinks: [
    { x0: -98, x1: -88, z0: -56, z1: -36 }, // West Harlech contour link
    { x0: -24, x1: -18, z0: -56, z1: -28 }, // Plaza NW arch link
    { x0: -8, x1: 8, z0: -56, z1: -28 },    // Central Lookout Promenade
    { x0: 18, x1: 24, z0: -56, z1: -28 },   // Plaza NE rock-cut link
    { x0: 84, x1: 92, z0: -56, z1: -36 },   // East Ridge contour link
  ],

  // Buildings & Skybridge
  westBld: { x0: -56, x1: -26, z0: -22, z1: 10 },
  topDeck: { x0: -46, x1: -28, z0: -12, z1: 0.5 },
  eastBld: { x0: 26, x1: 64, z0: -26, z1: 12 },
  eastHall: { x0: 26, x1: 46, z0: -26, z1: 12 },
  tramShed: { x0: 46, x1: 64, z0: -26, z1: 12 },
  bridge: { x0: -26, x1: 26, z0: 5, z1: 10 },

  // Two-Car Funicular Tram inside East Tram Shed (y = 16.25 interior deck, x = 55)
  tram: { cx: 55.0, car1Z: -17.0, car2Z: -4.6, carLen: 11.0, w: 2.7, h: 3.35 },
});

export const PEAK_STAIRS = Object.freeze([
  // y = 0 -> 4 (SE road approach & pedestrian garden shortcut)
  { id: 'seRoad04', x: 54.8, z: 58.0, y0: 0, y1: 4, dir: '+x', w: 4.0 },
  { id: 'shortcut04', x: -50.0, z: 60.0, y0: 0, y1: 4, dir: '-z', w: 3.8 },

  // y = 4 -> 8 (SE upper link, Peak Garden steps, mid-slope pedestrian switchback)
  { id: 'seRoad48', x: 78.0, z: 54.0, y0: 4, y1: 8, dir: '-z', w: 4.6 },
  { id: 'garden48', x: -88.0, z: 36.0, y0: 4, y1: 8, dir: '-z', w: 4.0 },
  { id: 'shortcut48', x: -42.0, z: 51.5, y0: 4, y1: 8, dir: '+x', w: 3.6 },

  // y = 8 -> 12 (Peak Road / Garden / Bus Bay -> Findlay Mid Terrace)
  { id: 'findlay812W', x: -22.0, z: 29.2, y0: 8, y1: 12, dir: '-z', w: 4.6 },
  { id: 'findlay812E', x: 22.0, z: 29.2, y0: 8, y1: 12, dir: '-z', w: 4.6 },
  { id: 'garden812', x: -82.0, z: 25.2, y0: 8, y1: 12, dir: '-z', w: 4.4 },
  { id: 'bus812', x: 80.0, z: 29.2, y0: 8, y1: 12, dir: '-z', w: 4.6 },

  // y = 12 -> 16 (Findlay Mid Terrace -> Summit Saddle Plateau)
  { id: 'findlay1216W', x: -22.0, z: 19.2, y0: 12, y1: 16, dir: '-z', w: 4.6 },
  { id: 'findlay1216E', x: 22.0, z: 19.2, y0: 12, y1: 16, dir: '-z', w: 4.6 },
  { id: 'harlech1216', x: -82.0, z: 15.2, y0: 12, y1: 16, dir: '-z', w: 4.4 },
  { id: 'east1216', x: 80.0, z: 19.2, y0: 12, y1: 16, dir: '-z', w: 4.6 },

  // y = 16 -> 18 (Twin stairs onto North Lookout Upper Deck)
  { id: 'lookoutUpW', x: -13.6, z: -64.0, y0: 16, y1: 18, dir: '+x', w: 3.4 },
  { id: 'lookoutUpE', x: 13.6, z: -64.0, y0: 16, y1: 18, dir: '-x', w: 3.4 },

  // y = 16 -> 20 (West Lookout & East Terminus 1F -> 2F)
  { id: 'plazaUpW', x: -24.0, z: -3.0, y0: 16, y1: 20, dir: '+z', w: 3.2 },
  { id: 'plazaUpE', x: 24.0, z: -3.0, y0: 16, y1: 20, dir: '+z', w: 3.2 },
  { id: 'westInUp', x: -46.0, z: 5.0, y0: 16, y1: 20, dir: '-z', w: 3.4 },
  { id: 'eastInUp', x: 35.0, z: 7.5, y0: 16, y1: 20, dir: '-z', w: 3.4 },

  // y = 20 -> 24 (Two stairs per building to 3F Roof Decks)
  { id: 'westRoofUpA', x: -50.5, z: -12.0, y0: 20, y1: 24, dir: '+z', w: 3.2 },
  { id: 'westRoofUpB', x: -30.5, z: 2.0, y0: 20, y1: 24, dir: '-z', w: 3.2 },
  { id: 'eastRoofUpN', x: 31.0, z: -20.5, y0: 20, y1: 24, dir: '+z', w: 3.2 },
  { id: 'eastRoofUpS', x: 41.0, z: 1.5, y0: 20, y1: 24, dir: '+z', w: 3.2 },

  // y = 24 -> 28 (Two stairs up to West Lookout Top Viewing Deck)
  { id: 'topDeckUpS', x: -36.5, z: 7.7, y0: 24, y1: 28, dir: '-z', w: 3.2 },
  { id: 'topDeckUpN', x: -38.0, z: -19.2, y0: 24, y1: 28, dir: '+z', w: 3.2 },
]);

// 9 spawns per team (TEAM.maxTeam + 2 = 6 minimum). Spread across all flanks & road levels;
// every A-B pair ~116-144 m apart, zero mutual spawn sightlines.
export const PEAK_SPAWN_A = Object.freeze([
  [-64, 16, -58], [-52, 20, 4], [-68, 16, -30], [-66, 16, -18],
  [-66, 16, -2], [-72, 12, 12], [-74, 8, 22], [-84, 4, 43], [-66, 0, 66],
]);

export const PEAK_SPAWN_B = Object.freeze([
  [64, 16, -58], [42, 24, -18], [70, 16, -30], [70, 16, -18],
  [70, 16, -2], [72, 12, 14], [74, 8, 32], [68, 8, 38], [62, 0, 66],
]);

// Compact 1v1 / 2v2 duel zone (~60-85 m apart, zero mutual spawn LOS, fast < 20 s first contact).
export const PEAK_DUEL_A = Object.freeze([
  [-30, 16, -25], [-40, 16, -6], [-40, 16, 4], [-34, 12, 16],
  [-40, 8, 31], [-32, 20, -8], [-44, 20, -14], [-64, 16, -9], [-64, 16, 5],
]);

export const PEAK_DUEL_B = Object.freeze([
  [30, 16, -25], [40, 16, -6], [40, 16, 4], [34, 12, 16],
  [40, 8, 31], [32, 20, -8], [40, 20, -14], [72, 16, -9], [72, 16, 6],
]);

// Bilingual signs (up to 32 slots in the 4x8 1024x1024 atlas) — real HK names & generic labels only.
export const PEAK_SIGNS = Object.freeze([
  ['lugard', '盧吉道', 'LUGARD ROAD', '#144c38', '#f2efe4'],
  ['harlech', '夏力道', 'HARLECH ROAD', '#144c38', '#f2efe4'],
  ['peak_rd', '山頂道', 'PEAK ROAD', '#1c3b64', '#f2efe4'],
  ['findlay', '芬梨道', 'FINDLAY ROAD', '#1c3b64', '#f2efe4'],
  ['tram', '纜車總站', 'TRAM TERMINUS', '#701818', '#f4ead2'],
  ['lookout', '觀景台', 'LOOKOUT DECK', '#1b4744', '#f2efe4'],
  ['garden', '山頂公園', 'PEAK GARDEN', '#1e4d2b', '#f2efe4'],
  ['bus', '巴士總站', 'BUS TERMINUS', '#2a333c', '#f5d24b'],
  ['taxi', '的士站', 'TAXI STAND', '#6b1818', '#f5ece4'],
  ['info', '遊客資訊', 'VISITOR INFO', '#1d4c5c', '#eef6f8'],
  ['snacks', '小食亭', 'REFRESHMENTS', '#5a2d1d', '#f7ebd9'],
  ['tea', '茶室', 'TEA HOUSE', '#2a4a3a', '#f2efe4'],
  ['books', '書店', 'BOOKSHOP', '#2d3b55', '#f2efe4'],
  ['cafe', '咖啡室', 'CAFE', '#4a3525', '#f5eadc'],
  ['souvenirs', '紀念品', 'SOUVENIRS', '#543c22', '#f7ecd8'],
  ['viaduct', '凌霄棧道', 'LUGARD VIADUCT', '#144c38', '#f2efe4'],
  ['tickets', '售票處', 'TICKETS', '#22262b', '#f2efe4'],
  ['platform', '月台', 'PLATFORM', '#22262b', '#f2efe4'],
  ['exit', '出口', 'EXIT', '#1f5a3a', '#f2efe4'],
  ['mindgap', '小心月台空隙', 'MIND THE GAP', '#22262b', '#f5d24b'],
  ['arcade', '商場', 'ARCADE', '#22262b', '#f2efe4'],
  ['deckup', '觀景台 ↑', 'VIEWING DECK', '#22262b', '#f2efe4'],
  ['gallery', '展覽廊', 'GALLERY', '#22262b', '#f2efe4'],
  // the registration plate every Hong Kong man-made slope and retaining wall carries (an invented number)
  ['slope', '斜坡編號', 'SLOPE No. 11SW-X/R 000', '#e8e5da', '#1c3b64'],
]);
