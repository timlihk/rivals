// Team Deathmatch tuning (Blue vs Red). Times in seconds unless noted. Used by the pure team modules
// (src/teams.js, src/tdm_rules.js, src/spawn_pick.js, src/bot_target.js, src/names.js) and the TDM game code.
export const TEAM = {
  maxPlayers: 8,         // combatants in a match, humans + bots
  maxTeam: 4,            // largest team size the host can pick (1..4)
  kills: 25,             // default kill limit
  killOptions: [10, 15, 25, 40], // kill limits the host can choose
  mins: 8,               // default time limit, minutes
  minOptions: [3, 5, 8, 12],    // time limits the host can choose, minutes
  quickKills: 10,        // Quick match (src/match_length.js): 10 kills or 3 minutes, whichever comes first
  quickMins: 3,
  // Adaptive bot difficulty between matches (src/adapt_diff.js): after adaptStreak Team Deathmatch matches in a
  // row against bots that were one-sided the same way (one side's kills > adaptRatio x the other's, with at least
  // adaptMinKills kills in all, or the kill limit when it is lower), the host's results screen offers one button
  // to move the enemy bots one difficulty level. Nothing changes during a match or without the press.
  adaptRatio: 2,
  adaptStreak: 2,
  adaptMinKills: 5,
  // s of the 5-4-3-2-1 before a scored team match goes live (src/team_countdown.js): everyone stands at the spawn,
  // nobody moves, fires or takes damage, bots wait and the clock and points do not run. The host's 'start' carries
  // t0 this far ahead on the shared clock, so every page reaches FIGHT at the same instant. Not for practice, a
  // late join or a reconnect into a running match.
  startCountdown: 5,
  respawn: 4,            // s dead before respawning (3-2-1 countdown)
  respawnPickMax: 20,    // s after death before a player holding to pick a weapon is deployed automatically
  protect: 2.5,          // s of spawn protection, or until the player fires
  spawnMinEnemy: 10,     // m: never spawn closer than this to a living enemy if any other point exists
  spawnFar: 40,          // m: enemies farther than this do not make a spawn point any better
  spawnSeen: 30,         // spawn score penalty when a living enemy can see the point
  spawnStack: 8,         // penalty when a teammate stands on the point (within spawnStackDist)
  spawnStackDist: 2,     // m
  spawnMate: 3,          // bonus when a teammate is near (within spawnMateDist)
  spawnMateDist: 15,     // m
  spawnJitter: 2,        // random score added to spread spawns over equal points
  flexClear: 25,         // m: a flex spawn is used only with no enemy this close and none seeing it
  // Forward respawn (src/spawn_forward.js), large maps only, and only after a combatant's first life.
  // A compact end (team centroids closer than forwardApart, such as a 2v2 duel zone) stays on the base picker.
  // The fight is where the closest opposing pairs stand now (positions every client mirrors), so the same
  // rule runs for the host's bots and for each human's own client.
  forwardNear: 45,       // m, closest a forward point may be to the fight
  forwardFar: 70,        // m, farthest
  forwardEnemy: 25,      // m, never spawn a forward point this close to a living enemy
  forwardMin: 3,         // points a team rotates through; fewer safe ones and the base spawn is used
  forwardSep: 18,        // m between the rotated points
  forwardArc: 0.5,       // rad (~29 deg) between the rotated points' bearings from the fight: not one ridge
  forwardSide: 1.4,      // rad (~80 deg) either side of the fight-to-own-base bearing: points stay on the own side
  forwardBand: 20,       // m: opposing pairs up to this much farther apart than the closest pair still count as the fight
  forwardApart: 80,      // m between the two teams' main spawn centroids before forward respawns turn on
  forwardAngles: 24,     // bearing samples around the fight (only those on the own side are tried)
  forwardSnap: 6,        // nav cells of slack when a sample snaps to a walkable node
  forwardYSlop: 2,       // m: a sample must not snap onto a terrace this far above or below the height it asked for
  // m added to the fight height, one terrace (3.5 m) apart: hillside maps climb several terraces within 70 m
  forwardYs: [0, -3.5, 3.5, -7, 7, -10.5, 10.5, 14, 17.5],
  forwardReach: 6,       // path checks (point to fight) at most per pick
  scEvery: 5,            // s between the host's score resyncs ('sc')
  botId0: 100,           // first bot combatant id (humans use their relay member id 1..99)
  tagMax: 7,             // name tags drawn at once
  tagDist: 60,           // m, farthest name tag
  tagHz: 30,             // name tag position updates per second
  feedLines: 5,          // kill feed lines shown at once
  feedTime: 5,           // s a kill feed line stays
  afkLeave: 60,          // s without input before an idle player is removed from the match
  orbit: 1.5,            // s of death orbit around your body before spectating a teammate
  defaultDiff: 'normal', // bot difficulty key (DIFFICULTY in src/config.js: easy, normal, hard)
  botNames: ['ACE', 'BLAZE', 'COMET', 'DASH', 'EAGLE', 'FALCON', 'GECKO', 'HAWK', 'JET', 'KOALA', 'LYNX', 'MANGO'],
  nameMax: 12,           // characters in a player name (code points)
  narrowMaps: [],        // no remaining map is too narrow for a team above 2
  narrowMaxTeam: 2,      // team size up to which the narrow maps are offered
  scRowsMax: 16,         // most score rows accepted in an 'sc' message
  // target choice for bots (src/bot_target.js)
  focusSeen: 100,        // score for an enemy in sight
  focusHurt: 40,         // bonus for the enemy that hurt this bot recently
  focusHurtTime: 3,      // s an injury keeps that bonus
  focusDist: 0.5,        // score lost per metre of distance
  focusAngle: 1 / 6,     // score lost per degree off the view direction
  focusWeak: 15,         // bonus for a visible enemy at 0 hp (scaled by missing health)
  focusConf: 20,         // bonus per unit of memory confidence
  focusSwitch: 20,       // a new focus must beat the current one by this much
  focusDwell: 0.8,       // s to keep a focus before switching to a better one
};
