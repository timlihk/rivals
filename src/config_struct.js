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
  hole: { large: [1.5, 2.05], small: [1.05, 1.3], loop: [0.44, 0.4] }, // loop: a loophole shot through a thin wall (seen and fired through, not passed)
  loopJag: [0.015, 0.24],   // ... its drawn outline's reach outside the opening (`jag` below for the others)
  // Sustained fire. The shooter's client gathers its rounds on one cell of a wall or block and hands them to the
  // host in quanta (a burst request, weapon 'fire1'..'fire8'); the host adds them to the wound there.
  //   cell      m, the grid on the wall the shooter's rounds are gathered in
  //   quantum   weighted damage in one quantum; every: s, a cell sends at most this often
  //   heavyAt / heavyMul   a round of at least this damage (a .50, a marksman's rifle) counts this many times
  //   hp        weighted damage that shoots a loophole through 0.2 m of each class (in proportion to thickness,
  //             between hpThick's shares); thin: a wall thicker than this only craters
  //   levels    share of hp at which the wound is a crater (1) and a deep, cracked one (2)
  //   widen     share at which a loophole becomes the small hole; weaken: explosive damage a wall shot through is spared
  fire: { cell: 0.5, quantum: 100, every: 0.18, maxQuanta: 8, heavyAt: 90, heavyMul: 2,
    hp: { wood: 500, render: 1100, brick: 1300, tile: 1500, concrete: 1500 }, hpThick: [0.6, 1.5], thin: 0.46,
    levels: [0.15, 0.5], widen: 2.6, weaken: 0.5, blockLevels: [330, 1100] }, // blockLevels: weighted damage for a block's wound levels (it never opens)
  // Wounds: damage short of a hole, the same on every client (a record each): 1 a crater, 2 a deep crater with
  // cracks running out of it and the far face cracked and scabbed, 3 the same round a loophole or after more.
  //   max       wounds kept per map; gather: fire within this of a wound adds to it
  //   radius    m per level (the crater on the struck face); crack: reach of the cracks per level; scab: the far face's
  //   blast     the level one lighter explosive leaves at once
  //   through   m: the far face of a wall no thicker than this shows the wound
  wound: { max: 36, gather: 0.55, radius: [0.15, 0.24, 0.33], crack: [0, 0.75, 1.15], scab: [0, 0.12, 0.2], blast: 2, through: 0.45 },
  // Scars round what broke (src/struct_scars.js): rim, m the spalled coat and the cracks reach past an opening; dust, m the settled
  // dust lies out from the foot of an opening; heapDust, m it lies round a collapsed block's heap
  ruinLight: { out: 0.45, up: 0.4 }, // m: a ruin's light is read this far outside the block's nearest side, this far up
  // soot: an opening at least `sootMin` m wide was blown, not shot: the scorch round it, this much wider than the
  // opening and centred this share of its height above its middle (smoke climbs)
  scar: { rim: 1.0, dust: 1.5, heapDust: 1.7, sootMin: 1.4, soot: 0.55, sootUp: 0.25 },
  doorReach: 1.5,          // m: a burst this far above the floor or less opens the hole down to the floor
  minGap: 0.32,            // m: a strip of wall narrower than this beside a hole goes with it
  jag: [0.04, 0.46],       // m: the drawn outline runs this far outside the collision opening (ragged)
  // the broken teeth along a hole's outline (src/struct_math.js holeShape): core, the share of the jag the
  // convex core takes; step, the width range of one tooth; spike, how much longer teeth on level edges are
  // (boards split along the grain); gap, the share of teeth left out
  teeth: { masonry: { core: 0.5, step: [0.1, 0.26], spike: 1, gap: 0.14 }, wood: { core: 0.25, step: [0.09, 0.15], spike: 2.4, gap: 0.3 } },
  slab: 0.28,              // m either side of the collider: drawn surfaces this near belong to the wall
  cover: 0.55,             // share of both faces that must be drawn for a wall to be cut (else it stays whole)
  maxPerWall: 4,           // holes one wall takes
  maxHoles: 24,            // holes per round on the whole map
  maxLoops: 8,             // ... and loopholes on top of them
  minimap: { after: 0.4, under: 1.7 }, // s after the last change the plan is redrawn; m above a wall's foot from which a left-over box is overhead (not drawn)
  fringe: { row: 0.22, snap: 0.1 }, // m: a hole's collision opening follows its drawn outline in rows this high, their ends on this grid (src/struct_plan.js holeRects)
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
    // stage 2: a heap whose inner footprint is at least minSide wide has a core `rise` higher than its rim (two
    // steps one walks up), `inset` (share of the inner side, at least insetMin m) in from the edge
    mound: { minSide: 2.2, inset: 0.28, insetMin: 0.6, rise: 0.3 },
    // terrain built of deep columns (Nam Wai): a collider at least `deep` m high is ground; its top may stand
    // `over` m above the base of a block set into it, and columns each smaller than the block carry it when
    // their tops are within `gap` m under its base
    ground: { deep: 3, over: 0.3, gap: 0.45 },
    lowRoof: 0.3,          // m: a low block's roof is a way somewhere only when it leads to ground this much higher
    // hollow structures (a hut's walls, tagged `shell` by src/prefabs.js): footprint side range, classes,
    // sides with walkable ground, dressing margins, the length of one stub, stub heights per stage (shares of
    // its height), and how far from where it was hit the first stage leaves nothing (m)
    // a house built of several boxes over one footprint (src/struct_house.js): footprint side range; tallest
    // above the ground; the boxes cover at least `fill` of its outline; at most `max` a map, of which capShare
    // count towards maxPerMap; the ground beside it is looked for up to `probe` m above the boxes' underside
    // and differs by no more than `slope` m round the house; `hp` times a plain block's damage brings it down
    house: { side: [2, 16], height: 10.2, fill: 0.9, probe: 2.6, slope: 1.2, margin: [0.3, 0.5, 1.0], max: 26, capShare: 14, hp: 2, over: 4.5, roof: [0.45, 0.6, 0.8, 1.0, 1.5], // over: m above its roof the cut reaches (a pitched roof)
      // what is left follows the true outline (src/struct_house.js houseLayout): colliders are cells about `cell`
      // m across, a wall's stubs `shell` thick; the cut reaches `inward` m into a wall and out of it as far as
      // nothing else stands (up to outMax, found to within outFine, outGap short of it, at least outMin); `inset`: the inside of each box is cut this
      // far in from its sides; the heap stands a step higher `core` m from the outline (stage 2)
      cell: 0.22, shell: 0.36, inward: 0.5, outMax: 1.4, outStep: 0.1, outFine: 0.02, outGap: 0.03, outMin: 0.03, fin: 0.9, inset: 0.75, core: 1.3, fillMax: 0.6,
      // the drawn wall's broken line: over each stub a nearly level run `drop` m off its height, tilted up to `tilt` m,
      // ending `ramp` to `ramp` + `wander` m short of the stub's ends, with a notch of one or two courses (`course` m) on the
      // share `notch` of them; between two stubs it steps down once per `stair` m of difference (three steps at most)
      sky: { drop: [-0.16, 0.06], ramp: 0.07, wander: 0.16, tilt: 0.07, notch: 0.4, course: 0.075, stair: 0.24 },
      // (fin: at stage 1 no stub stands more than this above the lower of its neighbours)
      // stage 1: the stubs within `near` (share of the way round) of where it was hit stand `low` m, those `far` away their full share
      breach: { low: [0.5, 0.95], near: 0.1, far: 0.4 },
      // a blast wound of at least `level` is a hole knocked through the wall (drawn only): its size, at least `edge` m
      // from the wall's ends and top and `sill` above the base, its ragged outline `jag` m outside that, cut
      // `depth` m into the wall; the dark room behind is `room` m deep and reaches `wide` m past the hole all round
      hole: { level: 2, size: [0.9, 1.0], edge: 0.4, sill: 0.3, jag: [0.04, 0.27], depth: 0.34, room: 2.6, wide: 1.25, dark: 0.1,
        // the room: its floor `step` m above the base when the hole is within `low` m of it, else `under` m under the
        // hole; `high` m to its ceiling; surfaces in cells of `cell` m (each corner its own share of the light that
        // comes in by the hole); albedos of its walls, floor, ceiling and timber
        teeth: { core: 0.55, step: [0.06, 0.15], spike: 1, gap: 0.34 },
        step: 0.1, low: 1.5, under: 0.8, high: 2.5, cell: 0.42, wall: [0.56, 0.54, 0.48], floor: [0.34, 0.31, 0.28], ceil: [0.6, 0.6, 0.57], wood: [0.3, 0.2, 0.12] },
      // fittings that go with it (src/struct_house.js looseOf): looked for up to `reach` m
      // from its outline, from `foot` m below its base; a set of joined triangles not within `ground` m of the ground
      // under it, with a corner within `touch` m of the outline; what lies within `join` m of one that goes, goes too
      // when it is no longer than `size` m and no taller than `tall`. What stands on the ground goes only when it is
      // `stand` m tall, not further than `wall` m inside the outline, within `near` m of it and `clear` m above the
      // broken line there. The search yields after `slice` ms.
      loose: { reach: 2.6, foot: 0.6, size: 6.5, tall: 5, ground: 0.15, stand: 1.6, wall: 0.5, near: 2, clear: 0.4, touch: 0.2, join: 0.06, slice: 2 },
      wallT: 0.24,           // m: how thick its broken walls are drawn
      // drawn only: the coat is off the outside in a band this wide under the break (its width waves along the wall,
      // `wave` rad/m; drawn `proud` of the wall); a loose stone on this share of the break's stretches; at stage 2
      // the heap runs `skirt` m out where walls are down; pieces of the roof slab per stage, at least slabRoom m
      // from a wall, half length range, half thickness, how steeply they lean while walls stand (rad); bricks lie
      // up to `spill` m outside walls lower than spillUnder
      view: { band: [0.08, 0.4], wave: 1.7, proud: 0.012, crown: 0.45, skirt: 0.6, slabs: [3, 2], slabRoom: 1.0, slab: [0.8, 1.7], slabT: 0.07, lean: [0.18, 0.42], spill: 1.2, spillUnder: 1.3 } },
    hollow: { side: [1.6, 8], classes: ['wood', 'render', 'brick', 'concrete'], sides: 2, margin: [0.5, 0.8], column: 0.55, stub: [[0.4, 0.9], [0.0, 0.3]], breach: 0.85 },
  },

  // What it looks like. Counts per graphics tier; nothing here changes what collides.
  fragments: { low: 0, tablet: 1, medium: 2, high: 3, ultra: 4 }, // sheets of the wall's own surface thrown from a new hole
  chunks: { low: 2, tablet: 3, medium: 5, high: 8, ultra: 12 },    // falling pieces of a collapsing block
  // chunks thrown per hole (x2.4 for a collapse stage): they fall, bounce and stay as rubble (src/struct_chunks.js)
  thrown: { low: 8, tablet: 12, medium: 22, high: 36, ultra: 50 },
  slabs: { low: 0, tablet: 1, medium: 2, high: 3, ultra: 4 }, // ... and larger slabs among them (x scale)
  slab2: { size: [0.14, 0.3], thick: [0.03, 0.06], speed: [0.8, 3] }, // half length, half thickness (m), m/s
  chunkPool: { low: 24, tablet: 40, medium: 80, high: 130, ultra: 180 }, // chunks kept per kind (stones, bricks, plates); the oldest go first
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
  // pieces of wall and roof lying on a heap: how many (min + perM2 of the footprint, at most max), half length,
  // half thickness, tilt (rad); bars: bent reinforcing bars standing out of a concrete heap
  plates: { min: 3, perM2: 0.45, max: 9, size: [0.28, 0.8], thick: [0.035, 0.07], tilt: [0.1, 0.55], bars: 4 },
  // the drawn heap (src/struct_heap.js): edge, m over which it rises from the ground at the footprint's edge;
  // ramp, m either side of the core's edge over which it climbs to the core; crown, m the middle stands higher
  heap: { edge: 0.34, ramp: 0.3, crown: 0.07, round: 0.7, wander: 0.35 }, // round: m, its corners' radius; wander: m, how far its outline strays from the footprint's
  // broken lumps drawn on the ground at the foot of a hole, both sides (no collision)
  holeLumps: { perM: 16, max: 40, size: [0.04, 0.2], spill: 1.1, bars: 3 },
  // the broken section round a hole (src/struct_geo.js lining): coat thickness, a wall thinner than `thin` has no
  // separate coat rows, how far the core bulges into the opening, how far the coat is knocked off round the
  // outline (and the share of the outline where it is not), reinforcing bars per hole, splinters per hole
  lining: { coat: 0.028, thin: 0.14, bulge: [0.004, 0.035], spall: [0.012, 0.09], spallGap: 0.12, hang: 7, lift: 0.004, bars: [3, 6], bar: 0.007, rust: [0.16, 0.075, 0.04], splinters: 16 },
  // linear colours of broken faces per damage class: [core, variation] (albedo: fresh concrete is mid grey, not
  // white; in sunlight anything over about 0.5 reads as chalk)
  look: {
    // (fired clay broken open is a dusty salmon to tan, not orange: in sun a saturated red reads as paint)
    // (and not darker than this: beside a white wall in shade a darker brick is a black hole)
    render: [[0.34, 0.195, 0.14], [0.27, 0.165, 0.12]],
    brick: [[0.34, 0.195, 0.14], [0.27, 0.165, 0.12]],
    dust: [0.44, 0.42, 0.385],
    brightest: 0.5,          // no channel of a broken piece is lighter (a white wall's pieces are not white)
    concrete: [[0.36, 0.35, 0.33], [0.27, 0.265, 0.25]],
    tile: [[0.36, 0.35, 0.33], [0.27, 0.265, 0.25]],
    wood: [[0.5, 0.34, 0.19], [0.4, 0.26, 0.14]],
  },
  // ... of the coat on a wall's faces (plaster, paint, tile) where it shows in section and as flat pieces
  // (used only where the wall's own colour could not be read: src/struct_tint.js)
  coat: { render: [[0.52, 0.49, 0.42], [0.44, 0.41, 0.35]], concrete: [[0.42, 0.41, 0.39], [0.35, 0.34, 0.32]], tile: [[0.5, 0.49, 0.46], [0.42, 0.42, 0.39]] },
  sound: { hole: { masonry: 'breach', wood: 'timber' }, collapse: 'collapse' }, // recipes of src/audio_synth_break.js
};

// Wire: the `b` list of a 'dx' message (src/struct_wire.js), integers only, STRUCT_FIELDS per record.
//   hole      [0, wall id, u0, u1, v0, v1, seed]   (cm along the wall from its low end / up from its base)
//   collapse  [1, block id, stage, 0, 0, 0, seed]
// A request to the host (`q: 1`) carries one burst instead: [x, y, z (cm), weapon code].
export const STRUCT_FIELDS = 7;
//   wound     [2, wall or block id, u, v (cm in the struck face's frame), level 1..3, face + 8 x source, seed]
//             face: 0 / 1 a wall's low / high face along its thin axis; a block's -x, +x, -z, +z side (0..3);
//             source: 0 rounds, 1 a blast
export const STRUCT_KIND = { hole: 0, collapse: 1, wound: 2 };
// (codes 7..14, 'fire1'..'fire8': that many quanta of sustained fire, STRUCT.fire)
export const STRUCT_WEAPONS = ['other', 'bazooka', 'homing', 'sticky', 'gl', 'grenade', 'dronebomb', 'fire1', 'fire2', 'fire3', 'fire4', 'fire5', 'fire6', 'fire7', 'fire8'];
export const STRUCT_MSG = 48; // records in one 'dx' message (NET limit dxStruct / STRUCT_FIELDS); a longer set goes in several
