// Backdrop of The Peak (far builder: castShadow = false, no colliders): the sea around the island, the
// continuous wooded hillside (src/peak_hill.js), the city below and across the harbour with the ridges
// behind it (src/peak_city.js), and the instanced woodland (src/peak_woods.js).
import { place, planeGeo } from './geo.js';
import { hillGeometry, peakHillY } from './peak_hill.js';
import { buildCity } from './peak_city.js';
import { plantWoods } from './peak_woods.js';
import { PEAK_HILL as H } from './peak_hill_config.js';

export const peakTerrainY = peakHillY;

export function buildBackdrop(far, M, P, woodland) {
  far.add(P.harbour, place(planeGeo(26000, 26000, 0, 0), 0, H.harbourY, -1500));
  far.add(P.hill, hillGeometry());
  buildCity(far, P);
  plantWoods(woodland);
}
