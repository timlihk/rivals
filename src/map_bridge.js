// Bridge: a wide road deck between two steel arch trusses, with a stalled convoy for cover.
import { planeGeo, place } from './geo.js';
import { waterPlane, boundary, guardrail, truss, pylon, car } from './prefabs.js';
import { container, crate, barrel, catwalk, stairs, lampPost, barrier, block, CONT } from './world.js';
import { deckDetail, approachDetail, footbridgeDressing, stairDressing, riverBanks, officeBlock, tint } from './props_bridge.js';
import { stain, tyreMarks, paintMaterial } from './props_decals.js';
import { boxTruckSmart as boxTruck } from './vehicle_real_hook.js';
import { setSurfaceWaterY } from './surface_detail.js';
import { SURFACE } from './config_surface.js';
import { trussMembers, overheadBracing, trussZ, nodeX as tieX, nodeTop } from './bridge_truss.js';
import { portalSigns, laneArrows } from './bridge_signs.js';
import { stay, pylonDetail, trussLamps } from './bridge_stays.js';
import { bridgeScene } from './bridge_scene.js';
import { topRail, footwayCovers, chordConduit, gussetBolts, asphaltPatches, gutterGrime } from './bridge_deck.js';
import { riverPiers, underDeck } from './bridge_under.js';
import { officeExtras } from './bridge_skyline.js';
import { BRIDGE_GEO } from './config_bridge_geo.js';
import './bridge_sky.js';
import { bridgeMaterials } from './bridge_real.js';

export const BRIDGE = { minX: -32, maxX: 32, minZ: -13, maxZ: 13 };
const TIES = BRIDGE_GEO.ties;
const BRIDGE_CABLES = Object.freeze({
  pylonX: 37, pylonTopY: 26, legZ: 2.4,
  trussX0: -34, trussX1: 34, trussPanels: 14, archH: 9, archBaseY: 1.2, chordY: 1.0,
  lowerNode: 6, upperNode: 3, lowerR: 0.09, upperR: 0.07, gusset: 0.46,
});

export function buildBridge(b, library, D) {
  const M = bridgeMaterials(library); // the shared library with the bridge's scanned steel, road, concrete and banks
  setSurfaceWaterY(SURFACE.shoreline.bridgeWaterY);
  const W = 13;
  const steel = M.paint(0.42, 0.16, 0.1);
  b.add(tint(M.asphalt, 1.16, 1.15, 1.13), place(planeGeo(64, 2 * W, 0, 0), 0, 0, 0)); // weathered, lighter deck
  b.collider(-32, -8, -W, 32, 0, W, { surface: 'concrete' });
  for (const s of [-1, 1]) {
    b.box(M.wall, 0, 0.075, s * (W - 1.1), 64, 0.15, 2.2, { surface: 'concrete', c: 0.02 });
    guardrail(b, M, -32, s * (W - 0.12), 32, s * (W - 0.12), { y: 0.15 });
    truss(b, M, -34, 34, trussZ(W, s), 9, steel);
    trussMembers(b, M, steel, trussZ(W, s));
  }
  topRail(b, M, 64);
  footwayCovers(b, M, W);
  chordConduit(b, M, W);
  gussetBolts(b, M, W);
  asphaltPatches(b, M);
  gutterGrime(b, W, W - 2.2);
  bridgeScene(b);
  trussLamps(b, M, W, BRIDGE_GEO.truss.zOff);
  boundary(b, -32, -W, 32, W, 5);

  // kerbs, gutters, expansion joints and worn lane markings
  deckDetail(b, M, D, W, W - 2.2);
  laneArrows(b, paintMaterial(D, 'white'));
  approachDetail(b, M, D, W, W - 2.2);

  // structure above and below the deck: overhead ties, knee braces and plan bracing on the arch nodes
  const ties = overheadBracing(b, M, steel, W);
  for (const i of [ties[0], ties[ties.length - 1]]) portalSigns(b, tieX(i), nodeTop(i) - TIES.size / 2 - TIES.portalDepth, Math.sign(tieX(i)));
  underDeck(b, M, W);
  const C = BRIDGE_CABLES, tSpan = C.trussX1 - C.trussX0;
  const nodeX = (i) => C.trussX0 + tSpan * (i / C.trussPanels);
  const archY = (i) => C.archBaseY + C.archH * Math.sin(Math.PI * i / C.trussPanels);
  for (const dir of [-1, 1]) {
    const px = dir * C.pylonX;
    pylon(b, M, px, 0, 27, -14);
    pylonDetail(b, M, px, C.legZ, 27, -14);
    const lowX = dir * Math.abs(nodeX(C.lowerNode)), hiX = dir * Math.abs(nodeX(C.upperNode)), hiY = archY(C.upperNode);
    for (const s of [-1, 1]) {
      const tz = s * (W + 0.9);
      stay(b, M, [px, C.pylonTopY, s * C.legZ], [lowX, C.chordY, tz], C.lowerR);
      stay(b, M, [px, C.pylonTopY, s * C.legZ], [hiX, hiY, tz], C.upperR);
      b.box(steel, lowX, C.chordY, tz, C.gusset, C.gusset, C.gusset, { collide: false, c: 0.02 });
      b.box(steel, hiX, hiY, tz, C.gusset, C.gusset, C.gusset, { collide: false, c: 0.02 });
    }
  }
  waterPlane(b, M, 1400, -14);
  riverPiers(b, M);
  b.box(M.wall, 0, -0.7, 0, 68, 1.2, 2 * W + 2.4, { collide: false, c: 0.05 });

  // the banks the bridge joins (stone revetment, rolling ground, approach roads) and a skyline
  riverBanks(b, M);
  // [x, z, width, height, depth, seed]: the seed picks the kind of front, its colour and its bay (src/bridge_facade.js)
  for (const [x, z, w, h, d, seed] of [[-72, -34, 18, 22, 16, 1], [-98, 22, 24, 30, 20, 2], [-62, 44, 14, 16, 14, 3], [76, -28, 20, 26, 18, 4], [102, 32, 26, 34, 22, 5], [64, 48, 16, 18, 14, 6], [-126, -60, 30, 40, 24, 7], [130, -70, 26, 46, 26, 8], [118, 80, 22, 28, 20, 9]]) {
    officeBlock(b, M, x, z, w, h, d, seed);
    officeExtras(b, M, x, z, w, h, d, seed, Math.round(x + z));
  }

  // pedestrian overpass across the carriageway
  catwalk(b, M, 0, -6, 0, 6, 3.0, { width: 2.0 });
  stairs(b, M, 0, -10.2, 0, 3.0, '+z', { width: 1.4 });
  stairs(b, M, 0, 10.2, 0, 3.0, '-z', { width: 1.4 });
  footbridgeDressing(b, M, 0, -6, 6, 3.0, 2.0);
  stairDressing(b, M, 0, -10.2, 0, 3.0, '+z', 1.4);
  stairDressing(b, M, 0, 10.2, 0, 3.0, '-z', 1.4);

  const sym = (fn) => { fn(1); fn(-1); };
  sym((m) => {
    car(b, M, -14 * m, -5 * m, 0, [0.45, 0.08, 0.07]);
    car(b, M, -9 * m, 6.5 * m, Math.PI / 2, [0.1, 0.22, 0.36], { covered: true, flip: m < 0 });
    car(b, M, -22 * m, 4.5 * m, 0, [0.62, 0.6, 0.55]);
    car(b, M, -4.5 * m, -9 * m, 0, [0.12, 0.3, 0.2], { covered: true, flip: m < 0 });
    stain(b, -14 * m, -4.4 * m, 2.4, 0.3);
    stain(b, -22.5 * m, 5 * m, 1.8, 1.4);
    tyreMarks(b, -18 * m, -5.2 * m, 12, 0.08 * m, 1.5);
    boxTruck(b, M, -19 * m, -1.5 * m, { axis: 'z', dir: m, seed: 4 }); // same collider as the 20 ft container it replaced
    barrier(b, M, -13 * m, 1.5 * m, 3, 'x');
    barrier(b, M, -25 * m, -6 * m, 3, 'z');
    block(b, M, -7 * m, 0.5 * m, 'x');
    crate(b, M, -16 * m, 9.5 * m, 1.1);
    crate(b, M, -27 * m, 9 * m, 1.0, { ry: 0.3 });
    barrel(b, M, -11.5 * m, -10.38 * m, 'red');
    barrel(b, M, -12.3 * m, -10.42 * m, 'blue');
    lampPost(b, M, -30.5 * m, -11.6 * m, 8, m > 0 ? -1.57 : 1.57, 0.15);
    lampPost(b, M, -30.5 * m, 11.6 * m, 8, m > 0 ? 1.57 : -1.57, 0.15);
  });
}