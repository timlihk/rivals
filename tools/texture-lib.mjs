// WebP header parse, GPU upload estimate, and iPad texel-density flags.
// three.js r170 uploads an HTMLImageElement as RGBA8 (texImage2D). Mipmaps
// add the geometric series 1 + 1/4 + 1/16 ... = 4/3 when generateMipmaps is on.

export const TABLET = { width: 2360, height: 1640, fovDeg: 80, viewM: 2 };

const RGBA8 = 4;
const MIP_FACTOR = 4 / 3;
const ASTC_4X4_BYTES_PER_PIXEL = 16 / 16;
const ASTC_6X6_BYTES_PER_PIXEL = 16 / 36;

export function gpuBytesRGBA8(width, height, mipmaps = true) {
  const base = Math.max(0, width) * Math.max(0, height) * RGBA8;
  return Math.round(base * (mipmaps ? MIP_FACTOR : 1));
}

export function gpuBytesASTC(width, height, block, mipmaps = true) {
  const bpp = block === 6 ? ASTC_6X6_BYTES_PER_PIXEL : ASTC_4X4_BYTES_PER_PIXEL;
  const base = Math.max(0, width) * Math.max(0, height) * bpp;
  return Math.round(base * (mipmaps ? MIP_FACTOR : 1));
}

/** RIFF/WEBP. Returns null when the buffer is not a WebP. */
export function parseWebp(buf) {
  if (!buf || buf.length < 16) return null;
  if (buf.toString('ascii', 0, 4) !== 'RIFF') return null;
  if (buf.toString('ascii', 8, 12) !== 'WEBP') return null;
  let offset = 12;
  let width = 0;
  let height = 0;
  let alpha = false;
  let format = 'webp';
  while (offset + 8 <= buf.length) {
    const tag = buf.toString('ascii', offset, offset + 4);
    const size = buf.readUInt32LE(offset + 4);
    const start = offset + 8;
    const end = Math.min(buf.length, start + size + (size & 1));
    if (tag === 'VP8X' && size >= 10 && start + 10 <= buf.length) {
      format = 'VP8X';
      const flags = buf[start];
      alpha = (flags & 0x04) !== 0;
      width = 1 + (buf[start + 4] | (buf[start + 5] << 8) | (buf[start + 6] << 16));
      height = 1 + (buf[start + 7] | (buf[start + 8] << 8) | (buf[start + 9] << 16));
    } else if (tag === 'VP8 ' && width === 0 && start + 10 <= buf.length) {
      format = 'VP8';
      const bits = buf.readUInt32LE(start + 6);
      width = bits & 0x3fff;
      height = (bits >> 16) & 0x3fff;
    } else if (tag === 'VP8L' && width === 0 && start + 5 <= buf.length) {
      format = 'VP8L';
      alpha = true;
      const b0 = buf[start + 1];
      const b1 = buf[start + 2];
      const b2 = buf[start + 3];
      const b3 = buf[start + 4];
      width = 1 + (b0 | ((b1 & 0x3f) << 8));
      height = 1 + (((b1 & 0xc0) >> 6) | (b2 << 2) | ((b3 & 0x0f) << 10));
    } else if (tag === 'ALPH') {
      alpha = true;
    }
    offset = end;
    if (size > buf.length) break;
  }
  if (!width || !height) return null;
  return { width, height, alpha, format };
}

/**
 * Vertical FOV matches THREE.PerspectiveCamera (src/main.js settings.fov default 80).
 * Texels per screen pixel at `viewM` metres for a tile `tileM` metres wide.
 */
export function texelsPerScreenPixel(texPx, tileM, screenPx, viewM, fovDeg) {
  const world = 2 * viewM * Math.tan((fovDeg * Math.PI / 180) / 2);
  const pxPerMetre = screenPx / world;
  const texPerMetre = texPx / tileM;
  return texPerMetre / pxPerMetre;
}

export function roleOf(name) {
  if (/_nor\./.test(name)) return 'normal';
  if (/_arm\.|_orm\./.test(name)) return 'orm';
  if (/_col\./.test(name)) return 'albedo';
  if (/sky|hdri/i.test(name)) return 'sky';
  return 'other';
}

/**
 * flags: oversized (more than 1.25 texels per screen pixel at 2 m on the long tablet edge),
 * halfNormal (normal map whose longest side is above 512),
 * ktx2 (any photo larger than 256, worth ASTC).
 */
export function flagTexture(row) {
  const flags = [];
  const longEdge = Math.max(row.width, row.height);
  const tile = row.tileM || 2;
  const density = texelsPerScreenPixel(longEdge, tile, TABLET.height, TABLET.viewM, TABLET.fovDeg);
  row.texelsPerScreenPx = Math.round(density * 100) / 100;
  if (density > 1.25 && row.role !== 'sky') flags.push('oversized');
  if (row.role === 'normal' && longEdge > 512) flags.push('half-normal');
  if (longEdge > 256 && row.role !== 'sky') flags.push('ktx2-candidate');
  if (row.duplicateOf) flags.push('duplicate');
  row.flags = flags;
  return row;
}
