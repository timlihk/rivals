// Scanned-surface KTX2 codec (every map): three's KTX2Loader with the Basis transcoder, shipped in its own pack ('real-codec',
// built by tools/peakreal/packs.mjs) and run only when the pack's manifest hash was verified. Same
// approach as the trial loader of src/asset_pack_ktx2.js (the page CSP forbids Function(), so the
// transcoder's Embind glue is precompiled at build time).
import { ASSET_PACK_CONFIG } from './asset_pack_format.js';
import { REAL_CODEC } from './real_maps.js';

const EXTENSIONS = ['WEBGL_compressed_texture_astc', 'WEBGL_compressed_texture_etc',
  'EXT_texture_compression_bptc', 'WEBGL_compressed_texture_s3tc'];

export function bounded(promise, ms = ASSET_PACK_CONFIG.matchWaitMs) {
  let timer;
  return Promise.race([promise, new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error('KTX2 worker timeout')), ms);
  })]).finally(() => clearTimeout(timer));
}

export const codecSupported = (renderer) => !!globalThis.crypto?.subtle && typeof document !== 'undefined' &&
  EXTENSIONS.some((ext) => renderer.extensions.has(ext));

// loadPack(name) -> the pack result of src/asset_pack.js loadNamedPack ({ ok, verified, reader }).
export async function openRealCodec(renderer, loadPack) {
  if (!codecSupported(renderer)) throw new Error('no compressed texture support');
  const result = await loadPack(REAL_CODEC);
  const reader = result?.reader;
  const urls = {};
  let loader;
  try {
    if (!result?.ok || !result.verified) throw new Error('unverified KTX2 codec');
    const script = document.createElement('script');
    script.textContent = new TextDecoder().decode(reader.getArrayBuffer('loader.js'));
    for (const file of ['basis_transcoder.js', 'basis_transcoder.wasm']) urls[file] = URL.createObjectURL(reader.getBlob(file));
    try {
      document.head.append(script);
      loader = script.createLoader(renderer, urls);
    } finally { script.remove(); }
    // ETC1 (no alpha) and PVRTC are left out: the normal maps keep their Y channel in alpha.
    loader.workerConfig.etc1Supported = loader.workerConfig.pvrtcSupported = false;
    await bounded(loader.init());
    return {
      transcode: (buffer) => bounded(new Promise((resolve, reject) => loader.parse(buffer, resolve, reject))),
      dispose: () => loader.dispose(),
    };
  } catch (error) {
    loader?.dispose();
    throw error;
  } finally {
    reader?.release();
    Object.values(urls).forEach((url) => URL.revokeObjectURL(url));
  }
}
