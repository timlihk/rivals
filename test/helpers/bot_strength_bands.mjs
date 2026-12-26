// Bands for test/bot_strength.test.mjs: the run and, per DIFFICULTY key, time to first shot (s), hit share and
// a floor on carbine damage reaching the target per exposure. Measured on 2026-12-08 (commit dc79156) with this
// run: easy 0.97 s / 0.44 / 88 hp, normal 0.50 s / 0.60 / 480 hp, hard 0.24 s / 0.89 / 868 hp. Roughly +/-25%
// on time and +/-0.1 on hit share; a deliberate bot retune moves these together with the design notes.
// Retuned 2026-12-25 (Veteran and Elite had drifted far above their win-rate bands, the design notes):
// normal 0.49 s / 0.50 / 192 hp, hard 0.34 s / 0.68 / 401 hp; easy unchanged.
// TRAINEE added 2026-12-26 (below ROOKIE): 1.78 s / 0.30 / 14.7 hp.
export const BOT_STRENGTH = {
  run: { trials: 60, frames: 360, seed: 1207 },
  levels: {
    trainee: { first: [1.3, 2.3], acc: [0.2, 0.4], dmg: 6 },
    easy: { first: [0.75, 1.25], acc: [0.34, 0.56], dmg: 50 },
    normal: { first: [0.37, 0.65], acc: [0.40, 0.62], dmg: 120 },
    hard: { first: [0.26, 0.44], acc: [0.57, 0.80], dmg: 250 },
  },
};
