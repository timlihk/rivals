// Tunables of the desktop-only geometric detail of Headland Park (src/oceanpark_*_detail.js).
// Metres unless stated. None of it has a collider; all of it is hidden on the tablet and low tiers.

// Cable car pylons (src/oceanpark_cable_detail.js).
export const OP_CABLE_DETAIL = {
  sheave: [0.2, 0.08], // [radius, thickness] of a sheave wheel under a cable
  wheels: 4,           // sheave wheels per train
  wheelStep: 0.46,     // spacing of the wheels along the cable
  brace: 1.9,          // the cross-arm braces start this far below the arm
  platform: 1.35,      // the work platform sits this far below the arm
  deck: [1.7, 1.5],    // platform [width, depth]
  ladderOff: 0.72,     // ladder distance south of the pylon axis
  rung: 0.36,          // rung spacing
  mast: 1.7,           // lightning mast height above the arm
};

// Rides (src/oceanpark_ride_detail.js).
export const OP_RIDE_DETAIL = {
  swingHub: 0.75,  // the swing tower's slewing ring sits this far under the canopy eave
  rung: 0.36,      // ladder rung spacing
  consoleOut: 0.6, // operator consoles stand this far outside the ride's deck or plinth
  walkOff: 1.25,   // coaster catwalk centre, out from the track centre line
  walkW: 0.6,      // catwalk width
  walkPost: 2,     // a handrail post every this many track segments
};

// Building roofs and walls (src/oceanpark_roof_detail.js).
export const OP_ROOF_DETAIL = {
  keep: 1.4,     // roof plant keeps this far in from the parapet
  apart: 2.4,    // roof plant items keep this far apart
  items: 9,      // at most this many items on one roof
  perItem: 70,   // one item per this many m2 of roof (at least 2)
  roomArea: 280, // roofs larger than this (m2) get a stair / lift motor room
  room: [3.2, 2.6, 2.8], // motor room [width, height, depth]
  mast: 3.2,     // aerial mast height (scaled 0.7-1.3 per building)
  minWall: 3.0,  // walls shorter than this get no services
  conduitY: 2.9, // cable conduit height above the floor
  acY: 2.5,      // the first row of air-conditioner units above the floor
  acKiosk: 4.7,  // ... on a shuttered kiosk wall: above the menu board
  floor: 3.3,    // one row per storey
  acStep: 4.2,   // spacing of the units along the wall
  acSkip: 0.45,  // share of unit places left empty
  pipeBracket: 3.0,     // downpipe brackets along the pipe
  skirt: [0.32, 0.07],  // skirting [height, projection] at the foot of a wall
  course: [0.12, 0.06], // string course [height, projection] on each floor joint
  courseMin: 5.0,       // walls taller than this get string courses
};

// Buildings at most this far (m) outside the play rectangle get roof plant and wall services.
export const OP_GEO_NEAR = 30;

// Terrace ground (src/oceanpark_ground_detail.js).
export const OP_GROUND_DETAIL = {
  nosing: 0.06,       // anti-slip strip on the front edge of each tread
  lip: 0.035,         // ... turning down over the riser this far (an L-section nosing)
  nosingInset: 0.12,  // the strip stops this far short of the stair's sides
  tactile: 0.4,       // depth of the tactile warning strip at the head and foot of each flight
  manhole: 0.32,      // radius of a round manhole cover
  discSegments: 12,   // segments of a round cover (a flat disc)
  coverShare: 0.6,    // share of paved terrace cells that get covers (up to two each)
  weep: 0.09,         // square weep hole in a retaining wall
  weepStep: 2.4,      // weep holes along the wall
  weepRows: [0.45, 2.1], // weep hole rows above the lower terrace (the upper row offset half a step)
  jointStep: 6.1,     // expansion joints along the wall (two per 12.2 m terrace cell)
};

// Closed-park clutter by the kiosks and maintenance crates (src/oceanpark_clutter.js).
export const OP_CLUTTER = {
  spread: 1.6, // a group stands r0 .. r0 + spread m from its kiosk or crate
  clear: 0.9,  // clearance radius asked of src/oceanpark_spots.js
};

// One tinted trim material carries all the detail (src/oceanpark_detail.js).
export const OP_TRIM_TINT = {
  mirrorLift: 1.25, // a material's mirror tint is its surface colour x 0.8 (src/oceanpark_materials.js)
};

// The cable-car station's west front (src/oceanpark_station_front.js).
export const OP_STATION_FRONT = {
  plinth: [0.45, 0.08],  // stone plinth at the foot [height, projection]
  course: [0.24, 0.1],   // string course at door-head height [height, projection]
  panelH: 1.8,           // precast panel joints up the wall
  vent: [2.2, 1.0],      // louvred vent [width, height], high in every third bay
  ventY: 7.4,            // its centre above the floor
  ventSlats: 6,
  joint: 0.025,          // control joint between pilasters (width)
  pilasterStep: 7.5,     // the pilaster spacing of the west wall (src/oceanpark_station.js)
  lampY: 3.2,            // bulkhead lamp on each pilaster
  board: [1.8, 1.2],     // area map (left of the door) and timetable (right) widths
  boardH: 1.2,
  boardY: 1.6,           // board centre above the floor
  boardGap: 1.4,         // from the door edge
};
