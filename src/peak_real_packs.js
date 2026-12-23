// Scanned-surface pack plan (pure, every map in src/real_maps.js): which packs a map selection asks for and
// which files each one holds.
// Pack names: real-codec (shared), <prefix>-<tier>-<group> with tier 'full' | 'tablet' and the map's prefix
// ('real' for The Peak, so 'real-full-sky'; 'real-<map>' for every later map, so 'real-school-full-walls').
// Asset paths inside a pack: <dir>/<tier>/<file> (The Peak: peakreal/full/rock_col.ktx2), as written by
// tools/real-assets.mjs.
import { REAL_MAPS, REAL_CODEC, realMap } from './real_maps.js';

export const REAL_TIERS = Object.freeze(['full', 'tablet']);
export const realPackName = (tier, group, map = 'peak') => realMap(map).prefix + '-' + tier + '-' + group;

// The packs one selection needs, in load order; none for a map without scans. The codec pack is not listed:
// src/peak_real_loader.js fetches it itself, through the same verified loader, when the first of these arrives.
export function realPackNames(map, tier) {
  const entry = realMap(map);
  if (!entry || !REAL_TIERS.includes(tier)) return [];
  return Object.keys(entry.groups).map((g) => realPackName(tier, g, map));
}

// Map, tier and group of a pack name, or null. 'real-tablet-ground' -> { map: 'peak', tier: 'tablet', group:
// 'ground' }; 'real-school-full-walls' -> { map: 'school', tier: 'full', group: 'walls' }.
export function parseRealPack(name) {
  const m = /^real-(?:([a-z]+)-)?(full|tablet)-([a-z]+)$/.exec(name || '');
  if (!m) return null;
  const prefix = m[1] ? 'real-' + m[1] : 'real';
  const map = Object.keys(REAL_MAPS).find((k) => REAL_MAPS[k].prefix === prefix);
  return map && Object.hasOwn(REAL_MAPS[map].groups, m[3]) ? { map, tier: m[2], group: m[3] } : null;
}

export { REAL_CODEC };

// Dir, tier and key of a pack asset path, or null. 'peakreal/full/rock_col.ktx2' -> { dir, tier, key: 'rock', channel, file }
export function realAsset(path) {
  const m = /^([a-z0-9]+)\/(full|tablet)\/([a-z0-9]+(?:_[ab])?)(?:_([a-z]+))?\.([a-z0-9]+)$/.exec(path || '');
  return m ? { dir: m[1], tier: m[2], key: m[3], channel: m[4] || null, ext: m[5], file: path } : null;
}

// The files of a group given the directory listing of assets/<dir>/<tier>/ (build time).
export function realGroupFiles(tier, group, listing, map = 'peak') {
  const entry = realMap(map);
  const keys = (entry && entry.groups[group]) || [];
  return listing
    .filter((f) => keys.some((k) => f === k + '.ktx2' || f === k + '.mesh' || (f.startsWith(k + '_') && !/^[ab]_/.test(f.slice(k.length + 1)))))
    .sort()
    .map((f) => entry.dir + '/' + tier + '/' + f);
}
