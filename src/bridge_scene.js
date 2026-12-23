// The Bridge, scene pass: a maintenance gang's kit along the two footways (scanned CC0 models,
// src/scene_props.js): a repainting and welding job on a steel bridge. Everything stands on the footway against the
// rail or the tower stair's side wall; nothing has a collider and nothing is in the road. On High and Ultra only.
import { sceneLevel, sceneHas, boxStack, crateStack, handTruck, bagPile, sceneList } from './scene_props.js';
import { stain } from './props_decals.js';

export const BRIDGE_SCENE = Object.freeze({ footY: 0.15, rail: 12.38 });   // footway height, the line things stand on (|z|)
const Y = BRIDGE_SCENE.footY, R = BRIDGE_SCENE.rail, Q = Math.PI / 2;
// [key, x, z, ry, scale, y, least level]
const KIT = [
  // south footway, west: the welders
  ['sc_welder', -21.6, -R, 0.1, 1, Y, 2], ['sc_toolcart', -19.5, -R + 0.05, 0, 1, Y], ['sc_jerry', -18.4, -R, 0.7, 1, Y], ['sc_propane', -23.0, -R, 1, 1, Y], ['sc_propane', -23.5, -R - 0.03, 2.4, 1, Y],
  ['sc_ladder', -1.02, -7.6, Q, 1, 0, 2],
  // north footway, west: power for the night shift
  ['sc_generator', -10.2, R, 3.1, 1, Y], ['sc_woodcrate', -11.9, R, Q, 1, Y], ['sc_jerry', -9.3, R, 2, 1, Y],
  // south footway, east: paint and stores
  ['sc_toolchest', 13.8, -R, 0, 1, Y], ['sc_ibc', 15.6, -R, 0.3, 1, Y], ['sc_ibc', 15.65, -R, 2, 1, Y + 0.41], ['sc_woodcrate', 18.3, -R, Q + 0.1, 1, Y],
  ['sc_utilbox_a', 28.2, -R - 0.1, Math.PI, 1, Y],
  // north footway, east
  ['sc_rim', 6.6, R, 0.4, 1, Y], ['sc_rim', 6.62, R, 1.3, 1, Y + 0.15], ['sc_utilbox_b', -27.6, R + 0.1, 0, 1, Y],
];

export function bridgeScene(b) {
  if (!sceneLevel() || !sceneHas('sc_generator')) return false;
  sceneList(b, KIT);
  crateStack(b, 22.2, Y, R, 0.1, 3, 3); crateStack(b, 22.85, Y, R, -0.2, 2, 4);
  handTruck(b, 24.4, Y, R - 0.1, 0.1, 2, 5); boxStack(b, 26.0, Y, R, 0, 4, 6);
  bagPile(b, 9.4, Y, R, 3, 7); bagPile(b, -14.2, Y, -R, 2, 8);
  for (const [x, z, s] of [[-10.2, R, 1.3], [-21.6, -R, 1.2], [15.9, -R, 1.4]]) stain(b, x, z, s, x, Y + 0.008);
  return true;
}
