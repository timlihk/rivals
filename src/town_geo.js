// GEO-town: Old Town's geometric detail pass (2026-12-21), the entry points the map's builders call. Roof clutter
// and facade services hang off the house and block builders (src/props_town.js); the wall-foot weeds and litter
// are laid last, from the finished colliders (src/map_town.js). The desktop tiers get everything; the tablet,
// medium and low tiers only the house masts, the pitched-roof kit of the play-area blocks, the kerb gutters and
// thinner corner leaf drifts (src/town_history.js detailOf).
import { detailOf } from './town_history.js';
import { ridgeKit } from './town_geo_roofs.js';
import { stairWallServices, acUnit } from './town_geo_facade.js';
import { wallFootDetail } from './town_geo_ground.js';
import { streetPatches } from './town_geo_street.js';
import { wallPiers } from './town_geo_walls.js';
import { roof as tiledRoof } from './town_shapes.js';
import { GEO_FACADE, GEO_HOUSE_ROOF } from './config_town_geo.js';

export const geoRich = () => detailOf(globalThis.__game?.qualityLevel) > 0.9;

// A playable house (src/props_town.js house): footprint x0..x1, z0..z1, roof surface y, parapet par, mirror m, the
// stair side ('-x' | '+x', its wall has no ground-floor openings).
export function houseGeo(b, M, h) {
  const rich = geoRich(), R = GEO_HOUSE_ROOF, x = (h.x0 + h.x1) / 2, z = (h.z0 + h.z1) / 2, w = h.x1 - h.x0, d = h.z1 - h.z0;
  // A clay-tile roof over the parapet (round 4): a hill town's houses end in tiles and eaves, and the eight flat
  // tops with a cornice were what gave these away from the street. Drawn only, like the closed blocks' roofs (the
  // slab and parapet under it keep their colliders; nobody reaches them); the flat-roof kit (tank, hatch, felt) is
  // under it now, so the house gets the pitched roofs' mast or dish.
  const eaves = h.y + h.par + R.lift, rise = Math.min(R.riseMax, d * R.pitch);
  tiledRoof(b, M, x, z, w + R.lip * 2, d + R.lip * 2, eaves, rise, true, h.mat || M.plaster);
  ridgeKit(b, M, x, z, w, d, eaves, eaves + rise, false);
  if (!rich) return;
  // the downpipes stand at (x1, z0) and (x0, z1): on the -x wall at the z1 end, on the +x wall at the z0 end
  if (h.stairSide === '-x') stairWallServices(b, M, '-x', h.x0, h.z0, h.z1, 1);
  else stairWallServices(b, M, '+x', h.x1, h.z0, h.z1, -1);
}

// A closed block's pitched roof (ridge along x) and, on the play-area blocks, its air conditioners.
export function blockRoofGeo(b, M, x, z, w, d, eaveY, ridgeY, near) {
  if (near || geoRich()) ridgeKit(b, M, x, z, w, d, eaveY, ridgeY, !near);
}

// An upper-floor window of a play-area closed block: perhaps an air conditioner under it. seed: the window's seed
// as src/town_facades.js closedWindow takes it (its flower rail and herb trough use seed % 5 and seed % 4).
export function blockWindowGeo(b, M, side, face, c, wy, seed) {
  const k = Math.abs(seed);
  if (wy < 3 || k % 5 === 1 || k % 4 === 1 || !geoRich()) return;
  if (((k * 2654435761) >>> 0) / 4294967296 < GEO_FACADE.ac * 2.2) acUnit(b, M, side, face, c, wy, k);
}

// The far rows' pitched roofs: masts and dishes on the desktop tiers only.
export function rowRoofGeo(b, M, x, z, w, depth, eaveY, ridgeY) {
  if (geoRich()) ridgeKit(b, M, x, z, w, depth, eaveY, ridgeY, true);
}

// Last step of the map build: the wall foot, read from every collider placed so far.
export function townGeoFinish(b, M) {
  const rich = geoRich();
  streetPatches(b, M, rich);
  wallPiers(b, M, rich);
  return wallFootDetail(b, M, rich);
}
