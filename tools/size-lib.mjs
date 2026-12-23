// Shared classifiers for the page-weight audit. No build, no network.
// `classifyInput` returns one of: texture, sky, model, audio, font, shader, javascript, html, other.
import { brotliCompressSync, gzipSync, constants as zlibConstants } from 'node:zlib';

/** Map an esbuild input path (posix or absolute) to a weight category. */
export function classifyInput(filePath) {
  const p = String(filePath || '').replace(/\\/g, '/');
  const base = p.split('/').pop() || '';
  if (/(^|\/)assets\/tex\//.test(p)) return 'texture';
  if (/(^|\/)assets\/sky\//.test(p)) return 'sky';
  if (/\.(glb|gltf|hdr|exr)$/i.test(base)) return 'model';
  if (/audio_samples|\.(mp3|ogg|wav|m4a)$/i.test(p)) return 'audio';
  if (/\.(woff2?|ttf|otf)$/i.test(base)) return 'font';
  if (/\.(glsl|frag|vert)$/i.test(base) || /\/shaders?\//i.test(p)) return 'shader';
  if (/\.(js|mjs|cjs|ts|json)$/i.test(base) || p.includes('node_modules/three')) return 'javascript';
  if (/\.html?$/i.test(base)) return 'html';
  return 'other';
}

/**
 * esbuild dataurl/binary loaders store the file as base64 inside the bundle.
 * bytesInOutput includes that expansion plus a small JS wrapper.
 */
export function base64Overhead(rawBytes, bytesInOutput) {
  const raw = Math.max(0, rawBytes | 0);
  const out = Math.max(0, bytesInOutput | 0);
  const b64 = Math.ceil(raw / 3) * 4;
  return {
    rawBytes: raw,
    bytesInOutput: out,
    base64Bytes: b64,
    expansion: Math.max(0, out - raw),
  };
}

export function compressPair(buf) {
  const raw = Buffer.isBuffer(buf) ? buf : Buffer.from(buf);
  const gzip = gzipSync(raw, { level: 9 });
  const brotli = brotliCompressSync(raw, {
    params: { [zlibConstants.BROTLI_PARAM_QUALITY]: 6 },
  });
  return { identity: raw.length, gzip: gzip.length, brotli: brotli.length };
}

/** Share of a whole-file compressed size, by uncompressed weight. */
export function proportional(parts, compressedTotal) {
  const sum = parts.reduce((n, p) => n + p.bytes, 0) || 1;
  return parts.map((p) => ({
    ...p,
    transferGzip: Math.round(compressedTotal.gzip * p.bytes / sum),
    transferBrotli: Math.round(compressedTotal.brotli * p.bytes / sum),
  }));
}

export function markdownTable(rows, columns) {
  const head = '| ' + columns.map((c) => c.label).join(' | ') + ' |';
  const rule = '| ' + columns.map(() => '---').join(' | ') + ' |';
  const body = rows.map((row) => '| ' + columns.map((c) => {
    const v = row[c.key];
    return c.bytes ? formatBytes(v) : String(v ?? '');
  }).join(' | ') + ' |');
  return [head, rule, ...body].join('\n');
}

export function formatBytes(n) {
  const v = Number(n) || 0;
  if (v >= 1048576) return (v / 1048576).toFixed(2) + ' MB';
  if (v >= 1024) return (v / 1024).toFixed(1) + ' KB';
  return v + ' B';
}

export function sortByBytes(rows) {
  return [...rows].sort((a, b) => b.bytes - a.bytes || String(a.name).localeCompare(String(b.name)));
}
