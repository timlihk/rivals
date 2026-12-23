// Measured night readability (task NIGHTSKY): mean screen luma Y' (%) of the outdoor spawn view at night,
// quality high, 1600 x 900, from `node tools/nightsky-steps.mjs <map> <tag> night hor` run through tools/shot.mjs
// against the NIGHTSKY build. Re-measure and update when the night preset or a map's night look changes.
// Re-measured 2026-12-18 on the CAMLAYER build (camera layer: AgX transform, one exposure meter, NIGHT_METER_REF
// 0.34, TAA setting off) with the same steps (camera pitch 0.06 rad, spawn yaw).
export const NIGHT_LUMA = {
  pier: { out: 24.1 },
  bridge: { out: 31.9 },
  port: { out: 24.0 },
  town: { out: 24.9 },
  hkcentral: { out: 27.6 },
  namwai: { out: 26.5 },
  oceanpark: { out: 31.3 },
  school: { out: 33.7 },
  peak: { out: 29.0 },
};
