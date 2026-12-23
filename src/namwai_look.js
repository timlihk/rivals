// One building's OpenStreetMap tags -> the exterior the map generates for it: building class, storeys,
// wall finish and colour, roof form and colour, window and balcony style, ground-floor use. Every choice
// records whether it came from a tag or is the usual look of that kind of building in a New Territories
// village ("inferred"); nothing here reads a name, brand or operator.
// Pure module (no THREE): src/namwai_houses.js draws from it and tools/namwai-map-report.mjs tabulates it.
import { nwHash as hash } from './namwai_geo.js';
import { NW_GAME as G } from './namwai_config.js';
import { HOUSE, CLASSES, PLASTER, TILES, BRICKS, ROOFS, PITCH_ROOFS, WINDOWS, LABELS, ERAS, GROUND_USE, FINISH, ROOF_MATERIAL, COLOUR_NAMES, TYPE_CLASS, ROOF_SHAPES } from './namwai_house_tune.js';
import { eraOf } from './era.js';

const pick = (arr, h) => arr[Math.floor(h * arr.length) % arr.length];
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const num = (v) => { const n = parseFloat(v); return Number.isFinite(n) ? n : null; };
const srgb = (c) => c.map((v) => { const x = Math.min(1, Math.max(0, v)); return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; });
const hex = (c) => '#' + c.map((v) => Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055)).toString(16).padStart(2, '0')).join('');

// OSM colour value (CSS name or #rgb / #rrggbb) -> sRGB triple, or null.
export function colourOf(v) {
  if (v === null || v === undefined) return null;
  const s = String(v).trim().toLowerCase();
  if (COLOUR_NAMES[s]) return COLOUR_NAMES[s];
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/.exec(s);
  if (!m) return null;
  const h = m[1].length === 3 ? m[1].split('').map((c) => c + c).join('') : m[1];
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
}

// start_date as OSM writes it: 1968, 1968-05, 1968-05-17, C20, 1980s.
function yearOf(v) {
  if (v === null || v === undefined) return null;
  const s = String(v).trim();
  let m = /^(\d{4})/.exec(s);
  if (m) return parseInt(m[1], 10);
  m = /^c(\d{2})$/i.exec(s);
  if (m) return (parseInt(m[1], 10) - 1) * 100 + 50;
  m = /^(\d{4})s$/i.exec(s);
  if (m) return parseInt(m[1], 10) + 5;
  return null;
}

// house: { osm, area, tags } -> the generated exterior (see the field list at the end of lookOf).
export function lookOf(house) {
  // the layout keeps the building type in house.type; the appearance tags are in house.tags
  const T = { building: house.type, ...(house.tags || {}) }, id = house.osm || house.id || 0, area = house.area || 0;
  const h1 = hash(id, 1), h2 = hash(id, 2), h3 = hash(id, 3), h4 = hash(id, 4), h5 = hash(id, 5);
  const has = (k) => T[k] !== undefined && T[k] !== null && T[k] !== '';
  const val = (k) => (has(k) ? String(T[k]).trim().toLowerCase() : null);
  const numTag = (k) => (has(k) ? num(T[k]) : null);

  // --- building class: the footprint, unless the building type says more
  const type = val('building'), levels = numTag('building:levels'), minLevel = numTag('building:min_level');
  let cls = 'shed';
  for (const k of Object.keys(CLASSES)) if (area >= CLASSES[k].min) { cls = k; break; }
  if (TYPE_CLASS[type]) cls = TYPE_CLASS[type];
  const C = CLASSES[cls];
  const storeys = levels !== null && levels > 0 ? clamp(Math.round(levels), 1, 6) : C.storeys;
  if (levels !== null && levels > 0) cls = storeys >= 3 ? (area >= CLASSES.wide3.min ? 'wide3' : 'house3') : storeys === 2 ? 'house2' : 'shed';
  const era = has('start_date') ? eraOf(ERAS, yearOf(T.start_date) || 1985) : null;

  // --- roof
  const roofShapeTag = val('roof:shape'), roofH = numTag('roof:height'), roofLevels = numTag('roof:levels');
  const form = roofShapeTag ? ROOF_SHAPES[roofShapeTag] || 'apex' : cls === 'shed' && h5 < 0.65 ? 'apex' : 'flat';
  const roofMat = val('roof:material'), roofColourTag = colourOf(T['roof:colour']);
  const roof = roofColourTag ? { key: 'tagged', rgb: roofColourTag }
    : roofMat && ROOF_MATERIAL[roofMat] ? ROOF_MATERIAL[roofMat] : form === 'flat' ? pick(ROOFS, h4) : pick(PITCH_ROOFS, h4);
  const roofHUsual = form === 'apex' ? clamp(Math.sqrt(area) * 0.16, 0.4, 1.6) : form === 'slope' ? clamp(Math.sqrt(area) * 0.1, 0.3, 1.0) : 0;

  // --- wall finish and colour: 2F/3F village houses are pale render (~62%) or fine ceramic tile (~38%); older 1F cottages keep some Cantonese grey brick
  const matTag = val('building:material') || val('building:facade:material');
  const fin = matTag ? FINISH[matTag] : null;
  const colourTag = colourOf(T['building:colour']) || colourOf(T['building:facade:colour']);
  const finish = fin ? fin.finish : cls === 'shed' ? (h2 < 0.20 ? 'brick' : 'plaster') : h2 < 0.38 ? 'tile' : 'plaster';
  let wall;
  if (colourTag) wall = { key: 'tagged', rgb: colourTag };
  else if (fin && fin.rgb) wall = { key: 'tagged', rgb: fin.rgb };
  else wall = pick(finish === 'tile' ? TILES : finish === 'brick' ? BRICKS : PLASTER, h3);

  // --- storey height: the tagged height spread over the storeys, else the village's usual storey
  const heightTag = numTag('height'), minH = numTag('min_height') || 0;
  const storeyH = heightTag !== null && storeys > 0 ? clamp((heightTag - minH - (roofH !== null ? roofH : roofHUsual)) / storeys, 2.4, 4.2) : cls === 'shed' ? HOUSE.shedStorey : G.storey;

  // --- windows, balcony, ground floor
  const winKey = era ? era.window : cls === 'shed' ? 'small' : pick(['sliding', 'sliding', 'casement', 'wide'], h1);
  const balKey = cls === 'shed' ? 'none' : era ? era.balcony : pick(['rail', 'rail', 'solid'], h2 * 7.3 % 1);
  const useTags = ['amenity', 'shop', 'tourism', 'office', 'religion', 'building:use', 'residential'].map(val).filter(Boolean);
  if (type && type !== 'yes') useTags.push(type);
  let ground = cls === 'shed' ? 'plain' : 'gate';
  for (const [k, u] of Object.entries(GROUND_USE)) if (useTags.some((t) => u.tags.includes(t))) { ground = k; break; }

  return {
    cls, bays: CLASSES[cls].bays, parapet: CLASSES[cls].parapet, storeys, storeyH, era: era ? era.name : null,
    wall: { finish, key: wall.key, rgb: wall.rgb, linear: srgb(wall.rgb) },
    roof: { form, shape: roofShapeTag || (form === 'flat' ? 'flat' : form === 'slope' ? 'skillion' : 'pyramidal'), h: roofH !== null ? roofH : roofHUsual,
      key: roof.key, rgb: roof.rgb, dir: val('roof:direction') || val('roof:orientation'), levels: roofLevels },
    window: { key: winKey, ...WINDOWS[winKey] },
    balcony: { key: balKey, floors: balKey === 'none' ? [] : storeys >= 3 && h3 < 0.72 ? [1, 2] : [1] },
    ground: { key: ground, ...GROUND_USE[ground] },
    clutter: {
      tank: cls === 'shed' ? (h4 < 0.5 ? 'box' : 'none') : pick(['cyl', 'cyl', 'box'], h4 * 5.1 % 1),
      shed: cls !== 'shed' && storeys >= 2 && h1 < 0.62,
      rack: cls !== 'shed' && h3 < 0.55,
      aerial: cls !== 'shed' && h5 < 0.65,
      ac: cls === 'shed' ? 0 : 2 + Math.floor(h5 * 3),
      pipes: 1 + (h1 < 0.65 ? 1 : 0),
    },
  };
}

// Which appearance tags a house carried (for the report only; the game does not need it).
export function tagsOf(house) {
  const T = { building: house.type, ...(house.tags || {}) };
  const has = (k) => T[k] !== undefined && T[k] !== null && T[k] !== '';
  const n = (k) => has(k) && num(T[k]) !== null, type = has('building') ? String(T.building).trim().toLowerCase() : null;
  const tagged = {
    height: n('height'), minHeight: has('min_height'), levels: n('building:levels'), minLevel: n('building:min_level'),
    roofLevels: n('roof:levels'), roofShape: has('roof:shape'), roofHeight: n('roof:height'),
    roofOrientation: has('roof:orientation'), roofDirection: has('roof:direction'), roofColour: !!colourOf(T['roof:colour']),
    roofMaterial: has('roof:material'), colour: !!(colourOf(T['building:colour']) || colourOf(T['building:facade:colour'])),
    material: has('building:material') || has('building:facade:material'), facadeColour: has('building:facade:colour'),
    facadeMaterial: has('building:facade:material'), architecture: has('building:architecture'), startDate: has('start_date'),
    amenity: has('amenity'), shop: has('shop'), tourism: has('tourism'), office: has('office'), religion: has('religion'),
    use: has('building:use'), residential: has('residential'), type: !!type && type !== 'yes',
  };
  return { tagged, tagsUsed: Object.keys(T).filter(has), inferred: !Object.values(tagged).some(Boolean) };
}

// Short human-readable lines for the appearance table.
export function describeLook(look, house) {
  const t = tagsOf(house).tagged, src = (flag) => (flag ? 'tagged' : 'inferred');
  return {
    cls: LABELS[look.cls] + ', ' + look.storeys + ' storey' + (look.storeys > 1 ? 's' : '') + ' of ' + look.storeyH.toFixed(2) + ' m (' + src(t.levels || t.height) + ')',
    wall: look.wall.finish + ' ' + hex(look.wall.linear) + ' (' + src(t.colour || t.material || t.facadeColour || t.facadeMaterial) + ')',
    roof: look.roof.shape + (look.roof.h > 0 ? ' ' + look.roof.h.toFixed(1) + ' m' : '') + ' ' + hex(srgb(look.roof.rgb)) + ', parapet ' + look.parapet.toFixed(2) + ' m (' + src(t.roofShape || t.roofColour || t.roofMaterial) + ')',
    windows: LABELS[look.window.key] + ' (' + src(t.startDate) + (look.era ? ', ' + look.era : '') + ')',
    balcony: (look.balcony.key === 'none' ? '' : 'on storey ' + look.balcony.floors.join(' + ') + ': ') + LABELS[look.balcony.key] + ' (' + src(t.startDate) + ')',
    ground: LABELS[look.ground.key] + ' (' + src(t.amenity || t.shop || t.tourism || t.office || t.religion || t.use || t.residential || t.type) + ')',
  };
}
