// Building damage tuning (src/damage_*.js): blast craters, bullet chipping, debris and dust on the static
// world (walls, floors, ceilings), which stays solid: no collider, nav cell or sightline ever changes.
// Lengths in metres, times in seconds, colours linear RGB. Nothing here changes gameplay.
export const DAMAGE = {
  // Damage classes a surface can show (src/damage_marks.js damageClass). The code is what the wire carries
  // and what the shader branches on (src/damage_shader.js), so a code never changes meaning.
  classes: { render: 0, brick: 1, concrete: 2, metal: 3, wood: 4, paving: 5, ground: 6, tile: 7 },
  // impact finish (src/impact_material.js impactFinish) -> damage class on a wall / a floor (an upward face).
  // A finish missing here (glass, rubber, water, flesh) takes no marks.
  finish: {
    wall: { plaster: 'render', brick: 'brick', concrete: 'concrete', metal: 'metal', wood: 'wood', dirt: 'ground', grass: 'ground', tile: 'tile' },
    floor: { plaster: 'paving', brick: 'paving', concrete: 'paving', metal: 'metal', wood: 'wood', dirt: 'ground', grass: 'ground', tile: 'tile' },
  },
  // How big a blast is, by the weapon id that src/blast.js passes (o.weapon; a frag grenade has 'grenade').
  power: { bazooka: 1, homing: 0.8, sticky: 0.7, gl: 0.62, grenade: 0.55, other: 0.5 },
  blast: {
    reach: 1.7,        // a face this far from the burst (x power) gets a crater; faces nearer get bigger ones
    sootReach: 2.8,    // ... up to this far (x power) it gets scorch only
    radius: 0.72,      // crater radius on a wall at contact, power 1
    groundRadius: 0.8, // ... on a floor
    near: 0.4,         // share of the full radius left at the far edge of reach
    minRadius: 0.12,   // a smaller crater is drawn as scorch only
    sootRadius: 0.5,   // radius of a scorch-only mark at contact (x power), shrinking to sootMin at sootReach
    sootMin: 0.22,
    extent: 2.25,      // half size of a floor mark's drawn area / its radius (thrown dirt and stones reach this far)
    wall: { side: 1.9, down: 1.2, up: 2.7 }, // a wall mark's: x its radius (the soot's reach: src/damage_shader.js)
    maxFaces: 4,       // faces one burst marks at most (nearest first)
    minFace: 0.14,     // m: a face narrower than this (a rail, a post) takes no mark
    back: 0.08,        // rays start this far behind the burst point (a burst sits on the surface it hit)
  },
  // Sustained fire: rounds on one cell of a masonry face chip it progressively. Counted on the shooter's
  // client (its rounds only), weighted by damage / roundDmg; a level up is one mark (replaces the smaller).
  chips: {
    classes: ['render', 'brick', 'concrete', 'tile', 'paving', 'wood', 'metal'], // (timber splinters, sheet metal is punched through)
    cell: 0.42,        // m, the grid on the face
    roundDmg: 28,      // damage that counts as one rifle round
    levels: [2, 5, 9, 14, 20], // weighted rounds for each level (the first after a short burst: a wall shows fire at once)
    radius: [0.06, 0.09, 0.12, 0.16, 0.2], // m, mark radius per level (bounded: the last level is the largest)
    maxCells: 256,     // cells remembered per round (the oldest are forgotten)
  },
  marks: {
    cap: 128,          // marks kept per round on every client (the oldest goes first); the wire carries this many
    show: { low: 24, tablet: 32, medium: 64, high: 96, ultra: 128 }, // marks drawn per graphics tier (newest)
    fade: 1.2,         // s an evicted mark takes to fade out
    lift: 0.0025,      // m off the face (plus polygon offset)
    cover: 1.0,        // a newer crater removes older marks on its face whose centre is within this x its radius
    crowd: 2,          // ...and a mark goes once this many newer craters lie on its face within crowdR (overdraw bound)
    crowdR: 1.8,       // m
    bump: 0.6,         // how hard a mark's height bends its normal (src/damage_shader.js)
    pull: 0.06,        // m a mark's quad is drawn nearer the camera along the view ray, over reliefs up to this proud
    recutMs: 2,        // ms a frame spent on marks' coverage masks (new marks, marks an opening cuts into)
    flush: 0.05,       // s: marks made locally are sent at most this often, batched
  },
  // Marks lie on the drawn surface, not the collider face (src/damage_skin.js, src/damage_skin_three.js).
  skin: {
    tolerance: 0.3,    // m: drawn surfaces this far either side of the collider face can carry the mark
    cover: 0.55,       // share of a mark's core that must fall on an opaque drawn surface (else no mark)
    cell: 2,           // m, grid of the triangle index (per face direction)
    maxCells: 64,      // a triangle spanning more cells (a ground sheet, a backdrop) is not indexed
    minArea: 0.0002,   // m^2: smaller triangles (rivets, trim) are left out
    maxTris: 1500000,  // triangles indexed at most per map
    flat: 0.04,        // m: a wall cell belongs to the mark's surface within this of its plane
    flatFloor: 0.12,   // ... a floor cell (uneven ground)
    ribs: 4,           // cells: a gap this wide in a mark's mask on sheet metal is a rib's slanted side (bridged)
    flatWall: 0.06,    // ... a wall cell in a mark's mask: a band or pilaster this far proud is still marked
    mask: 32,          // coverage cells across a mark (one byte each in the mask atlas)
    metalAt: 0.5,      // an unnamed drawn material this metallic carries metal marks (kiosk and cabin panels)
  },
  // Chunks a blast throws out of a face: they fly, bounce off the ground and walls, come to rest and stay as
  // rubble for the round (visual only: no collision with players). One instanced draw.
  debris: {
    perBlast: { low: 6, tablet: 8, medium: 12, high: 18, ultra: 24 }, // chunks of the biggest burst (x power)
    size: [0.035, 0.13], // m, chunk size range
    speed: [2.2, 7.5],   // m/s off the face
    up: 2.8,             // m/s extra upward
    spread: 0.9,         // sideways share of the speed
    life: [5, 8],        // s a thrown chunk lies before it goes (the floor mark keeps the crushed stone)
  },
  // Dust that hangs and drifts after a blast on a building (the shared particle pool, src/fx.js).
  dust: {
    puffs: { low: 3, tablet: 4, medium: 6, high: 9, ultra: 12 },
    life: [3.5, 6.5], size: [0.8, 2.6], alpha: 0.42, rise: 0.25, drift: 0.55, wind: 0.9,
  },
  // Colours (linear) per class: [base, variation] pairs the shader and the chunks share.
  look: {
    render: { chunk: [0.42, 0.4, 0.36] },
    brick: { chunk: [0.34, 0.13, 0.07] },
    concrete: { chunk: [0.3, 0.29, 0.27] },
    metal: { chunk: [0.16, 0.16, 0.17] },
    wood: { chunk: [0.33, 0.22, 0.12] },
    paving: { chunk: [0.17, 0.165, 0.16] },
    ground: { chunk: [0.16, 0.12, 0.08] },
    tile: { chunk: [0.38, 0.37, 0.35] },
  },
};

// Record layout of one mark on the wire (src/damage_marks.js encode / decode): integers only.
//   x, y, z (cm), face (0..5), radius (mm), class, kind, seed, u0, u1, v0, v1 (cm, the drawn area around the
//   centre in the face's frame), stamp (deciseconds of the sender's server clock, the order every client keeps)
export const MARK_FIELDS = 13;
// (wound, rim and dust are drawn by src/struct_scars.js from the structural state; they are never sent as marks)
export const MARK_KIND = { blast: 0, chip: 1, soot: 2, wound: 3, rim: 4, dust: 5 };
