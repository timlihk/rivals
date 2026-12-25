// Tool-side registry of the maps with scanned surfaces (the game side is src/real_maps.js). Per map:
//   sources  module URL with SURFACES / SKY / MODELS / ATLASES / ALL_IDS (tools/peakreal/sources.mjs shape)
//   dir      assets/<dir>/ (must equal src/real_maps.js dir)
//   meta     generated module the game reads (src/<map>_real_meta.js) and the name it exports
//   cache    folder for the raw downloads (under ~/.cache, or REAL_CACHE)
//   sun      the map's sun direction (unit vector) a photographed sky is rolled onto, or null without a sky
//   foliage  module URL whose processFoliage builds the map's leaf textures, or null
// To add a map: an entry here, a sources module, and the game-side entry in src/real_maps.js.
import { PEAK_SUN_DIR } from '../peakreal/peak_sun.mjs';

// module paths resolved here, so the tools can import() them from anywhere
const here = (rel) => new URL(rel, import.meta.url).href;

// Maps whose scans are a photographed sky (tools/real-skies.mjs) and scanned leaves (tools/flora-bake.py) only: nothing for
// tools/real-assets.mjs to build, so no sources or meta module.
const skyOnly = (map) => Object.freeze({ sources: null, dir: 'real' + map, meta: null, metaName: null, cache: 'realskies', sun: null, foliage: null });

export const TOOL_MAPS = Object.freeze({
  peak: Object.freeze({
    sources: here('../peakreal/sources.mjs'), dir: 'peakreal', meta: 'peak_real_meta.js', metaName: 'PEAK_REAL_META',
    cache: 'peakreal', sun: PEAK_SUN_DIR, foliage: here('../peakreal/foliage.mjs'),
  }),
  school: Object.freeze({
    sources: here('./school_sources.mjs'), dir: 'realschool', meta: 'school_real_meta.js', metaName: 'SCHOOL_REAL_META',
    cache: 'realschool', sun: null, foliage: null,
  }),
  town: Object.freeze({
    sources: './real/town_sources.mjs', dir: 'realtown', meta: 'town_real_meta.js', metaName: 'TOWN_REAL_META',
    cache: 'realtown', sun: null, foliage: null,
  }),
  ...Object.fromEntries(['hkcentral'].map((map) => [map, skyOnly(map)])),
  // Nam Wai: its photographed sky and leaves come from tools/real-skies.mjs and tools/flora-bake.py; these are its scanned surfaces
  namwai: Object.freeze({
    sources: here('./namwai_sources.mjs'), dir: 'realnamwai', meta: 'namwai_real_meta.js', metaName: 'NAMWAI_REAL_META',
    cache: 'realnamwai', sun: null, foliage: null,
  }),
  // Container Port and Iron Bridge: photographed skies from tools/real-skies.mjs; these are their scanned surfaces
  port: Object.freeze({
    sources: here('./port_sources.mjs'), dir: 'realport', meta: 'port_real_meta.js', metaName: 'PORT_REAL_META',
    cache: 'realport', sun: null, foliage: null,
  }),
  bridge: Object.freeze({
    sources: here('./bridge_sources.mjs'), dir: 'realbridge', meta: 'bridge_real_meta.js', metaName: 'BRIDGE_REAL_META',
    cache: 'realbridge', sun: null, foliage: null,
  }),
  // Harbour Pier: its photographed sky comes from tools/real-skies.mjs; these are its scanned surfaces
  pier: Object.freeze({
    sources: here('./pier_sources.mjs'), dir: 'realpier', meta: 'pier_real_meta.js', metaName: 'PIER_REAL_META',
    cache: 'realpier', sun: null, foliage: null,
  }),
  oceanpark: Object.freeze({
    sources: here('./oceanpark_sources.mjs'), dir: 'realoceanpark', meta: 'oceanpark_real_meta.js', metaName: 'OCEANPARK_REAL_META',
    cache: 'realoceanpark', sun: null, foliage: null,
  }),
});

export function toolMap(key) {
  if (!Object.hasOwn(TOOL_MAPS, key)) throw new Error(`unknown map '${key}' (have: ${Object.keys(TOOL_MAPS).join(', ')})`);
  if (!TOOL_MAPS[key].sources) throw new Error(`'${key}' has no scanned surfaces (its sky: tools/real-skies.mjs)`);
  return TOOL_MAPS[key];
}
