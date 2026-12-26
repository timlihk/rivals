// Shared pack rules: one config object, name checks, hashing, and the progress reducer.
// The binary build / parse / verify step lives in asset_pack_codec.js. No I/O.

const magicBytes = 4;
const u32Bytes = 4;
const headerFields = 2;
const mebibyte = 1024 * 1024;

const extensions = Object.create(null);
extensions.webp = 'image/webp';
extensions.png = 'image/png';
extensions.jpg = 'image/jpeg';
extensions.jpeg = 'image/jpeg';
extensions.glb = 'model/gltf-binary';
extensions.mp3 = 'audio/mpeg';
extensions.wav = 'audio/wav';
extensions.ogg = 'audio/ogg';
extensions.json = 'application/json';
extensions.bin = 'application/octet-stream';
extensions.hdr = 'application/octet-stream';

/** Tunables and layout constants. Every numeric limit used by the pack system lives here. */
export const ASSET_PACK_CONFIG = Object.freeze({
  magic: 'RPK1',
  version: 1,
  magicBytes,
  u32Bytes,
  headerFields,
  headerBytes: magicBytes + u32Bytes * headerFields,
  hashPrefixHex: 16,
  sha256Hex: 64,
  maxIndexBytes: mebibyte,
  maxAssets: 4096,
  maxAssetNameLength: 180,
  maxMimeLength: 127,
  maxPackNameLength: 64,
  maxPackMebibytes: 25,
  mebibyte,
  maxPackBytes: 25 * mebibyte,
  maxPathLength: 512,
  cacheName: 'rivals-packs-v1',
  packPathPrefix: '/packs/',
  packContentType: 'application/octet-stream',
  immutableCacheControl: 'public, max-age=31536000, immutable',
  fetchTimeoutMs: 20000,
  maxAttempts: 3,
  retryBaseMs: 400,
  retryCapMs: 4000,
  retryBackoffFactor: 2,
  retryJitter: 0.2,
  matchWaitMs: 8000,
  prefetchAhead: 2, // packs of a selection fetched while the one before them is decoded (asset_pack_session.js)
  fetchCacheMode: 'default',
  fetchRedirect: 'error',
  fetchCredentials: 'same-origin',
  timeoutToken: 'timeout',
  abortToken: 'aborted',
  packNameRe: /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
  assetNameRe: /^[a-z0-9][a-z0-9._/-]*$/,
  sha256Re: /^[0-9a-f]{64}$/,
  mimeRe: /^[a-z0-9.+-]+\/[a-z0-9.+-]+$/,
  pathAllowRe: /^\/[a-z0-9./-]*$/,
  extensions: Object.freeze(extensions),
  imageMimes: Object.freeze(['image/webp', 'image/png', 'image/jpeg']),
  audioMimes: Object.freeze(['audio/mpeg', 'audio/wav', 'audio/ogg']),
  phaseRank: Object.freeze({ fetch: 0, verify: 1, ready: 2, fallback: 3 }),
  retryReasons: Object.freeze(['network', 'timeout', 'truncated']),
  packIds: Object.freeze({
    props: 'props',
    audio: 'audio',
    vehicles: 'vehicles',
    weapons: 'weapons',
    texMed: 'tex-med',
    texHi: 'tex-hi',
    mapPrefix: 'map-',
    weaponsHdPrefix: 'weapons-hd-',
  }),
  maps: Object.freeze(['pier', 'bridge', 'port', 'town', 'hkcentral', 'namwai', 'oceanpark', 'school', 'peak']),
  vehicleMaps: Object.freeze(['bridge', 'port', 'hkcentral', 'namwai', 'peak']),
  qualities: Object.freeze(['low', 'medium', 'high', 'ultra']),
});

const C = ASSET_PACK_CONFIG;

if (C.headerBytes !== C.magicBytes + C.u32Bytes * C.headerFields) {
  throw new Error('ASSET_PACK_CONFIG headerBytes does not match the header layout');
}
if (C.maxPackBytes !== C.maxPackMebibytes * C.mebibyte) {
  throw new Error('ASSET_PACK_CONFIG maxPackBytes does not match the Workers per-file limit');
}

/** Reasons a load resolves instead of throwing. Callers keep the embedded asset. */
export const FALLBACK_REASONS = Object.freeze({
  network: 'network',
  timeout: 'timeout',
  integrity: 'integrity',
  truncated: 'truncated',
  corrupt: 'corrupt',
  unavailable: 'unavailable',
  aborted: 'aborted',
  missing: 'missing',
  invalid: 'invalid',
});

/**
 * Documented failure signal. `ok` is false, `reader` is null, `verified` is false.
 * @param {string} reason one of {@link FALLBACK_REASONS}
 * @returns {{ ok: false, reason: string, verified: false, reader: null }}
 */
export function packFallback(reason) {
  const known = Object.prototype.hasOwnProperty.call(FALLBACK_REASONS, reason) ? FALLBACK_REASONS[reason] : FALLBACK_REASONS.network;
  return Object.freeze({ ok: false, reason: known, verified: false, reader: null });
}

/**
 * @param {string} name
 * @returns {boolean}
 */
export function isPackName(name) {
  return typeof name === 'string' && name.length > 0 && name.length <= C.maxPackNameLength && C.packNameRe.test(name);
}

/**
 * @param {string} hex
 * @returns {boolean}
 */
export function isSha256(hex) {
  return typeof hex === 'string' && hex.length === C.sha256Hex && C.sha256Re.test(hex);
}

/**
 * Lowercase relative asset name. Rejects traversal, absolute paths, and empty segments.
 * @param {string} name
 * @returns {boolean}
 */
export function validAssetName(name) {
  if (typeof name !== 'string' || name.length < 1 || name.length > C.maxAssetNameLength) return false;
  if (!C.assetNameRe.test(name)) return false;
  if (name.startsWith('/') || name.endsWith('/') || name.includes('//') || name.includes('\\')) return false;
  const parts = name.split('/');
  for (const part of parts) {
    if (part === '' || part === '.' || part === '..') return false;
  }
  return true;
}

/**
 * MIME for an asset name. Unknown extensions become the pack octet-stream type.
 * @param {string} name
 * @returns {string}
 */
export function mimeForName(name) {
  const dot = typeof name === 'string' ? name.lastIndexOf('.') : -1;
  const ext = dot >= 0 ? name.slice(dot + 1) : '';
  const mime = C.extensions[ext];
  return typeof mime === 'string' ? mime : C.packContentType;
}

/**
 * Content-hashed file name, or null when the name or hash is not allowed.
 * @param {string} name pack name
 * @param {string} sha256 lowercase hex of the whole file
 * @returns {string|null}
 */
export function fileNameFor(name, sha256) {
  if (!isPackName(name) || !isSha256(sha256)) return null;
  return 'pack-' + name + '-' + sha256.slice(0, C.hashPrefixHex) + '.bin';
}

/**
 * @param {Uint8Array} bytes
 * @returns {string}
 */
export function hexOf(bytes) {
  let out = '';
  for (let i = 0; i < bytes.length; i++) out += bytes[i].toString(16).padStart(2, '0');
  return out;
}

/**
 * SHA-256 hex via crypto.subtle, or null when WebCrypto is missing (a file:// page in Chrome).
 * @param {Uint8Array|ArrayBuffer} bytes
 * @returns {Promise<string|null>}
 */
export async function digestSha256(bytes) {
  try {
    const subtle = globalThis.crypto && globalThis.crypto.subtle;
    if (!subtle || typeof subtle.digest !== 'function') return null;
    const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    const copy = u8.buffer.slice(u8.byteOffset, u8.byteOffset + u8.byteLength);
    const buf = await subtle.digest('SHA-256', copy);
    return hexOf(new Uint8Array(buf));
  } catch (e) {
    return null;
  }
}

/**
 * Fresh progress state. `total` is the manifest byte size.
 * @param {number} total
 * @returns {{ phase: string, loaded: number, total: number, fraction: number, attempt: number }}
 */
export function initialLoadState(total) {
  const size = Number.isFinite(total) && total > 0 ? total : 0;
  return { phase: 'fetch', loaded: 0, total: size, fraction: 0, attempt: 1 };
}

/**
 * Immutable progress step. Fraction and loaded never decrease. Phase only moves forward.
 * Events: `{type:'progress', loaded}` (absolute bytes of the current attempt),
 * `{type:'retry'}`, `{type:'phase', phase}`.
 * @param {{ phase: string, loaded: number, total: number, fraction: number, attempt: number }} state
 * @param {{ type: string, loaded?: number, phase?: string }} event
 * @returns {{ phase: string, loaded: number, total: number, fraction: number, attempt: number }}
 */
export function reduceLoad(state, event) {
  if (!event || typeof event.type !== 'string') return state;
  if (event.type === 'retry') return { ...state, attempt: state.attempt + 1 };
  if (event.type === 'progress') {
    const reported = Number.isFinite(event.loaded) && event.loaded > 0 ? event.loaded : 0;
    const loaded = Math.max(state.loaded, reported);
    const fraction = state.total > 0 ? Math.min(1, loaded / state.total) : state.fraction;
    return { ...state, loaded, fraction: Math.max(state.fraction, fraction) };
  }
  if (event.type === 'phase') {
    const next = event.phase;
    if (C.phaseRank[next] === undefined || C.phaseRank[next] < C.phaseRank[state.phase]) return state;
    const done = next === 'verify' || next === 'ready';
    const loaded = done ? Math.max(state.loaded, state.total) : state.loaded;
    const fraction = done ? 1 : state.fraction;
    return { ...state, phase: next, loaded, fraction: Math.max(state.fraction, fraction) };
  }
  return state;
}

/**
 * Delay before retry number `retryIndex` (1 = first retry). `rng` returns a value in [0, 1).
 * @param {number} retryIndex
 * @param {() => number} [rng]
 * @returns {number}
 */
export function backoffMs(retryIndex, rng = Math.random) {
  const step = retryIndex < 1 ? 1 : retryIndex;
  const grown = C.retryBaseMs * (C.retryBackoffFactor ** (step - 1));
  const exp = grown > C.retryCapMs ? C.retryCapMs : grown;
  const span = exp * C.retryJitter;
  const unit = rng();
  const centered = (Number.isFinite(unit) ? unit : 0) * 2 - 1;
  let raw = exp + centered * span;
  if (raw < 0) raw = 0;
  if (raw > C.retryCapMs) raw = C.retryCapMs;
  return Math.round(raw);
}

