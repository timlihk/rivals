// The Nam Wai map as the game sees it (name, bounds, spawns, duelZone, navigation settings).
// Compact duel / 2v2 zone (NW_DUEL_ZONE): closest pair ~46 m, no direct sight line, 3 routes
// (north road, village lanes, nullah footbridges). Those points are also in teamSpawns main lists
// so a 1v1/2v2 start still counts as a main point. 3v3/4v4 starts drop them and use the wide lists.
// Wide duel spawnsA/B stay ~94 m apart (large-map rule). The old 174 m cross-village pair is gone.
import { PACING } from './config.js';
import { NW_BOUNDS, NW_GAME } from './namwai_config.js';

export const NW_SPAWNS = {
  // Duel spawns (~94 m apart across the active village, 0 LOS)
  A: [[-48, 0, 14], [-48, 0, 26], [-48, 0, 38], [-48, 0, 50]],
  B: [[46, 0, 12], [46, 0, 29], [46, 0, 41], [66.25, 0, 53.75]],
  // Additional wide 4v4 team spawns (west and east village flanks). Cell centres so the
  // stamped floor matches the nav node (a point on a cell edge was landing inside a wall).
  teamA: [[-42.25, 0, 12.25], [-41, 0, 28], [-42.25, 0, 43.25], [-60, 0, 32]],
  teamB: [[39, 0, 14], [39, 0, 39], [40, 0, 48], [58, 0, 30]],
  // Compact duel / 2v2 central cluster spawns (closest pair ~46 m, 0 LOS, 3 routes)
  compactA: [[-24.25, 0, 17.75], [-32, 0, 28], [-23, 0, 41], [-36, 0, 41]],
  compactB: [[24, 0, 32], [31.75, 0, 18.75], [23, 0, 44], [33, 0, 42]],
};

export const NW_DUEL_ZONE = {
  bounds: { minX: -42, maxX: 42, minZ: -6, maxZ: 58 },
  spawnsA: NW_SPAWNS.compactA,
  spawnsB: NW_SPAWNS.compactB,
};

const YAW_A = -Math.PI / 2, YAW_B = Math.PI / 2;

export function namwaiMap(build) {
  return {
    name: 'NAM WAI', desc: 'A New Territories village: lanes, courtyards and rooftops · map data © OpenStreetMap contributors',
    build, bounds: NW_BOUNDS, env: 'namwai', cam: [48, 36, 22], focus: [-16, 3, 16], show: [-30, -10, Math.PI], park: [-46, -8, YAW_A],
    spawnsA: NW_SPAWNS.A, spawnsB: NW_SPAWNS.B, yawA: YAW_A, yawB: YAW_B,
    duelZone: NW_DUEL_ZONE,
    large: true, roundTime: PACING.roundTimeLarge, nav: { maxH: NW_GAME.navMaxH, weight: PACING.navWeight },
    gi: { probeCell: 1.5, probeCellY: 2, maxLayers: 20, voxel: 0.75 },
    teamSpawns: {
      // Compact points sit in the main lists (a start must be a main point). The spawn hook
      // keeps them for 1v1/2v2 and takes them back out for 3v3/4v4.
      A: [...NW_SPAWNS.A, ...NW_SPAWNS.teamA, ...NW_SPAWNS.compactA],
      B: [...NW_SPAWNS.B, ...NW_SPAWNS.teamB, ...NW_SPAWNS.compactB],
      flexA: [],
      flexB: [],
    },
  };
}
