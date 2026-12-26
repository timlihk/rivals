// Nam Wai (large): the eastern part of Nam Wai village in Sai Kung, New Territories, Hong Kong, built from
// OpenStreetMap data and the SRTM elevation model (assets/maps/hk_namwai/, made by tools/namwai-map-build.mjs):
// the real footprints, the mapped roads and footpath, and the real relief as a walkable heightfield. Blue starts at the
// west end by the village row, Red at the east end by the junction.
// Map data (c) OpenStreetMap contributors (ODbL). Elevation: SRTM (public domain).
import { namwaiMap, NW_SPAWNS } from './namwai_mapdef.js';
import { NW_BOUNDS, NW_GAME } from './namwai_config.js';
import { villageLayout } from './namwai_layout.js';
import { buildGroundMesh } from './namwai_ground.js';
import { buildHouses } from './namwai_houses.js';
import { buildProps } from './namwai_props.js';
import { buildBackdrop } from './namwai_backdrop.js';
import { buildEdges } from './namwai_edges.js';
import { bakeSite } from './namwai_site.js';
import { NW_U, packNamwaiFar } from './namwai_mats.js';
import { NW_SUN } from './namwai_sky.js';
import { floraOf, scatterGrass } from './namwai_flora.js';
import { plantMarsh, MARSH } from './namwai_marsh.js';
import './namwai_weather.js';
import './namwai_spawns.js';

export { NW_SPAWNS };

// Lowest walkable collider top at the nav cell that contains (x, z). Same cell, radius and headroom
// as src/nav.js, so the stamped y is the node the spawn test looks up. Idempotent.
function floorAt(cols, x, z) {
  const cell = 0.5, B = NW_BOUNDS, maxH = NW_GAME.navMaxH, R = 0.36, WALK = 0.42, HH = 1.8;
  const ix = Math.max(0, Math.min(Math.floor((B.maxX - B.minX) / cell) - 1, Math.floor((x - B.minX) / cell)));
  const iz = Math.max(0, Math.min(Math.floor((B.maxZ - B.minZ) / cell) - 1, Math.floor((z - B.minZ) / cell)));
  const cx = B.minX + (ix + 0.5) * cell, cz = B.minZ + (iz + 0.5) * cell;
  const cand = [0];
  for (const c of cols) {
    if (c.maxY >= maxH || c.maxY <= 0.01) continue;
    if (cx > c.minX && cx < c.maxX && cz > c.minZ && cz < c.maxZ) cand.push(c.maxY);
  }
  cand.sort((a, b) => a - b);
  const free = (y) => {
    const x0 = cx - R, x1 = cx + R, y1 = y + (HH - WALK), z0 = cz - R, z1 = cz + R;
    for (const c of cols) {
      if (!(x1 <= c.minX || x0 >= c.maxX || y1 <= c.minY || y >= c.maxY || z1 <= c.minZ || z0 >= c.maxZ)) return false;
    }
    return true;
  };
  let last = -99;
  for (const y of cand) {
    if (y - last < 0.05) continue;
    if (!free(y + WALK)) continue;
    return y;
  }
  return 0;
}

function stampSpawns(cols) {
  const seen = new Set();
  for (const list of [NW_SPAWNS.A, NW_SPAWNS.B, NW_SPAWNS.teamA, NW_SPAWNS.teamB, NW_SPAWNS.compactA, NW_SPAWNS.compactB]) {
    for (const s of list) {
      if (seen.has(s)) continue;
      seen.add(s);
      s[1] = floorAt(cols, s[0], s[2]);
    }
  }
}

export function buildNamWai(b, M, D) {
  NW_U.nwSun.value = NW_SUN; // another map may have lent the shared surface shaders its own sun
  const L = villageLayout();
  buildGroundMesh(b, M, L);
  const houses = buildHouses(b, M, L);
  L.site = bakeSite(L, houses.tops);
  buildProps(b, M, L);
  buildBackdrop(b, M, L);
  buildEdges(b, M, L);
  scatterGrass(floraOf(L), L, L.site);
  const tier = globalThis.__game?.qualityLevel;
  plantMarsh(L, tier === 'tablet' || tier === 'low' ? MARSH.tablet : 1);
  floraOf(L).flush(b);
  packNamwaiFar(b);
  stampSpawns(b.colliders);
}

export const NAMWAI = namwaiMap(buildNamWai);
