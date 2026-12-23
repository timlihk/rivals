// Every prop builder and prop model the maps place, as one entry each for the `props` stage line-up:
// { id, file, w (footprint along the row, m), build(b, M, x, z) }. A builder that needs a map's own material set
// gets it from the same factory the map uses. Add a line here when a map gains a new prop.
import { crate, barrel, barrier, block, pallet, tyres, cone, reel, lampPost, container, CONT } from './world.js';
import { bollard, hut, boat, car, guardrail, awning } from './prefabs.js';
import { tyreStack } from './props_site.js';
import { bench, bin, planter, signPost } from './props_street.js';
import { buildCar } from './props_vehicle.js';
import { sandbags, boulder, fence } from './prefabs_large.js';
import { propMaterials as hkMaterials, streetLamp, bollard as hkBollard, litterBin, waterBarriers, hoarding } from './hk_props.js';
import { treeMaterials, tree } from './hk_trees.js';
import { boxTruckSmart } from './vehicle_real_hook.js';
import { placeProp, hasProp } from './assets_props.js';
import { PROP_KEYS } from './lookdev_harvest.js';

const E = (id, file, w, build) => ({ id, file, w, build });
// vehicles go through the vehicle registry (instanced at world build), so their size is given, not measured
const V = (id, file, size, build) => ({ ...E(id, file, size[0], build), hint: size });

export const PROP_ENTRIES = Object.freeze([
  E('crate', 'world.js', 1.6, (b, M, x, z) => crate(b, M, x, z, 1.2)),
  E('crate-stack', 'world.js', 1.6, (b, M, x, z) => { crate(b, M, x, z, 1.2); crate(b, M, x, z, 0.8, { y: 1.2, ry: 0.3 }); }),
  E('barrel-blue', 'world.js', 1.0, (b, M, x, z) => barrel(b, M, x, z, 'blue')),
  E('barrel-red', 'world.js', 1.0, (b, M, x, z) => barrel(b, M, x, z, 'red')),
  E('barrel-wine', 'world.js', 1.0, (b, M, x, z) => barrel(b, M, x, z, 'wine')),
  E('barrier', 'world.js', 3.4, (b, M, x, z) => barrier(b, M, x, z, 3, 'x')),
  E('block', 'world.js', 2.2, (b, M, x, z) => block(b, M, x, z, 'x')),
  E('pallet', 'world.js', 1.6, (b, M, x, z) => pallet(b, M, x, z)),
  E('tyres', 'world.js', 1.4, (b, M, x, z) => tyres(b, M, x, z, 3)),
  E('cone', 'world.js', 0.8, (b, M, x, z) => cone(b, M, x, z)),
  E('reel', 'world.js', 2.2, (b, M, x, z) => reel(b, M, x, z, 'x')),
  E('lamp-post', 'world.js / props_industrial.js', 1.6, (b, M, x, z) => lampPost(b, M, x, z, 9)),
  E('container-20', 'props_container.js', 6.8, (b, M, x, z) => container(b, M, x, z, { len: CONT.L20, axis: 'x', color: 'blue', seed: 2 })),
  E('container-20-rust', 'props_container.js', 6.8, (b, M, x, z) => container(b, M, x, z, { len: CONT.L20, axis: 'x', color: 'ochre', seed: 5 })),
  E('bollard', 'prefabs.js', 0.8, (b, M, x, z) => bollard(b, M, x, z)),
  E('hut', 'prefabs.js', 4.0, (b, M, x, z) => hut(b, M, x, z, 3.4, 2.8, 2.4, 0)),
  E('boat', 'prefabs.js', 7.0, (b, M, x, z) => boat(b, M, x, z, Math.PI / 2, [0.5, 0.2, 0.12], 0)),
  V('car-box', 'prefabs.js', [4.8, 1.6, 2.0], (b, M, x, z) => car(b, M, x, z, Math.PI / 2)),
  V('car', 'props_vehicle.js', [4.8, 1.6, 2.0], (b, M, x, z) => buildCar(b, M, x, z, Math.PI / 2)),
  V('box-truck', 'vehicle_real_hook.js', [7.5, 3.4, 2.6], (b, M, x, z) => boxTruckSmart(b, M, x, z, { axis: 'x', dir: 1, seed: 4 })),
  E('guardrail', 'prefabs.js', 4.4, (b, M, x, z) => guardrail(b, M, x - 2, z, x + 2, z)),
  E('awning', 'prefabs.js', 3.8, (b, M, x, z) => awning(b, M, x, z, 3.2, 2.4, 2.4)),
  E('tyre-stack', 'props_site.js', 1.4, (b, M, x, z) => tyreStack(b, M, x, z, 4)),
  E('bench', 'props_street.js', 2.2, (b, M, x, z) => bench(b, M, x, z, 'x')),
  E('bin', 'props_street.js', 0.9, (b, M, x, z) => bin(b, M, x, z)),
  E('planter', 'props_street.js', 1.6, (b, M, x, z) => planter(b, M, x, z, treeMaterials(M).leaf.broadleaved)),
  E('sign-post', 'props_street.js', 1.2, (b, M, x, z) => signPost(b, M, x, z, 'x', [0.2, 0.32, 0.5])),
  E('sandbags', 'prefabs_large.js', 3.8, (b, M, x, z) => sandbags(b, M.sand, x, z, 3.4, 'x')),
  E('boulder', 'prefabs_large.js', 2.6, (b, M, x, z) => boulder(b, M.stone, x, z, 2.2, 1.4, 1.8)),
  E('fence', 'prefabs_large.js', 4.4, (b, M, x, z) => fence(b, M, x - 2, z, x + 2, z, 2.4)),
  E('hk-street-lamp', 'hk_props.js', 1.4, (b, M, x, z) => streetLamp(b, hkMaterials(M), x, z, 0, 1)),
  E('hk-bollard', 'hk_props.js', 0.6, (b, M, x, z) => hkBollard(b, hkMaterials(M), x, z)),
  E('hk-litter-bin', 'hk_props.js', 0.8, (b, M, x, z) => litterBin(b, hkMaterials(M), x, z)),
  E('hk-water-barriers', 'hk_props.js', 4.4, (b, M, x, z) => waterBarriers(b, hkMaterials(M), 'x', z, x - 2, x + 2)),
  E('hk-hoarding', 'hk_props.js', 4.4, (b, M, x, z) => hoarding(b, hkMaterials(M), 'x', z, x - 2, x + 2)),
  E('hk-tree-broadleaved', 'hk_trees.js', 3.0, (b, M, x, z) => tree(b, treeMaterials(M), x, z, 'broadleaved', 3)),
  E('hk-tree-palm', 'hk_trees.js', 2.4, (b, M, x, z) => tree(b, treeMaterials(M), x, z, 'palm', 5)),
  // prop models: only those the chosen map loads (src/asset_pack_groups.js MAP_PROPS); run the stage on pier and
  // town to see all of them
  ...PROP_KEYS.map((key) => ({ ...E('glb-' + key, 'assets_props.js (' + key + '.glb)', 1.6, (b, M, x, z) => placeProp(b, key, x, 0, z, { ry: 0.4 })), available: () => hasProp(key) })),
]);
