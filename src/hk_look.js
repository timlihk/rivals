// Maps one building's OpenStreetMap appearance tags (the look row of assets/maps/hk_central/central_data.js)
// to the exterior the map generates for it: facade style, wall and glass colours, storey height, roof form
// and colour, ground-floor use. Every choice records whether it came from a tag or is the district's usual
// look for that kind of building ("inferred"); nothing here reads a name, brand or operator.
// Pure module (no THREE): src/hk_city.js draws from it and tools/hk-map-report.mjs tabulates it.
import { BF, extent } from './hk_data.js';
import { STYLE, USE, HK_LOOK, HK_MATERIAL, HK_TYPE_STYLE, HK_ERA, HK_ROOF_MATERIAL, HK_USE } from './hk_config.js';
import { eraOf } from './era.js';

const hash = (n) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const pick = (arr, h) => arr[Math.floor(h * arr.length) % arr.length];
// sRGB hex (as stored in the data) -> linear RGB for vertex colours.
export const srgb = (hex) => [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255].map((v) => { const c = v / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });

// Roof height when OSM gives a shape but no roof:height: a usual proportion of the smaller side.
export function usualRoofH(shape, pts) {
  const e = extent(pts), d = Math.min(e.x1 - e.x0, e.z1 - e.z0);
  if (shape === 'dome' || shape === 'onion') return clamp(d * 0.5, 1, 12);
  if (shape === 'pyramidal' || shape === 'cone') return clamp(d * 0.45, 1, 10);
  if (shape === 'gabled' || shape === 'hipped' || shape === 'saltbox' || shape === 'gambrel') return clamp(d * 0.3, 1, 6);
  if (shape === 'skillion') return clamp(d * 0.15, 0.6, 4);
  return 0;
}

// bld: { id, h, min, flags, look, pts } (see hkData().buildings) -> the generated exterior.
export function lookOf(bld) {
  const L = bld.look, f = bld.flags, h1 = hash(bld.id), h2 = hash(bld.id + 17.3);
  const mat = HK_MATERIAL[L.material], typeStyle = HK_TYPE_STYLE[L.type], era = L.year !== null ? eraOf(HK_ERA, L.year) : null;
  const roofShape = L.roofShape || 'flat';
  const roofH = L.roofH !== null ? L.roofH : usualRoofH(roofShape, bld.pts);
  const wallH = bld.h - bld.min - roofH;

  // --- facade style: material, else building type, else the era, else the district's usual look by height
  let style, why;
  if (f & BF.roof) { style = 'roof'; why = 'building=roof'; }
  else if (mat) { style = mat.style; why = 'building:material=' + L.material; }
  else if (typeStyle) { style = typeStyle; why = 'building=' + L.type; }
  else if (era) { style = era.style; why = 'start_date ' + L.year; }
  else {
    style = wallH > 70 ? (h1 < 0.7 ? 'glass' : 'ribbon') : wallH > 28 ? (h1 < 0.3 ? 'glass' : h1 < 0.8 ? 'ribbon' : 'punched') : (h1 < 0.6 ? 'punched' : 'ribbon');
    why = 'inferred from height';
  }
  // Central's tall office and hotel blocks are curtain-wall towers unless the tags say otherwise
  if (!mat && style === 'ribbon' && wallH > 70 && !era) { style = 'glass'; why += ' + height'; }
  if (wallH < 6) { style = 'roof'; why += ' (too low for windows)'; }

  // --- colours
  const taggedColour = L.colour !== null;
  let wall;
  if (taggedColour) wall = srgb(L.colour);
  else if (mat && mat.wall) wall = mat.wall;
  else if (style === 'glass') wall = pick(HK_LOOK.glassTints, h2);
  else if (style === 'stone') wall = HK_LOOK.stoneTint;
  else wall = pick(HK_LOOK.wallTints, h2);
  // curtain wall: the vertex colour is the glass tint; other styles: wall colour with dark glass panes
  const glass = style === 'glass' ? wall : [0.1, 0.14, 0.18];

  // --- storey height: the mapped levels, else the era's or the style's usual height
  let floorH, floorWhy;
  if (L.levels !== null && L.levels > 0) {
    floorH = clamp(wallH / Math.max(1, L.levels - (L.roofLevels || 0)), 2.9, 5.2);
    floorWhy = 'building:levels=' + L.levels;
  } else { floorH = era ? era.floorH : HK_LOOK.floorH[style] || 3.6; floorWhy = era ? 'era' : 'style'; }

  // --- roof
  const roofColour = L.roofColour !== null ? srgb(L.roofColour) : HK_ROOF_MATERIAL[L.roofMaterial] || HK_LOOK.roofTint;
  const use = HK_USE[L.use] || 'none';
  const tagged = {
    colour: taggedColour, material: !!L.material, roofShape: !!L.roofShape, roofColour: L.roofColour !== null || !!L.roofMaterial,
    roofHeight: L.roofH !== null, levels: L.levels !== null, era: L.year !== null, type: !!L.type && L.type !== 'yes', use: !!L.use,
  };
  return {
    style, styleId: STYLE[style], why, wall, glass, color: wall, floorH, floorWhy, use, useId: USE[use], era: era ? era.name : null,
    roof: { shape: roofShape, h: roofH, dir: L.roofDir, orientation: L.roofOrientation, colour: roofColour, material: L.roofMaterial || null, tagged: tagged.roofShape && tagged.roofHeight },
    tagged,
    // no appearance tag at all: the whole exterior is the district's usual look for this kind of building
    inferred: !(tagged.colour || tagged.material || tagged.roofShape || tagged.roofColour || tagged.era || tagged.type || tagged.use),
    // hk vertex attribute: style id + 8 * use id, seed, storey height, base y
    s: [STYLE[style] + 8 * USE[use], Math.floor(h1 * 997), floorH, bld.min],
  };
}

// Short human-readable lines for the appearance table.
export function describeLook(look) {
  const hex = (c) => '#' + c.map((v) => Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055)).toString(16).padStart(2, '0')).join('');
  return {
    facade: look.style + (look.use !== 'none' ? ' + ' + look.use + ' front' : '') + ' (' + look.why + ')',
    colour: hex(look.wall) + (look.tagged.colour ? ' tagged' : look.tagged.material ? ' by material' : ' inferred'),
    storey: look.floorH.toFixed(2) + ' m (' + look.floorWhy + ')',
    roof: look.roof.shape + (look.roof.h > 0 ? ' ' + look.roof.h.toFixed(1) + ' m' : '') + ' ' + hex(look.roof.colour) + (look.roof.tagged ? ' tagged' : look.tagged.roofColour ? ' by material' : ' inferred'),
  };
}
