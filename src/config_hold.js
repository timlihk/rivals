// Hold mode game-side tuning: the tick rate, the snapshot rate and the marker look.
// The rules themselves and their numbers live in src/dom_config.js (DOM / PLACE / BOT); this file is only
// what the wired game needs. Times in seconds, lengths in metres.
export const HOLD = {
  step: 1 / 20,        // s, the host's fixed rules step (dom_rules.step gets this, never the frame dt)
  maxSteps: 4,         // steps caught up in one frame; a longer stall drops the rest rather than freeze
  wireHz: 2,           // 'dom' snapshots per second; an event (capture, score, win) sends one at once
  lineHz: 5,           // debug line refreshes per second
  assignHz: 2,         // bot objective re-thinks per second (dom_bot.js has its own 2 s hysteresis)
  spawnAttempts: 4, spawnMin: 1.5, spawnRadiusShare: 0.7, spawnSamples: 6,
  wave: 8,             // s, Hold bot respawn wave. A death waits for the next boundary at least TEAM.respawn away.
  hop: 18,             // m: how far a bot aims in one go when its point is farther away (see dom_bot_goal.js)
  hopMin: 5,           // m: a shorter retry than this becomes a wander step (the bot is stuck on a corner)
  hopCut: 0.5,         // a Hop that made no progress shortens the next one by this share
  // world marker: one mesh per point (ground ring + column + letter). Colours come from the team palette.
  marker: {
    ringWidth: 0.55,   // m, the ground band
    ringSeg: 28,       // segments in that band
    lift: 0.08,        // m above the point
    columnH: 8,        // m, the translucent column
    columnR: 0.28,     // m, half-width of the column
    letter: 1.45,      // m, letter height
    letterGap: 0.35,   // m between the column top and the letter
    alpha: 0.78,
    alphaFight: 0.92,  // pulsed while both teams stand inside
    neutral: [0.55, 0.62, 0.72],
  },
};
