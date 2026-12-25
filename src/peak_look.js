// Material palette for The Peak and the lift(b, y) adapter for shared props placed on upper levels.
import * as THREE from 'three';
import { withAO } from './materials.js';
import { tint } from './material_tint.js';
import { propMaterials } from './hk_props.js';
import {
  dryGranitePlaza,
  dryGraniteBand,
  dryTrailWalk,
  weatheredAsphalt,
  stainedRetainWall,
  masonryWall,
  paintedRailing,
  kioskBoarding,
  canopyMetal,
  rockCutMaterial,
  slopeNettingMaterial,
  harbourWaterMaterial,
} from './peak_materials.js';
import { canopyHillMaterial, cityFacadeMaterial } from './peak_far_mats.js';
import { addIndoorLamps } from './peak_indoor.js';
import { stonePanel, ceilingTile, interiorStone, platformTile, boardSoffit, rooflight, glazing, shopRoom, ironwork, tactilePaving, settPaving } from './peak_arch_mats.js';
import { signMaterial } from './peak_signs.js';
import { catchMesh } from './peak_catch_fence.js';
import { peakPosterMaterial } from './peak_interior.js';

const caches = new WeakMap();
const cacheOf = (M, lean) => { let by = caches.get(M); if (!by) caches.set(M, by = new Map()); return by; };
const srgb = (r, g, b) => new THREE.Color().setRGB(r, g, b, THREE.SRGBColorSpace);

export function peakMaterials(M) {
  const lean = ['low', 'tablet'].includes(globalThis.__game?.qualityLevel);
  const cache = cacheOf(M, lean);
  if (cache.has(lean)) return cache.get(lean);
  const paint = (r, g, b, rough = 0.62, metal = 0.06) =>
    withAO(new THREE.MeshStandardMaterial({ color: srgb(r, g, b), roughness: rough, metalness: metal }), 'simple');

  const vehBody = withAO(new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: 0.34, metalness: 0.24,
  }), 'pk-veh-body');
  vehBody.name = 'Peak Vehicle Body';

  const vehGlass = withAO(new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: 0.08, metalness: 0.85, transparent: true, opacity: 0.62,
  }), 'pk-veh-glass');
  vehGlass.name = 'Peak Vehicle Glass';
  vehGlass.userData.noShadow = true;
  // breakable again (round 6): the page without packs builds these vehicles for both players, and where the models
  // are placed their glass is the embedded pane list of src/vehicle_model_panes.js, also the same for both

  const plazaMat = dryGranitePlaza(M), bandMat = dryGraniteBand(M);
  const P = {
    ...propMaterials(M),
    pavePlaza: plazaMat,
    paveBand: bandMat,
    paveWalk: dryTrailWalk(M),
    asphalt: weatheredAsphalt(M),
    retain: stainedRetainWall(M),
    masonry: masonryWall(M),
    rockCut: rockCutMaterial(M),
    rockFar: rockCutMaterial(M, true),
    slopeNet: slopeNettingMaterial(M),
    catchMesh: catchMesh(),
    tileLookout: stonePanel(M, 0.80, 0.76, 0.68, 'stone-lookout'),
    tileTerminus: stonePanel(M, 0.63, 0.61, 0.57, 'stone-terminus'),
    canopyMetal: canopyMetal(M, 0.30, 0.34, 0.38, 'canopy-zinc'),
    canopyBronze: canopyMetal(M, 0.28, 0.23, 0.20, 'canopy-bronze'),
    shopInterior: shopRoom(M),
    glazing: glazing(),
    glazingFixed: glazing(false), // transoms, door leaves, canopies: not worth a breakable object each
    ceiling: ceilingTile(),
    floorIn: interiorStone(M),
    platform: platformTile(M),
    soffit: boardSoffit(M),
    rooflight: rooflight(),
    tactile: tactilePaving(),
    setts: settPaving(M),
    ironGrate: ironwork(false),
    ironCover: ironwork(true),
    frame: paint(0.11, 0.10, 0.09, 0.42, 0.55),
    stairStone: stonePanel(M, 0.50, 0.49, 0.46, 'stone-stair'),
    nosing: paint(0.66, 0.62, 0.50, 0.8, 0),
    trim: paint(0.78, 0.78, 0.75, 0.6, 0),
    railWhite: paintedRailing(M, 0.88, 0.88, 0.85, 'rail-white'),
    railGreen: paintedRailing(M, 0.14, 0.34, 0.22, 'rail-green'),
    kerb: bandMat,
    stuccoSlate: paintedRailing(M, 0.28, 0.31, 0.35, 'steel-slate'),
    kiosk: kioskBoarding(M, 0.13, 0.25, 0.19),
    indoorFloor: plazaMat,
    soil: paint(0.20, 0.15, 0.11, 0.96, 0),
    grass: paint(0.15, 0.28, 0.09, 0.92, 0),
    timber: tint(M.wood, 0.86, 0.78, 0.68),
    roofTile: canopyMetal(M, 0.16, 0.30, 0.21, 'pavilion-tile'),
    roofDark: canopyMetal(M, 0.20, 0.22, 0.25, 'roof-metal'),
    seat: tint(M.wood, 0.80, 0.62, 0.42),
    tramRed: paintedRailing(M, 0.58, 0.10, 0.09, 'tram-red'),
    tramCream: paintedRailing(M, 0.88, 0.84, 0.74, 'tram-cream'),
    minibusGreen: paintedRailing(M, 0.12, 0.36, 0.22, 'minibus-green'),
    minibusCream: paintedRailing(M, 0.90, 0.87, 0.78, 'minibus-cream'),
    brass: paint(0.68, 0.54, 0.24, 0.28, 0.78),
    roadLine: paint(0.88, 0.86, 0.80, 0.85, 0),
    roadYellow: paint(0.86, 0.68, 0.16, 0.85, 0),
    steel: M.steel,
    dark: paint(0.14, 0.15, 0.16, 0.55, 0.35),
    glass: M.windowGlass,
    screen: Object.assign(new THREE.MeshStandardMaterial({ color: srgb(0.05, 0.09, 0.14), emissive: srgb(0.16, 0.34, 0.5), emissiveIntensity: 1.2, roughness: 0.2 }), { userData: { noShadow: true } }),
    vehBody,
    vehGlass,
    lamp: Object.assign(new THREE.MeshStandardMaterial({
      color: srgb(1.0, 0.94, 0.78),
      emissive: srgb(1.0, 0.78, 0.42),
      emissiveIntensity: 1.8,
      roughness: 0.28,
    }), { userData: { noShadow: true } }),
    hill: canopyHillMaterial(),
    harbour: harbourWaterMaterial(M),
    cityFacade: cityFacadeMaterial(),
  };
  // finishes used inside the West Lookout and the Tram Terminus take the ceiling lamps' light
  addIndoorLamps(['pavePlaza', 'paveBand', 'indoorFloor', 'tileLookout', 'tileTerminus', 'canopyMetal', 'canopyBronze',
    'stuccoSlate', 'dark', 'tramRed', 'tramCream', 'brass', 'railWhite', 'ceiling', 'floorIn', 'platform', 'soffit', 'frame', 'trim',
    'roadYellow', 'stairStone', 'nosing', 'seat'].map((k) => P[k]), withAO);
  if (typeof document !== 'undefined') addIndoorLamps([signMaterial(M), peakPosterMaterial()], withAO);
  cache.set(lean, P);
  return P;
}

export function lift(b, y, collide = true) {
  return {
    base: b,
    box: (mat, x, by, z, w, h, d, o) => b.box(mat, x, by + y, z, w, h, d, collide ? o : { ...o, collide: false }),
    add: (mat, g) => b.add(mat, g.translate(0, y, 0)),
    collider: (x0, y0, z0, x1, y1, z1, o) => (collide ? b.collider(x0, y0 + y, z0, x1, y1 + y, z1, o) : null),
  };
}
