// Co-op Survival tuning. Every number of the mode lives here: the waves and the rules
// (src/coop_rules.js, src/coop_waves.js), the wire (src/coop_wire.js), the host glue (src/coop_host.js), the bots
// (src/coop_bots.js) and the screen (src/coop_view.js, src/hud_coop.js). Times in seconds, lengths in metres.
export const COOP = {
  // ---- teams: the humans are always blue, the waves are red and reuse the same soldiers ----
  humansMax: 4,
  blueMin: 2,            // a lone player always gets a buddy bot; from two humans on there is none
  reds: 4,               // enemies on the field at once at most (4 + 4 = TEAM.maxPlayers)
  redTeam: 1,
  // ---- host loop and wire ----
  step: 1 / 20,          // s, the host's fixed rules step
  maxSteps: 4,
  wireHz: 3,             // snapshots a second; an event sends one at once
  waveMax: 999,          // the wire's upper bound (the mode has no last wave)
  // ---- breathers ----
  firstRest: 5,          // s after FIGHT before wave 1
  rest: 12,              // s between waves
  // ---- wave size: round((base + perWave * (wave - 1)) * humansMul[humans]), at most max ----
  size: { base: 3, perWave: 0.9, max: 26, leaderShare: 0.7 /* a leader brings fewer friends */, heavyShare: 0.7 /* so do the heavies */, humansMul: [1, 1, 1.2, 1.5, 1.8] },
  // enemies on the field at once, by wave (index 0 = wave 1; the last entry holds from there on), + per extra human
  alive: [2, 2, 2, 3, 2, 3, 3, 3, 3, 3, 4],
  aliveExtra: 1,         // added when two or more humans play
  spawnGap: [2, 4],  // s between two arrivals
  // a kind for each wave: the opening ones by hand, then the cycle for ever
  // (2026-12-24: heavies at wave 4, slow and close-range, where the far-away marksmen were; those now come at 7.
  //  The order before was opening mixed, mixed, rush, marks, leader, drones and cycle mixed, rush, marks, leader, drones.)
  opening: ['mixed', 'mixed', 'rush', 'heavy', 'leader', 'drones', 'marks'],
  cycle: ['mixed', 'rush', 'heavy', 'leader', 'drones', 'marks'],
  mixedHeavyFrom: 8,     // wave from which a mixed wave has a heavy among its soldiers
  // ---- strength of the enemies: level = wave + baseLevel[lobby difficulty of the red team] ----
  baseLevel: { easy: 0, normal: 2, hard: 7 },
  normalFrom: 5, normalFull: 11, // level at which VETERAN enemies start to appear / all are at least VETERAN
  eliteFrom: 13, eliteFull: 24,  // the same for ELITE, up to eliteMax of them
  eliteMax: 0.6,
  // ---- the kinds. taken: damage multiplier (0.5 = twice as tough); speed: x the level's own speed;
  //      gun: weapon id or null (the bot's own choice); points: the wave score for beating one ----
  kinds: {
    soldier: { taken: 1.1, speed: 1, gun: null, points: 100 },
    rusher: { taken: 1.35, speed: 1.28, speedMax: 6.6, gun: 'mp7', points: 120 },
    marksman: { taken: 1.2, speed: 1, gun: 'sniper', points: 150 },
    pilot: { taken: 1.1, speed: 0.95, gun: null, points: 150 },
    leader: { taken: 0.3, speed: 0.9, gun: 'm4a1', points: 500, scale: 1.28 },
    // slow, tough, dangerous only close by (a shotgun), never hides: "keep your distance"
    heavy: { taken: 0.55, speed: 0.74, gun: 'shotgun', points: 250, scale: 1.15 },
  },
  sizes: true,           // false: every enemy has the ordinary body size (kinds.*.scale is ignored)
  // ---- the leader's fight: at this share of its health it calls these in once (false / []: it never does) ----
  boss: { backupAt: 0.5, backup: ['rusher', 'rusher'], markUp: 0.5 /* m the marker sits higher over a big body */ },
  gentle: 2,             // the first waves...
  gentleTaken: 1.4,      // ...take this much more damage on top
  leaderNormal: 9,       // level from which a leader is at least VETERAN
  leaderTough: 0.94,     // a leader's taken is multiplied by this for every leader wave already seen
  leaderFloor: 0.18,
  headBonus: 50, clearBonus: 200, clearPerWave: 50, revivePoints: 200, // score
  // ---- the players: softer than a duel, by the waves' difficulty; and rest heals ----
  playerTaken: { easy: 0.5, normal: 0.75, hard: 1 }, // damage multiplier
  heal: { after: 4, rate: 10 }, // s without a hit, then health per second (players and the buddy)
  // ---- a team-mate down ----
  reviveDist: 2.2, reviveDy: 1.8, // m, how close a rescuer stands
  reviveTime: 3,         // s standing there
  reviveDecay: 0.5,      // progress lost per second (x the gain) with nobody there
  reviveHp: 70,          // health of a revived player (the breather brings everyone back with full health)
  lastStand: 30,         // s: with every human down the buddy bot has this long to reach one, then the run ends
  reviveWait: 3,         // s a revived player's page may take to stand up before the host counts it down again
  // ---- the buddy bot ----
  buddy: { diff: 'normal', taken: 0.45, near: 3, far: 7, leash: 12, protectRevive: 2 },
  // ---- where a wave comes from ----
  spawn: {
    ring: [24, 46],      // m of the living players
    clear: 18,           // m, never closer than this to a living player
    seen: 60,            // m within which a point in a player's view is refused
    tries: 28,           // ring points tried before falling back to the map's own spawn points
    apart: 3,            // m from another enemy
    yBand: 5,            // m of height difference to the player that costs nothing
    protect: 0.6,        // s of spawn protection for an enemy (players keep TEAM.protect)
  },
  // an enemy that made no progress and is far from everybody is brought back to a new point
  lost: { after: 14, moved: 4, dist: 30 },
  goEvery: 2.5,          // s between fresh route legs
  moved: 5,              // m a target goes before its hunter re-aims
  pushNear: 7,           // m: a rusher keeps running at a target farther than this while it shoots
  marksStop: 34,         // m: a marksman stops walking towards the players here and holds an angle
  pilot: { first: [2, 6], every: 9, min: 9 }, // s after arrival, s after a lost drone, m to the target
  // ---- the screen ----
  corpse: 5,             // s a beaten enemy stays on the ground
  markLast: 3,           // markers over the enemies when this many or fewer are left and none is still to come...
  markAfter: 5,          // ...and that has lasted this long
  markTop: 150, markBottom: 140, markHide: 2.5, // px, px, m
  storageKey: 'rivals.coop',
};

// wire order: a new kind goes at the end (an older page then drops a snapshot that names it, src/coop_wire.js)
export const KINDS = Object.freeze(['soldier', 'rusher', 'marksman', 'pilot', 'leader', 'heavy']);
export const WAVE_KINDS = Object.freeze(['mixed', 'rush', 'marks', 'drones', 'leader', 'heavy']);
