// Which footstep a walked point should use, without changing the collider's bullet
// surface (ricochet and impacts keep reading `surface`). The rects match the ground
// meshes: town setts and flags (src/map_town.js), Hong Kong carriageways
// (src/hk_street.js), the school bus-loop road (src/school_ground.js).
import { HK_STREET } from './hk_config.js';
import { SC_LOOP } from './school_config.js';

// Town: setts on the carriageways and the square, flagstones on the pavements.
// House floors share this one slab, so they are heard as flagstones too.
export function townFoot(x, z) {
  const ax = Math.abs(x), az = Math.abs(z);
  if (ax <= 10 && az <= 14) return 'setts';
  if (az <= 5 && ax >= 10) return 'setts';
  if (ax >= 21 && ax <= 29 && az >= 5) return 'setts';
  return 'flags';
}

// Hong Kong Central: asphalt between the kerbs, stone paving everywhere else.
export function hkFoot(x, z) {
  const S = HK_STREET;
  if (z >= S.dvrc.northKerb && z <= S.dvrc.southKerb) return 'asphalt';
  if (x >= S.iceHouse.westKerb && x <= S.iceHouse.eastKerb && z <= S.dvrc.northKerb) return 'asphalt';
  if (z <= S.chater.southKerb) return 'asphalt';
  return 'flags';
}

// The U of road round the planted island on the top terrace. Same numbers the mesh uses.
export function schoolRoadRects() {
  const L = SC_LOOP, r = L.road, a = L.island;
  return [
    [a[0] - r, a[0], a[2], a[3]],
    [a[1], a[1] + r, a[2], a[3]],
    [a[0] - r, a[1] + r, a[3], a[3] + r],
  ];
}

// Asphalt on that road, '' elsewhere so the terrace's own concrete tag is used.
export function schoolRoadFoot(x, z) {
  for (const r of schoolRoadRects()) {
    if (x >= r[0] && x <= r[1] && z >= r[2] && z <= r[3]) return 'asphalt';
  }
  return '';
}
