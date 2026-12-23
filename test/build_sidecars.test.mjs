// Release builds write Brotli q11 + gzip sidecars; preview builds skip them unless forced with --sidecars.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { brotliCompressSync, brotliDecompressSync, gunzipSync, constants } from 'node:zlib';
import { isReleaseOut, shouldWriteSidecars, writePage } from '../build.mjs';

const fakeRoot = path.resolve('/tmp/rivals-repo-root');

test('isReleaseOut matches repository-root rivals.html and release/* only', () => {
  assert.equal(isReleaseOut(path.join(fakeRoot, 'rivals.html'), fakeRoot), true);
  assert.equal(isReleaseOut(path.join(fakeRoot, 'release', 'rivals.html'), fakeRoot), true);
  assert.equal(isReleaseOut(path.join(fakeRoot, 'release', 'sub', 'rivals.html'), fakeRoot), true);
  assert.equal(isReleaseOut(path.join(fakeRoot, 'preview', 'optbuild.html'), fakeRoot), false);
  assert.equal(isReleaseOut(path.join(fakeRoot, 'preview', 'packs.html'), fakeRoot), false);
  assert.equal(isReleaseOut(path.join(fakeRoot, 'preview', 'release', 'rivals.html'), fakeRoot), false);
  assert.equal(isReleaseOut(path.join(fakeRoot, 'release-preview', 'rivals.html'), fakeRoot), false);
  assert.equal(isReleaseOut(path.join(fakeRoot, '..', 'release', 'rivals.html'), fakeRoot), false);
});

test('shouldWriteSidecars respects defaults and --sidecars / --no-sidecars overrides', () => {
  const rootPage = path.join(fakeRoot, 'rivals.html');
  const relPage = path.join(fakeRoot, 'release', 'rivals.html');
  const prevPage = path.join(fakeRoot, 'preview', 'optbuild.html');

  assert.equal(shouldWriteSidecars({ out: rootPage, root: fakeRoot, argv: [] }), true);
  assert.equal(shouldWriteSidecars({ out: relPage, root: fakeRoot, argv: ['--packs'] }), true);
  assert.equal(shouldWriteSidecars({ out: prevPage, root: fakeRoot, argv: [] }), false);
  assert.equal(shouldWriteSidecars({ out: prevPage, root: fakeRoot, argv: ['--packs'] }), false);

  assert.equal(shouldWriteSidecars({ out: prevPage, root: fakeRoot, argv: ['--sidecars'] }), true);
  assert.equal(shouldWriteSidecars({ out: rootPage, root: fakeRoot, argv: ['--no-sidecars'] }), false);
  assert.equal(shouldWriteSidecars({ out: relPage, root: fakeRoot, argv: ['--packs', '--no-sidecars'] }), false);

  assert.throws(() => shouldWriteSidecars({ out: prevPage, root: fakeRoot, argv: ['--sidecars', '--no-sidecars'] }));
});

test('writePage writes q11 brotli + gzip sidecars when enabled, and skips/cleans them when disabled', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rivals-sidecars-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const out = path.join(dir, 'page.html');
  const html = '<!doctype html><title>RIVALS</title>' + '<p>sample payload 0123456789</p>'.repeat(200);

  writePage(out, html, true);
  assert.equal(fs.readFileSync(out, 'utf8'), html);
  const br = fs.readFileSync(out + '.br');
  const gz = fs.readFileSync(out + '.gz');
  assert.equal(brotliDecompressSync(br).toString('utf8'), html);
  assert.equal(gunzipSync(gz).toString('utf8'), html);
  const expectedBr = brotliCompressSync(Buffer.from(html), { params: { [constants.BROTLI_PARAM_QUALITY]: 11 } });
  assert.deepEqual(br, expectedBr);
  assert.equal(fs.readdirSync(dir).some(f => f.includes('.tmp-')), false);

  const html2 = html + '<!-- updated -->';
  writePage(out, html2, false);
  assert.equal(fs.readFileSync(out, 'utf8'), html2);
  assert.equal(fs.existsSync(out + '.br'), false, 'stale .br removed when sidecars are disabled');
  assert.equal(fs.existsSync(out + '.gz'), false, 'stale .gz removed when sidecars are disabled');
  assert.equal(fs.readdirSync(dir).some(f => f.includes('.tmp-')), false);
});
