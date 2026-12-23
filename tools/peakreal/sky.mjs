// PEAKREAL sky: the pure-sky HDRI as The Peak's visible sky and image-based light.
// Same encoding as the photographed skies of src/sky.js (8-bit sRGB of x / (1 + x), x = k * radiance,
// cropped to ELMIN..90 deg), rolled so the photographed sun sits on PEAK_SUN's azimuth, then KTX2 (UASTC).
// The measured sun and sky values are returned for assets/peakreal/peakreal.json.
import path from 'node:path';
import fs from 'node:fs';
import { download, pick } from './fetch.mjs';
import { basis } from './encode.mjs';
import { TIERS } from './sources.mjs';
import { ELMIN, luminance, findSun, measureSun, skyStats } from '../env-assets/skies.mjs';
import { decodeHdr, toSrgb } from '../env-assets/io.mjs';
import { PEAK_SUN_DIR } from './peak_sun.mjs';

const r4 = (v) => Math.round(v * 1e4) / 1e4;
const enc = (x) => toSrgb(x / (1 + x));

// Box-filtered, rolled, cropped equirect as 8-bit RGB rows (top row = zenith), written as a PPM.
function encodeRows(img, k, shift, ow, oh, out) {
  const { w, h } = img, rows = Math.round(((90 - ELMIN) / 180) * h);
  const px = Buffer.alloc(ow * oh * 3);
  const fx = w / ow, fy = rows / oh;
  for (let y = 0; y < oh; y++) for (let x = 0; x < ow; x++) {
    let r = 0, g = 0, b = 0, n = 0;
    for (let sy = Math.floor(y * fy); sy < Math.min(rows, Math.ceil((y + 1) * fy)); sy++) {
      for (let sx = Math.floor(x * fx); sx < Math.ceil((x + 1) * fx); sx++) {
        const i = sy * w + ((((sx - shift) % w) + w) % w);
        r += img.r[i]; g += img.g[i]; b += img.b[i]; n++;
      }
    }
    const o = (y * ow + x) * 3, s = k / n;
    px[o] = Math.round(enc(r * s) * 255); px[o + 1] = Math.round(enc(g * s) * 255); px[o + 2] = Math.round(enc(b * s) * 255);
  }
  fs.writeFileSync(out, Buffer.concat([Buffer.from(`P6\n${ow} ${oh}\n255\n`), px]));
}

// sunDir: the map's sun direction (unit vector) whose azimuth the photographed sun is rolled onto.
export async function processSky(s, d, outRoot, work, sunDir = PEAK_SUN_DIR) {
  const file = await download(s.id, pick(d.files.hdri ? { hdri: d.files.hdri } : d.files, 'hdri', s.res, ['hdr']));
  const img = decodeHdr(file), L = luminance(img);
  const sun = findSun(img, L), sunM = measureSun(img, L, sun), st = skyStats(img, L, sunM);
  const want = Math.atan2(sunDir[2], sunDir[0]), have = Math.atan2(sunM.dir[2], sunM.dir[0]);
  const shift = Math.round(((want - have) / (2 * Math.PI)) * img.w);
  const rot = (2 * Math.PI * shift) / img.w, c = Math.cos(rot), sn = Math.sin(rot), sd = sunM.dir;
  const dir = [sd[0] * c - sd[2] * sn, sd[1], sd[0] * sn + sd[2] * c];
  const tiers = [];
  for (const [tier, f] of Object.entries(TIERS)) {
    const ow = Math.round(s.width * f), oh = Math.round((ow * ((90 - ELMIN) / 360)) / 4) * 4;
    const ppm = path.join(work, `sky_${tier}.ppm`), png = path.join(work, `sky_${tier}.png`);
    encodeRows(img, st.k, shift, ow, oh, ppm);
    const { execFileSync } = await import('node:child_process');
    execFileSync('magick', [ppm, '-flip', 'PNG24:' + png]);
    const bytes = basis(png, path.join(outRoot, tier, 'sky.ktx2'), 'sky', { srgb: true });
    tiers.push({ tier, width: ow, height: oh, bytes });
    fs.rmSync(ppm); fs.rmSync(png);
  }
  return {
    id: s.id, elMin: ELMIN, k: r4(st.k), sunDir: dir.map(r4), sunElevationDeg: r4(Math.asin(dir[1]) * 180 / Math.PI),
    sunE: sunM.E.map(r4), skyE: st.E.map(r4), horizon: st.horizon.map(r4), zenith: st.zenith.map(r4), skyMedian: r4(st.median), tiers,
  };
}
