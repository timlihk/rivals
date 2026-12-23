// Material classes of the `mats` stage: a name / shader-tag rule first, then the PBR inputs.
// Pure: takes plain facts about a material, no THREE.

export const CLASS_ORDER = Object.freeze(['metal', 'concrete', 'wood', 'plaster', 'glass', 'ground', 'fabric', 'foliage', 'decal', 'other']);

const RULES = [
  ['decal', /decal|stain|mark|grate|sign|tyremark|graffiti|label|stripe|line/],
  ['glass', /glass|window|pane|lamp|screen|display/],
  ['foliage', /leaf|leaves|foliage|tree|bush|shrub|hedge|plant|weed|grass|bark|palm|vine/],
  ['fabric', /fabric|cloth|canvas|tarp|awning|flag|cotton|net|rope|sack|bag/],
  ['ground', /ground|sand|gravel|dirt|soil|mud|rock|cobble|asphalt|road|floor|tread|deck|terrain|path|pave/],
  ['wood', /wood|plank|timber|crate|pallet|log|board|barrel_wine|wine/],
  ['plaster', /plaster|stucco|render|paint(?!-rust)|wall|facade|brick|roof|tile|clay|marble/],
  ['concrete', /concrete|conc|cement|stone|kerb|curb|block|slab|pillar|column/],
  ['metal', /metal|steel|iron|rust|alu|chrome|galv|corr|container|rail|pipe|pole|truss|paint-rust|tyre|rubber|wheel/],
];

// The shared library (src/materials.js, src/materials_world.js) by key, where the name alone would mislead.
export const KNOWN = Object.freeze({
  'M.floor': 'concrete', 'M.wall': 'concrete', 'M.tread': 'metal', 'M.asphalt': 'ground', 'M.steel': 'metal', 'M.rail': 'metal',
  'M.rubber': 'other', 'M.cone': 'other', 'M.coneWhite': 'other', 'M.lampOff': 'glass', 'M.planks': 'wood', 'M.stone': 'concrete',
  'M.clay': 'plaster', 'M.marble': 'concrete', 'M.water': 'glass', 'M.brick': 'plaster', 'M.roof': 'plaster', 'M.cobble': 'ground',
});

// facts: { name, tag, metalness, roughness, transparent, opacity, alphaTest }
export function classifyMaterial(f = {}) {
  if (f.name && Object.hasOwn(KNOWN, f.name)) return KNOWN[f.name];
  const text = ((f.name || '') + ' ' + (f.tag || '')).toLowerCase();
  for (const [cls, re] of RULES) if (re.test(text)) return cls;
  if (f.transparent && (f.opacity ?? 1) < 0.95) return f.metalness > 0.5 ? 'glass' : 'decal';
  if (f.alphaTest > 0) return 'foliage';
  if (f.metalness >= 0.5) return 'metal';
  return 'other';
}

// Sorted copy: class order, then name.
export function sortByClass(items) {
  const rank = (c) => { const i = CLASS_ORDER.indexOf(c); return i < 0 ? CLASS_ORDER.length : i; };
  return [...items].sort((a, b) => rank(a.cls) - rank(b.cls) || String(a.name).localeCompare(String(b.name)));
}

// "#rrggbb" of a linear-or-sRGB triple in 0..1 (display only)
export function hexOf(rgb) {
  if (!rgb) return '';
  const h = (v) => Math.max(0, Math.min(255, Math.round(v * 255))).toString(16).padStart(2, '0');
  return '#' + h(rgb[0]) + h(rgb[1]) + h(rgb[2]);
}
