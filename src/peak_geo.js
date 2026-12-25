// The geometric detail pass of The Peak, drawn only: retaining-wall dressing, road furniture and
// slope drainage, woodland litter, terrace ground, the tram shed roof. The pieces that replace an older shape
// (divider island, walk piers, banyan roots) are called from the builders that own them (src/peak_road.js,
// src/peak_walk.js).
import { dressRetainingWalls } from './peak_geo_walls.js';
import { dressRoads } from './peak_geo_road.js';
import { dressLitter } from './peak_geo_litter.js';
import { dressGround } from './peak_geo_ground.js';
import { dressShedRoof } from './peak_geo_roof.js';

import { placeBoulders } from './peak_boulders.js';

export function dressGeo(b, P, flora, M) {
  dressRetainingWalls(b, P, flora, M);
  dressRoads(b, P);
  dressLitter(b, P);
  dressGround(b, P, flora);
  dressShedRoof(b, P);
  placeBoulders(b);
}
