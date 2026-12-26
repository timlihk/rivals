// Scanned dressing of Old Town: CC0 Poly Haven models (assets/props/town_*.glb, the pack-only `town` prop group of
// src/asset_pack_groups.js; licences in CREDITS.md) placed into the map's static batches. Nothing here has a
// collider and nothing stands where a player can walk into it by more than a pot's width: plants hug the walls
// beside doors, air-conditioning units hang above head height, furniture stands against room walls in place of the
// box-built pieces, and the cafe tables, bins and parked cars stand in the strips beyond the play boundary (in
// front of the far house rows and behind the depot fences), where they are seen and never reached.
// A model is drawn only when its file has loaded (a packs build): every caller keeps what it drew before.
import * as THREE from 'three';
import { placeProp, hasProp, propMaterials } from './assets_props.js';
import { withAO } from './materials.js';
import { TOWN_LAMP_U, lampDecl, lampGlow, HOUSES, detailOf } from './town_history.js';
import { wallFace } from './town_shapes.js';
import { townCar } from './town_cars.js';

// Sizes (uniform scale of the life-size models) and offsets (m).
export const TOWN_MODEL = Object.freeze({
  plant: { out: 0.3, beside: 1.08, a: 1.0, b: 1.15, leafA: 0.58, stemA: 0.41, leafB: 0.21, soil: 0.86, bigShare: 0.2 },
  aircon: { s: 1, y: 2.5, out: 0.2 },                 // base of the unit above the ground; its back off the wall
  cafe: { s: 1, out: 0.72 },                           // table centre in front of a far house front
  cabinet: { fit: [1.24, 0.92, 0.42] },                // the dresser's carcass (src/town_rooms.js furnish)
  bench: { s: 0.9 }, chair: { s: 0.95 }, stool: { s: 1 }, drawers: { s: 0.62 },
  yard: { bins: 1, ladder: 1, broom: 1, bucket: 1 },
  fullDetail: 0.9,                                     // src/town_history.js detailOf above which everything is placed
});

const hash = (a, b) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };

// The models take Old Town's lamp and room light like every other finish (src/town_history.js townLamp).
export function townLit(mat) {
  if (!mat || mat.userData.townLit) return;
  mat.userData.townLit = true;
  withAO(mat, (mat.userData.aoKey || 'pbr') + '-town', (s) => {
    Object.assign(s.uniforms, TOWN_LAMP_U);
    s.fragmentShader = s.fragmentShader
      .replace('void main() {', lampDecl + '\nvoid main() {')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>' + lampGlow);
  });
}

// Places model `key` with its base centre at (x, y, z); false when the model is not there.
export function townModel(b, key, x, y, z, o = {}) {
  if (!hasProp(key)) return false;
  for (const m of propMaterials(key)) townLit(m);
  return placeProp(b, key, x, y, z, o) === true;
}
export const townHasModels = () => hasProp('town_cafe');
// The full share of the dressing (desktop High and above); tablet and Medium keep the door plants and the rooms.
export const townFull = () => detailOf(globalThis.__game?.qualityLevel) > TOWN_MODEL.fullDetail;

// A plant in its pot at (x, z): the big-leaved one in a clay bowl or the climber in an urn, by `seed`. The urn's
// plant is the heavy one (about 8,900 triangles against 1,600): tablet and Medium never draw it.
export function townPlant(b, M, x, y, z, seed, s = 1) {
  const P = TOWN_MODEL.plant, ry = hash(seed, 3) * 6.283;
  const big = townFull() && hash(seed, 7) < P.bigShare, k = (big ? P.a : P.b) * s * (0.88 + 0.24 * hash(seed, 11));
  const pot = big ? 'town_urn' : 'town_bowl';
  if (!townModel(b, pot, x, y, z, { s: k, ry })) return false;
  if (big) {
    townModel(b, 'town_urn_stem', x, y + P.stemA * k, z, { s: k, ry });
    townModel(b, 'town_urn_leaves', x, y + P.leafA * k, z, { s: k, ry });
  } else townModel(b, 'town_bowl_leaves', x, y + P.leafB * k, z, { s: k, ry });
  const top = (big ? 0.5 : 0.31) * k, r = 0.19 * k;
  b.add(M.surface('plaster', 0x4a3a2c), new THREE.CylinderGeometry(r, r, 0.02, 10).translate(x, y + top, z));
  return true;
}

// Plants either side of a door in wall `side` (its face at `face`, the door's centre at `along`).
function doorPlants(b, M, side, face, along, seed) {
  const P = TOWN_MODEL.plant, F = wallFace(b, side, face, along);
  for (const s of [-1, 1]) {
    if (hash(seed, s) < 0.3) continue;
    const [x, , z] = F.point(s * (P.beside + 0.1 * hash(seed, s * 5)), 0, P.out);
    townPlant(b, M, x, 0, z, seed * 3 + s);
    if (hash(seed, s * 9) < 0.4) { // a small clay pot beside it
      const [px, , pz] = F.point(s * (P.beside + 0.52), 0, P.out - 0.08);
      townModel(b, 'town_claypot', px, 0, pz, { s: 1.1, ry: seed });
    }
  }
}

// The doors of the enterable houses (src/map_town.js `doors`, in the m = 1 layout): [house, side, c].
const DOORS = [[0, '-z', 1.5], [0, '+x', 0], [0, '+z', -2], [1, '-z', -1.5], [1, '+x', 1], [2, '+z', -1], [2, '+x', 0.5], [3, '-z', 2], [3, '+x', 0]];
const FLIP = { '-x': '+x', '+x': '-x', '-z': '+z', '+z': '-z' };

function houseDoors(b, M) {
  for (const m of [1, -1]) for (const [k, side0, c] of DOORS) {
    const [hx, hz, w, d] = HOUSES[k], x = hx * m, z = hz * m, side = m > 0 ? side0 : FLIP[side0];
    const xs = side[1] === 'x', sg = side[0] === '+' ? 1 : -1;
    const face = xs ? x + sg * w / 2 : z + sg * d / 2, along = (xs ? z : x) + c * m;
    doorPlants(b, M, side, face, along, Math.round(Math.abs(x * 3 + z * 7)) + k + (m > 0 ? 0 : 20));
  }
}

// What the yards and the room tables hold (m = 1 layout, point-mirrored): bins and a step ladder in the corner of
// the walled yard, a broom and a bucket by the back door, a basket and pots on the table in the plaza house.
function yards(b, M, m) {
  const at = (x, z) => [x * m, z * m], turn = m > 0 ? 0 : Math.PI;
  let [x, z] = at(-47.05, 19.6);
  townModel(b, 'town_bins', x, 0, z, { s: TOWN_MODEL.yard.bins, ry: Math.PI / 2 + turn });
  [x, z] = at(-47.0, 27.9);
  townModel(b, 'town_ladder', x, 0, z, { s: TOWN_MODEL.yard.ladder, ry: 0.5 + turn });
  [x, z] = at(-46.2, 17.22);
  townModel(b, 'town_broom', x, 0.02, z, { s: 1, pre: [0.2, 0, 0], ry: turn });
  [x, z] = at(-43.6, 17.32);
  townModel(b, 'town_bucket', x, 0, z, { s: 1, ry: 1 + turn });
  [x, z] = at(-11.9, 18.1);
  if (townFull()) townModel(b, 'town_basket', x, 0.78, z, { s: 1.1, ry: 0.4 + turn }); // 8,200 triangles of wicker
  [x, z] = at(-11.0, 17.85);
  townModel(b, 'town_claypot', x, 0.78, z, { s: 0.8, ry: 1 });
}

// Beyond the depot fences (|x| 65 to 72, never reached): cars parked along the far blocks, bins and plants at
// their doors. Seen through the fence from the depots and down the main street.
function beyondFences(b, M, spawns) {
  const PAINT = [[0.74, 0.72, 0.66], [0.5, 0.12, 0.1], [0.2, 0.3, 0.44], [0.3, 0.36, 0.3]];
  for (const s of [-1, 1]) {
    [[-19, 0], [9.5, 1], [27, 2]].forEach(([z, k]) => {
      // not in the line from a spawn point straight out through the fence
      if (spawns.some((sz) => Math.abs(sz - z * s) < 2.6)) return;
      townCar(b, M, s * 70.4, z * s, Math.PI / 2 * s, PAINT[(k + (s > 0 ? 1 : 0)) % PAINT.length], k === 1 ? 'truck' : 'hatch');
    });
    townModel(b, 'town_bins', s * 71.4, 0, s * 3.2, { s: 1, ry: Math.PI / 2 });
    for (const [z, seed] of [[-22.6, 1], [-3.4, 2], [20.4, 3], [31.2, 4]]) townPlant(b, M, s * 71.62, 0, z * s, seed + (s > 0 ? 9 : 0), 1.1);
  }
}

// One far house front (src/props_town.js rowFronts: centre cx, width w, height h, its street face at `face`
// looking along -sz): an air-conditioning unit between two windows, a plant by the door, and in front of some a
// cafe table with its two chairs. All of it beyond the play boundary.
export function townRowDress(b, M, cx, w, h, face, sz, i) {
  if (!townHasModels() || !townFull()) return;
  const side = sz > 0 ? '-z' : '+z', A = TOWN_MODEL.aircon, x0 = cx - w / 2;
  if (h > 6 && w > 6.5 && i % 2 === 0) {
    const F = wallFace(b, side, face, x0 + 1.5 + 1.3 + (i % 3 === 0 ? 2.6 : 0)), [x, , z] = F.point(0, 0, A.out);
    townModel(b, i % 4 === 0 ? 'town_aircon_old' : 'town_aircon', x, A.y + 0.5, z, { s: A.s, ry: F.angle });
  }
  const door = wallFace(b, side, face, x0 + 1.5 + 2.6);
  if (i % 3 !== 1) { const [x, , z] = door.point(i % 2 ? 1.05 : -1.05, 0, TOWN_MODEL.plant.out); townPlant(b, M, x, 0, z, i * 13 + (sz > 0 ? 5 : 0)); }
  if (i % 3 === 1 && w > 7) {
    const [x, , z] = door.point(2.7, 0, TOWN_MODEL.cafe.out);
    townModel(b, 'town_cafe', x, 0, z, { s: TOWN_MODEL.cafe.s, ry: door.angle + Math.PI / 2 + (hash(i, 2) - 0.5) * 0.3 });
  }
}

// A closed block's wall (src/props_town.js closedBlock): an air-conditioning unit in the band between the ground
// and first-floor windows of the tall blocks, on the walls that do not carry a shop front.
export function townBlockDress(b, M, x, z, w, d, h, collide) {
  if (!townHasModels() || h < 6) return;
  const A = TOWN_MODEL.aircon, seed = Math.round(Math.abs(x * 3 + z * 5));
  for (const [side, len, along, at] of [['-x', d, z, x - w / 2], ['+x', d, z, x + w / 2], ['-z', w, x, z - d / 2], ['+z', w, x, z + d / 2]]) {
    const n = Math.max(1, Math.floor((len - 1) / 2.6));
    // plants by the block's street door (the middle bay of each wall)
    if (collide && townFull()) doorPlants(b, M, side, at, along - len / 2 + (len * ((n >> 1) + 0.5)) / n, seed + side.charCodeAt(0) + side.charCodeAt(1));
    if (n < 2 || !townFull() || hash(seed, side.charCodeAt(0) + side.charCodeAt(1)) < 0.45) continue;
    // between two window columns, in the band over the ground-floor heads
    const col = 1 + Math.floor(hash(seed, n) * (n - 1)), c = along - len / 2 + (len * col) / n;
    const F = wallFace(b, side, at, c), [px, , pz] = F.point(0, 0, A.out);
    townModel(b, hash(seed, col) < 0.4 ? 'town_aircon_old' : 'town_aircon', px, A.y + 0.32, pz, { s: A.s, ry: F.angle });
  }
}

// The dresser's carcass as the scanned cabinet (false: the caller builds its boxes), a chair or a stool beside it.
export function townDresser(F, y0, seed, span) {
  const b = F.base, T = TOWN_MODEL;
  const [x, , z] = F.point(0, 0, T.cabinet.fit[2] / 2 + 0.02);
  if (!townModel(b, 'town_cabinet', x, y0, z, { fit: T.cabinet.fit, ry: F.angle })) return false;
  if (span > 2.5) {
    const s = seed % 2 ? 1 : -1, [cx, , cz] = F.point(s * 1.05, 0, 0.3);
    if (seed % 3) townModel(b, 'town_chair', cx, y0, cz, { s: T.chair.s, ry: F.angle + s * 0.35 });
    else townModel(b, 'town_stool', cx, y0, cz, { s: T.stool.s, ry: seed });
  }
  return true;
}
// Upstairs beside the wardrobe: a painted bench under the picture, or a chest of drawers.
export function townBedroom(F, y0, seed, span) {
  if (span <= 2.3) return false;
  const b = F.base, T = TOWN_MODEL;
  if (seed % 2) { const [x, , z] = F.point(0.8, 0, 0.27); return townModel(b, 'town_bench', x, y0, z, { s: T.bench.s, ry: F.angle }); }
  const [x, , z] = F.point(0.85, 0, 0.3);
  return townModel(b, 'town_drawers', x, y0, z, { s: T.drawers.s, ry: F.angle });
}

// Everything that is placed from the map's plan. Tablet and Medium keep the door plants, the yards and the rooms and
// leave out the far strips, the cars behind the fences and the air-conditioning units (`full`).
export function townModels(b, M, spawns = []) {
  if (!townHasModels()) return;
  houseDoors(b, M);
  for (const m of [1, -1]) yards(b, M, m);
  if (townFull()) beyondFences(b, M, spawns);
}
