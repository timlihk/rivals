// Match-end summary tuning numbers: assist window, award thresholds, personal-best storage and wire bounds.
import { STREAK_WEAPONS } from './config_streaks.js';

export const MATCHEND = Object.freeze({
  assistWindowS: 10,        // s before a kill that a teammate's hit credits an assist
  maxAwardsPerPlayer: 2,    // hard cap of awards any one player may receive
  maxDisplayAwards: 6,      // maximum award cards rendered in the awards strip
  minShotsAccuracy: 5,      // minimum shots fired to qualify for Sharpest Shooter (relaxes to 1 if nobody reached it)
  minLongShotM: 15,         // minimum kill distance (m) for Longest Shot (relaxes to 1 if kills exist)
  minStreak: 2,             // minimum best kill streak for Hot Streak
  minHeadshots: 2,          // minimum headshots for Deadeye
  minAliveS: 15,            // minimum time alive (s) for Survivor
  minHoldScore: 1,          // minimum Hold objective activity for Point Keeper
  minFlagScore: 1,          // minimum captures + returns + carrier kills for Flag Runner (Capture the Flag)
  minShotsBrave: 4,         // minimum shots fired for the Bold Fighter encouraging award
  minAliveSteady: 10,       // minimum seconds alive for the Steady Hand encouraging award
  pbStorageKey: 'rivals.matchend.pb.v1',
  pbVersion: 1,
  pbMaxStat: 1e6,           // upper bound for validated stored counts / damage
  pbMaxDistM: 10000,        // upper bound for validated stored kill distance (m)
  pbMaxTimeS: 86400,        // upper bound for validated stored time alive (s)
  pbMaxMatches: 1e6,        // upper bound for validated match / win count
  // the most one match may add to a personal best: a forged host table (or a bug) cannot plant a record no
  // honest match reaches. Kills/streak/assists: a team's highest kill limit is 40 (TEAM.killOptions), one
  // player at most all of them, x2 for slack. Damage: 80 kills x 250 hp. Headshots: one per kill plus misses
  // that hit, x2. Distance: the widest map is well under 1500 m. Time alive: the longest team match is 12 min,
  // a duel of 9 long rounds fits in an hour.
  pbMatchCap: Object.freeze({ kills: 80, dmg: 20000, heads: 160, longest: 1500, bestStreak: 80, aliveS: 3600, assists: 80 }),
  pbMinShotsAcc: 10,        // shots a match needs before its accuracy can be a personal best (one lucky shot is not 100%)
  // kills by a remotely flown drone (its grenade, its gun): the pilot's kill, but the pilot's body is not where the
  // shot came from, so no kill distance (no Longest Shot from a drone grenade dropped 150 m away)
  // a kill-streak reward's kill (air strike, sentry: src/config_streaks.js) is the caller's kill, likewise with no distance
  noRangeWeapons: Object.freeze(['dronebomb', 'drone', ...Object.values(STREAK_WEAPONS)]),
  // ... and, as in the game's own streak count, it does not extend the kills-in-a-row (STK, Hot Streak)
  noStreakWeapons: Object.freeze(Object.values(STREAK_WEAPONS)),
  mxCols: 8,                // [id, assists, longest, bestStreak, aliveS, cap, def, holdS]
  meCols: 10,               // [id, k, d, dmg, sh, hi, hd, longest, bestStreak, aliveS]
  mxMaxVal: 1e6,            // wire upper bound for counts / damage
  mxMaxDistM: 2000,         // wire upper bound for kill distance (m): the wire's positions are within 1000 m a side
  mxMaxTimeS: 86400,        // wire upper bound for time counters (s)
  duelGraceMs: 3500,        // ms after duel match end that the host accepts late guest 'ps' reports
  duelResendMs: 250,
  focusDelayMs: 1500,       // ms before Play again takes the keyboard focus (a held key from play must not press it)
  clickGuardMs: 900,        // ms the end card's buttons take no click or tap after it appears (src/end_guard.js)
});
