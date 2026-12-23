// Tunables for the Hong Kong Central map (src/map_hk_central.js and the hk_*.js builders). Positions are in
// the map frame of tools/hk-map-osm.mjs (metres, +x along Des Voeux Road Central towards Garden Road,
// +z south). Street lines below were read off the OpenStreetMap centrelines and lane counts.

// Play area: Ice House Street (Alexandra House's east face) to the Court of Final Appeal's west face,
// the Chater Road kerb to the façades south of Des Voeux Road Central. 149.5 x 103.5 m.
export const HK_BOUNDS = { minX: -76, maxX: 73.5, minZ: -52, maxZ: 51.5 };

export const HK_STREET = {
  // buildingFace: the stretch of the south side where the tower stands on the kerb (no pavement)
  dvrc: { northKerb: 21.2, southKerb: 41.3, tramZ: [31.9, 34.3], laneSplit: 29.6, buildingFace: [4, 61] }, // Des Voeux Road Central
  iceHouse: { westKerb: -71.6, eastKerb: -64.4 },                                   // Ice House Street
  chater: { southKerb: -53.6 },                                                     // Chater Road (outside)
  kerbH: 0.14,
};

// Prince's Building (podium and tower from OSM; the arcades, lobby and the walkway level are invented).
export const HK_PRINCES = {
  podium: [-60.3, -50.1, -5.6, 21.0],      // x0, z0, x1, z1 (OSM building, 18 m)
  tower: [-54.5, -45.8, -11.4, 16.3],      // ground-floor walls (extent of the OSM tower parts)
  podiumH: 18, slab: [5.0, 5.4], l1Top: 9.0,
  colStep: 7.2, col: 0.8,
  // lobby through the ground floor: west door, hall, east door (dog-legged so no straight sight line)
  doorW: [-34, -27], hall: [-44, -35, -22, 4], doorE: [-3, 4], lobbyH: 4.6,
  bridgeW: -8.1, bridgeS: -31.8, bridgeN: -42.9, // OSM footbridges: over Ice House St (z), Des Voeux Rd (x), Chater Rd (x)
};

// Lobby hall lighting (src/hk_materials.js hallLight): downlight grid (m), light on the floor between and under the
// fittings, on walls and on the ceiling (shares of the surface colour), the fitting's own glow, the gallery's share of the same
// light (first-floor walkway under the podium) and the lamp colour.
export const HK_HALL = { grid: 2.4, floor: 0.40, pool: 0.46, wall: 0.30, ceiling: 0.24, fitting: 2.6, gallery: 0.8, colour: [1.0, 0.9, 0.76] };

export const HK_LOOK = {
  spandrel: [0.07, 0.08, 0.09], frame: [0.16, 0.17, 0.18],
  wallRough: 0.78, frameRough: 0.4, glassRough: 0.07, glassMetal: 0.92, envK: 1.0,
  litShare: 0.55, windowGlow: 1.6, shopGlow: 2.2,
  // curtain-wall coatings of the district (the pane takes its hue and its depth from this colour, src/hk_cladding.js):
  // pale blue, deep blue, teal, bronze, gold, graphite, silver, sky blue, sea green, slate
  glassTints: [[0.42, 0.55, 0.62], [0.16, 0.3, 0.46], [0.12, 0.34, 0.32], [0.5, 0.36, 0.17], [0.62, 0.5, 0.22], [0.1, 0.12, 0.15], [0.62, 0.66, 0.7], [0.26, 0.42, 0.6], [0.3, 0.46, 0.38], [0.2, 0.22, 0.3]],
  // cladding of the slab blocks: cream, pale stone, grey render, sand, cool grey, pink granite, brown tile, dark granite, tan, white tile
  wallTints: [[0.78, 0.76, 0.72], [0.86, 0.84, 0.78], [0.7, 0.68, 0.64], [0.84, 0.78, 0.7], [0.62, 0.63, 0.64], [0.88, 0.8, 0.76], [0.4, 0.27, 0.2], [0.3, 0.31, 0.33], [0.56, 0.44, 0.32], [0.8, 0.82, 0.84]],
  stoneTint: [0.82, 0.78, 0.7], roofTint: [0.42, 0.42, 0.41],
  floorH: { glass: 3.9, ribbon: 3.6, punched: 3.1, stone: 4.6 },
  // air-conditioner units and sign brackets on older low-rise blocks near the play area
  fittings: { radius: 130, bay: 3.1, unitShare: 0.3, signShare: 0.25, signY: 4.4, maxUnits: 320 },
  // the haze thins with height: the height at which its density is 1/e of the street-level one (src/hk_cladding.js)
  hazeScale: 70,
};

// Façade styles (the id goes into the hk vertex attribute; see src/hk_facade.js) and the ground-floor use
// classes the shopfront shader knows (style id + 8 * use id).
export const STYLE = { glass: 0, ribbon: 1, punched: 2, stone: 3, roof: 4 };
export const USE = { none: 0, shop: 1, food: 2, bank: 3, hotel: 4, civic: 5, arcade: 6 };

// OpenStreetMap building:material values -> façade style and wall colour (linear RGB) when the building
// has no building:colour of its own.
export const HK_MATERIAL = {
  glass: { style: 'glass' }, mirror: { style: 'glass' },
  stone: { style: 'stone', wall: [0.62, 0.58, 0.5] }, granite: { style: 'stone', wall: [0.5, 0.5, 0.5] },
  limestone: { style: 'stone', wall: [0.7, 0.66, 0.56] }, sandstone: { style: 'stone', wall: [0.66, 0.56, 0.42] },
  marble: { style: 'stone', wall: [0.74, 0.73, 0.7] },
  brick: { style: 'punched', wall: [0.42, 0.2, 0.14] }, plaster: { style: 'punched', wall: [0.8, 0.78, 0.72] },
  stucco: { style: 'punched', wall: [0.8, 0.78, 0.72] }, render: { style: 'punched', wall: [0.78, 0.76, 0.72] },
  concrete: { style: 'ribbon', wall: [0.6, 0.6, 0.58] }, metal: { style: 'ribbon', wall: [0.56, 0.58, 0.6] },
  steel: { style: 'ribbon', wall: [0.5, 0.52, 0.55] }, aluminium: { style: 'ribbon', wall: [0.62, 0.64, 0.66] },
  wood: { style: 'punched', wall: [0.45, 0.32, 0.2] },
};

// building= / building:part= type -> façade style (the district's usual look for that type).
export const HK_TYPE_STYLE = {
  house: 'punched', apartments: 'punched', residential: 'punched', detached: 'punched', terrace: 'punched', dormitory: 'punched',
  office: 'ribbon', commercial: 'ribbon', retail: 'ribbon', hotel: 'ribbon', industrial: 'ribbon', hospital: 'ribbon', train_station: 'ribbon',
  civic: 'stone', courthouse: 'stone', church: 'stone', cathedral: 'stone', temple: 'stone', public: 'stone', government: 'stone', school: 'stone', university: 'stone',
  garage: 'roof', parking: 'roof', roof: 'roof', hut: 'roof', booth: 'roof', service: 'roof', shed: 'roof', kiosk: 'roof', transportation: 'roof', subway_entrance: 'roof',
};

// Construction era from start_date -> the window style and storey height of that era (used when the
// material and the type leave the choice open).
export const HK_ERA = [
  { from: 0, name: 'pre1940', style: 'stone', floorH: 4.3 },
  { from: 1940, name: '1940-1975', style: 'punched', floorH: 3.1 },
  { from: 1975, name: '1975-2000', style: 'ribbon', floorH: 3.6 },
  { from: 2000, name: 'post2000', style: 'glass', floorH: 3.9 },
];

// roof:material -> roof colour (linear RGB) when the roof has no roof:colour.
export const HK_ROOF_MATERIAL = {
  grass: [0.2, 0.36, 0.14], metal: [0.5, 0.53, 0.56], glass: [0.3, 0.44, 0.5], concrete: [0.5, 0.5, 0.48],
  stone: [0.6, 0.57, 0.5], tiles: [0.5, 0.24, 0.16], slate: [0.2, 0.21, 0.23], wood: [0.4, 0.28, 0.18], thatch: [0.5, 0.42, 0.25],
};

// amenity / shop / tourism value -> ground-floor use class (type only).
export const HK_USE = {
  shop: 'shop', clothes: 'shop', jewelry: 'shop', supermarket: 'shop', convenience: 'shop', beverages: 'shop', kiosk: 'shop', mall: 'shop',
  restaurant: 'food', cafe: 'food', bar: 'food', fast_food: 'food', bank: 'bank', atm: 'bank', hotel: 'hotel',
  courthouse: 'civic', townhall: 'civic', library: 'civic', place_of_worship: 'civic', shelter: 'none', fountain: 'none',
};

// tramway: track bed width, span wire spacing and height, the stop flag position, and the standing trams
// [x, track index (0 north / eastbound, 1 south / westbound), heading, livery]
export const HK_TRAM = { bedW: 2.3, spanStep: 26, spanY: 6.5, stopX: 57.8, trams: [[54, 0, 0, 1], [-52, 1, Math.PI, 0]] };

// Statue Square: shelter post spacing, planting bed height, the largest mapped green polygon still drawn as a
// bed (the whole-square lawn polygon is left as paving), shrubs per bed
export const HK_SQUARE = { postStep: 5, bedH: 0.45, maxBed: 900, maxShrubs: 6 };

// street name plates: the mapped highway names shown on the signs (bilingual), in the data's spelling
export const HK_SIGNS = {
  streets: ['德輔道中 Des Voeux Road Central', '雪廠街 Ice House Street', '遮打道 Chater Road'],
};

// road markings: the mapped zebra crossing over Des Voeux Road (x range), the yellow box junction (x range),
// lane line positions either side of the tram tracks, box hatch spacing
export const HK_MARK = { zebraX: [3.4, 6.6], boxX: [-80, -60], laneN: 26.2, laneS: 38.4, boxStep: 1.6 };

// street furniture: bus shelter size, the distance below which two mapped stops share one shelter, and the
// placed (not mapped) street furniture: lamps [x, z, arm dx, arm dz, height], taxis [x, z, heading], bins,
// railings [x0, x1] on the north kerb of Des Voeux Road, street name plates [English name, x, z, facing]
export const HK_FURNITURE = {
  news: [-15, 15.86],
  shelterW: 4.2, shelterD: 1.5, shelterH: 2.6, stopGap: 4.5,
  lamps: [
    [-70, 20.55, 0, 1], [-42, 21.13, 0, 1, 8.5, 0.14], [-16.5, 21.13, 0, 1, 8.5, 0.14], [14, 20.55, 0, 1], [42, 20.55, 0, 1], [70, 20.55, 0, 1],
    [-70, 41.95, 0, -1], [-42, 41.95, 0, -1], [-14, 41.95, 0, -1],
    [-72.25, -40, 1, 0], [-72.25, -12, 1, 0], [-63.75, -40, -1, 0], [-63.75, -12, -1, 0],
    [33, -8, -1, 0, 5.5], [33, -38, -1, 0, 5.5], [10, -45, 1, 0, 5.5], [55, 10, -1, 0, 5.5, 0.48],
  ],
  taxis: [[-10, 40.1, Math.PI], [-3.5, 40.1, Math.PI, [0.1, 0.13, 0.19]], [33, -49.6, 0]], // a fourth entry: a private car in that colour
  // traffic held outside the play area (seen over the barriers; nobody reaches it, so no colliders)
  cars: [[-22, -55.4, 0, [0.62, 0.63, 0.63]], [16, -55.4, 0], [52, -55.4, 0, [0.3, 0.05, 0.06]], [81, 24.6, Math.PI, [0.72, 0.72, 0.7]], [-83.5, 38.4, 0], [-84, 24.6, Math.PI, [0.06, 0.07, 0.08]]],
  // more of the same beyond the railings, drawn in the plain version only (about a twelfth of the triangles): Chater
  // Road's kerb lane (z -55.4) is a standing queue, its far lane kept clear for the moving traffic (HK_TRAFFIC), and
  // Des Voeux Road is held at both ends behind the trams.
  queue: [
    [-62, -55.4, 0], [-54.5, -55.4, 0, [0.06, 0.07, 0.08]], [-3, -55.4, 0], [3.5, -55.4, 0], [24, -55.4, 0, [0.78, 0.78, 0.76]],
    [38, -55.4, 0], [45, -55.4, 0, [0.1, 0.16, 0.3]], [59, -55.4, 0],
    [88, 24.6, Math.PI], [95.5, 24.6, Math.PI, [0.05, 0.05, 0.06]], [80.5, 38.4, 0], [87.5, 38.4, 0, [0.5, 0.52, 0.54]],
    [-91, 24.6, Math.PI], [-98, 24.6, Math.PI, [0.16, 0.2, 0.17]],
  ],
  bins: [[12, 20.6], [-20, 20.6], [45, 20.6], [-50, 20.6], [-63.72, -20], [0, -40], [26, -20]],
  railings: [[-3.2, 3.2], [6.8, 13]],
  signs: [
    ['Des Voeux Road Central', -63.4, 20.4, Math.PI / 2], ['Des Voeux Road Central', 10.5, 20.5, Math.PI / 2],
    ['Ice House Street', -63.6, -14, 0], ['Chater Road', -63.6, -51.3, Math.PI / 2], ['Chater Road', 30, -51.3, Math.PI / 2],
  ],
};

// signals: [pole x, pole z, facing dx, dz, group (0 Des Voeux Road, 1 Ice House Street), 1 = pedestrian head], on
// poles that stand already (span-wire poles every 26 m, lamp posts); cycle length (s) and the end of green,
// of amber and of red within it; sign plates [symbol, pole x, z, height, facing dx, dz, size]
const ROAD_Z = 31.2;
export const HK_SIGNALS = {
  cycle: 30, phase: [11, 13.5, 28],
  side: (px, pz, dx, dz) => (dx ? Math.sign(ROAD_Z - pz) * Math.sign(dx) : Math.sign(-68 - px) * -Math.sign(dz)),
  // the junction at the mapped crossing: a primary head at each stop line, a secondary beyond the crossing,
  // pedestrian heads facing across; slim poles of their own (no colliders: 0.11 m, on the kerb edge)
  poles: [[1.5, 20.85], [8.5, 20.85], [1.5, 41.65], [8.5, 41.65]], stop: [[1.9, 21.5, 31.6], [8.1, 31.6, 41.0]],
  heads: [
    [1.5, 20.85, -1, 0, 0], [8.5, 20.85, -1, 0, 0], [8.5, 41.65, 1, 0, 0], [1.5, 41.65, 1, 0, 0], [8.5, 20.85, 0, 1, 0, 1], [1.5, 41.65, 0, -1, 0, 1],
    [-52, 20.45, 1, 0, 0], [-52, 42.05, 1, 0, 0], [-78, 20.45, -1, 0, 0], [-70, 41.95, 0, -1, 1], [-63.75, -12, 0, -1, 1],
    [-52, 20.45, 0, 1, 0, 1], [-52, 42.05, 0, -1, 0, 1],
  ],
  plates: [
    ['cross', 14, 20.55, 2.0, -1, 0, 0.55], ['cross', -14, 41.95, 2.0, 1, 0, 0.55], ['warn', 42, 20.55, 2.5, -1, 0, 0.6], ['park', -26, 41.95, 2.5, 1, 0, 0.5],
    ['ahead', -42, 41.95, 2.6, 1, 0, 0.6], ['noentry', -63.75, -40, 2.5, 0, 1, 0.6], ['keep', 70, 20.55, 2.5, 1, 0, 0.6], ['noentry', -72.25, -12, 2.5, 0, 1, 0.6],
  ],
};

// moving traffic beyond the north railing (src/hk_traffic.js): the stretch of Chater Road it runs (x0 to x1, wrapped
// out of sight behind the blocks at either end), the shade under each vehicle, and per lane its z, direction, speed
// (m/s) and vehicles [kind, start offset along the lane (m), body colour sRGB]
export const HK_TRAFFIC = {
  x0: -190, x1: 190, shade: 0.34,
  lanes: [{ z: -61.2, dir: -1, speed: 7.5, cars: [['taxi', 0], ['car', 46, [0.75, 0.76, 0.76]], ['taxi', 118], ['bus', 171, [0.75, 0.2, 0.14]], ['car', 236, [0.07, 0.08, 0.1]], ['taxi', 262], ['car', 318, [0.2, 0.26, 0.38]], ['taxi', 352]] }],
};

// trees: canopy radius of a banyan / of an ordinary street tree, and how far beyond the play area trees are drawn
// crown: how far the lobes rise above the fork (m), reach: the widest a crown in play spreads, in canopy radii, main sprays per square metre of lobe radius squared (in play /
// beyond the play area) and a spray's length (m). beyond: trees that stand outside the play area, seen over its
// edges ([x, z, kind]): the row on the far pavement of Chater Road and the lawns north of it. No colliders.
const rowX = (x0, x1, step, z, jitter) => { const out = []; for (let x = x0, i = 0; x <= x1; x += step, i++) out.push([x + Math.sin(i * 7.3) * jitter, z + Math.cos(i * 5.1) * jitter * 0.6, i % 5 === 3 ? 'banyan' : 'unknown']); return out; };
export const HK_TREE = {
  banyanR: 3.9, crownR: 2.7, margin: 18,
  crown: { rise: 4.4, riseBanyan: 5.0, cards: 19, farCards: 8, spray: 1.2, reach: 0.95 },
  beyond: [
    ...rowX(-70, 72, 9.5, -67.2, 1.1),
    ...rowX(14, 88, 12.5, -78, 2.2), ...rowX(20, 86, 16, -121, 2.5), [12, -92, 'banyan'], [12, -108, 'unknown'], [92, -90, 'unknown'], [92, -106, 'banyan'],
  ],
};

export const HK_GAME = {
  colliderCell: 0.5,      // m, raster step of the building collider cover
  colliderTop: 40,        // m, building colliders stop here (nothing walks higher)
  backdropRadius: 380,    // m, buildings beyond this are skipped unless tall (the data already trims)
  wallH: 22,              // m, invisible boundary wall height (above every walkable surface + 3 m)
};
