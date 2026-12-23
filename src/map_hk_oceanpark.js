// Headland Park (large): the summit terraces of a seaside park on Hong Kong Island, built from OpenStreetMap
// data and the SRTM elevation model (assets/maps/hk_oceanpark/, made by tools/oceanpark-map-build.mjs):
// real building footprints with grounded slope plinths, the lagoon, the cable car terminal & moving gondolas,
// generic procedural rides (carousel, swing tower, overhead roller coaster, backdrop Ferris wheel), and
// instanced coastal foliage. Blue starts in an open entrance pavilion on the west promenade facing east;
// Red starts in an open shelter on the east promenade facing west. The station concourse stays, without spawns.
// Map data (c) OpenStreetMap contributors (ODbL). Elevation: SRTM (public domain).
import { oceanparkGround } from './oceanpark_ground.js';
import { opMaterials, parkLibrary } from './oceanpark_look.js';
import { buildTerrain, buildBackdrop } from './oceanpark_terrain.js';
import { buildBuildings } from './oceanpark_buildings.js';
import { buildStation } from './oceanpark_station.js';
import { buildLagoon, buildPavilion, buildRedShelter, buildTrees, buildInfoBoard } from './oceanpark_areas.js';
import { dressSpawnRooms } from './oceanpark_rooms.js';
import { buildRides } from './oceanpark_rides.js';
import { buildCableway } from './oceanpark_cableway.js';
import { buildFurniture } from './oceanpark_furniture.js';
import { buildFestive } from './oceanpark_festive.js';
import { PlantingBatch } from './oceanpark_planting.js';
import { farBuilder, flushFar } from './oceanpark_far.js';
import { buildCover } from './oceanpark_cover.js';
import { buildPier } from './oceanpark_backdrop.js';
import { OP_GI, OP_NAV, OP_ROUND_TIME, OP_SPAWN, OP_DUEL, OP_PATROL } from './oceanpark_config.js';
import { installTintRedirect, opPaintTint, wrapBuild, batchShadowCasters } from './map_opt.js';
import { OP_PLAY } from '../assets/maps/hk_oceanpark/oceanpark_data.js';
import { parkDetail, flushDetail } from './oceanpark_detail.js';
import { groundDetail } from './oceanpark_ground_detail.js';
import { buildClutter } from './oceanpark_clutter.js';
import './oceanpark_weather.js';

// build(b, M): adds the whole map to the WorldBuilder b.
export function buildOceanPark(b, base) {
  const P = opMaterials(base), M = parkLibrary(base); // the park's own finishes (src/oceanpark_materials.js)
  // Every painted steel/timber piece of the park shares one vertex-tinted op-paint material:
  // the paint colour moves from material.color into the geometry's colour attribute, so 28 colour
  // batches become one draw in the colour, shadow, GTAO and lagoon-reflection passes. Trim materials
  // carry userData.parkTier (desktop only) and stay separate.
  let paintMat = null;
  const resolvePaint = (mat) => {
    if (!mat || mat.userData?.parkTier || mat.userData?.aoKey !== 'op-paint') return null;
    if (!paintMat) paintMat = opPaintTint(mat);
    return { mat: paintMat, color: [mat.color.r, mat.color.g, mat.color.b] };
  };
  installTintRedirect(b, resolvePaint);
  const foliage = new PlantingBatch(), far = farBuilder();
  installTintRedirect(far, resolvePaint);
  groundDetail(parkDetail(b), P, buildTerrain(b, M, P).kinds);
  const backdrop = buildBackdrop(far, M, P);
  buildBuildings(b, M, P, backdrop.hgt, far);
  buildPier(far, M, P, backdrop.hgt);
  buildStation(b, M, P);
  buildLagoon(b, M, P, foliage);
  buildPavilion(b, M, P);
  buildRedShelter(b, M, P);
  dressSpawnRooms(b, M, P);
  buildTrees(b, M, P, backdrop.hgt, foliage);
  buildRides(b, M, P, backdrop.hgt, far);
  buildCableway(b, M, P, backdrop.hgt, far);
  const lamps = [];
  buildFurniture(b, M, P, foliage, lamps);
  buildFestive(b, M, P, lamps);
  buildInfoBoard(b, M, P);
  const sp = opSpawns(), du = opDuelSpawns();
  buildCover(b, M, P, foliage, [...sp.A, ...sp.B, ...du.A, ...du.B]);
  buildClutter(parkDetail(b), M, P);
  flushDetail(b);
  foliage.flush(b);
  flushFar(b, far);
  wrapBuild(b, (group) => { batchShadowCasters(group, { cell: 64 }); });
}

// Wide spawn points [x, y, z] (team mode 3v3 / 4v4): eight inside each team's open-fronted shelter and one on the open terrace beside it.
export function opSpawns() {
  const g = oceanparkGround();
  const pts = (rows, out) => [...rows.x.flatMap((x) => rows.z.map((z) => [x, g.groundY(x, z), z])), [out[0], g.groundY(out[0], out[1]), out[1]]];
  return { A: pts(OP_SPAWN.rowsA, OP_SPAWN.outA), B: pts(OP_SPAWN.rowsB, OP_SPAWN.outB) };
}

// The compact duel zone: [x, y, z]. map.duelZone is read by the spawn swap that src/map_hk_namwai.js installs
// (src/namwai_spawns.js, generic for any map with a duelZone; importing it here would be circular).
// Points on the plaza terraces, same list lengths as the wide spawns (OP_DUEL).
export function opDuelSpawns() {
  const g = oceanparkGround(), grid = (r) => r.x.flatMap((x) => r.z.map((z) => [x, g.groundY(x, z), z]));
  return { A: grid(OP_DUEL.A), B: grid(OP_DUEL.B) };
}

const YAW_A = -Math.PI / 2, YAW_B = Math.PI / 2;
const spawns = opSpawns(), duel = opDuelSpawns();
export const OCEANPARK = {
  name: 'HEADLAND PARK', desc: 'inspired by a seaside park on Hong Kong Island · map data © OpenStreetMap contributors',
  build: buildOceanPark, bounds: OP_PLAY, env: 'oceanpark',
  cam: [85, 58, 56], focus: [-6, 16, -24], show: [54, -4, YAW_A], park: [-98, 4, YAW_A],
  spawnsA: spawns.A, spawnsB: spawns.B, yawA: YAW_A, yawB: YAW_B,
  duelZone: { spawnsA: duel.A, spawnsB: duel.B },
  large: true, roundTime: OP_ROUND_TIME, nav: OP_NAV, gi: OP_GI, patrol: OP_PATROL,
  teamSpawns: { A: spawns.A, B: spawns.B, flexA: duel.A, flexB: duel.B }, // flex: forward points
};
