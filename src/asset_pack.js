// Browser pack loader. Network, decode, and storage failures resolve to a fallback
// signal (see packFallback). They do not throw. Bytes are decoded only when asked.

import { createPackCache } from './asset_pack_cache.js';
import { parsePack, verifyPack } from './asset_pack_codec.js';
import {
  ASSET_PACK_CONFIG,
  backoffMs,
  digestSha256,
  initialLoadState,
  packFallback,
  reduceLoad,
} from './asset_pack_format.js';

export { selectPacks, packsToRelease } from './asset_pack_plan.js';

const C = ASSET_PACK_CONFIG;

/**
 * Load one manifest entry. Resolves to `{ ok, reader, verified, sha256, file }` or a fallback.
 * `file` is the content-hashed basename. `opts.fetch` null means fetch is absent.
 * Other opts: cache, baseUrl, onProgress, signal, timeoutMs, maxAttempts, sleep, random, digest, decoders.
 * @param {{ name: string, file: string, bytes: number, sha256: string }} entry
 * @param {object} [opts]
 * @returns {Promise<object>}
 */
export async function loadPack(entry, opts = {}) {
  try {
    return await loadPackInner(entry, opts);
  } catch (e) {
    return packFallback('network');
  }
}

/**
 * Look up `name` in the embedded manifest and load it. An unknown name is `missing`.
 * @param {{ packs?: Record<string, object> }|null} manifest
 * @param {string} name
 * @param {object} [opts] same options as {@link loadPack}
 * @returns {Promise<object>}
 */
export async function loadNamedPack(manifest, name, opts) {
  try {
    const entry = manifest && manifest.packs && manifest.packs[name];
    if (!entry) return packFallback('missing');
    return await loadPack(entry, opts);
  } catch (e) {
    return packFallback('network');
  }
}

async function loadPackInner(entry, opts) {
  const url = packUrl(entry, opts.baseUrl);
  if (!url) return packFallback('invalid');
  const digest = opts.digest === undefined ? digestSha256 : opts.digest;
  const cache = opts.cache === undefined ? createPackCache() : opts.cache;
  const emit = createEmit(opts.onProgress);
  let state = initialLoadState(entry.bytes);
  emit(state);
  const cached = await readCached(cache, url, entry, digest);
  if (cached) return finish(state, emit, present(cached.verifiedPack, entry.file, opts.decoders, true), entry.bytes);
  return fetchAttempts(entry, url, opts, digest, cache, state, emit);
}

function finish(state, emit, result, total) {
  let next = reduceLoad(state, { type: 'progress', loaded: total });
  next = reduceLoad(next, { type: 'phase', phase: 'verify' });
  next = reduceLoad(next, { type: 'phase', phase: 'ready' });
  emit(next);
  return result;
}

async function fetchAttempts(entry, url, opts, digest, cache, state, emit) {
  const attempts = positiveInt(opts.maxAttempts, C.maxAttempts);
  const sleep = opts.sleep || defaultSleep;
  const rng = opts.random || Math.random;
  let last = packFallback('network');
  let current = state;
  for (let attempt = 1; attempt <= attempts; attempt++) {
    if (attempt > 1) {
      current = reduceLoad(current, { type: 'retry' });
      emit(current);
      await sleep(backoffMs(attempt - 1, rng));
    }
    if (opts.signal && opts.signal.aborted) return packFallback('aborted');
    const result = await attemptFetch(entry, url, opts, digest, (loaded) => {
      current = reduceLoad(current, { type: 'progress', loaded });
      emit(current);
    });
    if (result.ok) {
      await storeVerified(cache, url, result);
      return finish(current, emit, present(result.verifiedPack, entry.file, opts.decoders), entry.bytes);
    }
    last = result;
    if (C.retryReasons.indexOf(result.reason) === -1) break;
  }
  emit(reduceLoad(current, { type: 'phase', phase: 'fallback' }));
  return last;
}

function createEmit(onProgress) {
  return (state) => {
    if (typeof onProgress === 'function') onProgress(Object.freeze({ ...state }));
  };
}

function positiveInt(value, fallback) {
  return Number.isInteger(value) && value > 0 ? value : fallback;
}

function defaultSleep(ms) {
  return new Promise((resolve) => { setTimeout(resolve, ms); });
}

async function storeVerified(cache, url, result) {
  if (!result.verified || !cache || typeof cache.put !== 'function') return;
  try {
    await cache.put(url, result.stored);
  } catch (e) { /* a full cache must not fail the load */ }
}

function packUrl(entry, baseUrl) {
  if (!entry || typeof entry.file !== 'string' || entry.file.indexOf('/') !== -1) return null;
  if (!Number.isInteger(entry.bytes) || entry.bytes < C.headerBytes || entry.bytes > C.maxPackBytes) return null;
  const rel = C.packPathPrefix + entry.file;
  if (baseUrl == null || baseUrl === '') return rel;
  const base = String(baseUrl);
  if (/[\0\s\\]/.test(base) || base.indexOf('..') !== -1) return null;
  return (base.endsWith('/') ? base.slice(0, -1) : base) + rel;
}

async function readCached(cache, url, entry, digest) {
  if (!cache || typeof cache.match !== 'function') return null;
  let hit = null;
  try {
    hit = await cache.match(url);
  } catch (e) {
    return null;
  }
  if (!hit || typeof hit.arrayBuffer !== 'function') return null;
  try {
    const bytes = new Uint8Array(await hit.arrayBuffer());
    const checked = await checkBytes(bytes, entry, digest);
    if (!checked.ok && cache.remove) await cache.remove(url);
    return checked.ok ? checked : null;
  } catch (e) {
    return null;
  }
}

async function attemptFetch(entry, url, opts, digest, onLoaded) {
  const fetchFn = opts.fetch === undefined ? globalThis.fetch : opts.fetch;
  if (typeof fetchFn !== 'function') return packFallback('unavailable');
  const gate = linkAbort(opts.signal, positiveInt(opts.timeoutMs, C.fetchTimeoutMs));
  try {
    const response = await fetchFn(url, {
      method: 'GET',
      signal: gate.signal,
      cache: C.fetchCacheMode,
      redirect: C.fetchRedirect,
      credentials: C.fetchCredentials,
    });
    if (!response || !response.ok) return packFallback('network');
    const body = await readBody(response, entry.bytes, onLoaded, gate.signal);
    if (!body.ok) return body;
    return await checkBytes(body.bytes, entry, digest);
  } catch (e) {
    return packFallback(gate.aborted() ? gate.reason() : 'network');
  } finally {
    gate.clear();
  }
}

function linkAbort(outer, ms) {
  const ac = new AbortController();
  let why = C.abortToken;
  const timer = setTimeout(() => { why = C.timeoutToken; ac.abort(); }, ms);
  const onOuter = () => { why = C.abortToken; ac.abort(); };
  if (outer) {
    if (outer.aborted) onOuter();
    else outer.addEventListener('abort', onOuter, { once: true });
  }
  return {
    signal: ac.signal,
    aborted: () => ac.signal.aborted,
    reason: () => (why === C.timeoutToken ? 'timeout' : 'aborted'),
    clear: () => {
      clearTimeout(timer);
      if (outer) outer.removeEventListener('abort', onOuter);
    },
  };
}

async function readBody(response, expected, onLoaded, signal) {
  if (response.body && typeof response.body.getReader === 'function') {
    return readStream(response.body.getReader(), expected, onLoaded, signal);
  }
  if (typeof response.arrayBuffer !== 'function') return packFallback('network');
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (signal && signal.aborted) return packFallback('aborted');
  if (bytes.byteLength > expected || bytes.byteLength > C.maxPackBytes) return packFallback('integrity');
  onLoaded(bytes.byteLength);
  return { ok: true, bytes };
}

async function readStream(reader, expected, onLoaded, signal) {
  const chunks = [];
  let received = 0;
  try {
    for (;;) {
      if (signal && signal.aborted) return packFallback('aborted');
      const step = await reader.read();
      if (step.done) break;
      const gained = takeChunk(step.value);
      if (!gained) continue;
      received += gained.byteLength;
      if (received > expected || received > C.maxPackBytes) return packFallback('integrity');
      chunks.push(gained);
      onLoaded(received);
    }
  } catch (e) {
    return packFallback(signal && signal.aborted ? 'aborted' : 'network');
  } finally {
    try { await reader.cancel(); } catch (e) { /* already finished or failed */ }
  }
  return { ok: true, bytes: joinChunks(chunks, received) };
}

function takeChunk(value) {
  if (!value || !value.byteLength) return null;
  const copy = new Uint8Array(value.byteLength);
  copy.set(value);
  return copy;
}

function joinChunks(chunks, received) {
  const bytes = new Uint8Array(received);
  let at = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, at);
    at += chunk.byteLength;
  }
  return bytes;
}

async function checkBytes(bytes, entry, digest) {
  if (bytes.byteLength < entry.bytes) return packFallback('truncated');
  const parsed = parsePack(bytes);
  if (!parsed.ok) return parsed;
  const verified = await verifyPack(parsed, entry, digest);
  if (!verified.ok) return verified;
  return { ok: true, verifiedPack: verified, stored: bytes, verified: verified.verified };
}

function present(verified, file, decoders, cached = false) {
  return Object.freeze({
    ok: true,
    reason: null,
    verified: !!verified.verified,
    cached: !!cached,
    sha256: verified.sha256,
    file,
    reader: createAssetReader(verified, decoders),
  });
}

/**
 * Lazy view of a parsed pack. Unknown names and missing decoders return null.
 * `release` drops decoded bitmaps and the packed bytes. Later reads return null.
 * @param {object|null} parsed result of parsePack / verifyPack, or a fallback
 * @param {{ decodeImage?: Function, decodeAudio?: Function }} [deps]
 * @returns {object}
 */
export function createAssetReader(parsed, deps = {}) {
  if (!parsed || !parsed.ok) return deadReader(parsed && parsed.reason);
  const byName = new Map();
  for (const asset of parsed.index.assets) byName.set(asset.name, asset);
  const decoded = new Map();
  let released = false;
  let bytes = parsed.bytes;
  const blobBase = parsed.blobBase;
  const copyOf = (asset) => copyAsset(bytes, blobBase, asset);
  return {
    ok: true,
    verified: !!parsed.verified,
    names: () => (released ? [] : [...byName.keys()]),
    getArrayBuffer: (name) => bufferOf(released, byName, copyOf, name),
    getBlob: (name) => blobOf(released, byName, copyOf, name),
    getImageBitmap: (name) => imageOf(released, byName, copyOf, decoded, deps, name, () => released),
    getAudio: (name, ctx) => audioOf(released, byName, copyOf, decoded, deps, name, ctx, () => released),
    release: () => { released = true; bytes = null; dropDecoded(decoded); },
  };
}

function copyAsset(bytes, blobBase, asset) {
  if (!bytes) return null;
  const out = new Uint8Array(asset.length);
  out.set(bytes.subarray(blobBase + asset.offset, blobBase + asset.offset + asset.length));
  return out;
}

function deadReader(reason) {
  return {
    ok: false,
    reason: reason || 'missing',
    verified: false,
    names: () => [],
    getArrayBuffer: () => null,
    getBlob: () => null,
    getImageBitmap: async () => null,
    getAudio: async () => null,
    release: () => {},
  };
}

function bufferOf(released, byName, copyOf, name) {
  if (released) return null;
  const copy = namedCopy(byName, copyOf, name);
  return copy ? copy.buffer : null;
}

function blobOf(released, byName, copyOf, name) {
  if (released || typeof Blob !== 'function') return null;
  const asset = byName.get(name);
  const copy = namedCopy(byName, copyOf, name);
  if (!asset || !copy) return null;
  return new Blob([copy], { type: asset.mime });
}

function namedCopy(byName, copyOf, name) {
  const asset = byName.get(name);
  return asset ? copyOf(asset) : null;
}

async function imageOf(released, byName, copyOf, decoded, deps, name, isReleased) {
  if (released) return null;
  const asset = byName.get(name);
  if (!asset || C.imageMimes.indexOf(asset.mime) === -1) return null;
  if (decoded.has(name)) return decoded.get(name);
  const decode = deps.decodeImage || (typeof createImageBitmap === 'function' ? createImageBitmap : null);
  if (typeof decode !== 'function' || typeof Blob !== 'function') return null;
  const raw = copyOf(asset);
  if (!raw) return null;
  try {
    const bitmap = await decode(new Blob([raw], { type: asset.mime }));
    if (isReleased()) {
      closeBitmap(bitmap);
      return null;
    }
    decoded.set(name, bitmap);
    return bitmap;
  } catch (e) {
    return null;
  }
}

async function audioOf(released, byName, copyOf, decoded, deps, name, ctx, isReleased) {
  if (released) return null;
  const asset = byName.get(name);
  if (!asset || C.audioMimes.indexOf(asset.mime) === -1) return null;
  const key = 'audio:' + name;
  if (decoded.has(key)) return decoded.get(key);
  const raw = copyOf(asset);
  if (!raw) return null;
  try {
    const audio = deps.decodeAudio
      ? await deps.decodeAudio(raw.buffer, ctx)
      : await decodeAudioData(ctx, raw.buffer);
    if (!audio || isReleased()) return null;
    decoded.set(key, audio);
    return audio;
  } catch (e) {
    return null;
  }
}

// Promise form on a copy of the bytes, as src/audio_bank.js does: passing callbacks as well detaches the
// buffer on older WebKit and the promise then rejects, so the callback form is only the fallback and it
// gets a fresh copy. Resolves null when there is no context to decode with.
export function decodeAudioData(ctx, buffer) {
  if (!ctx || typeof ctx.decodeAudioData !== 'function') return Promise.resolve(null);
  return new Promise((resolve) => {
    let settled = false;
    const done = (b) => { if (!settled) { settled = true; resolve(b || null); } };
    const fail = () => done(null);
    const slice = () => { try { return buffer.slice(0); } catch (e) { return buffer; } };
    try {
      const p = ctx.decodeAudioData(slice());
      if (p && typeof p.then === 'function') { p.then((b) => done(b), () => decodeWithCallbacks(ctx, slice(), done, fail)); return; }
    } catch (e) { /* no promise form on this context */ }
    decodeWithCallbacks(ctx, slice(), done, fail);
  });
}

function decodeWithCallbacks(ctx, buffer, done, fail) {
  try {
    const p = ctx.decodeAudioData(buffer, (b) => done(b), fail);
    if (p && typeof p.then === 'function') p.then((b) => done(b), fail);
  } catch (e) { fail(); }
}

function dropDecoded(decoded) {
  for (const value of decoded.values()) closeBitmap(value);
  decoded.clear();
}

function closeBitmap(value) {
  if (value && typeof value.close === 'function') {
    try { value.close(); } catch (e) { /* already closed */ }
  }
}
