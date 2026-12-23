// Capture the Flag tuning. Every number of the mode lives here: the rules (src/ctf_rules.js),
// the wire (src/ctf_wire.js), the base placement (src/ctf_bases.js), the carrier (src/ctf_carrier.js), the
// bots (src/ctf_bot_*.js) and the look (src/ctf_view.js, src/hud_ctf.js). Times in seconds, lengths in metres.
export const CTF = {
  // ---- rules ----
  caps: 3,               // default capture limit: first to this many wins
  capsOptions: [1, 2, 3, 5, 7], // limits the host can choose in the lobby
  capsMax: 15,           // a test host may pick any limit up to this (and the wire byte stays small)
  duration: 480,         // s, default time limit (the lobby's minutes select overrides it)
  durationMin: 30,       // s, shortest match the rules accept
  // Tie at the clock: overtime, where the next capture wins. Without a capture by its end the match is a draw.
  // Two minutes leaves time for one more attack on the large maps and stops a stalemate dragging on.
  overtime: 120,
  touch: 1.7,            // m, horizontal reach for touching a flag (home or dropped)
  touchDy: 2.2,          // m, vertical reach (a flag on the floor below a balcony is not touched from it)
  capture: 2.6,          // m, a carrier this close to its own base with its own flag at home scores
  returnTime: 20,        // s, a dropped flag nobody touches goes home by itself
  // ---- host loop and wire ----
  step: 1 / 20,          // s, the host's fixed rules step
  maxSteps: 4,           // steps caught up in one frame
  wireHz: 2,             // 'ctf' snapshots per second; an event sends one at once
  // ---- the carrier ----
  // A pole flag on the back: 8 % slower on foot. A defender running after a carrier gains on a long run, while
  // a new player carrying it does not feel stuck. (A choice, not a measurement: see the design notes.)
  carrierSpeed: 0.92,
  // ---- respawns ----
  wave: 7,               // s, respawn wave for players and bots alike: a death joins the next boundary at least
  waveMin: 3,            // s away (closer than that, the one after), so every wait is 3-10 s
  // ---- what each side knows ----
  // The team whose flag was taken sees where it is every `ping` s for `pingShow` s (a radio call, not x-ray):
  // without it, against bots that run a hidden route, the defenders of a human team could not find the carrier
  // at all on the large maps. Realistic rules turn the ping off (no screen helpers).
  ping: 6,
  pingShow: 2.5,
  // ---- bots ----
  assignHz: 2,           // role re-thinks per second
  rethink: 3,            // s a bot keeps a role before it may switch (unless the situation changed)
  defendShare: 0.34,     // share of a team (rounded, at least 1 from 3 bots up) that stays home
  escorts: 1,            // bots that stay with their own carrier (more when the team is large)
  returners: 2,          // most bots sent to a dropped own flag
  chasers: 2,            // most bots that chase the enemy carrier (defenders included)
  defendRadius: 9,       // m around the base a defender patrols
  defendLeash: 3,        // x defendRadius: a defender goes after a sound only this close to its base
  escortGap: 4,          // m an escort keeps from the carrier
  hop: 18,               // m, one leg of a long run (the pathfinder gives up on 100 m runs over terraces)
  hopMin: 5,             // m, shorter than this and the leg becomes a wander step (the bot is stuck)
  stuckWindow: 1.5,      // s over which a bot must move 0.6 m not to count as stuck
  hopCut: 0.5,           // a leg that made no progress shortens the next one by this share
  runPace: 1.12,         // x the bot's own speed on an objective run (attack, return, chase)
  pushNear: 9,           // m: an attacker fights an enemy this close where it stands; a farther one on the move
  flagRush: 14,          // m: this close to its target an objective bot keeps moving whatever it fights (grab and go)
  pushLeg: 2,            // s between route legs while fighting on the move
  // ---- base placement (src/ctf_bases.js) ----
  place: {
    snap: 6,             // nav cells of slack when a point snaps to the grid
    near: [8, 48],       // m of travel from a team's spawn centre to its own base
    farShare: 0.7,       // the base must be at least this share of the spawn-to-spawn route from the enemy spawn
    // preferred walk from the spawn to the own base, as a share of the spawn-to-spawn route. A base well out from
    // its spawn keeps a respawning wave from landing on top of every carrier: bot matches measured 2-3 times the
    // takes and more captures than with 0.18
    homeShare: 0.26,
    span: 95,            // m, straight line between the bases above which a pair scores worse...
    spanSoft: 10,        // ...by one point per this many metres (one point is about a 17 % route difference)
    cell: 3,             // m: candidates are one nav node per cell this size
    maxCand: 160,        // candidates per side at most (the rest are thinned evenly)
    clear: 1.6,          // m of open ground every way around a base (the plate and a player on it)
    eye: 1.5,            // m, eye height for the exposure rays
    rays: 16,            // exposure: directions sampled around a base
    rayLen: [6, 14, 26], // m, sample distances along each direction
    tol: 0.15,           // route lengths (spawn to enemy base, both ways) within this share of each other
    exposureTol: 0.2,    // exposure: a quarter of this difference is free, beyond it each unit costs exposureW points
    exposureW: 3,        // (10 was tried: it did not even out peak or hkcentral and made school worse; report)
    altBlock: 3.5,       // m: the second route must avoid this band around the middle of the first
    altShare: [0.2, 0.8],// the middle part of the first route that is blocked
    altMax: 1.8,         // the second route may be at most this many times the first
    tries: 24,           // best-scored pairs checked for a second route before the map gives up
  },
  // Per-map override: { A: [x, y, z], B: [x, y, z] } replaces the search for that map; the test measures it the
  // same way (test/helpers/map_suites/ctf_bases_maps.mjs). Each one is the search's own pair, picked by play
  // where the best-scored pair favoured one end.
  overrides: {
    // the 6th-ranked pair: 4 / 4.25 captures per 10 min, 2-2 in wins; the best-scored pair gave 3 / 7, 0-3
    peak: { A: [-50.75, 16, -22.75], B: [45.25, 16, -23.75] },
  },

  // ---- the look ----
  look: {
    // Seen by a new player at 60 m in every map's light: a large cloth that glows in
    // its team colour, carried high on the back, and a dropped flag stood up with a bright column and a ring
    poleH: 2.6,          // m
    poleR: 0.035,        // m
    clothW: 1.35,        // m
    clothH: 0.88,        // m
    clothSegX: 10, clothSegY: 6,
    clothGlow: 1.4,      // emissive intensity of the team colour (no fog on it): the cloth reads in shade, haze and a low sun
    // a carried cloth's unlit team-colour layer: the screen-space air pass (src/air_volume.js) multiplies a pixel by
    // its transmittance and adds the haze, so material fog flags do not help; the layer is HDR-bright instead, and
    // brighter with distance (1x the colour at carryNear, carryFloor x at carryFar and beyond), so near it looks
    // like cloth and at 60 m in fog the team colour still beats the haze added over it
    carryFloor: 6, carryNear: 15, carryFar: 60,
    carryFloorA: 0.85,   // its opacity over the lit cloth
    wave: 2.6,           // cloth wave speed (rad/s)
    waveAmp: 0.09,       // m at the free edge
    plateR: 1.5,         // m, base plate radius (the touch area, rounded)
    plateH: 0.07,        // m
    ringW: 0.16,         // m, the glowing rim of the plate
    backScale: 1,        // the carried flag on a back, against the base one (full size: it flies above the head)
    backUp: 0.75,        // m above the carrier's feet for the pole foot (the cloth flies above the head)
    backBehind: 0.26,    // m behind the carrier
    carryBeam: 4,        // m, a thin column of team light over a carried flag (hidden by walls like the flag)
    droppedTilt: 0.45,   // rad, a dropped flag leans a little and stays readable
    beacon: 9,           // m, the faint column of light over a home flag
    dropBeacon: 16,      // m, the brighter column over a dropped flag
    dropOpacity: 0.75,   // its opacity (the home column is 0.16)
    dropRing: 1.1,       // m, the pulsing ring on the ground round a dropped flag
    markHide: 4,         // m: a HUD marker this close to the player is not drawn
    markTop: 172,        // px: a marker's point stays this far down: the score bar and the badges end at 126 px
                         // (hud_ctf_css.js) and an on-screen marker hangs about 44 px above its point
    markBottom: 140,     // px kept clear above the bottom edge (health, weapons, touch buttons)
  },
};

// The maps that offer Capture the Flag (as HOLD_CAPABLE_MAPS for Hold): fair and alive in 4 v 4 bot matches
//. Left out for now: Hong Kong Central (the red end won every
// match at all 16 fair base pairs tried, and with the sides swapped), Ocean Park (a capture is rare at every pair
// tried), Old Town and Nam Wai (at the default 3 captures in 8 minutes, 1 in 6 and 0 in 6 matches ended by
// captures; no base pair, carrier speed or return time tried brought it above 5 in 12).
export const CTF_CAPABLE_MAPS = new Set(['pier', 'bridge', 'port', 'school', 'peak']);
