// Container port (large): a terminal on a mole between two quays. Two long sniping lanes along the
// quays, container blocks with tight alleys and climbable stacks, a gantry crane over a row of boxes,
// and an enterable cargo shed with mezzanines in the middle. Point-symmetric through the centre.
import { planeGeo, place } from './geo.js';
import { waterPlane, boundary, hut, car } from './prefabs.js';
import { crate, barrel, pallet, barrier, block, reel, cone, lampPost, stairs, catwalk, CONT } from './world.js';
import { tyreStack } from './props_site.js';
import { gantryCrane, shed } from './props_industrial.js';
import { placeProp } from './assets_props.js';
import { registryOf } from './destruct_registry.js';
import { stain, tyreMarks, bayNumber, paintMaterial, grate } from './props_decals.js';
import { cargoShed, quayEdge, ship, stack, flipDir, cargoBlock, craneDressing, liteTier } from './props_port.js';
import { fence } from './prefabs_large.js';
import { installTintRedirect, rustTint, wrapBuild, batchShadowCasters } from './map_opt.js';
import { setSurfaceWaterY } from './surface_detail.js';
import { SURFACE } from './config_surface.js';
import './port_sky.js';
import { currentVariety, tintColour, rustShare, variedContainer } from './port_containers.js';
import { installDents, portDetail } from './port_detail.js';
import { portScene } from './port_scene.js';
import { scanLayer } from './scan_layer.js';
import { portMaterials, boxLayer, plateLayer, weathered } from './port_real.js';

export const PORT = { minX: -68, maxX: 68, minZ: -46, maxZ: 46 };
const COLS = ['red', 'blue', 'green', 'ochre', 'grey', 'orange', 'teal', 'white'];
const col = (i) => COLS[((i % COLS.length) + COLS.length) % COLS.length];
const BLOCK_X = [[-45.5, CONT.L40], [-31.3, CONT.L40], [-20.5, CONT.L20]];
// stack heights per block row (z) and column (BLOCK_X); 0 leaves an open square
const NORTH = [[16.5, [2, 1, 3]], [21.5, [3, 0, 2]], [26.5, [1, 2, 1]]];
const SOUTH = [[-16.5, [1, 3, 0]], [-21.5, [2, 2, 1]], [-26.5, [3, 1, 2]]];
const CRANE_X = -36;

export const PORT_SPAWNS = [-34, -11, 11, 34];

export function buildPort(b, library, D) {
  const M = portMaterials(library); // the shared library with the port's scanned ground, concrete and steel
  setSurfaceWaterY(SURFACE.shoreline.portWaterY);
  // Every painted / corrugated piece of the port shares one vertex-tinted material per texture set:
  // the colour lives in the geometry's colour attribute and the rust share in aRust (same formula
  // as src/materials.js), so 40+ per-colour batches become two.
  const family = new Map();
  const origCorr = M.corr, origPaint = M.paint;
  let corrMat = null, paintMat = null;
  M.corr = (r, g, b, seed) => {
    const m = origCorr(r, g, b, seed);
    if (!family.has(m)) family.set(m, { corr: true, amt: 0.45 + 0.55 * Math.abs(Math.sin(r * 91.7 + g * 47.3 + b * 13.1)) });
    if (!corrMat) corrMat = scanLayer(rustTint(m), boxLayer({ lite: liteTier() }));
    return m;
  };
  M.paint = (r, g, b, o = {}) => {
    const m = origPaint(r, g, b, o);
    if (!family.has(m)) family.set(m, { corr: false, amt: 0.85 });
    if (!paintMat) paintMat = scanLayer(rustTint(m), plateLayer({ lite: liteTier() }));
    return m;
  };
  try {
    installTintRedirect(b, (mat) => {
      const f = family.get(mat);
      if (!f) return null;
      const v = liteTier() ? null : currentVariety();
      return { mat: f.corr ? corrMat : paintMat, color: weathered(tintColour([mat.color.r, mat.color.g, mat.color.b], v)), rust: rustShare(f.amt, v) };
    });
    if (!liteTier()) installDents(b);
    ground(b, M);
    boundary(b, PORT.minX, PORT.minZ, PORT.maxX, PORT.maxZ, 20);
    quayEdge(b, M, PORT.minX - 6, PORT.maxX + 6, PORT.maxZ, 1);
    quayEdge(b, M, PORT.minX - 6, PORT.maxX + 6, PORT.minZ, -1);
    cargoShed(b, M, 0, 0);
    const sym = (fn) => { fn(1); fn(-1); };
    sym((m) => {
      spawnYard(b, M, m);
      containerBlocks(b, M, m);
      craneRow(b, M, m);
      yard(b, M, m);
      lanes(b, M, m);
      apron(b, M, m);
      markings(b, M, D, m);
    });
    ship(b, M, -18, PORT.maxZ + 7, 168, 1, COLS);
    ship(b, M, 18, PORT.minZ - 7, 168, -1, COLS);
    landside(b, M);
    if (!liteTier()) portDetail(b, M);
    portScene(b);
  } finally {
    M.corr = origCorr; M.paint = origPaint;
  }
  wrapBuild(b, (group) => { batchShadowCasters(group, { cell: 48 }); });
}

// concrete apron and yard, asphalt on the two quay lanes, water beyond the quays
function ground(b, M) {
  const lane = M.lane;
  const strip = (mat, z0, z1) => b.add(mat, place(planeGeo(PORT.maxX - PORT.minX + 30, z1 - z0, 0, (z0 + z1) / 2), 0, 0, (z0 + z1) / 2));
  strip(M.floor, -46.6, -40); strip(lane, -40, -28); strip(M.floor, -28, 28); strip(lane, 28, 40); strip(M.floor, 40, 46.6);
  // flush kerb between lane and apron, in the apron's own concrete so it does not read as paint
  if (!liteTier()) for (const s of [-1, 1]) b.box(M.floor, 0, 0.012, s * 40, PORT.maxX - PORT.minX + 30, 0.024, 0.3, { collide: false });
  b.collider(-90, -8, -46.6, 90, 0, 46.6, { surface: 'concrete' });
  waterPlane(b, M, 1200, -2.1);
}

// Each spawn sits behind a box that hides it from the far end of the map.
function spawnYard(b, M, m) {
  PORT_SPAWNS.forEach((z, i) => variedContainer(b, M, -58 * m, z * m, { len: CONT.L20, axis: 'z', color: col(i * 3 + (m > 0 ? 0 : 1)), seed: 2 + i }));
  hut(b, M, -65 * m, 0, 3.2, 2.6, 2.4, m > 0 ? 0 : Math.PI);
  barrier(b, M, -60 * m, 22.5 * m, 3, 'z');
  barrier(b, M, -60 * m, -22.5 * m, 3, 'z');
  cone(b, M, -63 * m, 5 * m); cone(b, M, -63 * m, -5.5 * m);
  fence(b, M, -68.6 * m, -46, -68.6 * m, 46, 2.8);
}

function containerBlocks(b, M, m) {
  for (const [rows, s0] of [[NORTH, 0], [SOUTH, 5]]) {
    rows.forEach(([z, hs], r) => hs.forEach((n, c) => {
      if (n) stack(b, M, BLOCK_X[c][0] * m, z * m, 'x', BLOCK_X[c][1], n, [col(s0 + r * 3 + c), col(s0 + r + c * 2 + 4), col(s0 + r * 5 + c + 1)], 1 + r + c);
    }));
  }
  // north: stairs from the lane to a single box, up its roof to a bridge onto the double stack
  stairs(b, M, -48 * m, 31.36 * m, 0, CONT.H, flipDir('-z', m), { width: 1.4 });
  stairs(b, M, -43.04 * m, 26.5 * m, CONT.H, 2 * CONT.H, flipDir('+x', m), { width: 1.3 });
  catwalk(b, M, -39.4 * m, 26.5 * m, -37.4 * m, 26.5 * m, 2 * CONT.H, { width: 1.6, rails: ['-', '+'] });
  // south: the same idea from the other lane
  stairs(b, M, -31.3 * m, -31.36 * m, 0, CONT.H, flipDir('+z', m), { width: 1.4 });
  stairs(b, M, -28.84 * m, -26.5 * m, CONT.H, 2 * CONT.H, flipDir('+x', m), { width: 1.3 });
  catwalk(b, M, -25.2 * m, -26.5 * m, -23.53 * m, -26.5 * m, 2 * CONT.H, { width: 1.6 });
  // clutter in the alleys and the two open squares
  crate(b, M, -31.3 * m, 20.2 * m, 1.2); crate(b, M, -30 * m, 22.6 * m, 1.0, { ry: 0.3 }); crate(b, M, -31.2 * m, 20.4 * m, 0.9, { y: 1.2, ry: 0.2 });
  for (let i = 0; i < 3; i++) pallet(b, M, -33.6 * m, 22.2 * m, i * 0.145, i * 0.08);
  barrel(b, M, -28.4 * m, 20.6 * m, 'blue');
  crate(b, M, -20.5 * m, -17.4 * m, 1.2, { ry: 0.15 }); crate(b, M, -22 * m, -15.9 * m, 1.0);
  tyreStack(b, M, -18.6 * m, -15.9 * m, 4);
  barrel(b, M, -24.3 * m, 24 * m, 'teal');
  crate(b, M, -52.5 * m, 24 * m, 1.1); crate(b, M, -38.4 * m, -24 * m, 1.1, { ry: 0.4 });
  barrel(b, M, -16 * m, -24 * m, 'blue');
}

// rubber-tyred gantry over two rows of boxes with a walkable alley between them
function craneRow(b, M, m) {
  gantryCrane(b, M, CRANE_X * m, 0, { sill: 3.3, flushRail: true });
  if (!liteTier()) craneDressing(b, M, CRANE_X * m, 0, m);
  for (const lx of [-5, 5]) for (const lz of [-14, 14]) {
    const x = (CRANE_X + lx) * m, z = lz;
    b.collider(x - 0.45, 0, z - 0.45, x + 0.45, 23.8, z + 0.45, { surface: 'metal' });
  }
  stack(b, M, -38.5 * m, -6.1 * m, 'z', CONT.L40, 2, [col(1), col(4)], 3);
  stack(b, M, -38.5 * m, 6.1 * m, 'z', CONT.L40, 1, [col(6)], 5);
  stack(b, M, -33.5 * m, -6.1 * m, 'z', CONT.L40, 1, [col(3)], 2);
  stack(b, M, -33.5 * m, 6.1 * m, 'z', CONT.L40, 3, [col(0), col(2), col(7)], 4);
}

// open yard between the crane and the shed, and the strip behind the crane
function yard(b, M, m) {
  variedContainer(b, M, -24 * m, -9.4 * m, { len: CONT.L20, axis: 'x', color: 'white', seed: 3 });
  stack(b, M, -22.5 * m, 9.6 * m, 'x', CONT.L20, 2, [col(6), col(3)], 2);
  crate(b, M, -18 * m, 2.6 * m, 1.2); crate(b, M, -18.2 * m, 4 * m, 1.0, { ry: 0.2 }); crate(b, M, -18.1 * m, 3.2 * m, 1.0, { y: 1.2, ry: -0.2 });
  barrel(b, M, -26 * m, 1.5 * m, 'blue'); barrel(b, M, -26.6 * m, 2.1 * m, 'red');
  for (let i = 0; i < 4; i++) pallet(b, M, -20 * m, -3.5 * m, i * 0.145, i * 0.07);
  barrier(b, M, -28 * m, -3 * m, 3, 'z');
  block(b, M, -15.5 * m, -11 * m, 'x'); block(b, M, -17.1 * m, -11 * m, 'x');
  car(b, M, -27 * m, 7.5 * m, Math.PI / 2, [0.2, 0.22, 0.25], { lite: true }); // lite: port's triangle budget is spent
  variedContainer(b, M, -50 * m, 4 * m, { len: CONT.L20, axis: 'x', color: 'grey', seed: 5 });
  stairs(b, M, -50 * m, -0.86 * m, 0, CONT.H, flipDir('+z', m), { width: 1.4 });
  variedContainer(b, M, -48 * m, -7 * m, { len: CONT.L20, axis: 'z', color: 'blue', seed: 6 });
  reel(b, M, -53 * m, -2 * m, 'x'); reel(b, M, -44.5 * m, 9.5 * m, 'z');
  crate(b, M, -54 * m, 9 * m, 1.2); crate(b, M, -45 * m, -10.5 * m, 1.1, { ry: 0.3 });
}

// sparse hard cover down the two long quay lanes (sniper country)
const PORT_LANE_BARRIER_X = -50.7; // clear of the x = -48 stair stringer (-48.755)
function lanes(b, M, m) {
  barrier(b, M, PORT_LANE_BARRIER_X * m, 30.6 * m, 3, 'x'); block(b, M, -40.8 * m, 37.4 * m, 'x'); block(b, M, -39.2 * m, 37.4 * m, 'x');
  block(b, M, -31.6 * m, 33.4 * m, 'x'); block(b, M, -30 * m, 33.4 * m, 'x'); block(b, M, -30.8 * m, 33.4 * m, 'x', 0.8);
  crate(b, M, -22 * m, 38.4 * m, 1.2); crate(b, M, -20.8 * m, 38.6 * m, 1.0, { ry: 0.2 });
  block(b, M, -13.8 * m, 30.8 * m, 'x'); block(b, M, -12.2 * m, 30.8 * m, 'x'); reel(b, M, -6 * m, 36.5 * m, 'z'); tyreStack(b, M, -26.5 * m, 30 * m, 3);
  barrier(b, M, -52 * m, -37.2 * m, 3, 'x'); car(b, M, -42 * m, -34.5 * m, 0, [0.5, 0.52, 0.5], { covered: true, flip: m < 0 });
  block(b, M, -24 * m, -37.4 * m, 'x'); block(b, M, -22.4 * m, -37.4 * m, 'x');
  block(b, M, -12.8 * m, -33 * m, 'x'); block(b, M, -11.2 * m, -33 * m, 'x'); crate(b, M, -36.5 * m, -30.2 * m, 1.1);
  barrel(b, M, -5 * m, -38.6 * m, 'red');
}

// mooring apron along the quays: light towers, reels, a few drums
function apron(b, M, m) {
  for (const [x, z] of [[-56, 41.6], [-28, 41.6], [-56, -41.6], [-28, -41.6]]) lampPost(b, M, x * m, z * m, 13, (z > 0 ? -Math.PI / 2 : Math.PI / 2) + (m > 0 ? 0 : Math.PI));
  reel(b, M, -40 * m, 43 * m, 'x'); reel(b, M, -14 * m, -43 * m, 'x');
  barrel(b, M, -12 * m, 43.4 * m, 'blue');
  crate(b, M, -33 * m, -43.4 * m, 1.1); crate(b, M, -60 * m, 43 * m, 1.1);
}

function markings(b, M, D, m) {
  const yel = paintMaterial(D, 'yellow'), wht = paintMaterial(D, 'white');
  for (const z of [28.3, 39.7, -28.3, -39.7]) b.add(yel, place(planeGeo(64, 0.16, 0, 0), -34 * m, 0.006, z * m));
  for (let x = -60; x <= -4; x += 8) b.add(wht, place(planeGeo(3.2, 0.14, 0, 0), x * m, 0.006, 34 * m));
  for (let x = -60; x <= -4; x += 8) b.add(wht, place(planeGeo(3.2, 0.14, 0, 0), x * m, 0.006, -34 * m));
  const r = m > 0 ? -Math.PI / 2 : Math.PI / 2;
  [[-45.5, 13.8], [-31.3, 13.8], [-45.5, -13.8], [-31.3, -13.8]].forEach(([x, z], i) => bayNumber(b, i + (m > 0 ? 1 : 5), x * m, z * m, r));
  stain(b, -26 * m, 4 * m, 2.4, 0.4); stain(b, -44 * m, 34 * m, 2.0, 1.2); stain(b, -18 * m, -31 * m, 1.8, 2.1);
  tyreMarks(b, -40 * m, 12.5 * m, 18, 0.03 * m); tyreMarks(b, -20 * m, -34 * m, 22, 0.02 * m);
  // wear down the quay lane of this half: tyre tracks and oil spots
  if (!liteTier()) {
    for (const [x, z, len] of [[-52, 36.6, 14], [-30, 31.5, 18], [-12, 36.4, 10], [-44, 30.2, 12]]) tyreMarks(b, x * m, z * m, len, 0.02 * m, 1.7);
    for (const [x, z, s, r] of [[-40, 33, 2.2, 0.4], [-18, 37, 1.8, 1.3], [-58, 30.5, 2.0, 2.2]]) stain(b, x * m, z * m, s, r);
  }
  { const reg = registryOf(b), draw = () => placeProp(b, 'jerrycan', -18.1 * m, 2.2, 3.2 * m, { s: 1, ry: 0.7 * m }); if (reg) reg.decor('can', reg.capture(draw)); else draw(); }
  yardMarkings(b, yel, wht, m);
}

// The concrete yard: yellow runway lines either side of the crane rails, a dashed walkway from the
// spawn yard to the shed door, drain grates along the aisles and oil under the crane and the stacks.
function yardMarkings(b, yel, wht, m) {
  const X = (x) => x * m, Z = (z) => z * m;
  for (const z of [-14.75, -13.25, 13.25, 14.75]) b.add(yel, place(planeGeo(34, 0.12, 0, 0), X(-31), 0.007, Z(z)));
  for (const z of [-2.2, 2.2]) for (let x = -54; x <= -17; x += 3) b.add(wht, place(planeGeo(1.6, 0.12, 0, 0), X(x), 0.007, Z(z)));
  for (const x of [-52, -40, -28, -18]) { grate(b, X(x), Z(5.6), 0.9, 0.45); grate(b, X(x + 4), Z(-5.6), 0.9, 0.45); }
  grate(b, X(-36), Z(21), 0.6, 0.6); grate(b, X(-36), Z(-21), 0.6, 0.6);
  for (const [x, z, s, r] of [[-31.2, 14.2, 2.0, 0.3], [-40.8, -13.6, 1.7, 1.1], [-46, 6, 1.5, 2.0], [-21, -6.5, 2.2, 0.7], [-33, -21, 1.6, 0.2], [-50, -18, 1.9, 1.4]]) {
    stain(b, X(x), Z(z), s, r, 0.009);
  }
  tyreMarks(b, X(-36), Z(0), 24, Math.PI / 2, 2.4, 0.011);
}

// beyond the gates: stacks, sheds and tanks (visual only)
function landside(b, M) {
  let k = 0;
  for (const s of [-1, 1]) {
    for (const z of [-36, -22, -8, 8, 22, 36]) {
      const n = 1 + ((k * 7 + 3) % 3);
      for (let y = 0; y < n; y++) cargoBlock(b, M, s * 74 + (y % 2) * 0.1, z, 'z', CONT.L40, 1, col(k + y * 3), y * CONT.H);
      k++;
    }
    // gable end toward the port, so the door side (and its shutter models) faces away
    shed(b, M, s * 104, -20, 26, 44, 12, { color: [0.6, 0.62, 0.64], rise: 2.6, ry: s > 0 ? -Math.PI / 2 : Math.PI / 2 });
    shed(b, M, s * 100, 30, 22, 36, 10, { color: [0.56, 0.44, 0.34], rise: 2, ry: s > 0 ? -Math.PI / 2 : Math.PI / 2 });
  }
}
