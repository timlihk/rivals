// Scanned furniture and small props of Hillside School: CC0 Poly Haven models (assets/props, the `school` prop
// group of src/asset_pack_groups.js; licences in CREDITS.md) placed into the map's static batches. A model is
// drawn only when its file has loaded: every caller keeps its box-built version for the case that it has not
// (scModel returns false), so collision, cover and the destructible props are the same either way. The models'
// materials take the School's room light (src/school_light.js), like every other finish indoors.
import { placeProp, hasProp, propMaterials } from './assets_props.js';
import { scLit } from './school_light.js';
import { lightDecor } from './destruct_registry.js';

// Sizes (m) and offsets of the placements; the source models are life-size, a little large for these rooms.
export const SC_MODEL = Object.freeze({
  desk: { s: 0.85, gap: 0.305, top: 0.75 },      // two single desks per 1.2 m desk collider, centres gap apart
  chair: { s: 0.84, tuck: 0.36, pull: 0.2 },     // chair centre behind the desk centre; pulled out by up to `pull`
  fan: { s: 0.82, drop: 0.5 },                   // ceiling fan: height of the model below the ceiling
  ext: { s: 0.82 }, sign: { s: 1 }, ball: { s: 1 }, box: { s: 1 }, plant: { s: 1.9 },
});

const hash = (a, b) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };

// Places model `key` (its base centre at x, y, z); false when the model is not there.
export function scModel(b, key, x, y, z, o = {}) {
  if (!hasProp(key)) return false;
  for (const m of propMaterials(key)) if (m && !m.userData.scLit) scLit(m, 1);
  return placeProp(b, key, x, y, z, o) === true;
}

export const scHasModel = (key) => hasProp(key);

// A school chair standing at (x, y, z), the sitter facing yaw (0: +z).
export const scChairModel = (b, x, y, z, yaw = 0) => scModel(b, 'school_chair', x, y, z, { s: SC_MODEL.chair.s, ry: yaw });

// The same as a breakable prop of its own (call only when scHasModel('school_chair')).
export const scChairDecor = lightDecor('chair', (b, x, y, z, yaw) => scChairModel(b, x, y, z, yaw));

// The two single desks of desk k (collider 1.2 x 0.6 m centred on x, z; the sitters' side is +z) and their
// chairs: most tucked in, some pulled out or turned, a few gone.
export function scDeskModels(b, x, y, z, k) {
  const D = SC_MODEL.desk, C = SC_MODEL.chair;
  let ok = true;
  for (const s of [-1, 1]) {
    const id = k * 2 + (s > 0 ? 1 : 0), dx = x + s * D.gap;
    ok = scModel(b, 'school_desk', dx, y, z - 0.03, { s: D.s, ry: (hash(id, 3) - 0.5) * 0.06 }) && ok;
    const h = hash(id, x + z);
    if (!ok || h > 0.88) continue;
    const out = h < 0.6 ? 0 : C.pull * hash(id, 9), turn = h < 0.6 ? 0.12 : 0.9;
    scChairModel(b, dx + (hash(id, 5) - 0.5) * 0.08, y, z + C.tuck + out, Math.PI + (hash(id, 11) - 0.5) * turn);
  }
  return ok;
}

// Small scanned props about the rooms, from the plan (blocks: src/school_blocks.js schoolBlocks()): ceiling fans
// over the classrooms and labs (between the lamp rows of the 3.2 m grid), a plant on the teacher's table and
// boxes in a corner, an extinguisher at each corridor end and a cleaner's sign in the corridor, balls left in
// the sports hall and by the court. None has a collider (nothing here is big enough to stand behind).
const LAMP_GRID = 3.2, between = (v) => Math.round(v / LAMP_GRID) * LAMP_GRID;
export function buildSchoolModels(b, blocks) {
  const M = SC_MODEL;
  for (const k of blocks) for (const v of k.voids) {
    const [x0, x1, y0, y1, z0, z1, room] = v, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, id = Math.round(x0 * 7 + z0 * 3);
    if (room === 'class' || room === 'lab') {
      for (const s of [-1, 1]) scModel(b, 'ceiling_fan', between(cx + s * 1.7), y1 - M.fan.drop, between(cz), { s: M.fan.s, ry: hash(id, s) * 3.1 });
      if (room === 'class') {
        scModel(b, 'pot_plant', cx - 2.65, y0 + 0.76, z0 + 0.8, { s: M.plant.s, ry: hash(id, 2) * 6 });
        scModel(b, 'cardboard_box', x0 + 0.42, y0, z1 - 0.5, { s: 1.15, ry: 0.2 });
        scModel(b, 'cardboard_box', x0 + 0.46, y0 + 0.39, z1 - 0.52, { s: 0.95, ry: -0.35 });
      }
    } else if (room === 'corridor') {
      const sx = Math.sign(cx);
      for (const x of [x0 + 1.1, x1 - 1.1]) scModel(b, 'fire_ext', x, y0, z0 + 0.17, { s: M.ext.s, ry: 0 });
      scModel(b, 'wet_sign', cx + sx * 4.3, y0, cz + 0.7, { s: M.sign.s, ry: 0.5 * sx });
    } else if (room === 'gym') {
      scModel(b, 'football', x1 - 1.4, y0, z1 - 0.9, { s: M.ball.s, ry: 1 });
      scModel(b, 'football', x1 - 2.1, y0, z1 - 0.6, { s: M.ball.s, ry: 2.4 });
    } else if (room === 'library') {
      scModel(b, 'pot_plant', 26.5, y0 + 1.05, 7.4, { s: M.plant.s * 1.2, ry: 1 });
      scModel(b, 'cardboard_box', x1 - 0.5, y0, z1 - 0.6, { s: 1.15, ry: 1.4 });
    } else if (room === 'art') {
      scModel(b, 'cardboard_box', x0 + 0.5, y0, z1 - 0.6, { s: 1.15, ry: 0.3 });
      scModel(b, 'cardboard_box', x0 + 1.1, y0, z1 - 0.55, { s: 1.0, ry: -0.5 });
    }
  }
  scModel(b, 'football', 9.6, 4, 15.9, { s: M.ball.s, ry: 0.7 }); // by the court wall
}
