// Hillside School (large, 1v1 up to 4v4): an empty school campus on a steep Hong Kong hillside
// during the summer break, inspired by the massing of real campus buildings (building
// footprints (c) OpenStreetMap contributors); every room, sign and finish is
// invented. Four levels step down the slope: the bus loop on the top terrace, the teaching level (corridors,
// classrooms and labs, the atrium and canteen, link bridges, the covered walkway), the court terrace (terrace
// court, art and music rooms, library, roof decks) and the lower deck (sports hall, pool hall, sea view).
// Blue starts at the west end, Red at the east end; 1v1 and 2v2 start on the two plazas either side of the
// bus loop (map.duelZone).
import { FacadeBatch } from './hk_facade.js';
import { scMaterials, packSchoolProps } from './school_look.js';
import { buildGround } from './school_ground.js';
import { buildBlocks } from './school_blocks.js';
import { buildFacadeRelief } from './school_facade.js';
import { buildRooms } from './school_rooms.js';
import { buildOutdoor } from './school_outdoor.js';
import { buildFurniture } from './school_furniture.js';
import { buildBackdrop } from './school_backdrop.js';
import { scFlora } from './school_flora.js';
import { buildDress } from './school_dress.js';
import { buildLife } from './school_life.js';
import { farBuilder, flushFar } from './school_far.js';
import { bakeSchoolSite } from './school_site.js';
import { buildGeoPass } from './school_geo_pass.js';
import { buildSchoolModels } from './school_models.js';
import { NW_U } from './namwai_mats.js';
import { SC_SUN } from './school_fx.js';
import { SC_PLAY, SC_SPAWN_A, SC_DUEL_A, SC_FLEX_A, SC_NAV, SC_GI, SC_ROUND_TIME } from './school_config.js';

export function buildSchool(b, M) {
  NW_U.nwSun.value = SC_SUN; // the shared surface shaders weather and glint by this map's sun
  const P = scMaterials(M), fb = new FacadeBatch(), foliage = Object.assign(scFlora(71, true), { turf: scFlora(9) }), farFlora = scFlora(5), far = farBuilder();
  buildGround(b, P);
  const blocks = buildBlocks(b, P, fb);
  buildFacadeRelief(b, P, blocks);
  buildRooms(b, P, blocks);
  buildFurniture(b, P, M);
  buildDress(b, P, M, blocks, foliage);
  buildOutdoor(b, P, M, foliage);
  buildLife(b, P);
  buildGeoPass(b, P, blocks);
  buildSchoolModels(b, blocks);
  buildBackdrop(far, P, M, farFlora);
  if (!fb.empty) b.add(P.facade, fb.build());
  foliage.flush(b, false, P.bark);
  foliage.turf.flush(b, true);
  farFlora.flush(far, false, P.bark);
  flushFar(b, far);
  packSchoolProps(b);
  bakeSchoolSite(b.colliders);
}

const mirror = (list) => list.map(([x, y, z]) => [-x, y, z]);
const YAW_A = -Math.PI / 2, YAW_B = Math.PI / 2;
const A = SC_SPAWN_A.map((p) => p.slice()), B = mirror(SC_SPAWN_A);
const DA = SC_DUEL_A.map((p) => p.slice()), DB = mirror(SC_DUEL_A);
const FA = SC_FLEX_A.map((p) => p.slice()), FB = mirror(SC_FLEX_A);

export const SCHOOL = {
  name: 'HILLSIDE SCHOOL', desc: 'an empty hillside campus on the summer break · massing from OpenStreetMap data',
  build: buildSchool, bounds: SC_PLAY, env: 'school',
  cam: [72, 62, 42], focus: [0, 6, 0], show: [6, 32, YAW_A], park: [-52, 32, YAW_A],
  spawnsA: A, spawnsB: B, yawA: YAW_A, yawB: YAW_B,
  duelZone: { spawnsA: DA, spawnsB: DB },
  large: true, roundTime: SC_ROUND_TIME, nav: SC_NAV, gi: SC_GI,
  teamSpawns: { A, B, flexA: FA, flexB: FB },
};
