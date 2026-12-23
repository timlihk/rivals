// Cache Storage wrapper for content-hashed packs. Missing, denied, or throwing
// storage is a no-op so a file:// page and a private window still play.

import { ASSET_PACK_CONFIG } from './asset_pack_format.js';

/**
 * @param {CacheStorage|null|undefined} [cachesApi] defaults to globalThis.caches; pass null to force absence
 * @returns {{ match: (url: string) => Promise<Response|null>, put: (url: string, bytes: Uint8Array) => Promise<boolean>, remove: (url: string) => Promise<boolean> }}
 */
export function createPackCache(cachesApi) {
  const api = cachesApi === undefined ? globalThis.caches : cachesApi;
  return {
    match: (url) => cacheMatch(api, url),
    put: (url, bytes) => cachePut(api, url, bytes),
    remove: (url) => cacheRemove(api, url),
  };
}

async function openCache(api) {
  if (!api || typeof api.open !== 'function') return null;
  try {
    return await api.open(ASSET_PACK_CONFIG.cacheName);
  } catch (e) {
    return null;
  }
}

/**
 * @param {CacheStorage|null|undefined} api
 * @param {string} url
 * @returns {Promise<Response|null>}
 */
async function cacheMatch(api, url) {
  const cache = await openCache(api);
  if (!cache || typeof cache.match !== 'function') return null;
  try {
    const hit = await cache.match(url);
    return hit || null;
  } catch (e) {
    return null;
  }
}

/**
 * Store a verified pack body. Returns false when storage is missing or refuses the write.
 * @param {CacheStorage|null|undefined} api
 * @param {string} url
 * @param {Uint8Array} bytes
 * @returns {Promise<boolean>}
 */
async function cachePut(api, url, bytes) {
  const cache = await openCache(api);
  if (!cache || typeof cache.put !== 'function' || typeof Response !== 'function') return false;
  if (!(bytes instanceof Uint8Array)) return false;
  try {
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    await cache.put(url, new Response(copy, {
      status: 200,
      headers: {
        'content-type': ASSET_PACK_CONFIG.packContentType,
        'content-length': String(copy.byteLength),
        'cache-control': ASSET_PACK_CONFIG.immutableCacheControl,
      },
    }));
    return true;
  } catch (e) {
    return false;
  }
}

/**
 * @param {CacheStorage|null|undefined} api
 * @param {string} url
 * @returns {Promise<boolean>}
 */
async function cacheRemove(api, url) {
  const cache = await openCache(api);
  if (!cache || typeof cache.delete !== 'function') return false;
  try {
    await cache.delete(url);
    return true;
  } catch (e) {
    return false;
  }
}
