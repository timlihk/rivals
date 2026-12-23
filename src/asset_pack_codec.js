// Deterministic pack bytes: build, structural parse, and sha-256 verify.
// Every limit comes from ASSET_PACK_CONFIG. No I/O.

import {
  ASSET_PACK_CONFIG,
  fileNameFor,
  isPackName,
  isSha256,
  mimeForName,
  packFallback,
  validAssetName,
} from './asset_pack_format.js';

const C = ASSET_PACK_CONFIG;

function readU32(u8, offset) {
  return new DataView(u8.buffer, u8.byteOffset + offset, C.u32Bytes).getUint32(0, true);
}

function writeU32(view, offset, value) {
  view.setUint32(offset, value, true);
}

function asBytes(bytes) {
  if (bytes instanceof Uint8Array) return bytes;
  if (bytes instanceof ArrayBuffer) return new Uint8Array(bytes);
  return null;
}

/**
 * Build a pack. `digest` maps bytes to a lowercase sha-256 hex (required).
 * Same files always produce the same bytes. Input arrays are not modified.
 * @param {{ name: string, files: { name: string, bytes: Uint8Array|ArrayBuffer, mime?: string }[] }} input
 * @param {{ digest: (bytes: Uint8Array) => Promise<string> }} opts
 * @returns {Promise<{ ok: true, bytes: Uint8Array, entry: { name: string, file: string, bytes: number, sha256: string }, index: object }|{ ok: false, reason: string, verified: false, reader: null }>}
 */
export async function buildPack(input, opts) {
  try {
    return await buildPackInner(input, opts);
  } catch (e) {
    return packFallback('invalid');
  }
}

async function buildPackInner(input, opts) {
  if (!input || !isPackName(input.name) || !Array.isArray(input.files)) return packFallback('invalid');
  if (!opts || typeof opts.digest !== 'function') return packFallback('invalid');
  if (input.files.length > C.maxAssets) return packFallback('invalid');
  const sorted = input.files.map((file) => ({ name: file && file.name, bytes: file && file.bytes, mime: file && file.mime }));
  sorted.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  const assets = [];
  let cursor = 0;
  for (const file of sorted) {
    if (!validAssetName(file.name)) return packFallback('invalid');
    if (assets.length && assets[assets.length - 1].name === file.name) return packFallback('invalid');
    const raw = asBytes(file.bytes);
    if (!raw) return packFallback('invalid');
    const mime = typeof file.mime === 'string' ? file.mime : mimeForName(file.name);
    if (mime.length > C.maxMimeLength || !C.mimeRe.test(mime)) return packFallback('invalid');
    const sha256 = await opts.digest(raw);
    if (!isSha256(sha256)) return packFallback('invalid');
    assets.push({ name: file.name, mime, offset: cursor, length: raw.byteLength, sha256, raw });
    cursor += raw.byteLength;
  }
  const index = { v: C.version, name: input.name, assets: assets.map(indexAsset) };
  const indexBytes = new TextEncoder().encode(JSON.stringify(index));
  if (indexBytes.byteLength === 0 || indexBytes.byteLength > C.maxIndexBytes) return packFallback('invalid');
  const total = C.headerBytes + indexBytes.byteLength + cursor;
  if (total > C.maxPackBytes) return packFallback('invalid');
  const out = new Uint8Array(total);
  out.set(new TextEncoder().encode(C.magic), 0);
  const view = new DataView(out.buffer);
  writeU32(view, C.magicBytes, C.version);
  writeU32(view, C.magicBytes + C.u32Bytes, indexBytes.byteLength);
  out.set(indexBytes, C.headerBytes);
  let at = C.headerBytes + indexBytes.byteLength;
  for (const asset of assets) {
    out.set(asset.raw, at);
    at += asset.raw.byteLength;
  }
  const sha256 = await opts.digest(out);
  const file = fileNameFor(input.name, sha256);
  if (!file) return packFallback('invalid');
  return {
    ok: true,
    bytes: out,
    entry: Object.freeze({ name: input.name, file, bytes: out.byteLength, sha256 }),
    index,
  };
}

function indexAsset(asset) {
  return { name: asset.name, mime: asset.mime, offset: asset.offset, length: asset.length, sha256: asset.sha256 };
}

/**
 * Structural parse. A short buffer is `truncated`. A bad header or index is `corrupt`.
 * Does not hash. Does not throw.
 * @param {Uint8Array|ArrayBuffer} buffer
 * @returns {{ ok: true, bytes: Uint8Array, index: object, blobBase: number, verified: false, sha256: null }|{ ok: false, reason: string, verified: false, reader: null }}
 */
export function parsePack(buffer) {
  const bytes = asBytes(buffer);
  if (!bytes || bytes.byteLength < C.headerBytes) return packFallback('truncated');
  let magic = '';
  for (let i = 0; i < C.magicBytes; i++) magic += String.fromCharCode(bytes[i]);
  if (magic !== C.magic) return packFallback('corrupt');
  const version = readU32(bytes, C.magicBytes);
  const indexLen = readU32(bytes, C.magicBytes + C.u32Bytes);
  if (version !== C.version || indexLen < 1 || indexLen > C.maxIndexBytes) return packFallback('corrupt');
  const blobBase = C.headerBytes + indexLen;
  if (bytes.byteLength < blobBase) return packFallback('truncated');
  let index;
  try {
    index = JSON.parse(new TextDecoder().decode(bytes.subarray(C.headerBytes, blobBase)));
  } catch (e) {
    return packFallback('corrupt');
  }
  if (!validIndex(index)) return packFallback('corrupt');
  let cursor = 0;
  for (const asset of index.assets) {
    if (asset.offset !== cursor) return packFallback('corrupt');
    if (asset.offset + asset.length < asset.offset) return packFallback('corrupt');
    cursor += asset.length;
    if (blobBase + cursor > bytes.byteLength) return packFallback('truncated');
  }
  if (blobBase + cursor !== bytes.byteLength) return packFallback('corrupt');
  return { ok: true, bytes, index, blobBase, verified: false, sha256: null };
}

function validIndex(index) {
  if (!index || index.v !== C.version || !isPackName(index.name)) return false;
  if (!Array.isArray(index.assets) || index.assets.length > C.maxAssets) return false;
  let prev = '';
  for (const asset of index.assets) {
    if (!asset || !validAssetName(asset.name) || asset.name <= prev) return false;
    prev = asset.name;
    if (!Number.isInteger(asset.offset) || asset.offset < 0) return false;
    if (!Number.isInteger(asset.length) || asset.length < 0 || asset.length > C.maxPackBytes) return false;
    if (!isSha256(asset.sha256)) return false;
    if (typeof asset.mime !== 'string' || asset.mime.length > C.maxMimeLength || !C.mimeRe.test(asset.mime)) return false;
  }
  return true;
}

/**
 * Hash the whole file and each asset. `digest` null means WebCrypto is missing:
 * the pack stays usable and `verified` is false. A short body is `truncated`.
 * @param {{ ok: true, bytes: Uint8Array, index: object, blobBase: number }} parsed
 * @param {{ name: string, file: string, bytes: number, sha256: string }|null} expected
 * @param {((bytes: Uint8Array) => Promise<string|null>)|null} digest
 * @returns {Promise<object>}
 */
export async function verifyPack(parsed, expected, digest) {
  if (!parsed || !parsed.ok) return parsed && parsed.ok === false ? parsed : packFallback('corrupt');
  if (expected) {
    if (!isPackName(expected.name) || !isSha256(expected.sha256)) return packFallback('invalid');
    if (parsed.bytes.byteLength < expected.bytes) return packFallback('truncated');
    if (parsed.bytes.byteLength > expected.bytes) return packFallback('integrity');
    if (parsed.index.name !== expected.name) return packFallback('corrupt');
    if (expected.file !== fileNameFor(expected.name, expected.sha256)) return packFallback('invalid');
  }
  if (typeof digest !== 'function') return { ...parsed, verified: false, sha256: null };
  let whole;
  try {
    whole = await digest(parsed.bytes);
  } catch (e) {
    return packFallback('integrity');
  }
  if (whole == null) return { ...parsed, verified: false, sha256: null };
  if (!isSha256(whole)) return packFallback('integrity');
  if (expected && (whole !== expected.sha256 || fileNameFor(parsed.index.name, whole) !== expected.file)) {
    return packFallback('integrity');
  }
  for (const asset of parsed.index.assets) {
    const slice = parsed.bytes.subarray(parsed.blobBase + asset.offset, parsed.blobBase + asset.offset + asset.length);
    let hash;
    try {
      hash = await digest(slice);
    } catch (e) {
      return packFallback('integrity');
    }
    if (hash == null) return { ...parsed, verified: false, sha256: whole };
    if (hash !== asset.sha256) return packFallback('integrity');
  }
  return { ...parsed, verified: true, sha256: whole };
}
