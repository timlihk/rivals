// Structural destruction tuning (src/struct_*.js): walls that are breached and small solid buildings that
// collapse in stages. Unlike building damage marks (src/config_damage.js) this changes gameplay: colliders,
// the AI's nav grid and every sightline follow what is destroyed. Lengths in metres, times in seconds.
export const STRUCT = {
  // A breachable wall: a static, thin, axis-aligned masonry collider with open playable space on both sides.
  wall: {
    thin: [0.08, 0.7],     // thickness range
    minLen: 1.6,           // shortest wall that can take a hole
    minH: 0.8,             // lowest wall (a parapet gets an open-topped notch)
    classes: ['render', 'brick', 'concrete', 'tile', 'wood'], // damage classes (src/config_damage.js) that break
    probe: 0.55, chest: 0.9, shift: [0, 0.35, -0.35, 0.7, -0.7],           // m out from each face: where "open space" is tested
    sample: 1.0,           // m between the test points along a wall
    inset: 0.5,            // m inside the map bounds both sides must be
  },
  // How hard a burst hits a wall, by the weapon id src/blast.js passes (a frag grenade is 'grenade').
  // A hole opens once the damage gathered round one spot reaches 1.
  power: { bazooka: 1, homing: 1, sticky: 0.5, gl: 0.5, grenade: 0.5, dronebomb: 0.5, other: 0.34 },
  heavy: ['bazooka', 'homing'],  // these open the large hole at once
  reach: { heavy: 1.3, light: 0.9 }, // m: a burst this near a wall's face damages it
  gather: 1.0,             // m: damage within this of an earlier wound adds to it
  // Hole sizes [width, height]. large: walked through standing; small: crouched through, or a firing port.
  hole: { large: [1.5, 2.05], small: [1.05, 1.3] },
  doorReach: 1.5,          // m: a burst this far above the floor or less opens the hole down to the floor
  minGap: 0.32,            // m: a strip of wall narrower than this beside a hole goes with it
  jag: [0.04, 0.32],       // m: the drawn outline runs this far outside the collision opening (ragged)
  // the broken teeth along a hole's outline (src/struct_math.js holeShape): core, the share of the jag the
  // convex core takes; step, the width range of one tooth; spike, how much longer teeth on level edges are
  // (boards split along the grain); gap, the share of teeth left out
  teeth: { masonry: { core: 0.45, step: [0.14, 0.34], spike: 1, gap: 0.22 }, wood: { core: 0.25, step: [0.09, 0.15], spike: 2.4, gap: 0.3 } },
  slab: 0.28,              // m either side of the collider: drawn surfaces this near belong to the wall
  cover: 0.55,             // share of both faces that must be drawn for a wall to be cut (else it stays whole)
  maxPerWall: 4,           // holes one wall takes
  maxHoles: 24,            // holes per round on the whole map
  minimap: { after: 0.4, under: 1.7 }, // s after the last change the plan is redrawn; m above a wall's foot from which a left-over box is overhead (not drawn)
  navMargin: 0.9,          // m around a change whose nav cells are recomputed

  // Solid blocks that collapse: a free-standing box collider of this size on open ground with nothing on it.
  block: {
    side: [0.7, 10],       // footprint side range (thinner is a wall's business)
    height: [0.75, 5],
    floor: 25,             // m2: a low block stands on a floor at least this large (not on a box)
    lowSides: 2,           // ... and needs walkable ground on this many sides (the middle of a row has two)
    low: 1.5,              // m: a block this low (a barrier, a planter wall) may stand in a row with others as low
    classes: ['render', 'brick', 'concrete', 'tile'],
    sides: 3,              // of its four sides, how many need walkable ground beside them
    lowMargin: [0.06, 0.5], // ... for a low block (the first even when something stands that near: its neighbour in the row)
    roof: [1.0, 1.5],      // m: at its top (from `eaves` below it) the cut reaches this far out, for a roof that overhangs
    eaves: 0.45,
    margin: [0.5, 1.0, 2.0], // m: the drawn dressing this far round the box goes with it (the largest free of other colliders)
    shell: 0.3,            // m: thickness of the wall stubs left standing
    column: 1.1,           // m: length of one stub along the wall
    hp: [1, 2],            // damage for stage 1 (roof and upper walls down) and stage 2 (rubble)
    reach: 1.6,            // m: a burst this near the block damages it
    stub: [[0.5, 0.85], [0.0, 0.42]], // per stage: stub height range as a share of the block height (stage 2 capped below)
    stubMax: [9, 1.05],    // per stage: m, tallest stub
    gapShare: 0.3,         // stage 2: share of stubs that are gone altogether (a way in)
    fill: [0.14, 0.3],     // per stage: stage 1 the rubble fill lies this far below the lowest stub; stage 2 it is this high
    maxPerMap: 24,
  },

  // What it looks like. Counts per graphics tier; nothing here changes what collides.
  fragments: { low: 0, tablet: 1, medium: 2, high: 3, ultra: 4 }, // sheets of the wall's own surface thrown from a new hole
  chunks: { low: 2, tablet: 3, medium: 5, high: 8, ultra: 12 },    // falling pieces of a collapsing block
  // chunks thrown per hole (x2.4 for a collapse stage): they fall, bounce and stay as rubble (src/struct_chunks.js)
  thrown: { low: 8, tablet: 12, medium: 22, high: 36, ultra: 50 },
  chunkPool: { low: 24, tablet: 40, medium: 80, high: 130, ultra: 180 }, // chunks kept per kind (stones, slabs); the oldest go first
  chunkShadow: { low: 0, tablet: 0, medium: 1, high: 1, ultra: 1 },      // do they cast sun shadows
  chunk: { size: [0.03, 0.13], speed: [1.6, 7.5], up: [0.4, 3.6], side: 1.6, spin: 9, gravity: 9.8, range: 9, probeEvery: 4,
    bounceAt: 2.2, bounce: 0.3, skid: 0.55, bounces: 2, back: 0.28, late: 0.2, lateFor: 1.8 }, // back: share thrown toward the blast; late: share that crumbles off afterwards
  dust: { low: 3, tablet: 5, medium: 8, high: 12, ultra: 16 },     // dust puffs per hole (x2.5 for a collapse stage)
  grit: { low: 6, tablet: 10, medium: 22, high: 36, ultra: 50 },   // falling grit sparks of dust per hole
  trickle: { time: 2.2, every: 0.07 },                             // dust and grit keep falling from a new break this long
  fall: { time: 2.4, sink: 0.9, gravity: 9.8, push: 3.2, spin: 1.6, sheet: 0.75 }, // rigid pieces: life, the last part spent sinking away, motion; sheet: life of a hole's sheets
  rubbleCell: 0.26,        // m: grid of the rubble fill of a collapsed block
  rubbleNoise: 0.11,       // m: its height variation
  // broken lumps drawn on and round a collapsed block's heap (no collision)
  lumps: { perM2: 9, max: 150, size: [0.05, 0.34], outside: 0.3, spill: 1.1, crown: 3 }, // crown: stones along the top of each wall stub
  // broken lumps drawn on the ground at the foot of a hole, both sides (no collision)
  holeLumps: { perM: 16, max: 40, size: [0.04, 0.2], spill: 1.1 },
  // the broken section round a hole (src/struct_geo.js lining): coat thickness, a wall thinner than `thin` has no
  // separate coat rows, how far the core bulges into the opening, how far the coat is knocked off round the
  // outline (and the share of the outline where it is not), reinforcing bars per hole, splinters per hole
  lining: { coat: 0.028, thin: 0.14, bulge: [0.004, 0.035], spall: [0.012, 0.085], spallGap: 0.15, lift: 0.004, bars: [3, 6], bar: 0.007, rust: [0.16, 0.075, 0.04], splinters: 16 },
  // linear colours of broken faces per damage class: [core, variation]
  look: {
    render: [[0.72, 0.36, 0.23], [0.6, 0.29, 0.18]],
    brick: [[0.72, 0.36, 0.23], [0.6, 0.29, 0.18]],
    concrete: [[0.82, 0.81, 0.78], [0.7, 0.69, 0.67]],
    tile: [[0.82, 0.81, 0.78], [0.7, 0.69, 0.67]],
    wood: [[0.78, 0.58, 0.37], [0.64, 0.46, 0.28]],
  },
  // ... of the coat on a wall's faces (plaster, paint, tile) where it shows in section and as flat pieces
  coat: { render: [[0.9, 0.86, 0.76], [0.8, 0.76, 0.67]], concrete: [[0.86, 0.85, 0.82], [0.76, 0.75, 0.72]], tile: [[0.9, 0.89, 0.85], [0.8, 0.8, 0.76]] },
  sound: { hole: { masonry: 'breach', wood: 'timber' }, collapse: 'collapse' }, // recipes of src/audio_synth_break.js
};

// Wire: the `b` list of a 'dx' message (src/struct_wire.js), integers only, STRUCT_FIELDS per record.
//   hole      [0, wall id, u0, u1, v0, v1, seed]   (cm along the wall from its low end / up from its base)
//   collapse  [1, block id, stage, 0, 0, 0, seed]
// A request to the host (`q: 1`) carries one burst instead: [x, y, z (cm), weapon code].
export const STRUCT_FIELDS = 7;
export const STRUCT_KIND = { hole: 0, collapse: 1 };
export const STRUCT_WEAPONS = ['other', 'bazooka', 'homing', 'sticky', 'gl', 'grenade', 'dronebomb'];
