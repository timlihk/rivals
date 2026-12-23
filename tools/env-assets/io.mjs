// I/O helpers for the environment asset pipeline: cached downloads, ffmpeg decode, cwebp encode.
// Needs `ffmpeg` and `cwebp` on PATH. Downloads are cached in $RIVALS_ASSET_CACHE (default: OS temp dir).
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const CACHE = process.env.RIVALS_ASSET_CACHE || path.join(os.tmpdir(), 'rivals-env-cache');
fs.mkdirSync(CACHE, { recursive: true });

const API = 'https://api.polyhaven.com';

export async function fetchJson(url) {
  const res = await fetch(url, { headers: { 'User-Agent': 'rivals-asset-fetch' } });
  if (!res.ok) throw new Error(`GET ${url} -> ${res.status}`);
  return res.json();
}

// Downloads url into the cache (once) and returns the local path.
export async function download(url) {
  const dest = path.join(CACHE, decodeURIComponent(path.basename(new URL(url).pathname)));
  if (fs.existsSync(dest) && fs.statSync(dest).size > 0) return dest;
  const res = await fetch(url, { headers: { 'User-Agent': 'rivals-asset-fetch' } });
  if (!res.ok) throw new Error(`GET ${url} -> ${res.status}`);
  fs.writeFileSync(dest + '.part', Buffer.from(await res.arrayBuffer()));
  fs.renameSync(dest + '.part', dest);
  return dest;
}

export const polyFiles = (id) => fetchJson(`${API}/files/${id}`);
export const polyInfo = (id) => fetchJson(`${API}/info/${id}`);

function run(cmd, args, input) {
  const r = spawnSync(cmd, args, { input, maxBuffer: 1 << 30 });
  if (r.error) throw new Error(`${cmd} failed to start: ${r.error.message}`);
  if (r.status !== 0) throw new Error(`${cmd} ${args.join(' ')}\n${r.stderr.toString().slice(0, 800)}`);
  return r.stdout;
}

// Decodes any image ffmpeg reads into 8-bit RGBA, resampled to w x h.
// Falls back to ImageMagick when ffmpeg is missing or broken (e.g. a stale Homebrew dylib).
export function decodeRGBA(file, w, h) {
  let out;
  try {
    out = run('ffmpeg', ['-v', 'error', '-i', file, '-vf', `scale=${w}:${h}:flags=lanczos`,
      '-f', 'rawvideo', '-pix_fmt', 'rgba', '-']);
  } catch {
    out = run('magick', [file, '-filter', 'Lanczos', '-resize', `${w}x${h}!`, '-alpha', 'on', '-depth', '8', 'rgba:-']);
  }
  if (out.length !== w * h * 4) throw new Error(`decode ${file}: got ${out.length} bytes`);
  return new Uint8Array(out.buffer, out.byteOffset, out.length);
}

export function probeSize(file) {
  const s = run('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', file]);
  const [w, h] = s.toString().trim().split(',').map(Number);
  return { w, h };
}

// Decodes a Radiance .hdr into linear float planes (rows top-down).
export function decodeHdr(file) {
  const { w, h } = probeSize(file);
  const out = run('ffmpeg', ['-v', 'error', '-i', file, '-f', 'rawvideo', '-pix_fmt', 'gbrpf32le', '-']);
  const n = w * h;
  if (out.length !== n * 12) throw new Error(`decode ${file}: got ${out.length} bytes`);
  const buf = new ArrayBuffer(out.length);
  new Uint8Array(buf).set(out);
  const all = new Float32Array(buf);
  return { w, h, g: all.subarray(0, n), b: all.subarray(n, 2 * n), r: all.subarray(2 * n, 3 * n) };
}

// Encodes 8-bit RGBA (or RGB when alpha is unused) to WebP through a PAM pipe.
export function writeWebp(rgba, w, h, out, cwebpArgs = []) {
  const head = Buffer.from(`P7\nWIDTH ${w}\nHEIGHT ${h}\nDEPTH 4\nMAXVAL 255\nTUPLTYPE RGB_ALPHA\nENDHDR\n`);
  const tmp = path.join(CACHE, `enc-${process.pid}-${path.basename(out)}.pam`);
  fs.writeFileSync(tmp, Buffer.concat([head, Buffer.from(rgba.buffer, rgba.byteOffset, rgba.length)]));
  try {
    run('cwebp', ['-quiet', '-mt', '-m', '6', ...cwebpArgs, tmp, '-o', out]);
  } finally {
    fs.rmSync(tmp, { force: true });
  }
  return fs.statSync(out).size;
}

// sRGB <-> linear transfer functions.
export const toLin = (c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
export const toSrgb = (l) => (l <= 0.0031308 ? l * 12.92 : 1.055 * Math.pow(l, 1 / 2.4) - 0.055);
export const LIN = Float32Array.from({ length: 256 }, (_, i) => toLin(i / 255));
