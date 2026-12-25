// A peer can build the arena before a prop GLB arrives. Keep those visuals
// in a batch per file, so replacing one cannot affect collisions or a round.
import * as THREE from 'three';
import { WorldBuilder } from './geo.js';
import { hookTree } from './gi_shader.js';
import { withAO } from './materials.js';

const shapes = {
  barrel_blue: ['drum', 0x507888], barrel_red: ['drum', 0x964b39], wine_barrel: ['drum', 0x76533a],
  barrier: ['box', 0xa59d8c], tyre: ['ring', 0x383738], lifebuoy: ['ring', 0xc85e38, .7,.18,.7],
  buoy: ['drum', 0xbf653a, 1,1.6,1], jerrycan: ['box', 0x677052,.34,.45,.18],
  cement_bag: ['box', 0xaa9e87,.58,.17,.36],
  shutter: ['box', 0x82888b], shutter_graffiti: ['box', 0x767d80], car_covered: ['box', 0x798585],
  weed: ['plant', 0x708051,.14,.12,.14], shrub: ['plant', 0x607244,.38,.26,.38],
  rock: ['stone', 0x877f70,.1,.06,.08], trashbag: ['stone', 0x454744,.42,.52,.4],
  // modelled vehicles (src/vehicle_models.js): a block in the body colour until the pack brings the model; their
  // glass is in the world from the start (src/vehicle_model_panes.js)
  f4_taxi: ['box', 0x6b1512], f4_minibus: ['box', 0xcfc6a4], f4_bus: ['box', 0x1c5a4b], f4_coach: ['box', 0xcfcfcb],
  f4_hatch: ['box', 0x7a1d18], f4_hatch_b: ['box', 0xbab296], f4_hatch_c: ['box', 0x3e5c78],
};
const materials = new Map();
// The scene pass's small things (src/scene_props.js) stand in nobody's way and have no stand-in: a late pack adds them.
const UNSEEN = ['none', 0];
const shapeOf = key => (key.startsWith('sc_') ? UNSEEN : shapes[key.startsWith('weed_') ? 'weed' : key]);
export function previewMaterial(key) {
  const shape = shapeOf(key);
  if (!shape || shape === UNSEEN) return null;
  if (!materials.has(shape)) materials.set(shape, withAO(new THREE.MeshStandardMaterial({ color: shape[1] }), 'prop-preview'));
  return materials.get(shape);
}
function silhouette(kind) {
  if (kind === 'drum') return new THREE.CylinderGeometry(.48,.48,1,10);
  if (kind === 'plant') return new THREE.ConeGeometry(.5,1,5);
  if (kind === 'stone') return new THREE.IcosahedronGeometry(.5,0);
  if (kind === 'ring') return new THREE.TorusGeometry(.37,.13,5,12).rotateX(Math.PI/2).scale(1,1/.26,1);
  return new THREE.BoxGeometry(1,1,1);
}
export function queueProp(b, file, key, x, y, z, options) {
  if (!b.group || !shapeOf(key)) return false;
  const pending = b.group.userData.pendingProps ||= new Map();
  if (!pending.has(file)) pending.set(file, { batch: new WorldBuilder(), placements: [] });
  const record = pending.get(file);
  const [kind, , w = 1, h = 1, d = 1] = shapeOf(key);
  const scale = options.s || 1;
  const size = options.fit || [w * scale, h * scale, d * scale];
  if (kind !== 'none') {
    const geo = silhouette(kind).scale(...size).rotateY(options.ry || 0).translate(x, y + size[1] / 2, z);
    record.batch.add(previewMaterial(key), geo);
  }
  record.placements.push([key, x, y, z, options]);
  return true;
}
export function finishPropPreviews(world) {
  for (const record of world.userData.pendingProps?.values() || []) world.add(record.batch.build());
}
export async function replacePropPreviews(game, file, place) {
  const world = game.world, pending = world?.userData.pendingProps, record = pending?.get(file);
  if (!record) return;
  const real = new WorldBuilder();
  let slice = performance.now();
  for (const placement of record.placements) {
    if (world !== game.world) return;
    if (!place(real, ...placement)) return;
    if (performance.now() - slice >= 4) {
      await new Promise(resolve => setTimeout(resolve, 0));
      slice = performance.now();
    }
  }
  if (world !== game.world || pending.get(file) !== record) return;
  const group = real.build();
  hookTree(group);
  world.add(group);
  record.batch.group.removeFromParent();
  record.batch.group.traverse(o => o.geometry?.dispose());
  pending.delete(file);
  game.renderer.shadowMap.needsUpdate = true;
}
