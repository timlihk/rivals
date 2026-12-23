// Map registry: each entry knows how to build its geometry and where the duelists spawn.
import { ARENA } from './world.js';
import { buildPier } from './map_pier.js';
import { buildBridge, BRIDGE } from './map_bridge.js';
import { buildPort, PORT, PORT_SPAWNS } from './map_port.js';
import { buildTown, TOWN, TOWN_SPAWNS } from './map_town.js';
import { PACING } from './config.js';
import { beginWorld } from './destruct_registry.js';
import { addFlags } from './props_wind.js';
import { HK_CENTRAL } from './map_hk_central.js';
import { NAMWAI } from './map_hk_namwai.js';
import { OCEANPARK } from './map_hk_oceanpark.js';
import { SCHOOL } from './map_school.js';
import { PEAK } from './map_hk_peak.js';

const YAW_A = -Math.PI / 2, YAW_B = Math.PI / 2;

export const MAPS = {
  pier: {
    name: 'HARBOUR PIER', desc: 'Timber deck over open water', build: buildPier, bounds: ARENA, env: 'pier', cam: [29, 21, 6.0], show: [2, 13, 2.4],
    spawnsA: [[-28, 0, -10], [-28, 0, 10], [-28, 0, 0]], spawnsB: [[28, 0, 10], [28, 0, -10], [28, 0, 0]], yawA: YAW_A, yawB: YAW_B,
  },
  bridge: {
    name: 'IRON BRIDGE', desc: 'Road deck between steel trusses', build: buildBridge, bounds: BRIDGE, env: 'bridge', cam: [26, 11.5, 5.2], show: [3, 3, 2.4],
    spawnsA: [[-28, 0, -6], [-28, 0, 6], [-28, 0, 0]], spawnsB: [[28, 0, 6], [28, 0, -6], [28, 0, 0]], yawA: YAW_A, yawB: YAW_B,
  },
};

// Large maps (about 130 x 90 m): at least four spawns per end, each hidden from the other end's spawns.
// large = compass aid after a quiet spell (src/seek.js); roundTime and the nav options suit the size.
const LARGE = { large: true, roundTime: PACING.roundTimeLarge, nav: { maxH: PACING.navMaxH, weight: PACING.navWeight }, yawA: YAW_A, yawB: YAW_B };
Object.assign(MAPS, {
  port: {
    name: 'CONTAINER PORT', desc: 'Stacks, a gantry crane and a cargo shed', build: buildPort, bounds: PORT, env: 'port', cam: [14, 4.5, 4.2], focus: [-32, 1.8, 34], show: [-33.5, 31, 2.6], park: [-62.5, -11, -Math.PI / 2],
    spawnsA: PORT_SPAWNS.map((z) => [-62.5, 0, z]), spawnsB: PORT_SPAWNS.map((z) => [62.5, 0, -z]), ...LARGE,
  },
  town: {
    name: 'OLD TOWN', desc: 'Streets, courtyards and two-storey houses', build: buildTown, bounds: TOWN, env: 'town', cam: [9.5, 12, 4.6], focus: [0, 2.2, 0], show: [3.2, 4.2, 2.5], park: [-59, 12, -Math.PI / 2],
    spawnsA: TOWN_SPAWNS.map((z) => [-59, 0, z]), spawnsB: TOWN_SPAWNS.map((z) => [59, 0, -z]), ...LARGE,
  },
});

// Hong Kong Central: a real-street map; its own file carries the bounds, spawns and team spawns.
MAPS.hkcentral = HK_CENTRAL;
MAPS.namwai = NAMWAI;
MAPS.oceanpark = OCEANPARK;
MAPS.school = SCHOOL;
MAPS.peak = PEAK;

export const MAP_ORDER = ['pier', 'bridge', 'port', 'town', 'hkcentral', 'namwai', 'oceanpark', 'school', 'peak'];

// Map ids other builds (and so a saved setting, a lobby message from an old client or an old link) still
// send. `freight` (FREIGHT YARD, the container yard) was removed: it was the heaviest map on the tablet
// tier (650k triangles, 10.1 ms a frame against 5.5-6.7 ms). `quarry` (QUARRY OUTPOST, the terraced pit)
// and `arena` (the Colosseum, the sand floor and stone arcades) were removed the same way.
// All three ids now mean pier, the default arena.
// resolveMap is the strict form for network input (an unknown id stays unknown); mapKey is the lenient one
// for anything local, which always has to end on a real map.
export const MAP_ALIASES = Object.freeze({ freight: 'pier', quarry: 'pier', arena: 'pier' });
export const resolveMap = (name) => {
  const key = typeof name === 'string' && Object.hasOwn(MAP_ALIASES, name) ? MAP_ALIASES[name] : name;
  return typeof key === 'string' && Object.hasOwn(MAPS, key) ? key : null;
};
export const mapKey = (name) => resolveMap(name) || 'pier';

// Team mode spawns (Blue = A at -x, Red = B at +x), found by probing the built maps and checked by
// test/maps.test.mjs. Small maps: 6 per end plus 2 forward "flex" points that src/spawn_pick.js uses only
// while no enemy is near or in sight. Large maps: the 4 duel spawns plus 4 more, all hidden from the
// other end. The duel's spawnsA / spawnsB are unchanged.
const TEAM_SPAWNS = {
  pier: {
    A: [[-28, 0, -16], [-28, 0, -10], [-28, 0, -4], [-28.5, 0, 4], [-28, 0, 10], [-28, 0, 16]], flexA: [[-18, 0, -8], [-18, 0, 8]],
    B: [[28, 0, -16], [28, 0, -10], [28, 0, -4.5], [28, 0, 4], [28, 0, 10], [28, 0, 16]], flexB: [[18, 0, -8], [18, 0, 8]],
  },
  bridge: {
    A: [[-28, 0, -9], [-28, 0, -3], [-28, 0, 3], [-28.5, 0, 9], [-30, 0, -1.2], [-25.5, 0, -2]], flexA: [[-18, 0, -5.5], [-18, 0, 5]],
    B: [[28.5, 0, -9], [28, 0, -3], [28, 0, 3], [28, 0, 9], [30, 0, 1.2], [25.5, 0, 2]], flexB: [[18, 0, -5], [18, 0, 5.5]],
  },
  // large maps: extra points only (the duel spawns are added below)
  port: { A: [[-56, 0, -22.5], [-56, 0, -5], [-56, 0, 5], [-56, 0, 22.5]], B: [[56, 0, -22.5], [56, 0, -5], [56, 0, 5], [56, 0, 22.5]] },
  town: { A: [[-56, 0, -23], [-56, 0, -6], [-56, 0, 4], [-56, 0, 23]], B: [[56, 0, -23], [56, 0, -6], [56, 0, 4], [56, 0, 23]] },
};
for (const [key, t] of Object.entries(TEAM_SPAWNS)) {
  const m = MAPS[key], extra = m.large ? [m.spawnsA, m.spawnsB] : [[], []];
  m.teamSpawns = { A: [...extra[0], ...t.A], B: [...extra[1], ...t.B], flexA: t.flexA || [], flexB: t.flexB || [] };
}

// A team's spawn list for src/spawn_pick.js: team 0 (blue) uses end A, team 1 (red) end B.
// -> { points: [[x, y, z]], flex: [indices of the flex points in points] }
export function teamSpawnSet(m, team) {
  const t = m.teamSpawns, main = team === 1 ? t.B : t.A, flex = team === 1 ? t.flexB : t.flexA;
  return { points: [...main, ...flex], flex: flex.map((_, i) => main.length + i) };
}

// Collect breakables during the map build, then add its wind-driven props.
for (const [key, m] of Object.entries(MAPS)) {
  const build = m.build;
  m.build = (b, M, D) => { beginWorld(b, M, m.bounds); build(b, M, D); addFlags(b, key, m.bounds); };
}
