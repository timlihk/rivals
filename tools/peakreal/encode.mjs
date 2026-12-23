// PEAKREAL encoders: ImageMagick for resampling and channel packing, basisu for KTX2 (mipmapped).
//   colour maps  ETC1S, sRGB (smallest; the scans are busy enough that ETC1S block noise does not show)
//   normal maps  ETC1S with X in the colour and Y in the alpha (rebuilt in the shader), renormalised per mip:
//                a third of the UASTC size on these dense scans, and rough stone hides the coarser slope
//   ORH and data UASTC with RDO, linear (ETC1S bleeds the three independent channels into each other)
//   the sky      UASTC with light RDO, sRGB (smooth gradients band under ETC1S)
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const THREADS = String(Math.max(1, Math.min(4, Number(process.env.PEAKREAL_THREADS) || 2)));

export const CODECS = Object.freeze({
  col: ['-q', '255', '-comp_level', '2'],
  colAlpha: ['-uastc', '-uastc_level', '2', '-uastc_rdo_l', '1.5'],
  nor: ['-q', '255', '-comp_level', '2', '-separate_rg_to_color_alpha'],
  orh: ['-uastc', '-uastc_level', '2', '-uastc_rdo_l', '2.0'],
  sky: ['-uastc', '-uastc_level', '2', '-uastc_rdo_l', '0.5'],
});

export function magick(args) {
  execFileSync('magick', args, { stdio: ['ignore', 'pipe', 'inherit'], maxBuffer: 1 << 28 });
}

// Encodes a PNG into a mipmapped KTX2. kind: a CODECS key. srgb: colour data. normal: renormalise mips.
export function basis(png, out, kind, { srgb = false, normal = false } = {}) {
  fs.mkdirSync(path.dirname(out), { recursive: true });
  const args = ['-ktx2', '-mipmap', '-max_threads', THREADS, ...CODECS[kind], srgb ? '-srgb' : '-linear',
    ...(normal ? ['-normal_map', '-renorm', '-mip_renorm'] : []), '-file', png, '-output_file', out];
  execFileSync('basisu', args, { stdio: ['ignore', 'pipe', 'inherit'] });
  return fs.statSync(out).size;
}

// Rows are flipped so that texture v runs up the image (the world-space shaders treat +v as +y / +z, and
// OpenGL normal maps keep their green channel meaning).
export function resize(src, size, out, extra = []) {
  magick([src, '-colorspace', 'sRGB', '-filter', 'Lanczos', '-resize', `${size}x${size}!`, ...extra, '-flip', 'PNG24:' + out]);
}
