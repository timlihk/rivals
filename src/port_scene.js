// The Port, scene pass: tools and loads left where people were working, at knee and waist height (scanned CC0
// models, src/scene_props.js). Nothing has a collider, so everything stands against a container face, the gate
// booth or a stack end, clear of the lanes. The two halves of the yard are the same plan turned half a turn; the
// two tables below are different on purpose, so the halves stop reading as copies. Drawn on High and Ultra only.
import { sceneProp, sceneLevel, sceneHas, boxStack, crateStack, handTruck, sceneList } from './scene_props.js';
import { stain } from './props_decals.js';

const Q = Math.PI / 2, IBC_H = 0.41;         // a quarter turn; height of one plastic tub (m)
// [key, x, z, ry, scale, y, least level]. West half (spawn A): a fitter's corner behind the spawn container, the
// gate booth's deliveries, lashing gear at the stack ends.
const WEST = [
  ['sc_toolcart', -59.72, -12.3, Q], ['sc_generator', -59.7, -9.7, Q + 0.1], ['sc_jerry', -59.55, -10.7, 0.5], ['sc_jerry', -59.5, -8.75, 2.2],
  ['sc_toolchest', -59.6, 9.2, Q], ['sc_woodcrate', -59.75, 12.4, 0.1], ['sc_woodcrate', -59.7, 11.1, Q],
  ['sc_rim', -52.0, 21.4, 0.3], ['sc_rim', -52.05, 21.95, 1.2], ['sc_rim', -52.0, 21.6, 2, 1, 0.15], ['sc_welder', -52.15, 26.5, Q, 1, null, 2],
  ['sc_ibc', -52.0, -16.2, 0], ['sc_ibc', -52.0, -16.4, 1, 1, IBC_H], ['sc_ladder', -51.78, -21.5, Q, 1, null, 2],
  ['sc_propane', -63.1, 1.75, 0.3], ['sc_propane', -63.6, 1.7, 1.9], ['sc_utilbox_a', -65.9, -1.62, Math.PI],
];
// East half (spawn B): a tyre fitter's pitch, the canteen's crates and the mess of a repair by the reefers.
const EAST = [
  ['sc_welder', 59.75, 12.5, -Q, 1, null, 2], ['sc_rim', 59.6, 10.4, 0.2], ['sc_rim', 59.62, 9.8, 1.4], ['sc_rim', 59.6, 10.1, 0.8, 1, 0.15], ['sc_jerry', 59.5, 8.7, 1],
  ['sc_generator', 59.7, -9.4, -Q], ['sc_jerry', 59.55, -10.6, 2.6],
  ['sc_toolcart', 52.2, -26.5, Q], ['sc_toolchest', 52.05, -21.6, -Q], ['sc_woodcrate', 52.1, -16.6, 0.2], ['sc_woodcrate', 52.1, -16.55, Q, 0.9, 0.47],
  ['sc_ibc', 52.0, 16.3, 0.6], ['sc_ladder', 51.78, 21.5, -Q, 1, null, 2], ['sc_propane', 52.0, 26.2, 0.4], ['sc_propane', 52.0, 26.75, 2.4],
  ['sc_utilbox_b', 65.6, 1.66, 0],
];

export function portScene(b) {
  if (!sceneLevel() || !sceneHas('sc_generator')) return false;
  sceneList(b, WEST); sceneList(b, EAST);
  handTruck(b, -64.9, 0, 1.85, 0.2, 2, 3); boxStack(b, -65.9, 0, 1.75, 0, 3, 5);
  crateStack(b, 64.2, 0, -1.75, 0.1, 4, 7); crateStack(b, 64.85, 0, -1.72, -0.2, 2, 8); handTruck(b, 63.2, 0, -1.9, 2.9, 1, 9);
  // oil under the machines
  for (const [x, z, s] of [[-59.7, -9.7, 1.5], [-59.7, -12.3, 1.2], [59.7, -9.4, 1.5], [59.7, 10.1, 1.3], [-52, 21.6, 1.2], [52.2, -26.5, 1.3]]) stain(b, x, z, s, x * z);
  return true;
}
