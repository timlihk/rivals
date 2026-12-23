// Per-map hooks of the scanned-surface loader (src/peak_real_loader.js) for what is not a world-space surface:
//   sky(game, photo) -> Promise<boolean>  paints the photographed sky into the map's plate (true when shown)
//   leaves(maps|null)                     swaps the map's leaf cards to the scanned set (null: painted again)
// A map without a photographed sky or scanned leaves leaves the hook out. The surfaces need no hook: they are
// shared uniforms (src/peak_real_state.js) the map's materials bind.
import { applyPhotoSky } from './peak_real_sky.js';
import { setPeakLeafMaps } from './peak_foliage.js';
import { applyMapPhoto } from './photo_sky.js';
import { PHOTO_SKY_MAPS } from './photo_sky_config.js';
import { setFloraLeaves } from './flora_scan.js';
import { setCentralLeaves } from './hk_leaf_scan.js';

const mapHooks = (leaves) => Object.freeze({ sky: applyMapPhoto, ...(leaves ? { leaves } : {}) });
const FLORA_SETS = Object.freeze({ namwai: 'village', school: 'fine', town: 'fine' }); // the vegetation set each map draws (createFlora options)

export const REAL_HOOKS = Object.freeze({
  ...Object.fromEntries(PHOTO_SKY_MAPS.map((map) => [map, mapHooks(FLORA_SETS[map] && ((maps) => setFloraLeaves(FLORA_SETS[map], maps)))])),
  hkcentral: Object.freeze({ sky: applyMapPhoto, leaves: setCentralLeaves }), // its own leaf cards (src/hk_foliage.js)
  peak: Object.freeze({ sky: applyPhotoSky, leaves: setPeakLeafMaps }),
});

export const realHooks = (map) => (Object.hasOwn(REAL_HOOKS, map) ? REAL_HOOKS[map] : {});
