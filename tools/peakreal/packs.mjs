// Scanned-surface packs for `node build.mjs --packs`: the shared KTX2 codec ('real-codec') and, for every map in
// src/real_maps.js, one pack per tier and group ('<prefix>-<tier>-<group>') from the processed files in
// assets/<dir>/<tier>/. A group with no files gets no pack, and the game simply never asks for it (the session
// drops names missing from the manifest); a map whose folder is absent gets none at all.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { REAL_CODEC, REAL_MAPS } from '../../src/real_maps.js';
import { REAL_TIERS, realPackName, realGroupFiles } from '../../src/peak_real_packs.js';
import { CODEC_FILES, writeCodecFiles } from '../texture-ktx2-packs.mjs';

// Any small processed KTX2 file of any map: the codec is checked against it.
function codecFixture(assets) {
  for (const entry of Object.values(REAL_MAPS)) {
    const dir = path.join(assets, entry.dir, 'tablet');
    if (!fs.existsSync(dir)) continue;
    const files = fs.readdirSync(dir).filter((f) => f.endsWith('_orh.ktx2')).sort();
    const preferred = files.includes('granite_orh.ktx2') ? 'granite_orh.ktx2' : files[0];
    if (preferred) return path.join(dir, preferred);
  }
  return null;
}

export async function realPacks(root, packDir, onePack) {
  const assets = path.join(root, 'assets');
  const entries = {};
  const fixture = codecFixture(assets);
  if (!fixture) return entries; // no map's scans are in this checkout
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rivals-real-codec-'));
  try {
    await writeCodecFiles(dir, fs.readFileSync(fixture));
    entries[REAL_CODEC] = await onePack(REAL_CODEC, CODEC_FILES, packDir, dir);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  for (const [map, entry] of Object.entries(REAL_MAPS)) {
    for (const tier of REAL_TIERS) {
      const tierDir = path.join(assets, entry.dir, tier);
      if (!fs.existsSync(tierDir)) continue;
      const listing = fs.readdirSync(tierDir);
      for (const group of Object.keys(entry.groups)) {
        const files = realGroupFiles(tier, group, listing, map);
        const name = realPackName(tier, group, map);
        if (files.length) entries[name] = await onePack(name, files, packDir, assets);
      }
    }
  }
  return entries;
}
