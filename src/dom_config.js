// Hold mode (capture points) tuning: rules, wire format and point placement.
// Pure numbers only, imported by src/dom_rules.js, src/dom_points.js and src/dom_bot.js. Times in seconds,
// distances in metres. The rules core has no DOM, no three.js and no network: everything here is data.
export const DOM = {
  points: 3,             // capture points: A, B, C
  radius: 6,             // m, capture circle around a point
  capTime: 8,            // s, neutral point -> owned by one team (progress runs 0 -> 1)
  flipTime: 12,          // s, owned point -> owned by the enemy (progress runs 1 -> 0 -> -1)
  speed: [0, 1, 1.6, 2], // progress multiplier by the difference in living players inside (index = difference)
  speedCap: 3,           // a difference of this or more uses the last speed entry
  decay: 0.5,            // multiplier on the capture speed with nobody inside (progress falls back home)
  scoreEvery: 3,         // s between score ticks
  allPointsMul: 2,       // score multiplier when one team holds every point
  limit: 150,            // score to win (must fit in a byte)
  limitMax: 255,         // the score is one byte on the wire
  limitOptions: [100, 150, 200], // limits the lobby may pick
  duration: 480,         // s (8 min) before the clock decides, ties go to sudden death
  durationOptions: [300, 480, 720],
  durationMin: 30,       // s, shortest clock a host may set (anything else falls back to the default)
  durationMax: 3600,     // s, longest
  closeAt: 0.75,         // fraction of the limit for the "75 %" warning event
  matchPoint: 1,         // score within this of the limit is match point
  maxPlayers: 8,         // combatants whose ids an event can carry
  killMax: 255,          // kills are one byte on the wire
  capScale: 32767,       // progress is quantised to 1/capScale so encode/decode is lossless (int16 range)
  evPool: 24,            // pooled events per step (3 points x 4 kinds + lead, close x2, match point x2, sudden, win)
};

// Point placement for a map (src/dom_points.js). A small map that cannot fit three fair points is not
// offered in Hold mode: that is expected for the 64 x 44 m duel maps and no mistake.
export const PLACE = {
  sample: 2.5,      // m, grid step of the candidate points
  snap: 3,          // nav cells allowed when a sample snaps to the nearest walkable node
  margin: 3,        // m inside the map bounds a point must sit
  clear: 4,         // m of clear ground around a point (no collider inside this radius)
  cell: 4,          // m, collider bucket size used by the clearance test
  bodyLow: 0.05,    // m above the node height where a body starts (a kerb under it is ground, not a wall)
  bodyHigh: 1.9,    // m above ground: colliders reaching into this band are walls
  minSpawn: 25,     // m from every base spawn point
  minBaseSep: 70,   // m between the two teams' spawn centroids before Hold is offered at all
  minPointSep: 30,  // m between any two capture points
  bMinTravel: 35,   // m, shortest travel a central point may sit from either base
  sideFrac: 0.32,   // A / C travel distance from their own base, as a fraction of the base separation
  fairTol: 0.15,    // B: |travel fast - travel slow| / travel slow (the spec's 15 %)
  sideBand: 0.5,    // A/C travel may miss sideFrac by this fraction of the target
  sideWeight: 0.5,  // weight of the far-base travel term when ranking side points
  centreFrac: 0.45, // B must be this close to the midpoint of the bases (fraction of the base separation)
  mirrorTol: 3,     // m: a spawn set mirrors when every mirrored point has a partner this close
  mirrorSnap: 2,    // m: a side point may sit this far from the exact mirror of the other side
  pathChecks: 400,  // path checks allowed per role while searching (each is a lookup into a distance field)
  ySlop: 1,         // m: a placed point must sit this close to its nav node's height
  sideChecks: 12,   // side candidates scored on their real travel distance before one is picked
};

// Bot objective choice (src/dom_bot.js).
export const BOT = {
  rethink: 2,          // s between objective re-evaluations (hysteresis: no flip-flopping every frame)
  switchMargin: 0.25,  // a new objective must be this much better (relative) to take over
  halfTeam: 0.5,       // at most this fraction of the living team on one point
  defendRange: 60,     // m, a bot defends a threatened own point within this distance
  pushBonus: 8,        // metres of distance a point already part-captured by the team is worth
  finishAt: 0.5,       // progress at which a bot goes to complete that point instead of opening a nearer one
  homeBias: 8,         // m credited to the team's own wing (A for blue, C for red) so a tie does not send both teams the same way
  attackBelow: 2,      // while the team holds fewer points than this, a secured point is not a defend job
  roamLoad: 100,       // metres per teammate on a point when picking where to roam
};
