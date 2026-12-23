// Bands for test/bot_strength.test.mjs: the run and, per DIFFICULTY key, time to first shot (s), hit share and
// a floor on carbine damage reaching the target per exposure. Measured on 2026-12-08 (commit dc79156) with this
// run: easy 0.97 s / 0.44 / 88 hp, normal 0.50 s / 0.60 / 480 hp, hard 0.24 s / 0.89 / 868 hp. Roughly +/-25%
// on time and +/-0.1 on hit share; a deliberate bot retune moves these together with the design notes.
export const BOT_STRENGTH = {
  run: { trials: 60, frames: 360, seed: 1207 },
  levels: {
    easy: { first: [0.75, 1.25], acc: [0.34, 0.56], dmg: 50 },
    normal: { first: [0.37, 0.65], acc: [0.48, 0.72], dmg: 300 },
    hard: { first: [0.17, 0.32], acc: [0.78, 0.97], dmg: 600 },
  },
};
