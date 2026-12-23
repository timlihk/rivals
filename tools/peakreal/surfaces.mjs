// PEAKREAL surface sets: Poly Haven 2K scans -> <key>_col / _nor / _orh KTX2 at full and tablet size.
// ORH packs ambient occlusion (R), roughness (G) and the height map (B, stretched to 0..1) into one map.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { download, pick } from './fetch.mjs';
import { magick, basis, resize } from './encode.mjs';
import { TIERS } from './sources.mjs';

// Mean colour of an image in linear RGB (0..1), for the in-game brightness calibration.
function meanLinear(png) {
  const out = execFileSync('magick', [png, '-colorspace', 'RGB', '-resize', '1x1!', '-depth', '16', 'txt:-']).toString();
  const m = out.match(/\((\d+(?:\.\d+)?),(\d+(?:\.\d+)?),(\d+(?:\.\d+)?)/);
  if (!m) throw new Error('mean colour of ' + png);
  return [1, 2, 3].map((i) => Math.round((Number(m[i]) / 65535) * 1e4) / 1e4);
}

export async function processSurface(s, d, outRoot, work) {
  const files = d.files;
  const src = {
    col: await download(s.id, pick(files, 'Diffuse', '2k', ['jpg', 'png'])),
    nor: await download(s.id, pick(files, 'nor_gl', '2k', ['png', 'jpg'])),
    arm: await download(s.id, pick(files, 'arm', '2k', ['png', 'jpg'])),
    disp: await download(s.id, pick(files, 'Displacement', '2k', ['png', 'jpg'])),
  };
  const rows = [];
  let mean = null;
  for (const [tier, k] of Object.entries(TIERS)) {
    const dir = path.join(outRoot, tier), tmp = (n) => path.join(work, `${s.key}_${tier}_${n}.png`);
    const col = Math.round(s.col * k), nor = Math.round(s.nor * k), orh = Math.round(s.orh * k);
    resize(src.col, col, tmp('col'), ['-modulate', `100,${Math.round(s.sat * 100)},100`]);
    if (tier === 'full') mean = meanLinear(tmp('col'));
    resize(src.nor, nor, tmp('nor'));
    // ORH: R = AO and G = roughness from the ARM map, B = the height map with its range stretched
    magick([src.arm, '-filter', 'Lanczos', '-resize', `${orh}x${orh}!`, '-depth', '8', tmp('arm')]);
    magick([src.disp, '-filter', 'Lanczos', '-resize', `${orh}x${orh}!`, '-colorspace', 'Gray', '-auto-level', '-depth', '8', tmp('h')]);
    magick(['(', tmp('arm'), '-channel', 'R', '-separate', '+channel', ')', '(', tmp('arm'), '-channel', 'G', '-separate', '+channel', ')',
      tmp('h'), '-set', 'colorspace', 'sRGB', '-combine', '-flip', 'PNG24:' + tmp('orh')]);
    const bytes = {
      col: basis(tmp('col'), path.join(dir, `${s.key}_col.ktx2`), 'col', { srgb: true }),
      nor: basis(tmp('nor'), path.join(dir, `${s.key}_nor.ktx2`), 'nor', { normal: true }),
      orh: basis(tmp('orh'), path.join(dir, `${s.key}_orh.ktx2`), 'orh'),
    };
    rows.push({ tier, sizes: { col, nor, orh }, bytes });
    for (const f of fs.readdirSync(work)) if (f.startsWith(`${s.key}_${tier}_`)) fs.rmSync(path.join(work, f));
  }
  const mm = d.info.dimensions || [2000, 2000];
  return { key: s.key, metres: Math.round(mm[0]) / 1000, meanCol: mean, tiers: rows };
}
