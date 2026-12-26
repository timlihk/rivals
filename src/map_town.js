// Old town (large): a main street, two cross streets and a plaza with a fountain, eight enterable
// two-storey houses (shoot from the windows, fight up the stairs), walled courtyards, a church, parked
// cars and street barricades. Point-symmetric through the fountain.
import { planeGeo, place } from './geo.js';
import { boundary, car as parkedCar, stoneWall } from './prefabs.js';
import { crate, pallet, barrier, block } from './world.js';
import { tyreStack } from './props_site.js';
import { shadeSail } from './town_shade.js';
import { townLife } from './town_life.js';
import { piazza, townBarrel, marketExtras, townBin, townBench } from './town_piazza.js';
import { hills, orchardPlanter } from './town_landscape.js';
import { houseTrim, streetLantern } from './town_facades.js';
import { marketStall } from './town_market.js';
import { townMaterials } from './town_surface.js';
import { church } from './town_monuments.js';
import { fountain } from './town_fountain.js';
import { stain, tyreMarks } from './props_decals.js';
import { fence } from './prefabs_large.js';
import { townSandbags } from './town_sandbags.js';
import { house, closedBlock, rowFronts } from './props_town.js';
import { kerb } from './props_street.js';
import { townSignPost } from './town_signpost.js';
import { townFoot } from './step_ground.js';
import { settleTexture } from './town_settle.js';
import { LAMPS, HOUSES } from './town_history.js';
import { registryOf } from './destruct_registry.js';
import { tintFamilies } from './town_tint.js';
import { townCar } from './town_cars.js';
import { archedGate, GATE_PAINT } from './town_gates.js';
import { facade } from './town_shapes.js';
import { townGeoFinish, geoRich } from './town_geo.js';
import { spawnWalls } from './town_spawn_walls.js';
import { flushTownFlora } from './town_trees.js';
import { townModels } from './town_models.js';
import { paneShell } from './vehicle_models.js';

// Cars that are driven: road dust and a little spray, sound glass, no plates to read.
const DRIVEN = { story: 'dusty', age: 0.3, rust: 0, primer: null, flat: -1, blocks: -1, broken: [], crazed: [], dents: false, lit: 0 };
// The collider is the shared prefab's own (taken through a builder that drops its drawing); the vehicle drawn in
// it is Town's. o.truck: the three-wheel truck; o.turn: nose the other way.
const colliderOnly = (b, got) => ({ collider: (...c) => (got.col = b.collider(...c)), add() {}, box() {}, proceduralProps: true });
function car(b, M, x, z, ry, rgb, o = {}) {
  const got = {};
  parkedCar(colliderOnly(b, got), M, x, z, ry, rgb, { ...o, covered: false, noPlate: true, look: DRIVEN });
  // the modelled hatchback where the page has it: a shot that stops on the box goes on for its glass
  paneShell(got.col, townCar(b, M, x, z, ry + (o.turn ? Math.PI : 0), rgb, o.truck ? 'truck' : 'hatch', true));
}

const GULLY = { w: 0.46, d: 0.3, bars: 6 };
const LANE_GAP = [20.5, 29.5]; // |x| of the house ends either side of a lane where it leaves town
export const TOWN = { minX: -64, maxX: 64, minZ: -44, maxZ: 44 };
export const TOWN_SPAWNS = [-34, -12, 12, 34];

export function buildTown(b, base) {
  const M = townMaterials(base);
  tintFamilies(b);
  b.batchCell = 32;
  b.proceduralProps = true;
  const P = palette(M);
  ground(b, M);
  kerbs(b, P);
  piazza(b,M);
  boundary(b, TOWN.minX, TOWN.minZ, TOWN.maxX, TOWN.maxZ, 20);
  fountain(b, M, 0, 0, 2.4);
  const sym = (fn) => { fn(1); fn(-1); };
  sym((m) => {
    houses(b, M, P, m);
    spawnDepot(b, M, m);
    westBlocks(b, M, m);
    innerBlocks(b, M, P, m);
    streets(b, M, m);
  });
  skyline(b, M, P);
  hills(b, M);
  townLife(b, M);
  shadeSail(b,M);
  townModels(b, M, TOWN_SPAWNS);
  flushTownFlora(b);
  townGeoFinish(b, M);
  settleTexture(b.colliders, TOWN);
}

function palette(M) {
  return {
    walls: [0xf7e4b8,0xe1aa80,0xd0d3bc,0xdeaf95].map(c => M.surface('limewash',c)),
    trim: M.darkWood, roof: M.roof, flatRoof: M.dressed,
    stoneWall: M.stone, brick: M.brick, kerb: M.stone,
    shutters: [0x819080,0x758a91,0x967466].map(c => M.surface('joinery',c)),
  };
}

// Setts on the carriageways, flagstones on the pavements and ashlar kerbs between them.
function ground(b, M) {
  const R = (mat, x0, z0, x1, z1) => b.add(mat, place(planeGeo(x1 - x0, z1 - z0, (x0 + x1) / 2, (z0 + z1) / 2), (x0 + x1) / 2, 0, (z0 + z1) / 2));
  R(M.asphalt, -90, -5, -10, 5); R(M.asphalt, 10, -5, 90, 5);
  for (const s of [-1, 1]) {
    const zA = s > 0 ? 5 : -56, zB = s > 0 ? 56 : -5;
    R(M.asphalt, -29, zA, -21, zB); R(M.asphalt, 21, zA, 29, zB);
    R(M.floor, -90, zA, -29, zB); R(M.floor, -21, zA, -10, zB); R(M.floor, 10, zA, 21, zB); R(M.floor, 29, zA, 90, zB);
    R(M.floor, -10, s > 0 ? 14 : -56, 10, s > 0 ? 56 : -14);
  }
  R(M.cobble, -10, -14, 10, 14);
  b.collider(-100, -8, -60, 100, 0, 60, { surface: 'concrete', footAt: townFoot });
}

// raised kerbs (0.12 m, one collider per run) along every street edge inside the walls
function kerbs(b, P) {
  for (const z of [-5.13, 5.13]) for (const [x0, x1] of [[-64, -55.45], [-54.55, -29], [-21, -10], [10, 21], [29, 54.55], [55.45, 64]]) kerb(b, P.kerb, 'x', z, x0, x1);
  for (const x of [-28.87, -21.13, 21.13, 28.87]) for (const [z0, z1] of [[-44, -5.26], [5.26, 44]]) kerb(b, P.kerb, 'z', x, z0, z1);
}

// eight houses: four layouts, each mirrored
function houses(b, M, P, m) {
  const look = [ // per layout: parapet, shutters, door canopy, balconies; layout 1 is ashlar stone
    { parapet: 0.8, shutter: P.shutters[0], canopy: [0.55, 0.16, 0.12], balconies: [{ side: '-z', c: -2.5 }] },
    { parapet: 1.2, shutter: null, canopy: null, balconies: [{ side: '+x', c: -2 }], stone: true },
    { parapet: 0.6, shutter: P.shutters[1], canopy: [0.2, 0.32, 0.5], balconies: [{ side: '+z', c: 2.5 }] },
    { parapet: 1.0, shutter: P.shutters[2], canopy: null, balconies: [{ side: '-z', c: -2.5 }] },
  ];
  const H = (x, z, w, d, k, doors) => {
    house(b, M, x * m, z * m, w, d, {
    ...look[k], mat: look[k].stone ? P.stoneWall : P.walls[(k + (m > 0 ? 0 : 2)) % 4], trim: P.trim, m, doors, stair: 'w', chimney: P.brick,
    });
    houseTrim(b,M,x*m,z*m,w,d,m,k);
  };
  const doors = [
    [{ side: '-z', c: 1.5 }, { side: '+x', c: 0 }, { side: '+z', c: -2 }],
    [{ side: '-z', c: -1.5 }, { side: '+x', c: 1 }],
    [{ side: '+z', c: -1 }, { side: '+x', c: 0.5 }],
    [{ side: '-z', c: 2 }, { side: '+x', c: 0 }],
  ];
  HOUSES.forEach(([x, z, w, d], k) => H(x, z, w, d, k, doors[k]));
  // furniture: crates and a table for cover inside, a few on the upper floors
  crate(b, M, -40 * m, 15.8 * m, 1.0); crate(b, M, -46.5 * m, 34.5 * m, 0.9, { y: 3.2 }); crate(b, M, -37.5 * m, -13.5 * m, 1.1);
  crate(b, M, -12 * m, 22.6 * m, 1.0, { y: 3.2, ry: 0.3 }); crate(b, M, -42 * m, 10.2 * m, 0.8, { y: 3.2 });
  b.box(M.wood, -11.5 * m, 0.75, 18 * m, 1.6, 0.06, 0.9, { surface: 'wood' });
  for (const sx of [-0.72, 0.72]) for (const sz of [-0.37, 0.37]) {
    b.box(M.wood, -11.5 * m + sx, 0.36, 18 * m + sz, 0.06, 0.72, 0.06, { collide: false });
  }
}

// Each spawn waits behind the depot wall, which hides it from the far end; three gates lead into town.
function spawnDepot(b, M, m) {
  for (const [z0, z1] of [[-44, -26], [-21, -3], [3, 21], [26, 44]]) stoneWall(b, M, -55 * m, ((z0 + z1) / 2) * m, z1 - z0, 2.6, 'z');
  // Where the sunlit pavement's long view ends on the depot wall there is a yard gate: oxblood timber leaves in
  // an arched stone opening (drawn on the face). A sunlit figure 60 m off is paler than it, a shaded one darker
  // than the stone round it.
  archedGate(facade(b, (-55 + 0.452) * m, -7.5 * m, m * Math.PI / 2), M, 1.3, 1.12, GATE_PAINT.oxblood);
  car(b, M, -60.2 * m, 23.5 * m, 0, [0.2, 0.3, 0.44]);
  car(b, M, -60.5 * m, -23.2 * m, 0, [0.36, 0.5, 0.52], { truck: true, turn: m < 0 });
  crate(b, M, -62.5 * m, 0.8 * m, 1.2); crate(b, M, -62.6 * m, -0.6 * m, 1.0, { ry: 0.3 });
  tyreStack(b, M, -57.6 * m, 40 * m, 3); pallet(b, M, -62 * m, -40 * m, 0, 0.2);
  fence(b, M, -64.6 * m, -44, -64.6 * m, 44, 2.4);
  spawnWalls(b, M, m, geoRich());
}

// courtyards and gardens of the outer houses, plus the lane by the depot wall
function westBlocks(b, M, m) {
  const W = (x, z, len, h, axis) => stoneWall(b, M, x * m, z * m, len, h, axis, { t: 0.6 });
  // walled yard behind the first house: gates to the north and east
  W(-47.7, 22.95, 11.3, 2.2, 'z'); W(-38.3, 18.9, 3.2, 2.2, 'z'); W(-38.3, 26.6, 4.2, 2.2, 'z');
  W(-46, 28.7, 4.6, 2.2, 'x'); W(-39.6, 28.7, 3.2, 2.2, 'x');
  car(b, M, -44 * m, 23.4 * m, Math.PI / 2, [0.5, 0.1, 0.08], { turn: m < 0 });
  crate(b, M, -40.2 * m, 21 * m, 1.1); townBarrel(b, M, -40 * m, 25.6 * m, 'red');
  // garden south of the third house: low walls to crouch behind
  W(-41, -24, 9, 1.0, 'x'); W(-46.2, -29, 9.4, 1.0, 'z'); W(-36.5, -32.6, 5, 1.0, 'x');
  closedBlock(b, M, -40.5 * m, -38.6 * m, 7, 5, 2.8, M.wood, M.paint(0.3, 0.32, 0.34));
  townBarrel(b, M, -34.6 * m, -27 * m, 'blue'); crate(b, M, -44.2 * m, -21.5 * m, 1.0, { ry: 0.5 });
  // lane between the depot wall and the houses
  barrier(b, M, -51.4 * m, 7.35 * m, 3, 'z'); crate(b, M, -52 * m, -28 * m, 1.2); crate(b, M, -50.8 * m, -28.4 * m, 0.9, { ry: 0.4 });
  block(b, M, -51.8 * m, 30 * m, 'z'); block(b, M, -51.8 * m, 31.6 * m, 'z');
}

// church, the block behind the plaza house, the market stalls
function innerBlocks(b, M, P, m) {
  church(b, M, -10.5 * m, -32 * m, 12, 10, 8, m);
  closedBlock(b, M, -15.5 * m, 36 * m, 11, 12, 9.6, P.walls[(m > 0 ? 1 : 3)], P.flatRoof, true, P.brick);
  closedBlock(b, M, -5 * m, 35 * m, 8, 8, 6.4, P.stoneWall, P.flatRoof, true, P.brick);
  for (const [x,z,kind] of [[-7,-10.5,0],[-2.5,-10.5,1],[-7,10.5,2]]) {
    marketStall(b,M,x*m,z*m,kind);
    marketExtras(b,M,x*m,z*m,kind);
    crate(b, M, x * m + 0.6, z * m, 0.9); crate(b, M, x * m - 0.7, z * m + 0.2, 0.8, { ry: 0.4 });
  }
  townBarrel(b, M, -4.3 * m, -12.6 * m, 'wine'); crate(b, M, -10.45 * m, 12.8 * m, 0.8);
  townSandbags(b, M, -16 * m, 11 * m, 3.4, 'x');
  block(b, M, -17 * m, -10 * m, 'x'); block(b, M, -15.4 * m, -10 * m, 'x');
}

// parked cars, barricades, lamps and markings on the streets
function streets(b, M, m) {
  car(b, M, -35 * m, 3.6 * m, 0, [0.12, 0.3, 0.2], { turn: m < 0 });
  car(b, M, -18 * m, -3.6 * m, 0, [0.62, 0.6, 0.55], { turn: m > 0 });
  car(b, M, -25 * m, 32 * m, Math.PI / 2, [0.66, 0.6, 0.46], { truck: true, turn: m > 0 });
  car(b, M, -24.4 * m, -36 * m, Math.PI / 2, [0.2, 0.32, 0.5]);
  townSandbags(b, M, -26.2 * m, -12 * m, 3.6, 'x');
  townSandbags(b, M, -46 * m, -1.6 * m, 3.2, 'x');
  barrier(b, M, -23 * m, 19.5 * m, 3, 'x');
  block(b, M, -27.6 * m, 44 * m - 2 * m, 'x');
  crate(b, M, -30.4 * m, -3.8 * m, 1.1); townBarrel(b, M, -29.6 * m, 4.2 * m, 'red');
  furniture(b, M, m);
  gullies(b, M, m);
  for (const x of [-52, -36, -20]) {
    streetLantern(b, M, x * m, 5.5 * m, 7);
    streetLantern(b, M, (x + 8) * m, -5.5 * m, 7);
  }
  stain(b, -35 * m, 2.2 * m, 2.2, 0.3); stain(b, -25.5 * m, 26 * m, 1.8, 1.0); tyreMarks(b, -40 * m, -2 * m, 16, 0.04 * m);
}

// Cast-iron gully grates set flush in the gutters (drawn only: 12 mm proud, nothing to trip on).
function gullies(b, M, m) {
  const grate = (x, z, alongX) => {
    const w = alongX ? GULLY.w : GULLY.d, d = alongX ? GULLY.d : GULLY.w;
    b.box(M.iron, x, 0.008, z, w + 0.06, 0.016, d + 0.06, { collide: false });
    for (let k = 0; k < GULLY.bars; k++) {
      const o = ((k + 0.5) / GULLY.bars - 0.5) * GULLY.w;
      b.box(M.iron, x + (alongX ? o : 0), 0.02, z + (alongX ? 0 : o), alongX ? 0.022 : w, 0.012, alongX ? d : 0.022, { collide: false });
    }
  };
  for (const x of [-17, -33, -47]) for (const s of [-1, 1]) grate(x * m, s * 4.72 * m, true);
  for (const z of [11, 26, 39]) for (const x of [-21.5, -28.5]) grate(x * m, z * m, false);
}

// benches, bins, planters and street signs on the pavements and round the plaza
function furniture(b, M, m) {
  townBench(b, M, -5 * m, 6.2 * m, 'x'); townBench(b, M, -12.5 * m, -7.5 * m, 'z');
  for (const [x, z] of [[-12, 6.3], [-30.6, 6.4], [-47.5, -6.3], [-20.55, 29.45]]) townBin(b, M, x * m, z * m);
  for (const [x, z] of [[-9, -6.4], [-21.8, 9], [-9, 13]]) orchardPlanter(b,M,x*m,z*m,Math.abs(Math.round(x*15+z*28+m*21)));
  townSignPost(b, M, -20.5 * m, 6.2 * m, 'piazza'); townSignPost(b, M, -29.5 * m, -6.2 * m, 'via2');
}

// house fronts beyond the north and south edges, closed blocks behind the depots
function skyline(b, M, P) {
  // Whitewashed garden walls close the four alleys behind the depot walls, just outside the play boundary, each
  // with a bracket lamp (its light: LAMPS.alley). A figure at the end of an alley, which lies in the depot
  // wall's shade, stands against the lit wall.
  const A = LAMPS.alley, reg = registryOf(b);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const face = sz * (A.z + 0.5);
    b.box(M.whitewash, sx * 54, 1.7, face + sz * 0.25, 20, 3.4, 0.5, { collide: false });
    b.box(M.roof, sx * 54, 3.47, face + sz * 0.25, 20.2, 0.14, 0.72, { collide: false });
    b.box(M.iron, sx * A.x, A.y + 0.3, face - sz * 0.03, 0.12, 0.3, 0.06, { collide: false });
    b.box(M.iron, sx * A.x, A.y + 0.36, face - sz * 0.26, 0.03, 0.03, 0.5, { collide: false });
    b.box(M.iron, sx * A.x, A.y + 0.2, sz * A.z, 0.3, 0.05, 0.3, { collide: false });
    const drawAlley = () => b.box(M.lampLit, sx * A.x, A.y + 0.06, sz * A.z, 0.2, 0.24, 0.2, { collide: false });
    if (reg) reg.decor('lampFit', reg.capture(drawAlley)); else drawAlley();
  }
  // The two lanes run on out of town between the rows as pale dust roads (src/town_horizon.js), so a figure at
  // a lane's end stands against bright ground and haze.
  const runs = [[-96, -LANE_GAP[1]], [-LANE_GAP[0], LANE_GAP[0]], [LANE_GAP[1], 96]];
  runs.forEach(([x0, x1], k) => {
    rowFronts(b, M, x0, x1, 50, 9, P.walls, P.roof, 1 + k * 3, P.brick);
    rowFronts(b, M, x0, x1, -50, 9, P.walls, P.roof, 4 + k * 3, P.brick);
  });
  for (const s of [-1, 1]) for (const [z, w, d, h] of [[-30, 12, 16, 9.6], [-8, 10, 14, 6.4], [14, 12, 12, 12.8], [36, 10, 16, 6.4]]) {
    closedBlock(b, M, s * (72 + w / 2), z * s, w, d, h, P.walls[(z + 40) % 4 | 0], P.flatRoof, false, P.brick);
  }
}
