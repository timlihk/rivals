// Central, scene pass: what a working street has standing about at knee and waist height, on Ice House Street
// (the first thing spawn A sees) and beside the bins and the news stand of Des Voeux Road. Scanned CC0 models from
// two packs (src/scene_props.js); nothing has a collider, so everything hugs a column, a shopfront, a wall or the
// kerb edge, where the lamp posts and bins already stand. Drawn on High and Ultra only, and not in the single-file page.
import { HK_STREET as S, HK_PRINCES as P, HK_FURNITURE as F } from './hk_config.js';
import { nearBuilder } from './hk_near.js';
import { sceneProp, sceneLevel, sceneHas, boxStack, crateStack, handTruck, bagPile } from './scene_props.js';

// Lines things stand on (m): the kerb-edge strip of the east pavement, the west face of the arcade columns, the
// arcade shopfront, and the wall of the narrow west pavement.
const KERB_E = S.iceHouse.eastKerb + 0.5, COLUMN = P.podium[0] - 0.36, SHOP = P.tower[0] - 0.42, WALL_W = -72.5 + 0.3;
const SIDE = Math.PI / 2;                     // turned to face across the street
// Arcade columns along the west face of the podium that the opening view sees (z of their centres).
const COLUMNS = [-28.52, -21.54, -14.55, -0.57];

function iceHouseEast(b, shade) {
  // the kerb strip: a telecom cabinet and the day's rubbish beside the bin
  sceneProp(b, 'sc_utilbox_b', KERB_E + 0.1, S.kerbH, -31.4, { ry: SIDE });
  bagPile(b, KERB_E + 0.2, S.kerbH, -19.1, 3, 5);
  shade(KERB_E + 0.2, -19.1, 1.5, 1.4); shade(KERB_E + 0.1, -31.4, 0.9, 1.5);
  // against the columns: a delivery in progress, a service cabinet, crates waiting for collection
  handTruck(b, COLUMN - 0.2, S.kerbH, COLUMNS[1] - 1.05, SIDE + 0.25, 3, 2);
  boxStack(b, COLUMN - 0.05, S.kerbH, COLUMNS[1] + 1.0, SIDE, 5, 7);
  sceneProp(b, 'sc_utilbox_a', COLUMN + 0.1, S.kerbH, COLUMNS[0], { ry: -SIDE });
  crateStack(b, COLUMN, S.kerbH, COLUMNS[2] - 0.9, 0.2, 4, 3);
  crateStack(b, COLUMN - 0.05, S.kerbH, COLUMNS[2] - 1.5, -0.3, 2, 4);
  sceneProp(b, 'sc_propane', COLUMN, S.kerbH, COLUMNS[3] + 0.8, { ry: 1, level: 2 });
  shade(COLUMN - 0.1, COLUMNS[1], 1.3, 3.2); shade(COLUMN, COLUMNS[2] - 1.2, 1, 1.6);
  // along the shopfronts under the arcade: a menu board, planters either side of the lobby door
  sceneProp(b, 'sc_chalkboard', SHOP - 0.3, S.kerbH, -24.6, { ry: SIDE + 0.15 });
  for (const z of [P.doorW[0] - 0.75, P.doorW[1] + 0.75]) {
    sceneProp(b, 'sc_planter', SHOP, S.kerbH, z, { ry: SIDE, s: 1.15 });
    for (const d of [-0.28, 0.02, 0.3]) sceneProp(b, 'pot_plant', SHOP, S.kerbH + 0.4, z + d, { s: 2.3, ry: d * 9 });
  }
  crateStack(b, SHOP - 0.05, S.kerbH, -18.4, 0.1, 3, 6);
  boxStack(b, SHOP - 0.05, S.kerbH, -11.6, SIDE, 4, 11);
  sceneProp(b, 'sc_wateringcan', SHOP - 0.1, S.kerbH, P.doorW[1] + 1.5, { ry: 2.2, level: 2 });
  shade(SHOP - 0.1, -18.4, 0.9, 0.9); shade(SHOP - 0.1, -11.6, 1.2, 1.5);
}

function iceHouseWest(b, shade) {
  // a pavement under a metre wide: only what stands flat against the wall
  crateStack(b, WALL_W, S.kerbH, -24.2, 0, 3, 8);
  crateStack(b, WALL_W, S.kerbH, -24.85, 0.2, 2, 9);
  boxStack(b, WALL_W, S.kerbH, -29.6, SIDE, 3, 13, 1);
  sceneProp(b, 'sc_lpg', WALL_W, S.kerbH, -36.4, { ry: 0.8 });
  sceneProp(b, 'sc_lpg', WALL_W + 0.02, S.kerbH, -36.9, { ry: 2.1 });
  bagPile(b, -72.05, S.kerbH, -11.2, 2, 17);
  shade(WALL_W + 0.05, -24.5, 0.8, 1.5); shade(WALL_W + 0.05, -29.6, 0.8, 0.9);
}

// Rubbish put out beside the litter bins, and bundles at the news stand.
function desVoeux(b, shade) {
  F.bins.forEach(([x, z], i) => {
    if (i % 2) return;
    bagPile(b, x + 0.75, S.kerbH, z + 0.05, 2 + (i % 3), 20 + i);
    shade(x + 0.75, z, 1.4, 1.2);
  });
  const [nx, nz] = F.news;
  boxStack(b, nx + 1.9, S.kerbH, nz - 0.2, 0, 4, 31);
  crateStack(b, nx - 1.9, S.kerbH, nz - 0.1, 0.3, 3, 33);
  shade(nx + 1.9, nz - 0.2, 1.4, 0.9);
}

export function buildHkScene(b, M) {
  if (!sceneLevel() || !sceneHas('sc_planter')) return false;
  const D = nearBuilder(b, M), shade = (x, z, w, d) => D.mark('shade', x, z, w, d, 0, S.kerbH + 0.012);
  iceHouseEast(b, shade);
  iceHouseWest(b, shade);
  desVoeux(b, shade);
  return true;
}
