// Scanned-surface registry: which maps have photo-scanned materials (and optionally a photographed sky or
// scanned leaves), keyed by map. Pure data: no THREE, no DOM. The pipeline itself (packs, codec, loader,
// shared uniforms, shader library) is map-agnostic and reads everything map-specific from here.
//
// One entry per map:
//   dir      asset folder under assets/ and path prefix inside the packs ('<dir>/<tier>/<file>')
//   prefix   pack name prefix: packs are '<prefix>-<tier>-<group>'. The Peak keeps the pilot's 'real' so its
//            content-hashed packs did not change; every later map uses 'real-<map>'.
//   groups   pack groups in load order: group -> keys ('sky', surface keys, 'leaves')
//   surfaces surface key -> { tile, mean, hue, normal, rough, depth } (see src/peak_real_config.js SURFACES).
//            Surface keys are global (one uniform set each, 'pk<key>_*'), so they must differ between maps.
//   leaves   leaf texture keys (scanned leaf cards), [] when none
//   meta     the generated module of measured values (tools/real-assets.mjs): surfaces[key].meanCol, sky
// To add a map: a src/<map>_real_config.js with its SURFACES and groups, its meta module, an entry here, its
// hooks in src/real_hooks.js (sky / leaves, if any), its sources in tools/real/maps.mjs, and its own section
// in CREDITS.md.
import { REAL_GROUPS as PEAK_GROUPS, SURFACES as PEAK_SURFACES, LEAF_KEYS as PEAK_LEAVES } from './peak_real_config.js';
import { PEAK_REAL_META } from './peak_real_meta.js';
import { TOWN_REAL_GROUPS, TOWN_SURFACES } from './town_real_config.js';
import { TOWN_REAL_META } from './town_real_meta.js';
import { SC_REAL_GROUPS, SC_SURFACES } from './school_real_config.js';
import { SCHOOL_REAL_META } from './school_real_meta.js';
import { OP_REAL_GROUPS, OP_SURFACES } from './oceanpark_real_config.js';
import { OCEANPARK_REAL_META } from './oceanpark_real_meta.js';
import { PIER_REAL_GROUPS, PIER_SURFACES } from './pier_real_config.js';
import { PIER_REAL_META } from './pier_real_meta.js';
import { PORT_REAL_GROUPS, PORT_SURFACES } from './port_real_config.js';
import { PORT_REAL_META } from './port_real_meta.js';
import { BRIDGE_REAL_GROUPS, BRIDGE_SURFACES } from './bridge_real_config.js';
import { BRIDGE_REAL_META } from './bridge_real_meta.js';
import { NW_REAL_GROUPS, NW_SURFACES } from './namwai_real_config.js';
import { NAMWAI_REAL_META } from './namwai_real_meta.js';

export const REAL_CODEC = 'real-codec';

// A map whose only scan is its photographed sky (src/photo_sky.js): one pack per tier with sky.ktx2.
const SKY_GROUP = Object.freeze({ sky: Object.freeze(['sky']) });
// Scanned leaf sprays and grass of the shared vegetation (src/flora_scan.js, tools/flora-bake.py).
const FLORA_GROUP = Object.freeze({ leaves: Object.freeze(['leaves']) });
const FLORA_KEYS = Object.freeze(['broad', 'broadn', 'shrub', 'shrubn', 'grass']);
// Central's street trees and planter shrubs: one scanned spray and its normals on the map's own leaf cards (src/hk_leaf_scan.js).
const CENTRAL_LEAVES = Object.freeze(['broad', 'broadn']);
const skyMap = (map, groups = SKY_GROUP, leaves = Object.freeze([])) => Object.freeze({ dir: 'real' + map, prefix: 'real-' + map, groups, surfaces: Object.freeze({}), leaves, meta: null });

export const REAL_MAPS = Object.freeze({
  peak: Object.freeze({ dir: 'peakreal', prefix: 'real', groups: PEAK_GROUPS, surfaces: PEAK_SURFACES, leaves: PEAK_LEAVES, meta: PEAK_REAL_META }),
  town: Object.freeze({ dir: 'realtown', prefix: 'real-town', groups: Object.freeze({ ...SKY_GROUP, ...TOWN_REAL_GROUPS, ...FLORA_GROUP }), surfaces: TOWN_SURFACES, leaves: FLORA_KEYS, meta: TOWN_REAL_META }),
  school: Object.freeze({ dir: 'realschool', prefix: 'real-school', groups: Object.freeze({ ...SKY_GROUP, ...SC_REAL_GROUPS, ...FLORA_GROUP }), surfaces: SC_SURFACES, leaves: FLORA_KEYS, meta: SCHOOL_REAL_META }),
  pier: Object.freeze({ dir: 'realpier', prefix: 'real-pier', groups: Object.freeze({ ...SKY_GROUP, ...PIER_REAL_GROUPS }), surfaces: PIER_SURFACES, leaves: [], meta: PIER_REAL_META }),
  bridge: Object.freeze({ dir: 'realbridge', prefix: 'real-bridge', groups: Object.freeze({ ...SKY_GROUP, ...BRIDGE_REAL_GROUPS }), surfaces: BRIDGE_SURFACES, leaves: [], meta: BRIDGE_REAL_META }),
  port: Object.freeze({ dir: 'realport', prefix: 'real-port', groups: Object.freeze({ ...SKY_GROUP, ...PORT_REAL_GROUPS }), surfaces: PORT_SURFACES, leaves: [], meta: PORT_REAL_META }),
  hkcentral: skyMap('hkcentral', Object.freeze({ ...SKY_GROUP, ...FLORA_GROUP }), CENTRAL_LEAVES),
  namwai: Object.freeze({ dir: 'realnamwai', prefix: 'real-namwai', groups: Object.freeze({ ...SKY_GROUP, ...NW_REAL_GROUPS, ...FLORA_GROUP }), surfaces: NW_SURFACES, leaves: FLORA_KEYS, meta: NAMWAI_REAL_META }),
  oceanpark: Object.freeze({ dir: 'realoceanpark', prefix: 'real-oceanpark', groups: Object.freeze({ ...SKY_GROUP, ...OP_REAL_GROUPS }), surfaces: OP_SURFACES, leaves: [], meta: OCEANPARK_REAL_META }),
});

export const REAL_MAP_KEYS = Object.freeze(Object.keys(REAL_MAPS));
export const realMap = (map) => (Object.hasOwn(REAL_MAPS, map) ? REAL_MAPS[map] : null);

// Every scanned surface of every map: key -> { map, spec }. A key used by two maps is a registry error.
function collectSurfaces() {
  const out = {};
  for (const [map, entry] of Object.entries(REAL_MAPS)) {
    for (const [key, spec] of Object.entries(entry.surfaces)) {
      if (out[key]) throw new Error(`scanned surface '${key}' is registered by ${out[key].map} and ${map}`);
      out[key] = Object.freeze({ map, spec });
    }
  }
  return Object.freeze(out);
}
export const REAL_SURFACES = collectSurfaces();
export const REAL_SURFACE_KEYS = Object.freeze(Object.keys(REAL_SURFACES));

// The surface keys of one map, in its group order.
export const mapSurfaceKeys = (map) => Object.keys(realMap(map)?.surfaces || {});
// The tuning of one surface (throws for an unknown key: a typo in a body's opts.real must not pass).
export function surfaceSpec(key) {
  const s = REAL_SURFACES[key];
  if (!s) throw new Error('unknown scanned surface ' + key);
  return s.spec;
}
// Measured linear mean of a surface's albedo (from its map's meta module), or null.
export const surfaceMean = (key) => {
  const s = REAL_SURFACES[key];
  return s ? realMap(s.map).meta?.surfaces?.[key]?.meanCol || null : null;
};

// What a fully loaded map shows (tools wait for this): its surfaces, whether it has a sky and leaves.
export function realExpect(map) {
  const e = realMap(map);
  if (!e) return null;
  const keys = Object.values(e.groups).flat();
  return { surfaces: mapSurfaceKeys(map).length, sky: keys.includes('sky'), leaves: keys.includes('leaves') && e.leaves.length > 0 };
}

// The page switch: ?real=0 (and the pilot's ?peakreal=0) keeps every map on its procedural look and fetches no
// scan pack at all.
export function realEnabled(search) {
  const q = new URLSearchParams(search || '');
  return q.get('real') !== '0' && q.get('peakreal') !== '0';
}
