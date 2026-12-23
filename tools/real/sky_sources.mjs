// The photographed skies of every map but The Peak (which keeps its own, tools/peakreal/): one Poly Haven pure-sky
// HDRI per map (CC0 1.0; tools/real-skies.mjs re-checks the licence on the asset's own page before it downloads).
// Pure data. id: the asset; mirror: flipped left to right, so two maps that share a photograph do not share a sky.
// The photograph is rolled onto the bearing of the map's sun and its elevations are stretched so that its sun stands
// at the map's own height (`photoEl` -> the map's elevation, horizon and zenith fixed): shadows, glare and the sun in
// the picture agree without moving any gameplay light. Chosen for a photo sun within a few degrees of the map's.
export const SKY_RES = '8k';
export const SKY_WIDTH = 4096;

export const SKIES = Object.freeze({
  // low sun under broken cumulus and drifting stratocumulus over a coast
  pier: { id: 'table_mountain_1_puresky' },
  port: { id: 'table_mountain_1_puresky', mirror: true },
  // thin high cloud and a long wisp over haze
  bridge: { id: 'hilly_terrain_01_puresky' },
  // the hour after a shower: a torn sheet of altocumulus with the sun coming through it
  school: { id: 'scythian_tombs_puresky' },
  namwai: { id: 'scythian_tombs_puresky', mirror: true },
  // hazy evening, low warm cloud at the horizon
  town: { id: 'qwantani_late_afternoon_puresky' },
  // clear summer air by the sea
  oceanpark: { id: 'syferfontein_18d_clear_puresky' },
  // clearing after rain, between the towers
  hkcentral: { id: 'table_mountain_1_puresky' },
});
