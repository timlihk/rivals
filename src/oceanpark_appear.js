// Real building appearance for the Headland Park map: one OpenStreetMap appearance row per building
// (assets/maps/hk_oceanpark/oceanpark_data.js) -> the exterior the map generates for it: façade style, wall
// colour, storey height, roof form and colour, shutters. Every choice records whether a tag asked for it or
// it is the usual look of that kind of park building ("inferred"). Nothing here reads a name, brand or
// operator. Pure module (no THREE): src/oceanpark_buildings.js draws from it, tools/oceanpark-map-report.mjs
// tabulates it. The style tables and colour helpers are the Hong Kong Central ones, imported read-only.
// Map data (c) OpenStreetMap contributors (ODbL).
import { OP_B, OP_IDS, OP_LOOKS } from '../assets/maps/hk_oceanpark/oceanpark_data.js';
import { OP_BF, pairs } from './oceanpark_ground.js';
import { OP_PAINT, OP_APPEAR, OP_STATION } from './oceanpark_config.js';
import { STYLE, USE, HK_LOOK, HK_MATERIAL, HK_ERA, HK_ROOF_MATERIAL, HK_USE } from './hk_config.js';
import { srgb, usualRoofH } from './hk_look.js';
import { eraOf } from './era.js';

const hash = (n) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const pick = (arr, h) => arr[Math.floor(h * arr.length) % arr.length];

// building= / building:part= type -> façade style: the usual look of that kind of building in a seaside park.
export const OP_TYPE_STYLE = {
  kiosk: 'roof', hut: 'roof', booth: 'roof', shed: 'roof', service: 'roof', roof: 'roof', garage: 'roof',
  retail: 'punched', clinic: 'punched', house: 'punched',
  train_station: 'ribbon', station: 'ribbon', aquarium: 'ribbon', grandstand: 'ribbon', sports_hall: 'ribbon',
  commercial: 'ribbon', hotel: 'ribbon', office: 'ribbon',
};

let cache = null;
// The data module's buildings as objects: { id, osm, h, min, flags, look, pts }.
export function opBuildings() {
  if (cache) return cache;
  const row = (r) => ({
    type: r[0], colour: r[1] >= 0 ? r[1] : null, material: r[2], roofShape: r[3], roofColour: r[4] >= 0 ? r[4] : null, roofMaterial: r[5],
    roofH: r[6] >= 0 ? r[6] * 0.1 : null, roofDir: r[7] >= 0 ? r[7] : null, year: r[8] >= 0 ? r[8] : null,
    levels: r[9] >= 0 ? r[9] : null, roofLevels: r[10] >= 0 ? r[10] : null, architecture: r[11], use: r[12], roofOrientation: r[13],
  });
  cache = OP_B.map((b, i) => ({ id: i, osm: OP_IDS[i], h: b[0] * 0.1, min: b[1] * 0.1, flags: b[2], look: row(OP_LOOKS[b[3]]), pts: pairs(b, 4) }));
  return cache;
}

// bld (see opBuildings()) -> the generated exterior. `base` is the height of the ground the building stands on.
export function opLook(bld, base = 0) {
  const L = bld.look, f = bld.flags, h1 = hash(bld.id + 3.7), h2 = hash(bld.id + 17.3);
  const mat = HK_MATERIAL[L.material], typeStyle = OP_TYPE_STYLE[L.type], era = L.year !== null ? eraOf(HK_ERA, L.year) : null;
  const roofShape = L.roofShape || 'flat';
  const roofH = L.roofH !== null ? L.roofH : usualRoofH(roofShape, bld.pts);
  const wallH = bld.h - bld.min - roofH;

  // --- façade style: material, else building type, else the era, else the usual look by height
  let style, why;
  if (f & OP_BF.roof) { style = 'roof'; why = 'building=roof'; }
  else if (mat) { style = mat.style; why = 'building:material=' + L.material; }
  else if (typeStyle) { style = typeStyle; why = 'building=' + L.type; }
  else if (era) { style = era.style; why = 'start_date ' + L.year; }
  else { style = wallH > 12 ? 'ribbon' : 'punched'; why = 'inferred from height'; }
  if (wallH < OP_APPEAR.minWindowH) { style = 'roof'; why += ' (too low for windows)'; }

  // --- colours: the tag, else the material's usual colour, else the park's painted finishes
  const taggedColour = L.colour !== null;
  let wall;
  if (taggedColour) wall = srgb(L.colour);
  else if (mat && mat.wall) wall = mat.wall;
  else if (style === 'glass') wall = pick(HK_LOOK.glassTints, h2);
  else if (style === 'stone') wall = HK_LOOK.stoneTint;
  else if (wallH <= OP_APPEAR.kioskH) wall = pick(OP_PAINT.kiosk, h2);
  else wall = pick(HK_LOOK.wallTints, h2);
  const glass = style === 'glass' ? wall : [0.1, 0.14, 0.18];

  // --- storey height: the mapped levels, else the era's or the style's usual height
  let floorH, floorWhy;
  if (L.levels !== null && L.levels > 0) {
    floorH = clamp(wallH / Math.max(1, L.levels - (L.roofLevels || 0)), 2.9, 5.2);
    floorWhy = 'building:levels=' + L.levels;
  } else { floorH = era ? era.floorH : HK_LOOK.floorH[style] || 3.6; floorWhy = era ? 'era' : 'style'; }

  // --- roof
  // the tag, else the material's usual colour, else the usual roof of that kind of building in a seaside park
  let roofColour, roofWhy;
  if (f & OP_BF.station) { roofColour = srgb(OP_STATION.roof.map((v) => Math.round(v * 255)).reduce((a, v, i) => a | (v << (16 - 8 * i)), 0)); roofWhy = 'inferred: station hall, corrugated steel sheet (weathered, reads dark from above)'; }
  else if (L.roofColour !== null) { roofColour = srgb(L.roofColour); roofWhy = 'roof:colour'; }
  else if (HK_ROOF_MATERIAL[L.roofMaterial]) { roofColour = HK_ROOF_MATERIAL[L.roofMaterial]; roofWhy = 'roof:material=' + L.roofMaterial; }
  else if (roofShape !== 'flat') { roofColour = pick(OP_PAINT.roofTile, h1); roofWhy = 'inferred: pitched roof, clay tile'; }
  else if (f & OP_BF.roof || wallH <= OP_APPEAR.kioskH) { roofColour = pick(OP_PAINT.roofMetal, h1); roofWhy = 'inferred: low park building, painted sheet metal'; }
  else { roofColour = pick(OP_PAINT.roofFlat, h1); roofWhy = 'inferred: flat roof, weathered concrete'; }
  const use = HK_USE[L.use] || 'none';
  const tagged = {
    colour: taggedColour, material: !!L.material, roofShape: !!L.roofShape, roofColour: L.roofColour !== null || !!L.roofMaterial,
    roofHeight: L.roofH !== null, levels: L.levels !== null, era: L.year !== null, type: !!L.type && L.type !== 'yes', use: !!L.use,
  };
  // a closed kiosk or shop: roller shutters come down over its ground-floor front
  const shutter = style !== 'glass' && wallH <= OP_APPEAR.kioskH + 1 && !!(L.use || L.type === 'kiosk' || L.type === 'retail' || f & OP_BF.lowRise);
  return {
    style, styleId: STYLE[style], why, wall, glass, color: wall, floorH, floorWhy, use, useId: USE[use], era: era ? era.name : null,
    roof: { shape: roofShape, h: roofH, dir: L.roofDir, orientation: L.roofOrientation, colour: roofColour, material: L.roofMaterial || null, why: roofWhy, tagged: tagged.roofShape && tagged.roofHeight },
    tagged, shutter,
    // no appearance tag at all: the whole exterior is the usual look for this kind of building
    inferred: !(tagged.colour || tagged.material || tagged.roofShape || tagged.roofColour || tagged.era || tagged.type || tagged.use),
    // hk vertex attribute: style id + 8 * use id, seed, storey height, base y
    s: [STYLE[style] + 8 * USE[use], Math.floor(h1 * 997), floorH, base],
  };
}