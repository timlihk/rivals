// The geometry pass of Hillside School (2026-12-21): detail a real campus has that the earlier passes left
// out, drawn on the high and ultra tiers only and without colliders (src/school_geo_kit.js). Room trim and
// stair nosings (src/school_geo_trim.js), what was left in the rooms (src/school_geo_rooms.js), and the
// outdoor edges, ground and roofs (src/school_geo_out.js).
import { geoMats } from './school_geo_kit.js';
import { roomTrim, nosings, tactile } from './school_geo_trim.js';
import { geoRooms } from './school_geo_rooms.js';
import { geoOutdoor } from './school_geo_out.js';

// The rooms of the blocks with their doors: the pool hall is left out (its raised deck runs along the walls).
export function geoRoomList(blocks) {
  const out = [];
  for (const k of blocks) {
    const doors = k.voids.filter((v) => v[6] === 'door');
    for (const v of k.voids) {
      if (!v[6] || v[6] === 'door' || v[6] === 'pool') continue;
      out.push({ box: v.slice(0, 6), doors, corridor: v[6] === 'class' || v[6] === 'lab' });
    }
  }
  return out;
}

export function buildGeoPass(b, P, blocks) {
  const H = geoMats(P);
  roomTrim(b, H, geoRoomList(blocks));
  nosings(b, H);
  tactile(b, H);
  geoRooms(b, H);
  geoOutdoor(b, H, blocks);
}
