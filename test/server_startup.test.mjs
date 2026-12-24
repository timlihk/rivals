// server.js startup must not scale with the bytes in packs/ (release 2026-12-18d: a slow host took about a
// minute to come up after the packs grew; this pins the relay's own share of that to a constant). Packs are
// read only when a client asks for one, the page digest is computed on the first page request, and both stay
// correct whether the first request comes the instant the port opens or later.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { describe, test } from 'node:test';
import { brotliCompressSync, gzipSync } from 'node:zlib';
import { ASSET_PACK_CONFIG, fileNameFor } from '../src/asset_pack_format.js';
import { freePort } from '../tools/net-lib.mjs';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const TRACE = path.join(root, 'test', 'helpers', 'fs_trace.cjs');
const PACK_BYTES = ASSET_PACK_CONFIG.maxPackBytes;   // the largest pack the gate serves (25 MiB)
const SPARSE_PACKS = 80;                              // 80 x 25 MiB = 2 GiB of packs, 36x the 55 MB in production
const RUNS = 3;
// What a pack-sized read costs is far above this; the cost of starting node is not (it varies with machine load).
const STARTUP_SLACK_MS = 750;
const LISTEN_LIMIT_MS = 15000;

const sha = (bytes) => crypto.createHash('sha256').update(bytes).digest('hex');

function stageSite({ withPacks }) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'srvstart-'));
  fs.copyFileSync(path.join(root, 'server.js'), path.join(dir, 'server.js'));
  fs.mkdirSync(path.join(dir, 'src'));
  for (const file of ['asset_pack_static.js', 'asset_pack_format.js', 'relay_pair.cjs'])
    fs.copyFileSync(path.join(root, 'src', file), path.join(dir, 'src', file));
  const page = Buffer.from('<!doctype html><head><meta name="build" content="srvstart"><title>PAGE-OK</title>' + 'x'.repeat(65536));
  fs.writeFileSync(path.join(dir, 'rivals.html'), page);
  fs.writeFileSync(path.join(dir, 'rivals.html.br'), brotliCompressSync(page));
  fs.writeFileSync(path.join(dir, 'rivals.html.gz'), gzipSync(page));
  if (!withPacks) return { dir };
  const packs = path.join(dir, 'packs');
  fs.mkdirSync(packs);
  const real = crypto.randomBytes(PACK_BYTES);           // incompressible, like KTX2/Basis payloads
  const realEntry = entryFor('real-big', sha(real));
  fs.writeFileSync(path.join(packs, realEntry.file), real);
  const entries = { 'real-big': realEntry };
  for (let i = 0; i < SPARSE_PACKS; i++) {
    // sparse files: the manifest lists them at full size, the disk holds almost nothing
    const entry = entryFor('filler-' + i, sha(Buffer.from('filler-' + i)));
    fs.closeSync(fs.openSync(path.join(packs, entry.file), 'w'));
    fs.truncateSync(path.join(packs, entry.file), PACK_BYTES);
    entries[entry.name] = entry;
  }
  fs.writeFileSync(path.join(packs, 'manifest.json'), JSON.stringify({ build: 'srvstart', packs: entries }));
  return { dir, real, realEntry, packCount: SPARSE_PACKS + 1 };
}

function entryFor(name, sha256) {
  return { name, file: fileNameFor(name, sha256), bytes: PACK_BYTES, sha256 };
}

function childEnv() {
  const env = { ...process.env, HOST: '127.0.0.1', PUBLIC: '1' };
  for (const key of ['NODE_CHANNEL_FD', 'NODE_TEST_CONTEXT', 'NODE_OPTIONS']) delete env[key];
  return env;
}

// Start server.js under the trace preload; resolve when it listens, with the trace lines printed before that.
function startTraced(dir, port) {
  const started = performance.now();
  const proc = spawn(process.execPath, ['-r', TRACE, path.join(dir, 'server.js'), String(port)],
    { cwd: dir, env: childEnv(), stdio: ['ignore', 'pipe', 'pipe'] });
  let err = '';
  proc.stdout.resume();
  const ready = new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      proc.kill('SIGKILL'); // a server still busy at startup must not outlive the test or hold its port
      reject(new Error('server did not listen within ' + LISTEN_LIMIT_MS + ' ms: ' + err.slice(-400)));
    }, LISTEN_LIMIT_MS);
    proc.stderr.on('data', (chunk) => {
      err += chunk;
      const line = err.split('\n').find((l) => l.startsWith('TRACE listening '));
      if (!line) return;
      clearTimeout(timer);
      const trace = err.slice(0, err.indexOf(line)).split('\n').filter((l) => l.startsWith('TRACE '));
      resolve({ proc, trace, ms: performance.now() - started });
    });
    proc.once('exit', (code) => { clearTimeout(timer); reject(new Error('server exited ' + code + ': ' + err.slice(-400))); });
  });
  return ready;
}

async function stop(proc) {
  if (proc.exitCode !== null || proc.signalCode !== null) return;
  const exited = new Promise((resolve) => proc.once('exit', resolve));
  proc.kill();
  await exited;
}

function request(port, method, reqPath, headers = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, method, path: reqPath, headers }, (res) => {
      const chunks = [];
      res.on('data', (chunk) => chunks.push(chunk));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }));
    });
    req.on('error', reject);
    req.end();
  });
}

const median = (values) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];
const port = () => freePort({ env: 'RIVALS_STARTUP_PORT', avoid: [8080] });

async function withServer(site, fn) {
  const { proc, trace, ms } = await startTraced(site.dir, await port());
  try { return await fn({ proc, trace, ms, port: proc.spawnargs.at(-1) }); }
  finally { await stop(proc); }
}

describe('server startup', { concurrency: false }, () => {
  test('startup opens no pack and hashes or compresses nothing before it listens', { timeout: 60000 }, async () => {
    const site = stageSite({ withPacks: true });
    try {
      await withServer(site, async ({ trace }) => {
        const opened = trace.filter((l) => l.startsWith('TRACE open ')).map((l) => l.slice('TRACE open '.length));
        const packFiles = opened.filter((file) => file.includes(path.sep + 'packs' + path.sep) && !file.endsWith('manifest.json'));
        assert.deepEqual(packFiles, [], 'pack files opened at startup');
        assert.ok(opened.some((file) => file.endsWith(path.join('packs', 'manifest.json'))), 'the manifest is read at startup');
        assert.ok(!opened.some((file) => /rivals\.html/.test(file)), 'the page is digested on request, not at startup');
        assert.deepEqual(trace.filter((l) => l.startsWith('TRACE compress ') || l.startsWith('TRACE hash ')), []);
      });
    } finally { fs.rmSync(site.dir, { recursive: true, force: true }); }
  });

  test('time to listening does not grow with 2 GiB of packs', { timeout: 120000 }, async () => {
    const bare = stageSite({ withPacks: false }), packed = stageSite({ withPacks: true });
    try {
      const times = { bare: [], packed: [] };
      for (let i = 0; i < RUNS; i++) {
        for (const [key, site] of [['bare', bare], ['packed', packed]])
          times[key].push(await withServer(site, async ({ ms }) => ms));
      }
      const slower = median(times.packed) - median(times.bare);
      assert.ok(slower < STARTUP_SLACK_MS,
        'packs added ' + Math.round(slower) + ' ms to startup (bare ' + times.bare.map(Math.round) + ', packed ' + times.packed.map(Math.round) + ')');
    } finally {
      fs.rmSync(bare.dir, { recursive: true, force: true });
      fs.rmSync(packed.dir, { recursive: true, force: true });
    }
  });

  test('a 25 MiB pack requested the moment the port opens is served whole, uncompressed, and again later', { timeout: 60000 }, async () => {
    const site = stageSite({ withPacks: true });
    const url = '/packs/' + site.realEntry.file;
    try {
      await withServer(site, async ({ port: p }) => {
        const [head, first] = await Promise.all([
          request(p, 'HEAD', url, { 'accept-encoding': 'br, gzip' }),
          request(p, 'GET', url, { 'accept-encoding': 'br, gzip' }),
        ]);
        assert.equal(head.status, 200);
        assert.equal(head.headers['content-length'], String(PACK_BYTES));
        assert.equal(head.body.length, 0);
        for (const res of [first, await request(p, 'GET', url, { 'accept-encoding': 'br, gzip' })]) {
          assert.equal(res.status, 200);
          assert.equal(res.headers['content-encoding'], undefined, 'pack payloads are never compressed');
          assert.equal(res.headers['cache-control'], ASSET_PACK_CONFIG.immutableCacheControl);
          assert.equal(res.headers['content-length'], String(PACK_BYTES));
          assert.equal(sha(res.body), site.realEntry.sha256);
        }
        const ranged = await request(p, 'GET', url, { range: 'bytes=0-9' });
        assert.equal(ranged.status, 200, 'packs keep accept-ranges: none and answer a range with the whole body');
        assert.equal(ranged.headers['accept-ranges'], 'none');
        assert.equal(ranged.body.length, PACK_BYTES);
      });
    } finally { fs.rmSync(site.dir, { recursive: true, force: true }); }
  });

  test('page ETags are stable across requests and restarts, and revalidate with 304', { timeout: 60000 }, async () => {
    const site = stageSite({ withPacks: true });
    const tagsOf = (p) => Promise.all(['br', 'gzip', 'identity'].map((ae) => request(p, 'GET', '/', { 'accept-encoding': ae })));
    try {
      const runs = [];
      for (let i = 0; i < 2; i++) {
        runs.push(await withServer(site, async ({ port: p }) => {
          const first = await tagsOf(p), again = await tagsOf(p);
          assert.deepEqual(again.map((r) => r.headers.etag), first.map((r) => r.headers.etag));
          assert.deepEqual(first.map((r) => r.headers['content-encoding']), ['br', 'gzip', undefined]);
          for (const res of first) {
            assert.match(res.headers.etag, /^"[0-9a-f]{64}"$/);
            assert.equal(res.headers['cache-control'], 'no-cache, no-transform');
            assert.equal(res.headers['content-length'], String(res.body.length));
            const ae = res.headers['content-encoding'] || 'identity';
            const cached = await request(p, 'GET', '/', { 'accept-encoding': ae, 'if-none-match': res.headers.etag });
            assert.equal(cached.status, 304);
          }
          return first.map((r) => r.headers.etag);
        }));
      }
      assert.deepEqual(runs[1], runs[0], 'a restart keeps every ETag');
      assert.equal(new Set(runs[0]).size, 3);
    } finally { fs.rmSync(site.dir, { recursive: true, force: true }); }
  });
});
