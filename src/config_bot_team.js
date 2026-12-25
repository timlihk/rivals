// Tuning of the AI in team play: per-target senses, teammate rules, the squad's CPU
// budget. Distances in m, times in s. Target-choice weights live in TEAM.focus* (src/config_team.js).
export const AI_TEAM = {
  // senses per target (src/bot_senses.js, src/bot_tracks.js)
  visionHz: 10,          // vision checks per second shared by all enemies other than the focus
  focusHz: 4,            // target re-evaluations per second (and at once when the focus dies, is lost or hurts)
  // teammates (src/bot_team.js)
  laneRadius: 0.6,       // a teammate's chest this close to the line of fire blocks the shot
  blastMargin: 0.5,      // extra m around an explosive's radius kept clear of teammates
  spaceDist: 4,          // a destination this close to a teammate's position or destination ...
  spacePenalty: 3,       // ... loses this much score
  separateDist: 1,       // bodies closer than this steer apart (the legacy Standard bubble)
  separateGain: 2.5,     // m/s of push at contact
  // The realism profile (BOT_HOOKS.alertRealism) keeps a wider personal space so a team stays > 1.5 m apart
  // at the open; the legacy Standard profile pins the 1 m bubble above in the release-golden replay.
  separateDistReal: 1.7,
  separateGainReal: 3,
  yieldDist: 2.2,        // an idle bot this close to a moving teammate's path steps aside
  yieldLine: 0.7,        // ... when the path passes this close to it
  yieldHz: 2,            // checks per second
  calloutRange: 35,      // teammates within this range hear a callout of a newly spotted enemy
  calloutConf: 0.4,      // memory confidence of a callout
  calloutErr: 6,         // position error of a callout
  calloutDiff: { ROOKIE: 0.6, VETERAN: 1, ELITE: 1.2 }, // callout confidence scale by the listener's level
  regroupFar: 16, regroupEvery: 1.5, regroupSamples: 4,
  followDist: 9,         // a follower patrols within this distance of its human teammate
  followMin: 2.5,        // ... but not closer than this
  holdMid: [0.15, 0.5],  // hold lanes: share of the way from the team's spawns to the enemy's
  holdSide: 9,           // m sideways of the spawn-to-spawn line for the left / right lane
  // squad scheduler and level of detail (src/bot_squad.js, src/bot_lod.js)
  thinksPerFrame: 2,     // brain think() calls per frame over all bots
  pathsPerFrame: 1,      // large-map A* searches per frame over all bots
  lodDist: 40,           // a soldier farther than this from the camera and outside its view ...
  mobileNear: 14, mobileMidHz: 30, mobileHiddenHz: 15, mobileVisionHz: 20,
  reloadFraction: 0.22,
  lodRadius: 1.3,        // (bounding sphere for the view test)
  statsK: 0.05,          // weight of a new frame in the rolling averages of game.squad.stats
};

// Patrol depth is measured along the line joining the two spawn areas.
// The range multiplier applies to the preferred distance of the current weapon.
export const BOT_STYLES = [
  { name: 'rusher', depth: 0.69, width: 0.45, range: 0.78, mid: 'mp7' },
  { name: 'anchor', depth: 0.39, width: 0.85, range: 1.12, mid: 'm4a1' },
  { name: 'flanker', depth: 0.53, width: 1.65, range: 0.92, mid: 'qbz191' },
  { name: 'marksman', depth: 0.43, width: 1.2, range: 1.32, mid: 'ak12' },
];
export const STYLE_ROUTE = { jitter: 0.12, marksmanSwitch: 19, marksmanHold: 16, kitBias: 0.63 };

// Looking for a fight without contact (src/bot_search.js). A bot with a lane and teammates patrols it; a
// lone bot walks the ground between the two spawn areas it knows from the start of the round and then
// sweeps the routes between them. Shares are of the own-spawns-to-enemy-spawns line. Metres and seconds.
export const SEARCH = {
  closeNear: 11,            // m from the enemy spawn area at which the first leg is done and the sweep starts
  closeSide: 5,             // m sideways of the spawn line for the first leg (x the style's width)
  sweepShare: [0.18, 0.88], // band of the spawn line a sweep leg may aim at
  sweepSide: 10,            // m sideways of the spawn line for a sweep leg, so it uses other routes
  sweepStep: 0.16,          // band share added after each arrival
  sweepNear: 5,             // m from a sweep goal that counts as arrived
  clearLegs: 5,             // legs spent walking round the enemy spawn area before the sweep
  clearRing: [6, 15],       // m from their spawn area that those legs sit at
  clearStart: -0.6,         // rad, the angle round their spawn area the first leg starts at
  legStall: 2.6,            // s a leg may make no progress before it is given up
  legMove: 2,               // m of movement in that time that counts as progress
  legGiveUp: 6,             // s a leg may go without getting legMove m closer to its goal or moving legMove m (stuck shuffling at a stair)
  legDetour: 8,             // m of real travel that also counts as progress (the way round a terrace wall leads away first)
  legMax: 40,               // s a leg may take in all
  listenPause: [0.35, 1.0], // s stopped and looking while searching (a person stops to listen)
  scanEvery: 1.9,           // s between glances off the path while a search leg is being walked
  scanReach: 11,            // m ahead the glance lands, off to the side
  scanHold: 0.75,           // s the glance holds before the eyes return to the path
  anchorHold: 12,           // s a lone anchor may keep holding its angle after a fight before it searches
  pace: 1.35,               // speed multiplier over the level's own speed while searching (a jog)
  paceCap: 0.92,            // x PLAYER.sprint: the top of that jog
  lanePace: 1.15,           // x the level's own speed walking a lane on a large map (a player jogs to it)
  laneCap: 0.78,            // x PLAYER.sprint: the top of that jog
  pushTime: 22,             // s without a contact before a team bot starts pushing past its lane depth
  pushShare: 0.3,           // share of the spawn line it may advance when nothing has happened for pushTime
  // m: on a spawn line longer than this, a lane share is measured from the middle of the line as if the line
  // were this long, so two teams' lane points stand as far apart as on the largest other map (Hong Kong
  // Central, 136 m) instead of stretching with the map. Every map up to this length keeps its shares exactly.
  laneRef: 136,
  highChance: { rusher: 0, anchor: 0.12, flanker: 0.3, marksman: 0.65 }, // patrol legs that climb to height
  highUp: 1.8,              // m above the local ground that counts as high ground
  highRange: 13,            // m around the lane point searched for a high spot
  highSamples: 18,          // nav probes per high-spot search
  openingWindow: 2,         // s from match start during which a fresh spawn uses the opening route
  // other floors (src/bot_levels.js): on maps with stacked levels a search leg, and a team bot's lane point
  // after levelQuiet s without a contact, goes to the floor it has walked longest ago
  levelGap: 2.5,            // m of height that makes another floor (also: a leg is done only on its floor)
  levelReach: 3,            // m around a leg's spot searched for the floors stacked over it
  pointSee: 14,             // m inside which a spawn point the bot can see counts as looked at...
  pointCone: 0.45,          // ...when it is within this many rad of where the bot faces (else it glances there)
  pointLegs: 9,             // most enemy spawn points a lone bot walks to after clearing round their area
  levelQuiet: 20,           // s without a contact before a team bot's patrol changes floor
};

// The marksman's fighting post (src/bot_post.js): a long-gun angle 25-40 m out with cover at hand, given up
// after two shots or when pushed, never traded inside `rushed` m - there it gives ground with the sidearm
// instead of duelling, so its long gun is never a losing close-range option. Metres and seconds.
export const MARKSMAN = {
  near: 25, far: 40,       // m from the enemy the post sits at
  coverNear: 3.5,          // m: cover this close turns a spot into a post (it never stands in the open scoped)
  coverSamples: 6,         // nav.findCover probes per candidate spot
  shots: 2,                // shots from one post before it moves to a new angle
  rushed: 12,              // m: inside this it gives ground instead of duelling
  sidearm: 15,             // m: the revolver comes out below this (bot_arms.js)
  pushT: 1.2,              // s since the last hit that counts as being pushed off the angle
  avoid: 7,                // m: a new post keeps at least this far from the one being given up
  shift: [1.5, 4],         // m: the shuffle to the next window after `shots` shots
  nearMove: 9,             // m: a covered spot this close to the bot when the window has no second angle
  shiftSamples: 8,         // candidate spots per shuffle
  travel: 0.05,            // score cost per metre walked to a post
  climb: 4,                // m: highest step above the enemy a post may sit at
  samples: 8,              // candidate spots per post search
  laneShare: 0.6,          // share of our spawns to their spawns where the watched approach sits
  yieldStep: 8,            // m: how far one bound of giving ground moves
  commit: 2.5,             // s the post decision stands before it is remade
  climbGain: 1.1,          // score per metre a post stands above the marksman's own feet (see it all)
};
