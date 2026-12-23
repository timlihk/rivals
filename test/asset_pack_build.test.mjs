// The packer refuses anything outside --root and writes the same bytes every time.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parsePack } from '../src/asset_pack_codec.js';
import { PackAssetsError, packAssets } from '../tools/pack-assets.mjs';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function scratch() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'rivals-pack-'));
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'rivals-out-'));
  const outside = fs.mkdtempSync(path.join(os.tmpdir(), 'rivals-side-'));
  fs.writeFileSync(path.join(root, 'z.bin'), Buffer.from([2, 0, 255]));
  fs.mkdirSync(path.join(root, 'sub'));
  fs.writeFileSync(path.join(root, 'sub', 'a.bin'), Buffer.from([1]));
  fs.writeFileSync(path.join(outside, 'SECRETTOKEN.bin'), Buffer.from('secret-bytes'));
  return {
    root, out, outside,
    cleanup() {
      fs.rmSync(root, { recursive: true, force: true });
      fs.rmSync(out, { recursive: true, force: true });
      fs.rmSync(outside, { recursive: true, force: true });
    },
  };
}

test('two builds of the same files match, and input order is kept', async (t) => {
  const dir = scratch();
  t.after(() => dir.cleanup());
  const files = ['z.bin', 'sub/a.bin'];
  const before = files.slice();
  const first = await packAssets({ name: 'props', root: dir.root, files });
  const second = await packAssets({ name: 'props', root: dir.root, files: ['sub/a.bin', 'z.bin'] });
  assert.deepEqual(files, before);
  assert.equal(first.path, null);
  assert.deepEqual(second.bytes, first.bytes);
  assert.equal(second.entry.sha256, first.entry.sha256);
  assert.equal(second.entry.file, first.entry.file);
  const parsed = parsePack(first.bytes);
  assert.deepEqual(parsed.index.assets.map((asset) => asset.name), ['sub/a.bin', 'z.bin']);
  const nested = path.join(dir.out, 'deep', 'packs');
  const written = await packAssets({ name: 'map-pier', root: dir.root, files, outDir: nested });
  assert.equal(path.dirname(fs.realpathSync(written.path)), fs.realpathSync(nested));
  assert.deepEqual(new Uint8Array(fs.readFileSync(written.path)), written.bytes);
  assert.equal(path.basename(written.path), written.entry.file);
});

test('paths outside the root, missing files, and bad names are refused', async (t) => {
  const dir = scratch();
  t.after(() => dir.cleanup());
  const outsideRel = path.join('..', path.basename(dir.outside), 'SECRETTOKEN.bin');
  await assert.rejects(
    () => packAssets({ name: 'props', root: dir.root, files: [outsideRel] }),
    (err) => err instanceof PackAssetsError && err.code === 'outside-root' && !err.message.includes('SECRETTOKEN'),
  );
  await assert.rejects(
    () => packAssets({ name: 'props', root: dir.root, files: [path.join(dir.outside, 'SECRETTOKEN.bin')] }),
    (err) => err.code === 'outside-root' && !err.message.includes('SECRETTOKEN'),
  );
  await assert.rejects(
    () => packAssets({ name: 'props', root: dir.root, files: ['C:\\SECRETTOKEN.bin'] }),
    (err) => err.code === 'outside-root' && !err.message.includes('SECRETTOKEN'),
  );
  fs.symlinkSync(path.join(dir.outside, 'SECRETTOKEN.bin'), path.join(dir.root, 'link.bin'));
  await assert.rejects(
    () => packAssets({ name: 'props', root: dir.root, files: ['link.bin'] }),
    (err) => err.code === 'outside-root' && !err.message.includes('SECRETTOKEN'),
  );
  fs.symlinkSync(path.join(dir.root, 'z.bin'), path.join(dir.root, 'inside.bin'));
  const inside = await packAssets({ name: 'props', root: dir.root, files: ['inside.bin'] });
  assert.equal(parsePack(inside.bytes).index.assets[0].name, 'inside.bin');
  await assert.rejects(
    () => packAssets({ name: 'props', root: dir.root, files: ['missing.bin'] }),
    (err) => err.code === 'missing',
  );
  await assert.rejects(
    () => packAssets({ name: 'props', root: dir.root, files: ['sub'] }),
    (err) => err.code === 'invalid',
  );
  await assert.rejects(
    () => packAssets({ name: 'Props', root: dir.root, files: ['z.bin'] }),
    (err) => err.code === 'bad-name',
  );
  await assert.rejects(
    () => packAssets({ name: 'props', root: dir.root, files: [] }),
    (err) => err.code === 'invalid',
  );
  await assert.rejects(
    () => packAssets({ name: 'props', root: path.join(dir.root, 'missing-root'), files: ['z.bin'] }),
    (err) => err.code === 'bad-root',
  );
});

test('the CLI prints the manifest entry and refuses a path outside the root', (t) => {
  const dir = scratch();
  t.after(() => dir.cleanup());
  const script = path.join(repo, 'tools', 'pack-assets.mjs');
  const run = (args) => spawnSync(process.execPath, ['--no-warnings', script, ...args], { cwd: repo, encoding: 'utf8' });
  const ok = run(['--name', 'props', '--root', dir.root, '--out', dir.out, 'z.bin', 'sub/a.bin']);
  assert.equal(ok.status, 0, ok.stderr);
  const entry = JSON.parse(ok.stdout);
  assert.equal(ok.stdout, JSON.stringify(entry) + '\n');
  assert.equal(entry.name, 'props');
  assert.equal(fs.existsSync(path.join(dir.out, entry.file)), true);
  const escaped = path.join('..', path.basename(dir.outside), 'SECRETTOKEN.bin');
  const bad = run(['--name', 'props', '--root', dir.root, '--out', dir.out, escaped]);
  assert.equal(bad.status, 1);
  assert.match(bad.stderr, /^pack-assets: /);
  assert.equal(bad.stderr.includes('SECRETTOKEN'), false);
  const noOut = run(['--name', 'props', '--root', dir.root, 'z.bin']);
  assert.equal(noOut.status, 1);
  assert.match(noOut.stderr, /--out/);
});
