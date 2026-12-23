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
  slab: 0.28,              // m either side of the collider: drawn surfaces this near belong to the wall
  cover: 0.55,             // share of both faces that must be drawn for a wall to be cut (else it stays whole)
  maxPerWall: 4,           // holes one wall takes
  maxHoles: 24,            // holes per round on the whole map
  navMargin: 0.9,          // m around a change whose nav cells are recomputed

  // Solid blocks that collapse: a free-standing box collider of this size on open ground with nothing on it.
  block: {
    side: [1.8, 10],       // footprint side range
    height: [2, 5],
    classes: ['render', 'brick', 'concrete', 'tile'],
    sides: 3,              // of its four sides, how many need walkable ground beside them
    margin: [0.5, 1.0, 2.0], // m: the drawn dressing this far round the box goes with it (the largest free of other colliders)
    shell: 0.3,            // m: thickness of the wall stubs left standing
    column: 1.1,           // m: length of one stub along the wall
    hp: [1, 2],            // damage for stage 1 (roof and upper walls down) and stage 2 (rubble)
    reach: 1.6,            // m: a burst this near the block damages it
    stub: [[0.5, 0.85], [0.0, 0.42]], // per stage: stub height range as a share of the block height (stage 2 capped below)
    stubMax: [9, 1.05],    // per stage: m, tallest stub
    gapShare: 0.3,         // stage 2: share of stubs that are gone altogether (a way in)
    fill: [0.14, 0.3],     // per stage: stage 1 the rubble fill lies this far below the lowest stub; stage 2 it is this high
    maxPerMap: 12,
  },

  // What it looks like. Counts per graphics tier; nothing here changes what collides.
  fragments: { low: 0, tablet: 1, medium: 2, high: 3, ultra: 4 }, // wall slabs thrown from a new hole (rigid pieces of the real wall)
  chunks: { low: 2, tablet: 3, medium: 5, high: 8, ultra: 12 },    // falling pieces of a collapsing block
  debris: { low: 6, tablet: 10, medium: 16, high: 26, ultra: 36 }, // loose pooled chunks per hole (x2.2 for a collapse stage)
  dust: { low: 3, tablet: 5, medium: 8, high: 12, ultra: 16 },     // dust puffs per hole (x2.5 for a collapse stage)
  fall: { time: 2.4, sink: 0.9, gravity: 9.8, push: 3.2, spin: 1.6 }, // rigid pieces: life, the last part spent sinking away, motion
  rubbleCell: 0.26,        // m: grid of the rubble fill of a collapsed block
  rubbleNoise: 0.11,       // m: its height variation
  // broken lumps drawn on and round a collapsed block's heap (no collision)
  lumps: { perM2: 4.5, max: 70, size: [0.12, 0.55], outside: 0.3, spill: 1.1 },
  // broken lumps drawn on the ground at the foot of a hole, both sides (no collision)
  holeLumps: { perM: 9, max: 22, size: [0.08, 0.34], spill: 1.0 },
  // linear colours of broken faces per damage class: [core, variation]
  look: {
    render: [[0.36, 0.2, 0.13], [0.5, 0.47, 0.42]],
    brick: [[0.38, 0.15, 0.09], [0.3, 0.12, 0.07]],
    concrete: [[0.33, 0.32, 0.3], [0.24, 0.235, 0.225]],
    tile: [[0.36, 0.35, 0.33], [0.46, 0.45, 0.42]],
    wood: [[0.4, 0.27, 0.15], [0.3, 0.2, 0.11]],
  },
  sound: { hole: 'crate', collapse: 'bin' }, // recipes of src/audio_synth_break.js
};

// Wire: the `b` list of a 'dx' message (src/struct_wire.js), integers only, STRUCT_FIELDS per record.
//   hole      [0, wall id, u0, u1, v0, v1, seed]   (cm along the wall from its low end / up from its base)
//   collapse  [1, block id, stage, 0, 0, 0, seed]
// A request to the host (`q: 1`) carries one burst instead: [x, y, z (cm), weapon code].
export const STRUCT_FIELDS = 7;
export const STRUCT_KIND = { hole: 0, collapse: 1 };
export const STRUCT_WEAPONS = ['other', 'bazooka', 'homing', 'sticky', 'gl', 'grenade', 'dronebomb'];
