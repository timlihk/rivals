// Included only in --packs --ktx2-dir trial shells. Keep all executable bytes
// behind a verified manifest hash, including when the host lacks WebCrypto.
import { RGBAFormat, RepeatWrapping, ClampToEdgeWrapping, NoColorSpace, SRGBColorSpace } from 'three';
import { ASSET_PACK_CONFIG } from './asset_pack_format.js';

const deadline = ASSET_PACK_CONFIG.matchWaitMs;
const extensions = ['WEBGL_compressed_texture_astc', 'WEBGL_compressed_texture_etc',
  'EXT_texture_compression_bptc', 'WEBGL_compressed_texture_s3tc'];

async function bounded(promise) {
  let timer;
  try {
    return await Promise.race([promise, new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error('KTX2 worker timeout')), deadline);
    })]);
  } finally { clearTimeout(timer); }
}

async function openCodec(renderer, load) {
  const result = await load('ktx-codec');
  const reader = result.reader;
  let loader;
  const urls = {};
  try {
    if (!reader?.verified) throw new Error('unverified KTX2 loader');
    const script = document.createElement('script');
    script.textContent = new TextDecoder().decode(reader.getArrayBuffer('loader.js'));
    for (const file of ['basis_transcoder.js', 'basis_transcoder.wasm']) {
      urls[file] = URL.createObjectURL(reader.getBlob(file));
    }
    try {
      document.head.append(script);
      loader = script.createLoader(renderer, urls);
    } finally { script.remove(); }
    // The three.js fallback list also contains uncompressed RGBA and PVRTC.
    // Only sample the compression families tested by this trial.
    loader.workerConfig.etc1Supported = loader.workerConfig.pvrtcSupported = false;
    await bounded(loader.init());
    return loader;
  } catch (error) { loader?.dispose(); throw error; }
  finally {
    reader?.release();
    Object.values(urls).forEach(url => URL.revokeObjectURL(url));
  }
}

export function trialPackLoader(game, loadNamed) {
  const mode = new URLSearchParams(location.search).get('textures');
  if (!['ktx2', 'uastc'].includes(mode)) return loadNamed;
  let codec, ref, workerFailed = false;
  const renderer = game.renderer;
  const stats = game.ktxTrial = { formats: {}, decoded: 0, transcodeMs: 0, uploadMs: 0, fallback: [] };
  const report = error => {
    if (stats.fallback.length < 32) stats.fallback.push(String(error?.message || error));
  };
  return async (manifest, name, opts) => {
    if (workerFailed || !manifest.packs['ktx-' + name] || !globalThis.crypto?.subtle ||
        !extensions.some(ext => renderer.extensions.has(ext))) return loadNamed(manifest, name, opts);
    const load = (key, options = opts) => loadNamed(manifest, key, options);
    // The codec is shared across selections. The compressed asset reader is evicted by the session.
    codec ||= openCodec(renderer, key => load(key, { ...opts, signal: undefined, onProgress: undefined }))
      .catch(e => { report(e); return null; });
    const loader = await codec;
    if (opts.signal.aborted || !loader) return load(name);
    const result = await load('ktx-' + name);
    if (!result.ok) { report(name + ': ' + result.reason); return load(name); }
    const compressed = result.reader;
    const lifetime = new AbortController();
    let webp;
    return { ...result, reader: {
      async upload(path, target, active) {
        const file = path.replace(/\.webp$/, '.ktx2');
        const sky = path.startsWith('sky/');
        let buf;
        if (mode === 'uastc' && /^tex\/(brick|gravel|tread)_col\.ktx2$/.test(file)) {
          ref ||= load('ktx-reference', { ...opts, signal: undefined, onProgress: undefined });
          buf = (await ref).reader?.getArrayBuffer('reference/' + file);
        } else buf = compressed.getArrayBuffer(file);
        if (!buf) throw new Error('missing ' + file);
        const start = performance.now();
        if (workerFailed) throw new Error('KTX2 worker unavailable');
        let tex;
        try {
          tex = await bounded(new Promise((resolve, reject) => loader.parse(buf, resolve, reject)));
        } catch (error) {
          if (error.message === 'KTX2 worker timeout' && !workerFailed) {
            workerFailed = true;
            loader.dispose();
          }
          throw error;
        }
        stats.transcodeMs += performance.now() - start;
        if (!active()) return null;
        const size = tex.image;
        const levels = 1 + Math.floor(Math.log2(Math.max(size.width, size.height)));
        if (!tex.isCompressedTexture || tex.format === RGBAFormat || tex.mipmaps.length !== levels ||
            Math.max(size.width, size.height) > renderer.capabilities.maxTextureSize) throw new Error('unsupported ' + file);
        const t = target || tex;
        t.dispose();
        Object.assign(t, { isCompressedTexture: true, image: size, mipmaps: tex.mipmaps, format: tex.format,
          generateMipmaps: false, flipY: false, colorSpace: sky || path.endsWith('_col.webp') ? SRGBColorSpace : NoColorSpace });
        t.wrapS = RepeatWrapping;
        t.wrapT = sky ? ClampToEdgeWrapping : RepeatWrapping;
        if (sky) t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
        t.needsUpdate = true;
        const beforeUpload = performance.now();
        const gl = renderer.getContext();
        // A restored context can still report an earlier error once; clear it so only this upload is judged.
        for (let i = 0; i < 8 && gl.getError() !== gl.NO_ERROR; i++);
        renderer.initTexture(t);
        if (gl.getError() !== gl.NO_ERROR || gl.isContextLost()) {
          t.dispose();
          throw new Error('GPU upload failed: ' + file);
        }
        stats.uploadMs += performance.now() - beforeUpload;
        stats.decoded++;
        stats.formats[t.format] = (stats.formats[t.format] || 0) + 1;
        return t;
      },
      async fallbackBlob(path, error) {
        report(path + ': ' + (error?.message || error));
        webp ||= load(name, { ...opts, signal: lifetime.signal, onProgress: undefined });
        return (await webp).reader?.getBlob(path);
      },
      release() {
        lifetime.abort();
        compressed.release();
        webp?.then(r => r.reader?.release());
      },
    } };
  };
}
