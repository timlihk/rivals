import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import { gzipSync, gunzipSync, brotliCompressSync, brotliDecompressSync } from 'node:zlib';
import os from 'node:os';
import path from 'node:path';
import { describe, test } from 'node:test';
import { packAssets } from '../tools/pack-assets.mjs';
import { canBind } from '../tools/net-lib.mjs';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const CANARY = 'CANARY-PACKWIRE';
const base = Number(process.env.RIVALS_TEST_PORT_BASE);
const PORTS = base ? [base, base + 1] : [8338, 8339, 8337, 8336, 8335, 8334];

async function pickPorts(n) {
  const free = [];
  for (const port of PORTS) {
    if (await canBind(port)) free.push(port);
    if (free.length === n) return free;
  }
  throw new Error('no free port in ' + PORTS.join(', '));
}

function rawHttp(port, method, reqPath, headers = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({
      host: '127.0.0.1', port, method, path: reqPath, headers,
    }, (res) => {
      const chunks = [];
      res.on('data', (chunk) => chunks.push(chunk));
      res.on('end', () => resolve({
        status: res.statusCode,
        headers: res.headers,
        body: Buffer.concat(chunks),
      }));
    });
    req.on('error', reject);
    req.end();
  });
}

async function waitInfo(port, proc) {
  for (let i = 0; i < 50; i++) {
    try {
      const res = await rawHttp(port, 'GET', '/info');
      if (res.status === 200) return JSON.parse(res.body.toString('utf8'));
    } catch (e) { /* not listening yet */ }
    await new Promise((r) => setTimeout(r, 50));
  }
  const detail = proc ? (' exit=' + proc.exitCode) : '';
  throw new Error('server did not answer /info on ' + port + detail);
}

function childEnv() {
  const env = { ...process.env, HOST: '127.0.0.1', PUBLIC: '' };
  delete env.NODE_CHANNEL_FD;
  delete env.NODE_TEST_CONTEXT;
  delete env.NODE_OPTIONS;
  return env;
}

function startServer(dir, port) {
  const proc = spawn(process.execPath, [path.join(dir, 'server.js'), String(port)], {
    cwd: dir,
    env: childEnv(),
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  proc.stdout.on('data', (chunk) => { proc._out = (proc._out || '') + chunk.toString('utf8'); });
  proc.stderr.on('data', (chunk) => { proc._err = (proc._err || '') + chunk.toString('utf8'); });
  return proc;
}

async function stopServer(proc) {
  if (proc.exitCode !== null || proc.signalCode !== null) return;
  const exited = new Promise(resolve => proc.once('exit', resolve));
  proc.kill();
  await exited;
}

async function stage(bytesBump) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'packwire-srv-'));
  const assets = path.join(dir, 'root');
  fs.mkdirSync(assets);
  fs.writeFileSync(path.join(assets, 'note.txt'), 'hello-pack');
  const packs = path.join(dir, 'packs');
  const packed = await packAssets({ name: 'vehicles', root: assets, files: ['note.txt'], outDir: packs });
  const entry = { ...packed.entry, bytes: packed.entry.bytes + bytesBump };
  fs.writeFileSync(path.join(packs, 'manifest.json'), JSON.stringify({ build: 'srv', packs: { vehicles: entry } }));
  fs.copyFileSync(path.join(root, 'server.js'), path.join(dir, 'server.js'));
  fs.mkdirSync(path.join(dir, 'src'));
  fs.copyFileSync(path.join(root, 'src/asset_pack_static.js'), path.join(dir, 'src/asset_pack_static.js'));
  fs.copyFileSync(path.join(root, 'src/asset_pack_format.js'), path.join(dir, 'src/asset_pack_format.js'));
  fs.writeFileSync(path.join(dir, 'rivals.html'), '<!doctype html><title>PAGE-OK</title>');
  fs.writeFileSync(path.join(dir, 'secret.txt'), CANARY);
  return { dir, entry, file: packed.entry.file, bytes: packed.bytes };
}

describe('pack server', { concurrency: false }, () => {
test('server.js serves a pack and refuses traversal, bad hashes, and size mismatches', { timeout: 20000 }, async () => {
  const [goodPort, badPort] = await pickPorts(2);
  const good = await stage(0);
  const bad = await stage(1);
  const goodProc = startServer(good.dir, goodPort);
  const badProc = startServer(bad.dir, badPort);
  const stop = async () => {
    await Promise.all([stopServer(goodProc), stopServer(badProc)]);
    fs.rmSync(good.dir, { recursive: true, force: true });
    fs.rmSync(bad.dir, { recursive: true, force: true });
  };
  try {
    const info = await waitInfo(goodPort, goodProc);
    assert.equal(info.port, goodPort);
    await waitInfo(badPort, badProc);
    const attacks = [
      '/packs/../server.js',
      '/packs/%2e%2e/server.js',
      '/packs/%2e%2e%2fserver.js',
      '/packs/..%2fserver.js',
      '/packs/%5c..%5cserver.js',
      '/packs/%252e%252e/server.js',
      '/%2e%2e/%2e%2e/etc/passwd',
    ];
    for (const reqPath of attacks) {
      const res = await rawHttp(goodPort, 'GET', reqPath);
      assert.equal(res.status, 400, reqPath);
      assert.equal(res.headers['cache-control'], 'no-store');
      assert.equal(res.body.includes(CANARY), false, reqPath);
    }
    const wrong = await rawHttp(goodPort, 'GET', '/packs/pack-vehicles-0000000000000000.bin');
    assert.equal(wrong.status, 404);
    assert.equal(wrong.body.toString('utf8'), 'not found');
    const other = await rawHttp(goodPort, 'GET', '/nope');
    assert.equal(other.status, 404);
    assert.equal(other.body.toString('utf8'), 'not found');
    const head = await rawHttp(goodPort, 'HEAD', '/packs/' + good.file);
    assert.equal(head.status, 200);
    assert.equal(head.headers['content-type'], 'application/octet-stream');
    assert.equal(head.headers['cache-control'], 'public, max-age=31536000, immutable');
    assert.equal(head.headers['content-length'], String(good.entry.bytes));
    assert.equal(head.body.length, 0);
    const got = await rawHttp(goodPort, 'GET', '/packs/' + good.file, { 'accept-encoding': 'br, gzip' });
    assert.equal(got.headers['content-encoding'], undefined);
    assert.equal(got.status, 200);
    assert.equal(got.body.length, good.entry.bytes);
    assert.deepEqual(got.body, Buffer.from(good.bytes));
    const posted = await rawHttp(goodPort, 'POST', '/packs/' + good.file);
    assert.equal(posted.status, 405);
    const page = await rawHttp(goodPort, 'GET', '/rivals.html');
    assert.equal(page.status, 200);
    // no-cache (not no-store), as on the edge: the strong ETag revalidates the page instead of re-downloading it
    assert.equal(page.headers['cache-control'], 'no-cache, no-transform');
    assert.match(page.headers.etag, /^"[0-9a-f]{64}"$/);
    assert.equal(page.body.includes('PAGE-OK'), true);
    const mismatch = await rawHttp(badPort, 'GET', '/packs/' + bad.file);
    assert.equal(mismatch.status, 404);
    assert.equal(mismatch.body.toString('utf8'), 'not found');
    assert.equal(mismatch.body.includes(CANARY), false);
    const link = path.join(good.dir, 'packs', good.file);
    fs.rmSync(link);
    fs.symlinkSync(path.join(good.dir, 'secret.txt'), link);
    const linked = await rawHttp(goodPort, 'GET', '/packs/' + good.file);
    assert.equal(linked.status, 404);
    assert.equal(linked.body.includes(CANARY), false);
  } finally {
    await stop();
  }
});

test('a relay with no pack module still serves the page', { timeout: 10000 }, async () => {
  const [port] = await pickPorts(1);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'packwire-bare-'));
  fs.copyFileSync(path.join(root, 'server.js'), path.join(dir, 'server.js'));
  fs.writeFileSync(path.join(dir, 'rivals.html'), 'BARE-PAGE');
  const proc = startServer(dir, port);
  try {
    const info = await waitInfo(port, proc);
    assert.equal(info.port, port);
    const page = await rawHttp(port, 'GET', '/');
    assert.equal(page.status, 200);
    assert.equal(page.body.toString('utf8'), 'BARE-PAGE');
    const source = path.join(dir, 'rivals.html');
    const plain = Buffer.from('BARE-PAGE');
    fs.writeFileSync(source + '.gz', gzipSync(plain));
    const get = ae => rawHttp(port, 'GET', '/', { 'accept-encoding': ae });
    const gz = await get('br, gzip');
    assert.equal(gz.headers['content-encoding'], 'gzip');
    assert.deepEqual(gunzipSync(gz.body), plain);
    fs.writeFileSync(source + '.br', brotliCompressSync(plain));
    const br = await get('br, gzip');
    assert.deepEqual(brotliDecompressSync(br.body), plain);
    assert.equal(br.headers.vary, 'Accept-Encoding');
    assert.equal(+br.headers['content-length'], br.body.length);
    assert.equal(new Set([br.headers.etag, gz.headers.etag, page.headers.etag]).size, 3);
    for (const method of ['HEAD', 'GET']) {
      const cached = await rawHttp(port, method, '/', { 'accept-encoding': 'br', 'if-none-match': br.headers.etag });
      assert.equal(cached.status, 304);
      assert.equal(cached.body.length, 0);
    }
    assert.equal((await get('br;q=0.4, gzip;q=0.9')).headers.etag, gz.headers.etag);
    assert.equal((await get('*;q=0')).status, 406);
    const infoBr = await rawHttp(port, 'GET', '/info', { 'accept-encoding': 'br' });
    assert.equal(JSON.parse(brotliDecompressSync(infoBr.body)).port, port);
    fs.writeFileSync(source, 'new release');
    assert.equal((await get('br, gzip')).body.toString(), 'new release');
    const pack = await rawHttp(port, 'GET', '/packs/pack-vehicles-0123456789abcdef.bin');
    assert.equal(pack.status, 404);
    assert.equal(pack.body.toString('utf8'), 'not found');
  } finally {
    await stopServer(proc);
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
});
