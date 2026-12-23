// Dimensions, palettes and style tables of the houses of Nam Wai: src/namwai_look.js chooses from them
// out of one building's tags, src/namwai_houses.js draws from them. Metres; colours are sRGB triples.
export const HOUSE = {
  // --- colliders
  cell: 1.5,           // raster cell of the footprint cover (rectCover)
  near: 2.0,           // a box grows to an outline this close; a further one belongs to the neighbouring box
  under: 0.2,          // PLAYER.radius less the near plane: a wall is never left this far outside the cover
  over: 0.5,           // ... and a cover box never reaches this far past the outline (an invisible wall)
  reach: 2.5,          // how far from a lane or a roof stair the cover is examined
  step: 0.1,           // a side that would stand in a keep-out region is drawn in this far at a time
  merge: 0.5,          // boxes that lie against each other within this are merged
  mergeErr: 0.6,       // ... as long as their union is no further from the outline than this
  laneClear: 0.3,      // house colliders and roof stairs keep this far from every route corridor
  smallArea: 20,       // an outbuilding smaller than this gets one box if ...
  boxOver: 0.34,       // ... its axis-aligned box stays this close to its footprint
  deep: 1.0,           // colliders reach this far below the lowest ground under the house
  // --- dimensions
  shedStorey: 2.7,     // an outbuilding is one lower storey (a village house takes NW_GAME.storey)
  slab: 0.2,           // roof / first-floor slab
  plasterUv: 0.55,     // painted render scale (avoids repetitive blotches)
  tileUv: 1.0,         // small HK ceramic mosaic tile (8x16 tiles per 1 m2 canvas)
  brickUv: 0.65,       // real brick course scale (avoids graph-paper aliasing at 30 m)
  parapetT: 0.18,      // parapet thickness (it stands inside the footprint)
  parapetCover: 0.9,   // the parapet's collider reaches this far in, over the cover's undercut
  parapetMerge: 4.5,   // two neighbouring edges shorter than this may share one parapet collider
  wallT: 0.22,         // ground-floor wall of an open garage
  windowOut: 0.07,     // outer frame projection in front of the wall
  grilleOut: 0.11,     // m, ground-floor grilles stand this far off the wall
  reveal: 0.16,        // m, windows sit this far back in the wall
  sash: 0.05,          // m, width of the sash frame inside the reveal
  glassOut: 0.025,     // recessed glass plane behind the frame and mullions
  gate: { w: 2.5, h: 2.3, bar: 0.17, out: 0.08, rail: 0.06, leaf: 0.05 },
  door: { w: 0.95, h: 2.05 },   // the plain metal door of an outbuilding
  balcony: { out: 1.1, slab: 0.14, rail: 1.05, bar: 0.2, maxW: 4.4 },
  ac: { w: 0.82, h: 0.56, d: 0.32, out: 0.08 },
  tank: { r: 0.55, h: 1.1, stand: 0.4 },
  pipe: { r: 0.05, out: 0.08 },
  stair: { width: 1.1, tread: 0.25, rise: 0.3, rail: 1.0, post: 1.3, gap: 1.3, land: 0.9, foot: 1.2 },
  garage: { clear: 2.6, column: 0.38 },
};

// Building classes by footprint area (m2). The first whose min the footprint reaches wins.
export const CLASSES = {
  wide3: { min: 150, storeys: 3, bays: 2, parapet: 1.0 },
  house3: { min: 55, storeys: 3, bays: 1, parapet: 1.0 },
  house2: { min: 30, storeys: 2, bays: 1, parapet: 0.9 },
  shed: { min: 0, storeys: 1, bays: 1, parapet: 0.25 },
};

// Painted plaster in the pale colours of Nam Wai village houses, and fine HK ceramic tiles.
export const PLASTER = [
  { key: 'white', rgb: [0.92, 0.91, 0.88] },
  { key: 'cream', rgb: [0.90, 0.85, 0.75] },
  { key: 'ivory', rgb: [0.89, 0.86, 0.79] },
  { key: 'beige', rgb: [0.85, 0.80, 0.71] },
  { key: 'pink', rgb: [0.89, 0.77, 0.72] },
  { key: 'ochre', rgb: [0.89, 0.83, 0.71] },
  { key: 'sage', rgb: [0.82, 0.86, 0.80] },
];
export const TILES = [
  { key: 'white', rgb: [0.92, 0.91, 0.88] },
  { key: 'cream', rgb: [0.90, 0.85, 0.76] },
  { key: 'sand', rgb: [0.85, 0.80, 0.73] },
  { key: 'blush', rgb: [0.88, 0.80, 0.76] },
  { key: 'stone', rgb: [0.80, 0.79, 0.76] },
];
export const BRICKS = [
  { key: 'grey', rgb: [0.47, 0.48, 0.49] },
  { key: 'buff', rgb: [0.56, 0.54, 0.50] },
];
export const ROOFS = [
  { key: 'screed', rgb: [0.58, 0.58, 0.56] },   // grey cement screed
  { key: 'green', rgb: [0.38, 0.48, 0.41] },    // green waterproofing coat
];
export const PITCH_ROOFS = [
  { key: 'slate', rgb: [0.24, 0.25, 0.27] },    // dark Cantonese pitched roof tiles
  { key: 'terra', rgb: [0.44, 0.17, 0.13] },    // terracotta pitched tiles
];
export const FRAMES = [
  { key: 'alu', rgb: [0.80, 0.81, 0.82] },
  { key: 'dark', rgb: [0.15, 0.17, 0.19] },
];
export const GATES = [
  { key: 'green', rgb: [0.12, 0.25, 0.18] },
  { key: 'grey', rgb: [0.33, 0.35, 0.37] },
];
export const TANKS = [
  { key: 'steel', rgb: [0.72, 0.74, 0.76] },
  { key: 'blue', rgb: [0.15, 0.30, 0.52] },
];
// Mean linear colour of the photo textures the house materials are tinted from (measured from
// assets/tex/*_col.webp): a tint divides by it to land on the colour asked for.
export const TEXTURE_MEAN = {
  plaster: [0.369, 0.309, 0.279],
  brick: [0.145, 0.088, 0.071],
  floor: [0.238, 0.224, 0.212],
};
export const CONCRETE = [0.78, 0.77, 0.73];
export const RECESS = [0.2, 0.2, 0.21];
// The shut inner door behind a barred gate: a painted leaf in deep colours, so that a doorway is a surface and not
// a black hole. Kept dark on purpose: at 60 m down a shaded lane the figure's pale torso is what shows, and a mid
// tone behind it hid the figure (tried, see the diary).
export const DOORS = [[0.13, 0.21, 0.16], [0.24, 0.13, 0.10], [0.12, 0.16, 0.24], [0.22, 0.16, 0.10]];
export const AC_BODY = [0.84, 0.84, 0.82];
export const PIPE = [0.52, 0.54, 0.55];

// Window styles: realistic NT village proportions, frame, glazing bars.
export const WINDOWS = {
  sliding: { w: 1.32, h: 1.12, sill: 0.98, frame: 'alu', bars: 1 },
  casement: { w: 0.96, h: 1.18, sill: 0.94, frame: 'dark', bars: 2 },
  wide: { w: 1.72, h: 1.12, sill: 0.98, frame: 'alu', bars: 2 },
  small: { w: 0.66, h: 0.52, sill: 1.68, frame: 'alu', bars: 0 },
};
export const BALCONIES = {
  rail: {},
  solid: {},
  none: {},
};
// Era of a tagged start_date: its window and balcony style.
export const ERAS = [
  { from: 1900, name: 'pre-war', window: 'casement', balcony: 'solid' },
  { from: 1960, name: '1960s-70s', window: 'casement', balcony: 'solid' },
  { from: 1985, name: '1980s-90s', window: 'sliding', balcony: 'rail' },
  { from: 2005, name: '2000s on', window: 'wide', balcony: 'rail' },
];
// Ground-floor use from the building's tags.
export const GROUND_USE = {
  shopfront: { tags: ['shop', 'retail', 'commercial', 'supermarket', 'convenience'] },
  garage: { tags: ['garage', 'parking', 'carport'] },
  worship: { tags: ['place_of_worship', 'religious', 'temple', 'buddhist', 'shrine'] },
  gate: { tags: ['residential', 'house', 'detached', 'apartments', 'yes'] },
  plain: { tags: [] },
};
// building:material / building:facade:material -> wall finish and, where the material has one, its colour.
export const FINISH = {
  plaster: { finish: 'plaster' }, render: { finish: 'plaster' }, stucco: { finish: 'plaster' },
  concrete: { finish: 'plaster', rgb: [0.72, 0.72, 0.70] }, cement: { finish: 'plaster', rgb: [0.72, 0.72, 0.70] },
  brick: { finish: 'brick', rgb: [0.68, 0.42, 0.34] }, tiles: { finish: 'tile' }, ceramic: { finish: 'tile' },
  stone: { finish: 'tile', rgb: [0.66, 0.64, 0.60] }, wood: { finish: 'plaster', rgb: [0.62, 0.50, 0.38] },
};
// roof:material -> roof colour.
export const ROOF_MATERIAL = {
  concrete: { key: 'screed', rgb: [0.60, 0.60, 0.58] }, cement: { key: 'screed', rgb: [0.60, 0.60, 0.58] },
  tiles: { key: 'screed', rgb: [0.62, 0.42, 0.36] }, metal: { key: 'green', rgb: [0.42, 0.53, 0.45] },
};
// The CSS colour names OSM uses for building:colour and roof:colour (sRGB triples).
export const COLOUR_NAMES = {
  white: [0.95, 0.95, 0.93], cream: [0.93, 0.88, 0.76], beige: [0.85, 0.78, 0.66], grey: [0.62, 0.62, 0.62],
  gray: [0.62, 0.62, 0.62], pink: [0.90, 0.76, 0.74], green: [0.55, 0.68, 0.55], blue: [0.62, 0.74, 0.84],
  yellow: [0.92, 0.84, 0.52], red: [0.70, 0.36, 0.32], brown: [0.55, 0.42, 0.33], black: [0.12, 0.12, 0.13],
  orange: [0.88, 0.62, 0.36], silver: [0.75, 0.76, 0.77], lightgrey: [0.78, 0.78, 0.77], lightgray: [0.78, 0.78, 0.77],
};
// building=... -> building class where the type says more than the footprint does.
export const TYPE_CLASS = {
  house: 'house3', residential: 'house3', detached: 'house3', apartments: 'house3', terrace: 'house3',
  shed: 'shed', garage: 'shed', hut: 'shed', roof: 'shed', outbuilding: 'shed', service: 'shed',
};
// Roof shapes the generator draws as a flat slab, a single slope, or an apex over the footprint.
export const ROOF_SHAPES = { flat: 'flat', skillion: 'slope', saltbox: 'slope', gabled: 'apex', hipped: 'apex', pyramidal: 'apex', dome: 'apex', onion: 'apex', cone: 'apex', round: 'apex' };

// What the report calls each class, window, balcony and ground-floor style.
export const LABELS = {
  wide3: 'wide three-storey village building, two bays',
  house3: 'three-storey village house',
  house2: 'two-storey house',
  shed: 'single-storey outbuilding',
  sliding: 'aluminium sliding windows',
  casement: 'steel casement windows',
  wide: 'wide aluminium windows',
  small: 'small high windows',
  rail: 'balcony with a metal railing',
  solid: 'balcony with a solid upstand',
  none: 'no balcony',
  shopfront: 'shuttered shop front',
  garage: 'open garage',
  worship: 'worship hall front (closed)',
  gate: 'metal gate',
  plain: 'plain wall, no door',
};

// ------------------------------------------------------------------ house fronts (src/namwai_facade.js)
// What a house has had done to it over the years. Colours are sRGB; shares are the part of the houses that get it.
export const FACADE = {
  trim: [[0.42, 0.42, 0.41], [0.58, 0.56, 0.52], [0.28, 0.32, 0.29], [0.36, 0.32, 0.29], [0.50, 0.48, 0.43]],   // plinth and skirting paints
  bands: [[0.86, 0.85, 0.82], [0.92, 0.91, 0.88], [0.66, 0.74, 0.67], [0.74, 0.72, 0.68]],                      // slab edges: cream, white paint, pale sage trim, weathered cement
  frame: [[0.80, 0.81, 0.82, 2], [0.88, 0.88, 0.84, 4], [0.22, 0.19, 0.17, 1], [0.16, 0.26, 0.22, 1], [0.15, 0.17, 0.19, 1]], // rgb + variant
  gate: [[0.14, 0.15, 0.16, 1], [0.33, 0.35, 0.37, 1], [0.24, 0.20, 0.17, 1], [0.16, 0.26, 0.22, 1], [0.72, 0.73, 0.74, 2], [0.76, 0.72, 0.62, 1]],
  surrounds: [[0.88, 0.86, 0.80], [0.58, 0.54, 0.48], [0.92, 0.91, 0.88], [0.44, 0.24, 0.20], [0.80, 0.74, 0.60]],     // tile round the door
  sideRender: [[0.84, 0.82, 0.77], [0.90, 0.87, 0.79], [0.86, 0.86, 0.83]],                                           // rendered side walls of a tiled front
  plinth: { share: 0.65, h: [0.30, 0.75], out: 0.035 },
  bandH: 0.16, bandOut: 0.085, cornice: { share: 0.7, h: 0.2, out: 0.14 },
  dado: { share: 0.58, h: 1.05 }, sideShare: 0.5, pilaster: { share: 0.4, w: 0.28, out: 0.07 },
  doorDeep: 0.2, surroundW: 0.2, slat: 0.085,
  canopy: { out: 1.0, rise: 0.34, lift: 0.14 },
  split: { w: 0.82, h: 0.56, d: 0.3, out: 0.1 },
  hopper: { w: 0.24, h: 0.2, d: 0.17 },
  shade: { band: 0.24, cornice: 0.34, balcony: 0.7, canopy: 0.8 },
};

// One house's own fixes, by OSM id. 1487606759 closes the long north lane (the 60 m shaded sightline ends in front of
// it): its door stands at the north end of the front instead of on the lane's axis and the front is plain pale
// render with no dark plinth, so a figure at the lane's end stands against a sunlit pale wall.
// 1487606754 is the outbuilding behind the 30 m line down the main lane from the east: dark buff brick in shade, the
// same tone as the figure in front of it; it is whitewashed render now.
export const OWN = { 1487606759: { doorNear: [-12, 44], calm: [0.94, 0.90, 0.80] }, 1487606754: { finish: 'plaster', calm: [0.93, 0.92, 0.87] } };
