// Optional, local-only trial. The normal release build has no encoder dependency.
import { compileBindings } from './texture-ktx2-bindings.mjs';
import { build } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { PHOTO_GROUPS, PHOTO_CHANNELS, SKY_KEYS } from '../src/asset_pack_groups.js';

export const CODEC_FILES = Object.freeze(['loader.js', 'basis_transcoder.js', 'basis_transcoder.wasm']);

// The KTX2 codec files (three's KTX2Loader as an IIFE, the Basis transcoder with its Embind glue precompiled
// against `fixture`, a small KTX2 file) written into `dir`. Also used by tools/peakreal/packs.mjs.
export async function writeCodecFiles(dir, fixture) {
  const source = `import { LoadingManager } from 'three';
    import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
    document.currentScript.createLoader = (renderer, urls) => {
      const manager = new LoadingManager().setURLModifier(name => urls[name]);
      return new KTX2Loader(manager).setWorkerLimit(1).detectSupport(renderer);
    };`;
  await build({ stdin: { contents: source, resolveDir: process.cwd() }, bundle: true,
    format: 'iife', target: 'es2020', minify: true, outfile: path.join(dir, 'loader.js') });
  const basis = 'node_modules/three/examples/jsm/libs/basis/';
  const wasm = fs.readFileSync(basis + 'basis_transcoder.wasm');
  const js = await compileBindings(fs.readFileSync(basis + 'basis_transcoder.js', 'utf8'), wasm, fixture);
  fs.writeFileSync(path.join(dir, 'basis_transcoder.js'), js);
  fs.writeFileSync(path.join(dir, 'basis_transcoder.wasm'), wasm);
}

export async function textureTrialPacks(encodeDir, packDir, onePack) {
  const entries = {};
  const add = async (name, files, dir = encodeDir) => {
    entries[name] = await onePack(name, files, packDir, dir);
  };
  for (const sky of SKY_KEYS) await add('ktx-sky-tablet-' + sky, ['sky/' + sky + '.ktx2']);
  for (const [group, keys] of Object.entries(PHOTO_GROUPS)) {
    await add('ktx-tex-tablet-' + group, keys.flatMap(k => Object.keys(PHOTO_CHANNELS).map(c => 'tex/' + k + '_' + c + '.ktx2')));
  }
  await add('ktx-reference', ['brick', 'rock', 'tread'].map(k => 'reference/tex/' + k + '_col.ktx2'));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rivals-ktx-codec-'));
  try {
    await writeCodecFiles(dir, fs.readFileSync(path.join(encodeDir, 'tex/corr_col.ktx2')));
    await add('ktx-codec', CODEC_FILES, dir);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  return entries;
}
