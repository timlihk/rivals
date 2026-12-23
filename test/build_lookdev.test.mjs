// Dev-only ?show= lookdev stages stay available in dev/preview builds and are stripped from release builds.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { shouldIncludeLookdev } from '../build.mjs';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const fakeRoot = path.resolve('/tmp/rivals-repo-root');

test('shouldIncludeLookdev strips release builds by default and keeps dev/preview builds enabled', () => {
  const rootPage = path.join(fakeRoot, 'rivals.html');
  const relPage = path.join(fakeRoot, 'release', 'rivals.html');
  const prevPage = path.join(fakeRoot, 'preview', 'lookdev.html');

  assert.equal(shouldIncludeLookdev({ out: rootPage, root: fakeRoot, argv: [] }), false);
  assert.equal(shouldIncludeLookdev({ out: relPage, root: fakeRoot, argv: ['--packs'] }), false);
  assert.equal(shouldIncludeLookdev({ out: rootPage, root: fakeRoot, argv: ['--dev'] }), true);
  assert.equal(shouldIncludeLookdev({ out: prevPage, root: fakeRoot, argv: [] }), true);
  assert.equal(shouldIncludeLookdev({ out: prevPage, root: fakeRoot, argv: ['--packs'] }), true);

  assert.equal(shouldIncludeLookdev({ out: rootPage, root: fakeRoot, argv: ['--lookdev'] }), true);
  assert.equal(shouldIncludeLookdev({ out: prevPage, root: fakeRoot, argv: ['--no-lookdev'] }), false);
  assert.throws(() => shouldIncludeLookdev({ out: prevPage, root: fakeRoot, argv: ['--lookdev', '--no-lookdev'] }));
});

test('esbuild metafile has zero lookdev modules with --no-lookdev and keeps them in preview builds', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rivals-lookdev-flag-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const metaOff = path.join(dir, 'meta-off.json');
  const metaOn = path.join(dir, 'meta-on.json');
  const outOff = path.join(dir, 'off.html');
  const outOn = path.join(dir, 'on.html');

  execFileSync(process.execPath, [path.join(repo, 'build.mjs'), '--out=' + outOff, '--no-lookdev', '--no-sidecars', '--metafile=' + metaOff], { cwd: repo });
  execFileSync(process.execPath, [path.join(repo, 'build.mjs'), '--out=' + outOn, '--lookdev', '--no-sidecars', '--metafile=' + metaOn], { cwd: repo });

  const lookdevInputs = (metaPath) => {
    const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
    const outKey = Object.keys(meta.outputs)[0];
    return Object.entries(meta.outputs[outKey].inputs).filter(([p]) => /src\/lookdev/.test(p));
  };
  const offInputs = lookdevInputs(metaOff);
  const onInputs = lookdevInputs(metaOn);
  assert.deepEqual(offInputs, [], 'release (--no-lookdev) bundle must contain zero lookdev modules');
  assert.ok(onInputs.length >= 10, 'preview (--lookdev) bundle must retain lookdev modules');
  const saved = fs.statSync(outOn).size - fs.statSync(outOff).size;
  assert.ok(saved > 35000, `expected >35 KB saved by stripping lookdev, got ${saved} B`);
});
