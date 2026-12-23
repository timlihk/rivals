// Build one content-hashed asset pack. Library and CLI.
//   node tools/pack-assets.mjs --name map-pier --root assets --out packs sky/pier.webp
// Refuses any file whose real path is outside --root. Does not write rivals.html.

import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { buildPack } from '../src/asset_pack_codec.js';
import { isPackName, validAssetName } from '../src/asset_pack_format.js';

/**
 * Refusal from the packer. `code` is `bad-name`, `bad-root`, `outside-root`, `missing`, `invalid`, or `usage`.
 */
export class PackAssetsError extends Error {
  /**
   * @param {string} code
   * @param {string} message
   */
  constructor(code, message) {
    super(message);
    this.name = 'PackAssetsError';
    this.code = code;
  }
}

/**
 * Read `files` (paths relative to `root`), write `pack-<name>-<hash>.bin` when `outDir` is set,
 * and return the manifest entry. Output bytes depend only on the name and the file contents.
 * @param {{ name: string, root: string, files: string[], outDir?: string }} spec
 * @returns {Promise<{ entry: { name: string, file: string, bytes: number, sha256: string }, bytes: Uint8Array, path: string|null }>}
 */
export async function packAssets(spec) {
  if (!spec || !isPackName(spec.name)) throw new PackAssetsError('bad-name', 'pack name is not allowed');
  if (!spec.root || typeof spec.root !== 'string') throw new PackAssetsError('bad-root', 'root is required');
  if (!Array.isArray(spec.files) || spec.files.length < 1) throw new PackAssetsError('invalid', 'at least one file is required');
  const rootReal = realRoot(spec.root);
  const files = spec.files.map((rel) => loadInside(rootReal, rel));
  const built = await buildPack({
    name: spec.name,
    files: files.map((file) => ({ name: file.name, bytes: file.bytes })),
  }, { digest });
  if (!built.ok) throw new PackAssetsError(built.reason, 'pack was refused');
  const outPath = spec.outDir ? writePack(spec.outDir, built.entry.file, built.bytes) : null;
  return { entry: built.entry, bytes: built.bytes, path: outPath };
}

/**
 * @param {Uint8Array} bytes
 * @returns {Promise<string>}
 */
export function digest(bytes) {
  return Promise.resolve(createHash('sha256').update(bytes).digest('hex'));
}

function realRoot(root) {
  let real;
  try {
    real = fs.realpathSync(path.resolve(root));
  } catch (e) {
    throw new PackAssetsError('bad-root', 'root is not a directory');
  }
  if (!fs.statSync(real).isDirectory()) throw new PackAssetsError('bad-root', 'root is not a directory');
  return real;
}

function loadInside(rootReal, rel) {
  if (typeof rel !== 'string' || rel.length < 1 || rel.indexOf('\0') !== -1) {
    throw new PackAssetsError('outside-root', 'refusing an empty or unsafe path');
  }
  if (path.isAbsolute(rel) || path.win32.isAbsolute(rel)) {
    throw new PackAssetsError('outside-root', 'refusing an absolute path');
  }
  const abs = path.resolve(rootReal, rel);
  const lexical = path.relative(rootReal, abs);
  if (escapes(lexical)) throw new PackAssetsError('outside-root', 'refusing a path outside root');
  let real;
  try {
    real = fs.realpathSync(abs);
  } catch (e) {
    throw new PackAssetsError('missing', 'file was not found under root');
  }
  const realRel = path.relative(rootReal, real);
  if (escapes(realRel)) throw new PackAssetsError('outside-root', 'refusing a path outside root');
  const name = lexical.split(path.sep).join('/');
  if (!validAssetName(name)) throw new PackAssetsError('bad-name', 'asset name is not allowed');
  const stat = fs.statSync(real);
  if (!stat.isFile()) throw new PackAssetsError('invalid', 'refusing a directory');
  return { name, bytes: new Uint8Array(fs.readFileSync(real)) };
}

function escapes(rel) {
  if (rel === '' || path.isAbsolute(rel)) return true;
  const parts = rel.split(path.sep);
  return parts.indexOf('..') !== -1 || parts.indexOf('') !== -1;
}

function writePack(outDir, fileName, bytes) {
  fs.mkdirSync(outDir, { recursive: true });
  let dir;
  try {
    dir = fs.realpathSync(path.resolve(outDir));
  } catch (e) {
    throw new PackAssetsError('invalid', 'output directory is not usable');
  }
  if (fileName !== path.basename(fileName)) throw new PackAssetsError('invalid', 'refusing the output name');
  const dest = path.resolve(dir, fileName);
  if (path.relative(dir, dest) !== fileName) throw new PackAssetsError('invalid', 'refusing the output name');
  const partial = dest + '.partial';
  fs.writeFileSync(partial, bytes);
  fs.renameSync(partial, dest);
  return dest;
}

function parseArgs(argv) {
  const out = { files: [] };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--') {
      out.files.push(...argv.slice(i + 1));
      break;
    }
    if (arg === '--name') out.name = argv[++i];
    else if (arg.startsWith('--name=')) out.name = arg.slice('--name='.length);
    else if (arg === '--root') out.root = argv[++i];
    else if (arg.startsWith('--root=')) out.root = arg.slice('--root='.length);
    else if (arg === '--out') out.outDir = argv[++i];
    else if (arg.startsWith('--out=')) out.outDir = arg.slice('--out='.length);
    else if (arg.startsWith('-')) throw new PackAssetsError('usage', 'unknown flag ' + arg);
    else out.files.push(arg);
  }
  return out;
}

function runningAsCli() {
  const arg = process.argv[1];
  if (!arg) return false;
  return import.meta.url === pathToFileURL(arg).href;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!args.name || !args.root || !args.outDir || args.files.length < 1) {
    throw new PackAssetsError('usage', 'usage: node tools/pack-assets.mjs --name <pack> --root <dir> --out <dir> <file>...');
  }
  const result = await packAssets(args);
  process.stdout.write(JSON.stringify(result.entry) + '\n');
}

if (runningAsCli()) {
  main().catch((err) => {
    const message = err && err.message ? err.message : 'failed';
    process.stderr.write('pack-assets: ' + message + '\n');
    process.exitCode = 1;
  });
}
