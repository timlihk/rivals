// Pure request gate shared by server.js and the Worker. A path is served only when
// it is exactly one manifest file name. Traversal, encoding tricks, and wrong hashes are refused.

import { ASSET_PACK_CONFIG, fileNameFor, isPackName, isSha256 } from './asset_pack_format.js';

const C = ASSET_PACK_CONFIG;

/**
 * Map a URL path to one pack file from the manifest, or refuse it.
 * `file` is a basename with no separators. The caller joins it onto a fixed directory
 * and must also reject a disk size that differs from `bytes`.
 * @param {string} pathname URL pathname only (no scheme, query, or hash)
 * @param {{ packs?: Record<string, { name?: string, file?: string, bytes?: number, sha256?: string }> }|null} manifest
 * @returns {{ ok: true, status: 200, file: string, bytes: number, sha256: string, contentType: string, cacheControl: string }|{ ok: false, status: number }}
 */
export function resolvePackRequest(pathname, manifest) {
  const suspicious = suspiciousPath(pathname);
  if (suspicious) return refused(suspicious);
  if (!manifest || typeof manifest !== 'object' || !manifest.packs || typeof manifest.packs !== 'object') return refused(404);
  const prefix = C.packPathPrefix;
  if (!pathname.startsWith(prefix)) return refused(404);
  const base = pathname.slice(prefix.length);
  if (!packFileRe().test(base)) return refused(404);
  const entry = findEntry(manifest.packs, base);
  if (!entry) return refused(404);
  return Object.freeze({
    ok: true,
    status: 200,
    file: base,
    bytes: entry.bytes,
    sha256: entry.sha256,
    contentType: C.packContentType,
    cacheControl: C.immutableCacheControl,
  });
}

function refused(status) {
  return Object.freeze({ ok: false, status });
}

function suspiciousPath(pathname) {
  if (typeof pathname !== 'string' || pathname.length < 1 || pathname.length > C.maxPathLength) return 400;
  if (!C.pathAllowRe.test(pathname)) return 400;
  if (pathname.includes('..') || pathname.includes('//') || pathname.includes('/./')) return 400;
  return 0;
}

function packFileRe() {
  return new RegExp('^pack-[a-z0-9]+(?:-[a-z0-9]+)*-[0-9a-f]{' + C.hashPrefixHex + '}\\.bin$');
}

function findEntry(packs, base) {
  let found = null;
  for (const key of Object.keys(packs)) {
    const entry = packs[key];
    if (!entry || entry.file !== base) continue;
    if (found) return null;
    if (!entryMatches(key, entry, base)) return null;
    found = entry;
  }
  return found;
}

function entryMatches(key, entry, base) {
  if (!isPackName(key) || entry.name !== key) return false;
  if (!isSha256(entry.sha256)) return false;
  if (fileNameFor(entry.name, entry.sha256) !== base) return false;
  if (!Number.isInteger(entry.bytes) || entry.bytes < C.headerBytes || entry.bytes > C.maxPackBytes) return false;
  return true;
}
