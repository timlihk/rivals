// Which packs a menu selection needs. Pure. Core stays embedded, so it is not listed.

import { ASSET_PACK_CONFIG, isPackName } from './asset_pack_format.js';

import { environmentGroups, propGroups, tierOf } from './asset_pack_groups.js';
import { realPackNames } from './peak_real_packs.js';

const C = ASSET_PACK_CONFIG;

/**
 * Packs the next match needs, in load order. An unusable spec preloads nothing.
 * Each selection uses one sky and one texture tier. Several maps share each group.
 * @param {{ map?: string, primary?: string, quality?: string, touch?: boolean }|null} spec
 * @returns {readonly string[]}
 */
export function selectPacks(spec) {
  if (!spec || typeof spec !== 'object') return Object.freeze([]);
  const ids = C.packIds;
  const out = [];
  const add = (id) => {
    if (id && out.indexOf(id) === -1) out.push(id);
  };
  if (C.maps.includes(spec.map)) {
    for (const group of environmentGroups(spec.map, tierOf(spec))) add(group.name);
  }
  for (const g of propGroups(spec.map)) add(g.name);
  if (C.vehicleMaps.indexOf(spec.map) !== -1) add(ids.vehicles);
  add(ids.weapons);
  if (typeof spec.primary === 'string' && isPackName(ids.weaponsHdPrefix + spec.primary)) {
    add(ids.weaponsHdPrefix + spec.primary);
  }
  add(ids.audio);
  // A map's scanned surfaces (src/real_maps.js, src/peak_real_loader.js): optional, after the audio, never on low.
  if (spec.quality !== 'low') for (const name of realPackNames(spec.map, tierOf(spec))) add(name);
  return Object.freeze(out);
}

/**
 * Resident pack names the current spec does not keep. Does not modify `resident`.
 * @param {readonly string[]|null} resident
 * @param {{ map?: string, primary?: string, quality?: string, touch?: boolean }|null} spec
 * @returns {readonly string[]}
 */
export function packsToRelease(resident, spec) {
  const keep = new Set(selectPacks(spec));
  const list = Array.isArray(resident) ? resident : [];
  return Object.freeze(list.filter((name) => typeof name === 'string' && !keep.has(name)));
}
